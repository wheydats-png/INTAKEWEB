import readXlsxFile from 'read-excel-file/browser';
import { BeneficiaryType, ChildRecord, Sex, WeighingEntry } from '../types/bnis';
import { generateChildCode, generateId } from './formatters';
import { auditChildNsDataIssues } from './nsDataQuality';

export const MAX_EXCEL_FILE_BYTES = 15 * 1024 * 1024; // 15 MB safety limit
export const MAX_EXCEL_ROWS = 10000;

export type MergeFieldKey =
  | 'childCode'
  | 'beneficiaryType'
  | 'fullName'
  | 'lastName'
  | 'firstName'
  | 'middleName'
  | 'extensionName'
  | 'sex'
  | 'dob'
  | 'childPsn'
  | 'parentFullName'
  | 'parentLastName'
  | 'parentFirstName'
  | 'pantawidHouseholdNo'
  | 'ipAffiliation'
  | 'disabilityType'
  | 'mealType'
  | 'baselineDate'
  | 'baselineWeight'
  | 'baselineHeight'
  | 'midlineDate'
  | 'midlineWeight'
  | 'midlineHeight'
  | 'endlineDate'
  | 'endlineWeight'
  | 'endlineHeight'
  | 'previousFeedingDays'
  | 'previousCenterName';

export type ColumnMapping = Partial<Record<MergeFieldKey, number>>;

export interface ParsedSheetPreview {
  sheetName: string;
  headerRowIndex: number;
  headers: string[];
  rawRows: unknown[][];
  detectedMapping: ColumnMapping;
}

export interface ParsedWorkbookResult {
  fileName: string;
  fileSizeBytes: number;
  sheets: ParsedSheetPreview[];
}

export interface MergeFieldDiff {
  field: string;
  label: string;
  currentValue: string;
  incomingValue: string;
}

export type MergeRowStatus = 'NEW' | 'CONFLICT' | 'IDENTICAL' | 'INVALID';

export type MergeResolution = 'SMART_MERGE' | 'USE_INCOMING' | 'KEEP_EXISTING' | 'SKIP';

