import {
  AuditIssue,
  BeneficiaryType,
  Center,
  ChildRecord,
  CrossCenterDuplicatePair,
  DuplicateMatch,
  DuplicateMatchReason,
  ReferralStatus,
} from '../types/bnis';

export const MONTH_NAMES_UPPER = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

export const MONTH_NAMES_TITLE = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_ABBR_MAP: Record<string, number> = {
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12,
};

/**
 * Formats names strictly per DSWD BNIS Intake requirement:
 * FIRST NAME, MIDDLE NAME, LAST NAME (or FIRST NAME, LAST NAME when noMiddleName is true).
 */
export function formatIntakeFullName(
  firstName: string,
  middleName: string,
  noMiddleName: boolean,
  lastName: string,
  extensionName?: string
): string {
  const f = firstName.trim().toUpperCase();
  const m = noMiddleName ? '' : middleName.trim().toUpperCase();
  const l = lastName.trim().toUpperCase();
  const ext = (extensionName || '').trim().toUpperCase();

  const lastWithExt = ext ? `${l} ${ext}`.trim() : l;
  if (!f && !m && !lastWithExt) return '';
  if (noMiddleName || !m) {
    return [f, lastWithExt].filter(Boolean).join(', ');
  }
  return [f, m, lastWithExt].filter(Boolean).join(', ');
}

export function formatChildIntakeName(child: Pick<ChildRecord, 'firstName' | 'middleName' | 'noMiddleName' | 'lastName' | 'extensionName'>): string {
  return formatIntakeFullName(
    child.firstName,
    child.middleName,
    child.noMiddleName,
    child.lastName,
    child.extensionName
  );
}

export function formatParentIntakeName(
  child: Pick<ChildRecord, 'parentFirstName' | 'parentMiddleName' | 'parentNoMiddleName' | 'parentLastName' | 'parentExtensionName'>
): string {
  return formatIntakeFullName(
    child.parentFirstName,
    child.parentMiddleName,
    child.parentNoMiddleName,
    child.parentLastName,
    child.parentExtensionName
  );
}

/**
 * Rejects single-letter initials (e.g., "A" or "A.") unless No Middle Name is checked.
 */
export function validateMiddleName(middleName: string, noMiddleName: boolean): string | null {
  if (noMiddleName) return null;
  const trimmed = middleName.trim();
  if (!trimmed) {
    return 'Enter full middle name or check "No Middle Name".';
  }
  const lettersOnly = trimmed.replace(/\./g, '').trim();
  if (lettersOnly.length <= 1) {
    return 'Single-letter middle initials (e.g., "A" or "A.") are not allowed. Write the full middle name or check "No Middle Name".';
  }
  return null;
}

/**
 * Converts ISO YYYY-MM-DD to DSWD sheet display format MMMM/DD/YYYY (e.g., DECEMBER/12/2023).
 */
export function formatDswdDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parts[2].padStart(2, '0');
  if (monthIdx < 0 || monthIdx > 11 || isNaN(monthIdx)) return isoDate;
  return `${MONTH_NAMES_UPPER[monthIdx]}/${day}/${year}`;
}

/**
 * Converts ISO YYYY-MM-DD to full words (e.g., "January 15, 2022") for Date of Birth display & encoding.
 */
export function formatDateInWords(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const dayNum = parseInt(parts[2], 10);
  if (monthIdx < 0 || monthIdx > 11 || isNaN(monthIdx) || isNaN(dayNum)) return isoDate;
  return `${MONTH_NAMES_TITLE[monthIdx]} ${dayNum}, ${year}`;
}

/**
 * Parses user-entered dates in MMMM/DD/YYYY (e.g., JANUARY/15/2026), MMM/DD/YYYY, MM/DD/YYYY,
 * or ISO YYYY-MM-DD into a validated canonical ISO YYYY-MM-DD string.
 * Returns '' for empty input, or null if invalid.
 */
