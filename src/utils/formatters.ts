import {
  AuditIssue,
  BeneficiaryType,
  Center,
  ChildRecord,
  CrossCenterDuplicatePair,
  DuplicateMatch,
  DuplicateMatchReason,
  MatchConfidence,
  ReferralStatus,
  SiblingMatch,
  SiblingMatchReason,
  SiblingRelationPair,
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
    case 'SWAPPED_NAME_DOB':
      return 'Swapped First/Last Name & Same DOB';
    case 'SIMILAR_NAME_DOB':
      return 'Similar / Phonetic Name & Same DOB';
    case 'SAME_NAME_CLOSE_DOB':
      return 'Same Name & Possible DOB Typo';
  }
}

export function siblingReasonLabel(reason: SiblingMatchReason): string {
  switch (reason) {
    case 'POSSIBLE_TWINS':
      return 'Possible Twins';
    case 'SAME_4PS_HOUSEHOLD':
      return 'Same 4Ps Household';
    case 'SAME_PARENT_NAME':
      return 'Same Parent / Guardian';
    case 'SAME_SURNAME_AND_MIDDLE':
      return 'Same Middle & Last Name';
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

function normalizeNamePart(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,'-]/g, ' ')
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeNamePhonetic(raw?: string | null): string {
  const norm = normalizeNamePart(raw);
  if (!norm) return '';
  return norm
    .replace(/ph/g, 'p')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/qu/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/f/g, 'p')
    .replace(/y/g, 'i')
    .replace(/([a-z])\1+/g, '$1');
}

function normalizeHouseholdId(raw?: string | null): string {
  return (raw || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

function detectCloseDobTypo(dobA: string, dobB: string): string | null {
  if (!dobA || !dobB || dobA === dobB) return null;
  const partsA = dobA.split('-');
  const partsB = dobB.split('-');
  if (partsA.length !== 3 || partsB.length !== 3) return null;
  const [yA, mA, dA] = partsA.map((n) => parseInt(n, 10));
  const [yB, mB, dB] = partsB.map((n) => parseInt(n, 10));
  if ([yA, mA, dA, yB, mB, dB].some((n) => Number.isNaN(n))) return null;

  if (yA === yB && mA === dB && dA === mB) {
    return `Month/day may be swapped (${formatDateInWords(dobA)} vs ${formatDateInWords(dobB)})`;
  }
  if (yA === yB && mA === mB && Math.abs(dA - dB) <= 2) {
    return `Day differs slightly (${formatDateInWords(dobA)} vs ${formatDateInWords(dobB)})`;
  }
  if (mA === mB && dA === dB && Math.abs(yA - yB) === 1) {
    return `Birth year off by 1 (${formatDateInWords(dobA)} vs ${formatDateInWords(dobB)})`;
  }
  if (yA === yB && dA === dB && Math.abs(mA - mB) === 1) {
    return `Birth month off by 1 (${formatDateInWords(dobA)} vs ${formatDateInWords(dobB)})`;
  }
  if (levenshteinDistance(dobA, dobB) === 1) {
    return `1-digit DOB difference (${formatDateInWords(dobA)} vs ${formatDateInWords(dobB)})`;
  }
  return null;
}

export interface MatchCandidateProfile {
  firstName: string;
  middleName?: string;
  noMiddleName?: boolean;
  lastName: string;
  dob: string;
  childPsn?: string;
  parentFirstName?: string;
  parentLastName?: string;
  pantawidHouseholdNo?: string;
}

function evaluateDuplicatePair(
  a: MatchCandidateProfile,
  b: MatchCandidateProfile
): { matchReason: DuplicateMatchReason; confidence: MatchConfidence; detail: string } | null {
  const aPsn = normalizePsn(a.childPsn);
  const bPsn = normalizePsn(b.childPsn);
  if (aPsn.length >= 6 && bPsn.length >= 6 && aPsn === bPsn) {
    return {
      matchReason: 'SAME_PSN',
      confidence: 'HIGH',
      detail: `Identical PhilSys PSN (${a.childPsn || b.childPsn})`,
    };
  }

  const af = normalizeNamePart(a.firstName);
  const al = normalizeNamePart(a.lastName);
  const bf = normalizeNamePart(b.firstName);
  const bl = normalizeNamePart(b.lastName);
  const am = a.noMiddleName ? '' : normalizeNamePart(a.middleName);
  const bm = b.noMiddleName ? '' : normalizeNamePart(b.middleName);
  const aDob = (a.dob || '').trim();
  const bDob = (b.dob || '').trim();

  if (!af || !al || !bf || !bl) return null;

  if (aDob && bDob && aDob === bDob) {
    // 1. Exact First + Last + DOB
    if (af === bf && al === bl) {
      return {
        matchReason: 'SAME_NAME_DOB',
        confidence: 'HIGH',
        detail: `Exact name & DOB (${formatDateInWords(aDob)})`,
      };
    }

    // 2. Swapped First & Last Name with same DOB
    if (af.length >= 2 && al.length >= 2 && af === bl && al === bf) {
      return {
        matchReason: 'SWAPPED_NAME_DOB',
        confidence: 'HIGH',
        detail: `First and Last name appear reversed with same DOB (${formatDateInWords(aDob)})`,
      };
    }

    // 3. Phonetic equivalent or close spelling typo on same DOB (guarded against short-name twins like Ian vs Dan)
    const afPh = normalizeNamePhonetic(a.firstName);
    const alPh = normalizeNamePhonetic(a.lastName);
    const bfPh = normalizeNamePhonetic(b.firstName);
    const blPh = normalizeNamePhonetic(b.lastName);

    if (afPh.length >= 3 && alPh.length >= 2 && afPh === bfPh && alPh === blPh) {
      return {
        matchReason: 'SIMILAR_NAME_DOB',
        confidence: 'HIGH',
        detail: `Phonetic spelling variant with same DOB (${formatDateInWords(aDob)})`,
      };
    }

    const lastDist = levenshteinDistance(al, bl);
    const firstDist = levenshteinDistance(af, bf);
    const minFirstLen = Math.min(af.length, bf.length);
    const firstTokenMatches = af.split(' ')[0] === bf.split(' ')[0] && af.split(' ')[0].length >= 3;

    if (
      al.length >= 2 &&
      bl.length >= 2 &&
      lastDist <= 1 &&
      (firstTokenMatches ||
        (minFirstLen >= 4 && firstDist <= 2 && firstDist + lastDist <= 2))
    ) {
      return {
        matchReason: 'SIMILAR_NAME_DOB',
        confidence: firstDist + lastDist <= 1 ? 'HIGH' : 'MEDIUM',
        detail: `Close spelling match with same DOB (${formatDateInWords(aDob)})`,
      };
    }
  }

  // 4. Exact same First + Last name with a likely DOB typo (swapped day/month or 1-digit difference)
  if (af === bf && al === bl && af.length >= 2 && al.length >= 2 && aDob && bDob && aDob !== bDob) {
    const closeDobReason = detectCloseDobTypo(aDob, bDob);
    if (closeDobReason) {
      const bothHaveMiddle = am.length >= 2 && bm.length >= 2;
      const middleMatches = bothHaveMiddle && am === bm;
      const middleConflicts = bothHaveMiddle && levenshteinDistance(am, bm) > 2;
      const aParent = `${normalizeNamePart(a.parentFirstName)} ${normalizeNamePart(a.parentLastName)}`.trim();
      const bParent = `${normalizeNamePart(b.parentFirstName)} ${normalizeNamePart(b.parentLastName)}`.trim();
      const parentMatches = Boolean(aParent && bParent && aParent === bParent);

      if (!middleConflicts || parentMatches) {
        return {
          matchReason: 'SAME_NAME_CLOSE_DOB',
          confidence: middleMatches || parentMatches ? 'HIGH' : 'MEDIUM',
          detail: closeDobReason,
        };
      }
    }
  }

  return null;
}

function evaluateSiblingPair(
  a: MatchCandidateProfile,
  b: MatchCandidateProfile
): { matchReason: SiblingMatchReason; confidence: MatchConfidence; detail: string } | null {
  // Never double-classify an exact/probable duplicate as a sibling
  if (evaluateDuplicatePair(a, b) !== null) return null;

  const af = normalizeNamePart(a.firstName);
  const al = normalizeNamePart(a.lastName);
  const am = a.noMiddleName ? '' : normalizeNamePart(a.middleName);
  const bf = normalizeNamePart(b.firstName);
  const bl = normalizeNamePart(b.lastName);
  const bm = b.noMiddleName ? '' : normalizeNamePart(b.middleName);
  const aDob = (a.dob || '').trim();
  const bDob = (b.dob || '').trim();

  const aHh = normalizeHouseholdId(a.pantawidHouseholdNo);
  const bHh = normalizeHouseholdId(b.pantawidHouseholdNo);
  const sameHousehold = aHh.length >= 6 && bHh.length >= 6 && aHh === bHh;

  const apf = normalizeNamePart(a.parentFirstName);
  const apl = normalizeNamePart(a.parentLastName);
  const bpf = normalizeNamePart(b.parentFirstName);
  const bpl = normalizeNamePart(b.parentLastName);
  const hasBothParents = apf.length >= 2 && apl.length >= 2 && bpf.length >= 2 && bpl.length >= 2;
  const sameParent =
    hasBothParents &&
    ((apf === bpf && apl === bpl) ||
      (normalizeNamePhonetic(apf) === normalizeNamePhonetic(bpf) &&
        normalizeNamePhonetic(apl) === normalizeNamePhonetic(bpl)) ||
      (apl === bpl && levenshteinDistance(apf, bpf) <= 1 && Math.min(apf.length, bpf.length) >= 4));

  const sameLastName = al.length >= 2 && bl.length >= 2 && (al === bl || normalizeNamePhonetic(al) === normalizeNamePhonetic(bl));
  const sameMiddleName = am.length >= 2 && bm.length >= 2 && (am === bm || normalizeNamePhonetic(am) === normalizeNamePhonetic(bm));
  const differentFirstName = Boolean(af && bf && af !== bf);

  // 1. Possible Twins: Same DOB, different First Name, shared family link (Last name, 4Ps HH, or Parent)
  if (aDob && bDob && aDob === bDob && differentFirstName && (sameLastName || sameHousehold || sameParent)) {
    const link = sameHousehold
      ? 'same 4Ps household'
      : sameParent
      ? 'same parent/guardian'
      : 'same surname';
    return {
      matchReason: 'POSSIBLE_TWINS',
      confidence: 'HIGH',
      detail: `Same DOB (${formatDateInWords(aDob)}) & ${link}, different first name`,
    };
  }

  // 2. Shared 4Ps / Pantawid Household ID
  if (sameHousehold) {
    return {
      matchReason: 'SAME_4PS_HOUSEHOLD',
      confidence: 'HIGH',
      detail: `Shared 4Ps Household ID (${a.pantawidHouseholdNo || b.pantawidHouseholdNo})`,
    };
  }

  // 3. Same Parent / Guardian Full Name
  if (sameParent) {
    const parentLabel = `${(b.parentFirstName || a.parentFirstName || '').trim()} ${(b.parentLastName || a.parentLastName || '').trim()}`.trim();
    return {
      matchReason: 'SAME_PARENT_NAME',
      confidence: 'HIGH',
      detail: `Same parent/guardian (${parentLabel})`,
    };
  }

  // 4. Same Mother's Maiden / Middle Name + Same Last Name (classic Filipino sibling signature)
  if (sameLastName && sameMiddleName && differentFirstName) {
    return {
      matchReason: 'SAME_SURNAME_AND_MIDDLE',
      confidence: 'MEDIUM',
      detail: `Same middle name (${(b.middleName || a.middleName || '').trim()}) & surname (${(b.lastName || a.lastName || '').trim()})`,
    };
  }

  return null;
}

export function findDuplicateChildren(
  firstName: string,
  lastName: string,
  dob: string,
  allChildren: ChildRecord[],
  centers: Center[],
  excludeChildId?: string,
  childPsn?: string,
  extra?: {
    middleName?: string;
    noMiddleName?: boolean;
    parentFirstName?: string;
    parentLastName?: string;
    pantawidHouseholdNo?: string;
  }
): DuplicateMatch[] {
  const candidate: MatchCandidateProfile = {
    firstName,
    lastName,
    dob,
    childPsn,
    middleName: extra?.middleName,
    noMiddleName: extra?.noMiddleName,
    parentFirstName: extra?.parentFirstName,
    parentLastName: extra?.parentLastName,
    pantawidHouseholdNo: extra?.pantawidHouseholdNo,
  };

  const hasPsn = normalizePsn(childPsn).length >= 6;
  const hasName = Boolean(normalizeNamePart(firstName) && normalizeNamePart(lastName));
  if (!hasPsn && !hasName) return [];

  const centerMap = new Map(centers.map((ct) => [ct.id, ct.facilityName]));
  const matches: DuplicateMatch[] = [];

  for (const child of allChildren) {
    if (excludeChildId && child.id === excludeChildId) continue;
    const hit = evaluateDuplicatePair(candidate, child);
    if (hit) {
      matches.push({
        existingChild: child,
        centerName: centerMap.get(child.centerId) || 'Unknown Center',
        matchReason: hit.matchReason,
        confidence: hit.confidence,
        detail: hit.detail,
      });
    }
  }

  return matches.sort((x, y) => (x.confidence === y.confidence ? 0 : x.confidence === 'HIGH' ? -1 : 1));
}

export function findPossibleSiblings(
  candidate: MatchCandidateProfile,
  allChildren: ChildRecord[],
  centers: Center[],
  excludeChildId?: string
): SiblingMatch[] {
  const hasEnough =
    normalizeHouseholdId(candidate.pantawidHouseholdNo).length >= 6 ||
    (normalizeNamePart(candidate.parentFirstName).length >= 2 &&
      normalizeNamePart(candidate.parentLastName).length >= 2) ||
    normalizeNamePart(candidate.lastName).length >= 2;
  if (!hasEnough) return [];

  const centerMap = new Map(centers.map((ct) => [ct.id, ct.facilityName]));
  const matches: SiblingMatch[] = [];

  for (const child of allChildren) {
    if (excludeChildId && child.id === excludeChildId) continue;
    const hit = evaluateSiblingPair(candidate, child);
    if (hit) {
      matches.push({
        existingChild: child,
        centerName: centerMap.get(child.centerId) || 'Unknown Center',
        matchReason: hit.matchReason,
        confidence: hit.confidence,
        detail: hit.detail,
      });
    }
  }

  return matches.sort((x, y) => (x.confidence === y.confidence ? 0 : x.confidence === 'HIGH' ? -1 : 1));
}

/**
 * Scans a list of children across centers to find all duplicate pairs
 * (Same PSN, Same Name+DOB, Swapped First/Last+DOB, Phonetic/Similar Name+DOB, or Same Name+Close DOB typo).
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
    for (let j = i + 1; j < allChildren.length; j++) {
      const b = allChildren[j];
      if (scopeCenterId && a.centerId !== scopeCenterId && b.centerId !== scopeCenterId) {
        continue;
      }
      const key = a.id < b.id ? `${a.id}__${b.id}` : `${b.id}__${a.id}`;
      if (seenKeys.has(key)) continue;

      const hit = evaluateDuplicatePair(a, b);
      if (hit) {
        seenKeys.add(key);
        pairs.push({
          id: key,
          childA: a,
          centerAName: centerMap.get(a.centerId) || 'Unknown Center',
          childB: b,
          centerBName: centerMap.get(b.centerId) || 'Unknown Center',
          matchReason: hit.matchReason,
          confidence: hit.confidence,
          detail: hit.detail,
        });
      }
    }
  }

  return pairs.sort((x, y) => (x.confidence === y.confidence ? 0 : x.confidence === 'HIGH' ? -1 : 1));
}

/**
 * Scans a list of children across centers to detect probable sibling & twin relationships
 * (Possible Twins, Same 4Ps Household, Same Parent/Guardian, or Same Middle + Last Name).
 */
export function auditAllPossibleSiblings(
  allChildren: ChildRecord[],
  centers: Center[],
  scopeCenterId?: string
): SiblingRelationPair[] {
  const centerMap = new Map(centers.map((ct) => [ct.id, ct.facilityName]));
  const pairs: SiblingRelationPair[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < allChildren.length; i++) {
    const a = allChildren[i];
    for (let j = i + 1; j < allChildren.length; j++) {
      const b = allChildren[j];
      if (scopeCenterId && a.centerId !== scopeCenterId && b.centerId !== scopeCenterId) {
        continue;
      }
      const key = a.id < b.id ? `${a.id}__${b.id}` : `${b.id}__${a.id}`;
      if (seenKeys.has(key)) continue;

      const hit = evaluateSiblingPair(a, b);
      if (hit) {
        seenKeys.add(key);
        pairs.push({
          id: key,
          childA: a,
          centerAName: centerMap.get(a.centerId) || 'Unknown Center',
          childB: b,
          centerBName: centerMap.get(b.centerId) || 'Unknown Center',
          matchReason: hit.matchReason,
          confidence: hit.confidence,
          detail: hit.detail,
        });
      }
    }
  }

  return pairs.sort((x, y) => (x.confidence === y.confidence ? 0 : x.confidence === 'HIGH' ? -1 : 1));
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