export interface StagedMergeRow {
  rowId: string;
  sourceRowNumber: number;
  sheetName: string;
  status: MergeRowStatus;
  resolution: MergeResolution;
  matchReason: string | null;
  existingChild: ChildRecord | null;
  incomingDraft: Partial<ChildRecord>;
  diffs: MergeFieldDiff[];
  validationErrors: string[];
  plausibilityWarnings: string[];
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

function sanitizeCellText(value: unknown, maxLen = 160): string {
  if (value === null || value === undefined) return '';
  let str = String(value).replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  // Neutralize spreadsheet formula prefixes on imported text fields
  if (/^[=+\-@]/.test(str) && !/^-?\d+(\.\d+)?$/.test(str)) {
    str = str.replace(/^[=+\-@]+/, '').trim();
  }
  return str.slice(0, maxLen);
}

function normalizeHeader(value: unknown): string {
  return sanitizeCellText(value, 120)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseNumericCell(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num =
    typeof value === 'number'
      ? value
      : parseFloat(String(value).replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(num)) return null;
  if (num < min || num > max) return null;
  return Math.round(num * 100) / 100;
}

function formatValidatedIsoDate(year: number, month: number, day: number): string {
  if (year < 1990 || year > 2035 || month < 1 || month > 12 || day < 1 || day > 31) {
    return '';
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return '';
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // read-excel-file constructs UTC Date objects (Date.UTC(y, m - 1, d)); use UTC getters to prevent -1 day timezone shift
    return formatValidatedIsoDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value === 'number' && value > 25000 && value < 60000) {
    // Excel serial date fallback
    const utcMs = Math.round((value - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      return formatValidatedIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }
  }
  const text = sanitizeCellText(value, 40);
  if (!text) return '';

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return formatValidatedIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // MM/DD/YYYY or MM-DD-YYYY
  const mdyMatch = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (mdyMatch) {
    return formatValidatedIsoDate(Number(mdyMatch[3]), Number(mdyMatch[1]), Number(mdyMatch[2]));
  }

  // DSWD sheet slash format e.g. "JANUARY/15/2022" or "DEC/04/2025"
  const dswdSlash = text.match(/^([A-Za-z]+)[/-](\d{1,2})[/-](\d{4})$/);
  if (dswdSlash) {
    const m = MONTH_MAP[dswdSlash[1].toLowerCase()];
    if (m) return formatValidatedIsoDate(Number(dswdSlash[3]), Number(m), Number(dswdSlash[2]));
  }

  // Worded dates e.g., "April 12, 2022" or "12 Apr 2022"
  const worded1 = text.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (worded1) {
    const m = MONTH_MAP[worded1[1].toLowerCase()];
    if (m) return formatValidatedIsoDate(Number(worded1[3]), Number(m), Number(worded1[2]));
  }
  const worded2 = text.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/);
  if (worded2) {
    const m = MONTH_MAP[worded2[2].toLowerCase()];
    if (m) return formatValidatedIsoDate(Number(worded2[3]), Number(m), Number(worded2[1]));
  }

  return '';
}

function parseSexCell(value: unknown): Sex {
  const s = sanitizeCellText(value, 16).toLowerCase();
  if (s === 'f' || s === 'female' || s === 'babae' || s === 'girl') return 'F';
  return 'M';
}

function inferBeneficiaryType(rawValue: unknown, sheetName: string): BeneficiaryType {
  const combined = `${sanitizeCellText(rawValue, 40)} ${sheetName}`.toLowerCase();
  if (combined.includes('drop')) return 'DROP_OUT';
  if (combined.includes('transfer')) return 'TRANSFEREE';
  if (combined.includes('replace')) return 'REPLACEMENT';
  if (combined.includes('add')) return 'ADDITIONAL';
  return 'ORIGINAL';
}

function cleanPlaceholderMiddle(raw: string): string {
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (!trimmed || upper === 'N/A' || upper === 'NONE' || upper === '-' || upper === 'NA') return '';
  return trimmed;
}

function splitFullName(
  fullName: string,
  hintFirstMiddleLast = false
): { lastName: string; firstName: string; middleName: string } {
  const clean = fullName.trim();
  if (!clean) return { lastName: '', firstName: '', middleName: '' };
  if (clean.includes(',')) {
    const parts = clean.split(',').map((p) => p.trim());
    // BNIS Intake export format: "FIRST, MIDDLE, LAST" (3 comma-separated parts)
    if (parts.length >= 3) {
      return {
        firstName: parts[0],
        middleName: cleanPlaceholderMiddle(parts[1]),
        lastName: parts.slice(2).join(' ').trim(),
      };
    }
    const [part0 = '', part1 = ''] = parts;
    // When header explicitly specifies FIRST, MIDDLE, LAST, 2 comma parts represent "FIRST, LAST" (no middle name)
    if (hintFirstMiddleLast) {
      return { firstName: part0, middleName: '', lastName: part1 };
    }
    // Standard Philippine masterlist format: "LAST, FIRST [MIDDLE]"
    const tokens = part1.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2) {
      const middle = cleanPlaceholderMiddle(tokens[tokens.length - 1]);
      const first = tokens.slice(0, -1).join(' ');
      return { lastName: part0, firstName: first, middleName: middle };
    }
    return { lastName: part0, firstName: part1, middleName: '' };
  }
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length === 1) return { lastName: tokens[0], firstName: '', middleName: '' };
  if (tokens.length === 2) return { firstName: tokens[0], lastName: tokens[1], middleName: '' };
  return {
    firstName: tokens[0],
    middleName: cleanPlaceholderMiddle(tokens.slice(1, -1).join(' ')),
    lastName: tokens[tokens.length - 1],
  };
}