export function parseDswdDateInput(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return '';

  let year = 0;
  let month = 0;
  let day = 0;

  // 1. ISO YYYY-MM-DD
  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
    day = parseInt(isoMatch[3], 10);
  } else {
    // 2. MMMM/DD/YYYY, MMM/DD/YYYY, MMMM DD YYYY, or MM/DD/YYYY
    const tokens = cleaned
      .replace(/,/g, ' ')
      .split(/[\/\-\s]+/)
      .filter(Boolean);
    if (tokens.length !== 3) return null;

    const [t0, t1, t2] = tokens;
    if (/^\d{1,2}$/.test(t0)) {
      month = parseInt(t0, 10);
    } else if (MONTH_ABBR_MAP[t0]) {
      month = MONTH_ABBR_MAP[t0];
    } else {
      // Allow prefix matching for month names >= 3 chars (e.g. "DECE" -> DECEMBER)
      const matchedIdx =
        t0.length >= 3 ? MONTH_NAMES_UPPER.findIndex((m) => m.startsWith(t0)) : -1;
      if (matchedIdx < 0) return null;
      month = matchedIdx + 1;
    }

    if (!/^\d{1,2}$/.test(t1) || !/^\d{4}$/.test(t2)) return null;
    day = parseInt(t1, 10);
    year = parseInt(t2, 10);
  }

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  // Validate real calendar day (rejects Feb 30, Apr 31, etc.)
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Exact age in integer days between DOB and referenceDate (Baseline weighing date or today).
 */
export function calculateAgeInDays(dobIso: string, referenceIso?: string | null): number | null {
  if (!dobIso) return null;
  const ref = referenceIso && referenceIso.trim() ? referenceIso : todayIsoDate();
  const dobDate = new Date(`${dobIso}T00:00:00Z`);
  const refDate = new Date(`${ref}T00:00:00Z`);
  if (isNaN(dobDate.getTime()) || isNaN(refDate.getTime())) return null;
  const diffMs = refDate.getTime() - dobDate.getTime();
  const days = Math.floor(diffMs / 86400000);
  return days >= 0 ? days : null;
}

export function formatAgeHuman(ageDays: number | null): string {
  if (ageDays === null || ageDays < 0) return '—';
  const totalMonths = Math.floor(ageDays / 30.4375);
  const years = Math.floor(totalMonths / 12);
  const remMonths = totalMonths % 12;
  if (years === 0) return `${remMonths}m (${ageDays}d)`;
  return `${years}y ${remMonths}m (${ageDays}d)`;
}

/**
 * Official DSWD sorting: MALE first (Alphabetical by Last Name, First Name, Middle Name),
 * then FEMALE (Alphabetical by Last Name, First Name, Middle Name).
 */
export function sortBeneficiariesOfficial(children: ChildRecord[]): ChildRecord[] {
  return [...children].sort((a, b) => {
    if (a.sex !== b.sex) {
      return a.sex === 'M' ? -1 : 1;
    }
    const lastCmp = a.lastName.trim().localeCompare(b.lastName.trim(), 'en', { sensitivity: 'base' });
    if (lastCmp !== 0) return lastCmp;
    const firstCmp = a.firstName.trim().localeCompare(b.firstName.trim(), 'en', { sensitivity: 'base' });
    if (firstCmp !== 0) return firstCmp;
    const midA = a.noMiddleName ? '' : a.middleName.trim();
    const midB = b.noMiddleName ? '' : b.middleName.trim();
    return midA.localeCompare(midB, 'en', { sensitivity: 'base' });
  });
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function generateChildCode(existingCodes: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const candidate = `CDC26-${suffix}`;
    if (!existingCodes.has(candidate)) return candidate;
  }
  return `CDC26-${Date.now().toString(36).slice(-6).toUpperCase()}`;
}

export function beneficiaryTypeLabel(type: BeneficiaryType): string {
  switch (type) {
    case 'ORIGINAL':
      return 'Original';
    case 'ADDITIONAL':
      return 'Additional';
    case 'REPLACEMENT':
      return 'Replacement';
    case 'TRANSFEREE':
      return 'Transferee';
    case 'DROP_OUT':
      return 'Drop Out';
  }
}

export function auditCenterCompleteness(children: ChildRecord[]): AuditIssue[] {
  const sorted = sortBeneficiariesOfficial(children);
  const issues: AuditIssue[] = [];

  for (const c of sorted) {
    const missing: { field: string; step: 1 | 2 | 3 | 4 }[] = [];
    if (!c.firstName.trim()) missing.push({ field: 'Child First Name', step: 1 });
    if (!c.lastName.trim()) missing.push({ field: 'Child Last Name', step: 1 });
    if (validateMiddleName(c.middleName, c.noMiddleName)) {
      missing.push({ field: 'Child Middle Name (invalid/missing)', step: 1 });
    }
    if (!c.dob) missing.push({ field: 'Date of Birth', step: 1 });
    if (!c.childPsn.trim()) missing.push({ field: 'Child PSN / PhilSys #', step: 1 });
    if (!c.mealType.trim()) missing.push({ field: 'Provided Meal Type', step: 2 });
    if (!c.parentFirstName.trim()) missing.push({ field: 'Parent First Name', step: 3 });
    if (!c.parentLastName.trim()) missing.push({ field: 'Parent Last Name', step: 3 });
    if (validateMiddleName(c.parentMiddleName, c.parentNoMiddleName)) {
      missing.push({ field: 'Parent Middle Name (invalid/missing)', step: 3 });
    }
    if (!c.sourceOfIncome.trim()) missing.push({ field: 'Parent Source of Income', step: 3 });
    if (!c.baseline.date) missing.push({ field: 'Baseline Weighing Date', step: 4 });
    if (c.baseline.heightCm === null || c.baseline.heightCm <= 0) {
      missing.push({ field: 'Baseline Height (cm)', step: 4 });
    }
    if (c.baseline.weightKg === null || c.baseline.weightKg <= 0) {
      missing.push({ field: 'Baseline Weight (kg)', step: 4 });
    }

    if (missing.length > 0) {
      issues.push({
        childId: c.id,
        childName: formatChildIntakeName(c) || 'Unnamed Child',
        childCode: c.childCode,
        beneficiaryType: c.beneficiaryType,
        missingFields: missing,
      });
    }
  }
  return issues;
}

export function normalizePsn(psn: string | null | undefined): string {
  if (!psn) return '';
  return psn.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function duplicateReasonLabel(reason: DuplicateMatchReason): string {
  switch (reason) {
    case 'SAME_PSN':
      return 'Same PhilSys PSN';
    case 'SAME_NAME_DOB':
      return 'Same Name & DOB';
    case 'SIMILAR_NAME_DOB':
      return 'Similar Name & Same DOB';
  }
}

export function referralStatusLabel(status?: ReferralStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Pending Referral';
    case 'UNDER_CARE':
      return 'Under BHS / RHU Care';
    case 'RECOVERED':
      return 'Recovered / Normalized';
    default:
      return 'No Referral Logged';
  }
}

export function nextCycleYearLabel(cycleYear: string): string {
  const match = cycleYear.match(/(\d{4})/);
  if (match) {
    const nextYr = parseInt(match[1], 10) + 1;
    return cycleYear.replace(match[1], String(nextYr));
  }
  return 'CY 2027';
}

export function findDuplicateChildren(
  firstName: string,
  lastName: string,
  dob: string,
  allChildren: ChildRecord[],
  centers: Center[],
  excludeChildId?: string,
  childPsn?: string
): DuplicateMatch[] {
  const f = firstName.trim().toLowerCase().replace(/\s+/g, ' ');
  const l = lastName.trim().toLowerCase().replace(/\s+/g, ' ');
  const d = dob.trim();
  const normPsn = normalizePsn(childPsn);
  const hasPsn = normPsn.length >= 6;
  const hasNameDob = Boolean(f && l && d);

  if (!hasPsn && !hasNameDob) return [];

  const centerMap = new Map(centers.map((ct) => [ct.id, ct.facilityName]));
  const matches: DuplicateMatch[] = [];

  for (const child of allChildren) {
    if (excludeChildId && child.id === excludeChildId) continue;

    // 1. Exact PhilSys PSN match (highest confidence — even across different spellings/centers)
    if (hasPsn) {
      const existingPsn = normalizePsn(child.childPsn);
      if (existingPsn.length >= 6 && existingPsn === normPsn) {
        matches.push({
          existingChild: child,
          centerName: centerMap.get(child.centerId) || 'Unknown Center',
          matchReason: 'SAME_PSN',
        });
        continue;
      }
    }

    // 2. Exact Name + DOB or close spelling match with same DOB
    if (hasNameDob && child.dob === d) {
      const cf = child.firstName.trim().toLowerCase().replace(/\s+/g, ' ');
      const cl = child.lastName.trim().toLowerCase().replace(/\s+/g, ' ');
      if (cf === f && cl === l) {
        matches.push({
          existingChild: child,
          centerName: centerMap.get(child.centerId) || 'Unknown Center',
          matchReason: 'SAME_NAME_DOB',
        });
      } else if (
        cf.length >= 2 &&
        cl.length >= 2 &&
        f.length >= 2 &&
        l.length >= 2 &&
        levenshteinDistance(`${f} ${l}`, `${cf} ${cl}`) <= 2
      ) {
        matches.push({
          existingChild: child,
          centerName: centerMap.get(child.centerId) || 'Unknown Center',
          matchReason: 'SIMILAR_NAME_DOB',
        });
      }
    }
  }
  return matches;
}