function parseCsvText(csvText: string): unknown[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const setIfEmpty = (key: MergeFieldKey, idx: number) => {
    if (mapping[key] === undefined) mapping[key] = idx;
  };

  headers.forEach((raw, idx) => {
    const h = normalizeHeader(raw);
    if (!h) return;

    const isParentCol =
      h.includes('parent') || h.includes('guardian') || h.includes('mother') || h.includes('father');

    if (h === 'child code' || h === 'code' || h === 'bnis code' || h === 'beneficiary code') {
      setIfEmpty('childCode', idx);
    } else if (
      h.includes('beneficiary type') ||
      h === 'beneficiary list' ||
      h === 'list type' ||
      h === 'type'
    ) {
      setIfEmpty('beneficiaryType', idx);
    } else if (isParentCol) {
      // Skip non-name parent columns (Parent Sex, Parent PSN, Parent with Disability, Solo Parent)
      if (
        h.includes('psn') ||
        h.includes('philsys') ||
        h.includes('sex') ||
        h.includes('gender') ||
        h.includes('disability') ||
        h.includes('solo') ||
        h.includes('income')
      ) {
        return;
      }
      if (h.includes('full name') || (h.includes('first') && h.includes('last'))) {
        setIfEmpty('parentFullName', idx);
      } else if (h.includes('last') || h.includes('surname')) {
        setIfEmpty('parentLastName', idx);
      } else if (h.includes('first') || h.includes('given')) {
        setIfEmpty('parentFirstName', idx);
      } else if (h.includes('name') || h === 'parent' || h === 'guardian' || h === 'mother' || h === 'father') {
        setIfEmpty('parentFullName', idx);
      }
    } else if (
      h === 'name' ||
      h === 'full name' ||
      h === 'child name' ||
      h === 'name of child' ||
      h === 'beneficiary name' ||
      h === 'name of beneficiary' ||
      h.startsWith('child full name') ||
      h.startsWith('full name')
    ) {
      setIfEmpty('fullName', idx);
    } else if (h === 'last name' || h === 'surname' || h === 'family name' || h === 'child last name') {
      setIfEmpty('lastName', idx);
    } else if (h === 'first name' || h === 'given name' || h === 'child first name') {
      setIfEmpty('firstName', idx);
    } else if (h === 'middle name' || h === 'middle initial' || h === 'child middle name') {
      setIfEmpty('middleName', idx);
    } else if (h === 'ext' || h === 'extension' || h === 'extension name' || h === 'suffix') {
      setIfEmpty('extensionName', idx);
    } else if (h === 'sex' || h === 'gender' || h === 'child sex') {
      setIfEmpty('sex', idx);
    } else if (
      h === 'dob' ||
      h.includes('date of birth') ||
      h.includes('birth date') ||
      h.includes('birthdate') ||
      h.includes('birthday')
    ) {
      setIfEmpty('dob', idx);
    } else if (h.includes('psn') || h.includes('philsys')) {
      setIfEmpty('childPsn', idx);
    } else if (h.includes('4ps') || h.includes('pantawid') || h.includes('household')) {
      setIfEmpty('pantawidHouseholdNo', idx);
    } else if (/\bip\b/.test(h) || h.includes('indigenous')) {
      setIfEmpty('ipAffiliation', idx);
    } else if (h.includes('disability') || h.includes('pwd')) {
      setIfEmpty('disabilityType', idx);
    } else if (h.includes('meal')) {
      setIfEmpty('mealType', idx);
    } else if (h.includes('previous feeding') || h.includes('prev feeding') || h.includes('carried days')) {
      setIfEmpty('previousFeedingDays', idx);
    } else if (h.includes('previous center') || h.includes('origin center')) {
      setIfEmpty('previousCenterName', idx);
    } else if (h.includes('endline') || h.includes('180')) {
      if (h.includes('date')) setIfEmpty('endlineDate', idx);
      else if (h.includes('weight') || h.includes('wt')) setIfEmpty('endlineWeight', idx);
      else if (h.includes('height') || h.includes('ht') || h.includes('length')) setIfEmpty('endlineHeight', idx);
    } else if (h.includes('midline') || h.includes('90')) {
      if (h.includes('date')) setIfEmpty('midlineDate', idx);
      else if (h.includes('weight') || h.includes('wt')) setIfEmpty('midlineWeight', idx);
      else if (h.includes('height') || h.includes('ht') || h.includes('length')) setIfEmpty('midlineHeight', idx);
    } else if (
      h.includes('baseline') ||
      h.includes('initial') ||
      h.includes('entry') ||
      h === 'weight' ||
      h === 'height' ||
      h === 'weight kg' ||
      h === 'height cm'
    ) {
      if (h.includes('date')) setIfEmpty('baselineDate', idx);
      else if (h.includes('weight') || h.includes('wt')) setIfEmpty('baselineWeight', idx);
      else if (h.includes('height') || h.includes('ht') || h.includes('length')) setIfEmpty('baselineHeight', idx);
    }
  });

  return mapping;
}

function findHeaderRowIndex(rows: unknown[][]): number {
  const limit = Math.min(rows.length, 20);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < limit; i++) {
    const row = rows[i] || [];
    const headers = row.map((c) => sanitizeCellText(c, 80));
    const mapping = detectColumnMapping(headers);
    const score = Object.keys(mapping).length;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedWorkbookResult> {
  if (file.size > MAX_EXCEL_FILE_BYTES) {
    throw new Error('Spreadsheet exceeds the 15 MB safety limit. Split large workbooks by center first.');
  }

  const lowerName = file.name.toLowerCase();
  const sheets: ParsedSheetPreview[] = [];

  if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
    const text = await file.text();
    const rows = parseCsvText(text).slice(0, MAX_EXCEL_ROWS);
    const headerRowIndex = findHeaderRowIndex(rows);
    const headers = (rows[headerRowIndex] || []).map((c, idx) => sanitizeCellText(c, 80) || `Column ${idx + 1}`);
    sheets.push({
      sheetName: 'CSV Sheet',
      headerRowIndex,
      headers,
      rawRows: rows.slice(headerRowIndex + 1),
      detectedMapping: detectColumnMapping(headers),
    });
  } else if (lowerName.endsWith('.xlsx')) {
    const parsedSheets = await readXlsxFile(file);
    for (const sh of parsedSheets) {
      const rows = (sh.data || []).slice(0, MAX_EXCEL_ROWS);
      if (rows.length === 0) continue;
      const headerRowIndex = findHeaderRowIndex(rows);
      const headers = (rows[headerRowIndex] || []).map(
        (c, idx) => sanitizeCellText(c, 80) || `Column ${idx + 1}`
      );
      sheets.push({
        sheetName: sh.sheet || 'Sheet1',
        headerRowIndex,
        headers,
        rawRows: rows.slice(headerRowIndex + 1),
        detectedMapping: detectColumnMapping(headers),
      });
    }
  } else {
    throw new Error('Unsupported file type. Please upload an Excel (.xlsx) or CSV (.csv) masterlist file.');
  }

  if (sheets.length === 0) {
    throw new Error('No readable worksheet rows were found in this file.');
  }

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    sheets,
  };
}

function normalizeNameKey(lastName: string, firstName: string, dob: string): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return `${clean(lastName)}|${clean(firstName)}|${dob.trim()}`;
}

function formatWeightHeight(w: WeighingEntry): string {
  const parts: string[] = [];
  if (w.weightKg !== null) parts.push(`${w.weightKg}kg`);
  if (w.heightCm !== null) parts.push(`${w.heightCm}cm`);
  if (w.date) parts.push(`(${w.date})`);
  return parts.length > 0 ? parts.join(' ') : '—';
}

function hasAnyWeighing(w?: WeighingEntry): boolean {
  if (!w) return false;
  return Boolean(w.date || w.weightKg !== null || w.heightCm !== null);
}