/**
 * Scans a list of children across centers to find all duplicate pairs (Same PhilSys PSN, Same Name+DOB, or Similar Name+DOB).
 */
export function auditAllDuplicates(
  allChildren: ChildRecord[],
  centers: Center[],
  scopeCenterId?: string
): CrossCenterDuplicatePair[] {
  const centerMap = new Map(centers.map((ct) => [ct.id, ct.facilityName]));
  const pairs: CrossCenterDuplicatePair[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < allChildren.length; i++) {
    const a = allChildren[i];
    const aPsn = normalizePsn(a.childPsn);
    const af = a.firstName.trim().toLowerCase().replace(/\s+/g, ' ');
    const al = a.lastName.trim().toLowerCase().replace(/\s+/g, ' ');

    for (let j = i + 1; j < allChildren.length; j++) {
      const b = allChildren[j];
      if (scopeCenterId && a.centerId !== scopeCenterId && b.centerId !== scopeCenterId) {
        continue;
      }
      const key = a.id < b.id ? `${a.id}__${b.id}` : `${b.id}__${a.id}`;
      if (seenKeys.has(key)) continue;

      let matchReason: DuplicateMatchReason | null = null;
      const bPsn = normalizePsn(b.childPsn);
      if (aPsn.length >= 6 && bPsn.length >= 6 && aPsn === bPsn) {
        matchReason = 'SAME_PSN';
      } else if (a.dob && a.dob === b.dob && af && al) {
        const bf = b.firstName.trim().toLowerCase().replace(/\s+/g, ' ');
        const bl = b.lastName.trim().toLowerCase().replace(/\s+/g, ' ');
        if (af === bf && al === bl) {
          matchReason = 'SAME_NAME_DOB';
        } else if (
          af.length >= 2 &&
          al.length >= 2 &&
          bf.length >= 2 &&
          bl.length >= 2 &&
          levenshteinDistance(`${af} ${al}`, `${bf} ${bl}`) <= 2
        ) {
          matchReason = 'SIMILAR_NAME_DOB';
        }
      }

      if (matchReason) {
        seenKeys.add(key);
        pairs.push({
          id: key,
          childA: a,
          centerAName: centerMap.get(a.centerId) || 'Unknown Center',
          childB: b,
          centerBName: centerMap.get(b.centerId) || 'Unknown Center',
          matchReason,
        });
      }
    }
  }
  return pairs;
}

/**
 * Local salted PIN hashing using Web Crypto PBKDF2-SHA256 (100% offline).
 */
export async function hashLocalPin(pin: string, existingSaltHex?: string): Promise<{ hash: string; salt: string }> {
  const enc = new TextEncoder();
  let saltBytes: Uint8Array;
  if (existingSaltHex) {
    saltBytes = new Uint8Array(existingSaltHex.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)));
  } else {
    saltBytes = crypto.getRandomValues(new Uint8Array(16));
  }
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBytes.buffer as ArrayBuffer,
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const hashHex = Array.from(new Uint8Array(derived))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return { hash: hashHex, salt: saltHex };
  }

  // Deterministic fallback for non-secure http contexts
  let h = 2166136261;
  const combo = `${saltHex}:${pin}:bnis-xii`;
  for (let i = 0; i < combo.length; i++) {
    h ^= combo.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return { hash: (h >>> 0).toString(16).padStart(8, '0'), salt: saltHex };
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyLocalPin(pin: string, storedHash: string, storedSalt: string): Promise<boolean> {
  const { hash } = await hashLocalPin(pin, storedSalt);
  return timingSafeEqualString(hash, storedHash);
}