export function buildStagedMergeRows(
  sheet: ParsedSheetPreview,
  mapping: ColumnMapping,
  targetCenterId: string,
  existingCenterChildren: ChildRecord[]
): StagedMergeRow[] {
  const byCode = new Map<string, ChildRecord>();
  const byPsn = new Map<string, ChildRecord>();
  const byNameDob = new Map<string, ChildRecord>();

  for (const ch of existingCenterChildren) {
    if (ch.childCode) byCode.set(ch.childCode.trim().toUpperCase(), ch);
    const digitsPsn = (ch.childPsn || '').replace(/\D/g, '');
    if (digitsPsn.length >= 12) byPsn.set(digitsPsn, ch);
    if (ch.lastName && ch.firstName && ch.dob) {
      byNameDob.set(normalizeNameKey(ch.lastName, ch.firstName, ch.dob), ch);
    }
  }

  const getCell = (row: unknown[], key: MergeFieldKey): unknown => {
    const colIdx = mapping[key];
    if (colIdx === undefined || colIdx < 0) return '';
    return row[colIdx];
  };

  const isFirstMiddleLastHeader = (key: MergeFieldKey): boolean => {
    const colIdx = mapping[key];
    if (colIdx === undefined || colIdx < 0) return false;
    const h = normalizeHeader(sheet.headers[colIdx] || '');
    const firstPos = h.indexOf('first');
    const lastPos = h.indexOf('last');
    return firstPos !== -1 && lastPos !== -1 && firstPos < lastPos;
  };

  const childFullNameIsFml = isFirstMiddleLastHeader('fullName');
  const parentFullNameIsFml = isFirstMiddleLastHeader('parentFullName');

  const staged: StagedMergeRow[] = [];

  sheet.rawRows.forEach((row, idx) => {
    if (!row || row.every((cell) => sanitizeCellText(cell, 40) === '')) {
      return; // Skip blank spacer rows
    }

    const sourceRowNumber = sheet.headerRowIndex + idx + 2;
    let lastName = sanitizeCellText(getCell(row, 'lastName'), 60);
    let firstName = sanitizeCellText(getCell(row, 'firstName'), 60);
    let middleName = cleanPlaceholderMiddle(sanitizeCellText(getCell(row, 'middleName'), 60));
    const extensionName = sanitizeCellText(getCell(row, 'extensionName'), 20);

    if (!lastName && !firstName) {
      const fullNameRaw = sanitizeCellText(getCell(row, 'fullName'), 120);
      if (fullNameRaw) {
        const split = splitFullName(fullNameRaw, childFullNameIsFml);
        lastName = split.lastName;
        firstName = split.firstName;
        if (!middleName) middleName = split.middleName;
      }
    }

    // Skip footer/signatory rows commonly found at bottom of DSWD masterlists
    const combinedNamesLower = `${lastName} ${firstName}`.toLowerCase();
    if (
      combinedNamesLower.includes('prepared by') ||
      combinedNamesLower.includes('noted by') ||
      combinedNamesLower.includes('approved by') ||
      combinedNamesLower.includes('grand total') ||
      combinedNamesLower.startsWith('total ')
    ) {
      return;
    }

    const sex = parseSexCell(getCell(row, 'sex'));
    const dob = parseDateCell(getCell(row, 'dob'));
    const childCode = sanitizeCellText(getCell(row, 'childCode'), 32).toUpperCase();
    const childPsn = sanitizeCellText(getCell(row, 'childPsn'), 32);
    const beneficiaryType = inferBeneficiaryType(getCell(row, 'beneficiaryType'), sheet.sheetName);

    let parentLastName = sanitizeCellText(getCell(row, 'parentLastName'), 60);
    let parentFirstName = sanitizeCellText(getCell(row, 'parentFirstName'), 60);
    let parentMiddleName = '';
    if (!parentLastName && !parentFirstName) {
      const pFull = sanitizeCellText(getCell(row, 'parentFullName'), 120);
      if (pFull) {
        const split = splitFullName(pFull, parentFullNameIsFml);
        parentLastName = split.lastName;
        parentFirstName = split.firstName;
        parentMiddleName = split.middleName;
      }
    }

    const pantawidHouseholdNo = sanitizeCellText(getCell(row, 'pantawidHouseholdNo'), 40);
    const ipAffiliation = sanitizeCellText(getCell(row, 'ipAffiliation'), 60);
    const disabilityType = sanitizeCellText(getCell(row, 'disabilityType'), 60);
    const mealType = sanitizeCellText(getCell(row, 'mealType'), 40) || 'Hotmeal and Milk';
    const previousFeedingDays = parseNumericCell(getCell(row, 'previousFeedingDays'), 0, 180) ?? undefined;
    const previousCenterName = sanitizeCellText(getCell(row, 'previousCenterName'), 100) || undefined;

    const baseline: WeighingEntry = {
      date: parseDateCell(getCell(row, 'baselineDate')),
      weightKg: parseNumericCell(getCell(row, 'baselineWeight'), 2, 60),
      heightCm: parseNumericCell(getCell(row, 'baselineHeight'), 40, 160),
    };
    const midline90: WeighingEntry = {
      date: parseDateCell(getCell(row, 'midlineDate')),
      weightKg: parseNumericCell(getCell(row, 'midlineWeight'), 2, 60),
      heightCm: parseNumericCell(getCell(row, 'midlineHeight'), 40, 160),
    };
    const endline180: WeighingEntry = {
      date: parseDateCell(getCell(row, 'endlineDate')),
      weightKg: parseNumericCell(getCell(row, 'endlineWeight'), 2, 60),
      heightCm: parseNumericCell(getCell(row, 'endlineHeight'), 40, 160),
    };

    const validationErrors: string[] = [];
    if (!lastName || !firstName) {
      validationErrors.push('Missing child First Name or Last Name');
    }
    if (!dob) {
      validationErrors.push('Missing or unrecognized Date of Birth');
    }

    const incomingDraft: Partial<ChildRecord> = {
      centerId: targetCenterId,
      childCode: childCode || undefined,
      beneficiaryType,
      firstName,
      middleName,
      noMiddleName: !middleName,
      lastName,
      extensionName,
      sex,
      dob,
      childPsn,
      disabilityType,
      mealType,
      parentFirstName,
      parentMiddleName,
      parentNoMiddleName: !parentMiddleName,
      parentLastName,
      pantawidHouseholdNo,
      ipAffiliation,
      baseline,
      midline90,
      endline180,
      previousFeedingDays,
      previousCenterName,
    };

    // Match against existing child in target center
    let existingChild: ChildRecord | null = null;
    let matchReason: string | null = null;
    const psnDigits = childPsn.replace(/\D/g, '');

    if (childCode && byCode.has(childCode)) {
      existingChild = byCode.get(childCode)!;
      matchReason = `Matched by Child Code (${childCode})`;
    } else if (psnDigits.length >= 12 && byPsn.has(psnDigits)) {
      existingChild = byPsn.get(psnDigits)!;
      matchReason = 'Matched by PhilSys PSN';
    } else if (lastName && firstName && dob) {
      const nk = normalizeNameKey(lastName, firstName, dob);
      if (byNameDob.has(nk)) {
        existingChild = byNameDob.get(nk)!;
        matchReason = 'Matched by Full Name + DOB';
      }
    }

    // Compute field-level diffs if matched
    const diffs: MergeFieldDiff[] = [];
    if (existingChild) {
      const pushDiff = (field: string, label: string, cur: string, inc: string) => {
        const a = cur.trim();
        const b = inc.trim();
        if (b && a.toLowerCase() !== b.toLowerCase()) {
          diffs.push({ field, label, currentValue: a || '—', incomingValue: b });
        }
      };

      pushDiff('beneficiaryType', 'List Type', existingChild.beneficiaryType, beneficiaryType);
      pushDiff('sex', 'Sex', existingChild.sex, sex);
      pushDiff('dob', 'DOB', existingChild.dob, dob);
      pushDiff('childPsn', 'PhilSys PSN', existingChild.childPsn || '', childPsn);
      pushDiff('pantawidHouseholdNo', '4Ps Household #', existingChild.pantawidHouseholdNo || '', pantawidHouseholdNo);
      pushDiff(
        'parentName',
        'Parent / Guardian',
        `${existingChild.parentLastName || ''}, ${existingChild.parentFirstName || ''}`.replace(/^,\s*$/, ''),
        parentLastName || parentFirstName ? `${parentLastName}, ${parentFirstName}` : ''
      );
      if (hasAnyWeighing(baseline)) {
        const curB = formatWeightHeight(existingChild.baseline);
        const incB = formatWeightHeight(baseline);
        if (curB !== incB) diffs.push({ field: 'baseline', label: 'Baseline', currentValue: curB, incomingValue: incB });
      }
      if (hasAnyWeighing(midline90)) {
        const curM = formatWeightHeight(existingChild.midline90);
        const incM = formatWeightHeight(midline90);
        if (curM !== incM) diffs.push({ field: 'midline90', label: 'Midline (90d)', currentValue: curM, incomingValue: incM });
      }
      if (hasAnyWeighing(endline180)) {
        const curE = formatWeightHeight(existingChild.endline180);
        const incE = formatWeightHeight(endline180);
        if (curE !== incE) diffs.push({ field: 'endline180', label: 'Endline (180d)', currentValue: curE, incomingValue: incE });
      }
    }

    // Run NS plausibility audit on previewed result
    let plausibilityWarnings: string[] = [];
    if (validationErrors.length === 0) {
      const previewChild = buildMergedChildRecord(
        {
          rowId: 'preview',
          sourceRowNumber,
          sheetName: sheet.sheetName,
          status: existingChild ? (diffs.length > 0 ? 'CONFLICT' : 'IDENTICAL') : 'NEW',
          resolution: existingChild ? 'SMART_MERGE' : 'USE_INCOMING',
          matchReason,
          existingChild,
          incomingDraft,
          diffs,
          validationErrors,
          plausibilityWarnings: [],
        },
        targetCenterId
      );
      if (previewChild) {
        plausibilityWarnings = auditChildNsDataIssues(previewChild).map((issue) => issue.title);
      }
    }

    let status: MergeRowStatus;
    let resolution: MergeResolution;

    if (validationErrors.length > 0) {
      status = 'INVALID';
      resolution = 'SKIP';
    } else if (!existingChild) {
      status = 'NEW';
      resolution = 'USE_INCOMING';
    } else if (diffs.length > 0) {
      status = 'CONFLICT';
      resolution = 'SMART_MERGE';
    } else {
      status = 'IDENTICAL';
      resolution = 'SKIP';
    }

    staged.push({
      rowId: `mrow-${sheet.sheetName}-${sourceRowNumber}`,
      sourceRowNumber,
      sheetName: sheet.sheetName,
      status,
      resolution,
      matchReason,
      existingChild,
      incomingDraft,
      diffs,
      validationErrors,
      plausibilityWarnings,
    });
  });

  return staged;
}

function mergeWeighingSmart(existing: WeighingEntry, incoming?: WeighingEntry): WeighingEntry {
  if (!incoming || !hasAnyWeighing(incoming)) return existing;
  return {
    date: incoming.date || existing.date,
    weightKg: incoming.weightKg !== null ? incoming.weightKg : existing.weightKg,
    heightCm: incoming.heightCm !== null ? incoming.heightCm : existing.heightCm,
  };
}

function pickMeaningfulValue(existing: string | undefined, incoming: string | undefined): string {
  const cur = (existing || '').trim();
  const inc = (incoming || '').trim();
  const isBlankOrNone = (v: string) => !v || v.toLowerCase() === 'none' || v.toLowerCase() === 'n/a';
  if (!isBlankOrNone(cur)) return cur;
  if (!isBlankOrNone(inc)) return inc;
  return cur || inc || '';
}

export function buildMergedChildRecord(
  row: StagedMergeRow,
  targetCenterId: string,
  usedCodes?: Set<string>
): ChildRecord | null {
  if (row.resolution === 'SKIP' || row.status === 'INVALID') return null;
  const now = new Date().toISOString();
  const inc = row.incomingDraft;

  if (!row.existingChild) {
    const codePool = usedCodes ?? new Set<string>();
    const assignedCode =
      inc.childCode && !codePool.has(inc.childCode)
        ? inc.childCode
        : generateChildCode(codePool);
    codePool.add(assignedCode);

    return {
      id: generateId('child'),
      centerId: targetCenterId,
      childCode: assignedCode,
      beneficiaryType: inc.beneficiaryType || 'ORIGINAL',
      bnisEncoded: false,
      firstName: inc.firstName || '',
      middleName: inc.middleName || '',
      noMiddleName: !inc.middleName,
      lastName: inc.lastName || '',
      extensionName: inc.extensionName || '',
      sex: inc.sex || 'M',
      dob: inc.dob || '',
      childPsn: inc.childPsn || '',
      disabilityType: inc.disabilityType || '',
      childOfSoloParent: false,
      monitoredEo70: false,
      mealType: inc.mealType || 'Hotmeal and Milk',
      dewormed: false,
      vitaminA: false,
      foodAllergy: '',
      otherMedicalConditions: '',
      referredSocialServices: false,
      parentFirstName: inc.parentFirstName || '',
      parentMiddleName: inc.parentMiddleName || '',
      parentNoMiddleName: !inc.parentMiddleName,
      parentLastName: inc.parentLastName || '',
      parentExtensionName: '',
      parentSex: 'F',
      parentPsn: '',
      sourceOfIncome: '',
      ipAffiliation: inc.ipAffiliation || '',
      pantawidHouseholdNo: inc.pantawidHouseholdNo || '',
      parentWithDisability: false,
      attendedPes: false,
      pesModules: [],
      baseline: inc.baseline || { date: '', heightCm: null, weightKg: null },
      midline90: inc.midline90 || { date: '', heightCm: null, weightKg: null },
      endline180: inc.endline180 || { date: '', heightCm: null, weightKg: null },
      previousFeedingDays: inc.previousFeedingDays,
      previousCenterName: inc.previousCenterName,
      createdAt: now,
      updatedAt: now,
    };
  }

  const cur = row.existingChild;
  if (row.resolution === 'KEEP_EXISTING') {
    return null; // No mutation required
  }

  if (row.resolution === 'USE_INCOMING') {
    const nextMiddleName = inc.middleName || cur.middleName;
    const nextParentMiddleName = inc.parentMiddleName || cur.parentMiddleName;
    return {
      ...cur,
      beneficiaryType: inc.beneficiaryType || cur.beneficiaryType,
      firstName: inc.firstName || cur.firstName,
      middleName: nextMiddleName,
      noMiddleName: !nextMiddleName,
      lastName: inc.lastName || cur.lastName,
      extensionName: inc.extensionName || cur.extensionName,
      sex: inc.sex || cur.sex,
      dob: inc.dob || cur.dob,
      childPsn: inc.childPsn || cur.childPsn,
      disabilityType: inc.disabilityType || cur.disabilityType,
      mealType: inc.mealType || cur.mealType,
      parentFirstName: inc.parentFirstName || cur.parentFirstName,
      parentMiddleName: nextParentMiddleName,
      parentNoMiddleName: !nextParentMiddleName,
      parentLastName: inc.parentLastName || cur.parentLastName,
      pantawidHouseholdNo: inc.pantawidHouseholdNo || cur.pantawidHouseholdNo,
      ipAffiliation: inc.ipAffiliation || cur.ipAffiliation,
      baseline: hasAnyWeighing(inc.baseline) ? inc.baseline! : cur.baseline,
      midline90: hasAnyWeighing(inc.midline90) ? inc.midline90! : cur.midline90,
      endline180: hasAnyWeighing(inc.endline180) ? inc.endline180! : cur.endline180,
      previousFeedingDays:
        inc.previousFeedingDays !== undefined ? inc.previousFeedingDays : cur.previousFeedingDays,
      previousCenterName: inc.previousCenterName || cur.previousCenterName,
      updatedAt: now,
    };
  }

  // SMART_MERGE: keep valid existing profile values, fill blank/"None" fields, and adopt incoming weighing measurements cleanly
  const mergedMiddle = cur.middleName || inc.middleName || '';
  const mergedParentMiddle = cur.parentMiddleName || inc.parentMiddleName || '';
  return {
    ...cur,
    middleName: mergedMiddle,
    noMiddleName: !mergedMiddle,
    extensionName: cur.extensionName || inc.extensionName || '',
    childPsn: cur.childPsn || inc.childPsn || '',
    disabilityType: pickMeaningfulValue(cur.disabilityType, inc.disabilityType),
    parentFirstName: cur.parentFirstName || inc.parentFirstName || '',
    parentMiddleName: mergedParentMiddle,
    parentNoMiddleName: !mergedParentMiddle,
    parentLastName: cur.parentLastName || inc.parentLastName || '',
    pantawidHouseholdNo: cur.pantawidHouseholdNo || inc.pantawidHouseholdNo || '',
    ipAffiliation: pickMeaningfulValue(cur.ipAffiliation, inc.ipAffiliation),
    baseline: mergeWeighingSmart(cur.baseline, inc.baseline),
    midline90: mergeWeighingSmart(cur.midline90, inc.midline90),
    endline180: mergeWeighingSmart(cur.endline180, inc.endline180),
    previousFeedingDays:
      cur.previousFeedingDays !== undefined ? cur.previousFeedingDays : inc.previousFeedingDays,
    previousCenterName: cur.previousCenterName || inc.previousCenterName,
    updatedAt: now,
  };
}
