import { AppSettings, AttendanceRecord, BackupPayload, BeneficiaryType, Center, ChildRecord, FacilityCategory, HelpLanguage, PaperSize, ReferralStatus, Sex, WeighingEntry } from '../types/bnis';

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_LOGO_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_BACKUP_FILE_BYTES = 15 * 1024 * 1024; // 15 MB
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel cells starting with =, +, -, @, \t, \r)
 * while leaving genuine numeric values untouched.
 */
export function sanitizeSpreadsheetCell(value: unknown): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  const str = String(value);
  if (!str) return '';
  // Allow signed numeric values like "-1.45" or "+0.30" when strictly numeric,
  // while neutralizing any formula-like prefix (=, +, -, @, tab, CR)
  if (/^[+-]\d+(\.\d+)?$/.test(str.trim())) {
    return str;
  }
  if (/^[\t\r=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Verifies magic bytes for PNG, JPEG, or WebP so spoofed extensions or SVG/HTML payloads are blocked.
 */
function hasValidRasterMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  // JPEG: FF D8 FF
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  // WebP: RIFF....WEBP
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  return isPng || isJpeg || isWebp;
}

/**
 * Validates, decodes, downscales, and re-encodes an uploaded logo file into a clean PNG Data URL.
 * Blocks SVG/script payloads, oversized files, and strips any embedded metadata/polyglots.
 */
export async function sanitizeUploadedLogoImage(
  file: File,
  maxDimension = 640
): Promise<{ dataUrl: string } | { error: string }> {
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    return { error: 'Only PNG, JPG, or WebP images are allowed (SVG/HTML files are blocked for security).' };
  }
  if (file.size <= 0 || file.size > MAX_LOGO_FILE_BYTES) {
    return { error: 'Logo image must be under 2 MB.' };
  }

  try {
    const buffer = await file.arrayBuffer();
    const headerBytes = new Uint8Array(buffer.slice(0, 16));
    if (!hasValidRasterMagicBytes(headerBytes)) {
      return { error: 'Invalid image file signature. Please choose a valid PNG, JPG, or WebP image.' };
    }

    const objectUrl = URL.createObjectURL(new Blob([buffer], { type: file.type }));
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl;
      });

      if (!img.naturalWidth || !img.naturalHeight) {
        return { error: 'Could not read image dimensions.' };
      }

      const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
      const outW = Math.max(1, Math.round(img.naturalWidth * scale));
      const outH = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { error: 'Image processing canvas is unavailable.' };
      }
      // Flatten transparent pixels onto crisp pure white so logos never produce broken SMasks in PDF viewers
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, outW, outH);

      const cleanPng = canvas.toDataURL('image/png');
      return { dataUrl: cleanPng };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return { error: 'Could not process the selected image file.' };
  }
}

/**
 * Validates that a data URL is strictly a safe raster image (PNG, JPEG, WebP) and within reasonable size.
 */
export function isSafeRasterDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > 3 * 1024 * 1024) return false;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(value);
}

/**
 * Validates an HTTPS update feed URL and blocks loopback, localhost, and private IP ranges (anti-SSRF).
 */
export function validateSafeHttpsUpdateUrl(rawUrl: string): { valid: boolean; normalized?: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: true, normalized: '' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, error: 'Update URL must use secure HTTPS (https://...).' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return { valid: false, error: 'Local or private network addresses are not permitted for update URLs.' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, error: 'Please enter a valid HTTPS URL.' };
  }
}

/**
 * Recursively strips __proto__, constructor, and prototype keys to prevent prototype pollution.
 */
function stripDangerousKeys<T>(input: T, depth = 0): T {
  if (depth > 10 || input === null || typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item, depth + 1)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    clean[k] = stripDangerousKeys(v, depth + 1);
  }
  return clean as T;
}

function asCleanStr(v: unknown, maxLen = 200, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  return v.slice(0, maxLen);
}

function asCleanBool(v: unknown, fallback = false): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function asCleanWeighing(v: unknown): WeighingEntry {
  const obj = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const h = typeof obj.heightCm === 'number' && Number.isFinite(obj.heightCm) && obj.heightCm > 0 && obj.heightCm < 250 ? obj.heightCm : null;
  const w = typeof obj.weightKg === 'number' && Number.isFinite(obj.weightKg) && obj.weightKg > 0 && obj.weightKg < 150 ? obj.weightKg : null;
  return {
    date: asCleanStr(obj.date, 20),
    heightCm: h,
    weightKg: w,
  };
}

function sanitizeCenter(raw: unknown): Center | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asCleanStr(r.id, 80).trim();
  const facilityName = asCleanStr(r.facilityName, 160).trim();
  if (!id || !facilityName) return null;
  const cat: FacilityCategory = r.category === 'SNP' ? 'SNP' : 'CDC';
  const now = new Date().toISOString();
  return {
    id,
    cycleYear: asCleanStr(r.cycleYear, 30, 'CY 2026') || 'CY 2026',
    cityMunicipality: asCleanStr(r.cityMunicipality, 100),
    province: asCleanStr(r.province, 100),
    facilityName,
    locationBarangay: asCleanStr(r.locationBarangay, 160),
    cdwName: asCleanStr(r.cdwName, 120),
    category: cat,
    ppanPriority: asCleanBool(r.ppanPriority),
    communityGarden: asCleanBool(r.communityGarden),
    washFacility: asCleanBool(r.washFacility),
    preparedByName: asCleanStr(r.preparedByName, 120),
    preparedByTitle: asCleanStr(r.preparedByTitle, 120) || undefined,
    preparedByDate: asCleanStr(r.preparedByDate, 20),
    notedByName: asCleanStr(r.notedByName, 120),
    notedByTitle: asCleanStr(r.notedByTitle, 120) || undefined,
    notedByDate: asCleanStr(r.notedByDate, 20),
    approvedByName: asCleanStr(r.approvedByName, 120),
    approvedByTitle: asCleanStr(r.approvedByTitle, 120) || undefined,
    approvedByDate: asCleanStr(r.approvedByDate, 20),
    feedingTargetDays:
      typeof r.feedingTargetDays === 'number' &&
      Number.isFinite(r.feedingTargetDays) &&
      r.feedingTargetDays >= 1 &&
      r.feedingTargetDays <= 365
        ? Math.round(r.feedingTargetDays)
        : undefined,
    feedingStartDate: asCleanStr(r.feedingStartDate, 20) || undefined,
    feedingEndDate: asCleanStr(r.feedingEndDate, 20) || undefined,
    feedingIncludeSaturday:
      typeof r.feedingIncludeSaturday === 'boolean' ? r.feedingIncludeSaturday : undefined,
    feedingIncludeSunday:
      typeof r.feedingIncludeSunday === 'boolean' ? r.feedingIncludeSunday : undefined,
    createdAt: asCleanStr(r.createdAt, 40, now) || now,
    updatedAt: asCleanStr(r.updatedAt, 40, now) || now,
  };
}

function sanitizeChild(raw: unknown): ChildRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asCleanStr(r.id, 80).trim();
  const centerId = asCleanStr(r.centerId, 80).trim();
  if (!id || !centerId) return null;

  const validTypes: BeneficiaryType[] = ['ORIGINAL', 'ADDITIONAL', 'REPLACEMENT', 'TRANSFEREE', 'DROP_OUT'];
  const beneficiaryType: BeneficiaryType = validTypes.includes(r.beneficiaryType as BeneficiaryType)
    ? (r.beneficiaryType as BeneficiaryType)
    : 'ORIGINAL';
  const validReferralStatuses: ReferralStatus[] = ['NONE', 'PENDING', 'UNDER_CARE', 'RECOVERED'];
  const referralStatus: ReferralStatus | undefined = validReferralStatuses.includes(
    r.referralStatus as ReferralStatus
  )
    ? (r.referralStatus as ReferralStatus)
    : undefined;
  const sex: Sex = r.sex === 'F' ? 'F' : 'M';
  const parentSex: Sex = r.parentSex === 'M' ? 'M' : 'F';
  const pesModules = Array.isArray(r.pesModules)
    ? Array.from(
        new Set(
          r.pesModules
            .map((m) => Number(m))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= 13)
        )
      ).sort((a, b) => a - b)
    : [];

  const now = new Date().toISOString();
  return {
    id,
    centerId,
    childCode: asCleanStr(r.childCode, 30, 'CDC26-000000') || 'CDC26-000000',
    beneficiaryType,
    bnisEncoded: asCleanBool(r.bnisEncoded),
    firstName: asCleanStr(r.firstName, 100),
    middleName: asCleanStr(r.middleName, 100),
    noMiddleName: asCleanBool(r.noMiddleName),
    lastName: asCleanStr(r.lastName, 100),
    extensionName: asCleanStr(r.extensionName, 20),
    sex,
    dob: asCleanStr(r.dob, 20),
    childPsn: asCleanStr(r.childPsn, 40),
    disabilityType: asCleanStr(r.disabilityType, 80, 'None') || 'None',
    childOfSoloParent: asCleanBool(r.childOfSoloParent),
    monitoredEo70: asCleanBool(r.monitoredEo70),
    mealType: asCleanStr(r.mealType, 80, 'Hotmeal and Milk') || 'Hotmeal and Milk',
    dewormed: asCleanBool(r.dewormed),
    vitaminA: asCleanBool(r.vitaminA),
    foodAllergy: asCleanStr(r.foodAllergy, 120, 'None') || 'None',
    otherMedicalConditions: asCleanStr(r.otherMedicalConditions, 160, 'None') || 'None',
    referredSocialServices: asCleanBool(r.referredSocialServices),
    parentFirstName: asCleanStr(r.parentFirstName, 100),
    parentMiddleName: asCleanStr(r.parentMiddleName, 100),
    parentNoMiddleName: asCleanBool(r.parentNoMiddleName),
    parentLastName: asCleanStr(r.parentLastName, 100),
    parentExtensionName: asCleanStr(r.parentExtensionName, 20),
    parentSex,
    parentPsn: asCleanStr(r.parentPsn, 40),
    sourceOfIncome: asCleanStr(r.sourceOfIncome, 120),
    ipAffiliation: asCleanStr(r.ipAffiliation, 80, 'None') || 'None',
    pantawidHouseholdNo: asCleanStr(r.pantawidHouseholdNo, 50),
    parentWithDisability: asCleanBool(r.parentWithDisability),
    attendedPes: asCleanBool(r.attendedPes),
    pesModules,
    baseline: asCleanWeighing(r.baseline),
    midline90: asCleanWeighing(r.midline90),
    endline180: asCleanWeighing(r.endline180),
    referralStatus,
    referralDate: asCleanStr(r.referralDate, 20) || undefined,
    referralFacility: asCleanStr(r.referralFacility, 140) || undefined,
    referralNotes: asCleanStr(r.referralNotes, 400) || undefined,
    previousFeedingDays:
      typeof r.previousFeedingDays === 'number' &&
      Number.isFinite(r.previousFeedingDays) &&
      r.previousFeedingDays >= 0 &&
      r.previousFeedingDays <= 365
        ? Math.round(r.previousFeedingDays)
        : undefined,
    previousCenterName: asCleanStr(r.previousCenterName, 160) || undefined,
    createdAt: asCleanStr(r.createdAt, 40, now) || now,
    updatedAt: asCleanStr(r.updatedAt, 40, now) || now,
  };
}

function sanitizeAttendance(raw: unknown): AttendanceRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asCleanStr(r.id, 120).trim();
  const centerId = asCleanStr(r.centerId, 80).trim();
  const date = asCleanStr(r.date, 20).trim();
  if (!id || !centerId || !date) return null;
  const presentChildIds = Array.isArray(r.presentChildIds)
    ? Array.from(
        new Set(
          r.presentChildIds
            .filter((cid): cid is string => typeof cid === 'string' && cid.trim().length > 0)
            .map((cid) => cid.slice(0, 80))
        )
      )
    : [];
  const now = new Date().toISOString();
  return {
    id,
    centerId,
    date,
    mealType: asCleanStr(r.mealType, 80, 'Hotmeal and Milk') || 'Hotmeal and Milk',
    presentChildIds,
    notes: asCleanStr(r.notes, 300),
    updatedAt: asCleanStr(r.updatedAt, 40, now) || now,
  };
}

/**
 * Validates and sanitizes an imported JSON backup file, blocking oversized files,
 * prototype pollution, malformed records, and unsafe logo data URLs.
 */
export function parseAndSanitizeBackupFile(
  rawText: string,
  fileSizeBytes?: number
): { payload: BackupPayload } | { error: string } {
  if (typeof fileSizeBytes === 'number' && fileSizeBytes > MAX_BACKUP_FILE_BYTES) {
    return { error: 'Backup file exceeds the 15 MB safety limit.' };
  }
  if (rawText.length > MAX_BACKUP_FILE_BYTES) {
    return { error: 'Backup content exceeds the 15 MB safety limit.' };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch {
    return { error: 'Could not read JSON file. Please choose a valid BNIS Intake backup.' };
  }

  const parsed = stripDangerousKeys(parsedRaw) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.centers) || !Array.isArray(parsed.children)) {
    return { error: 'Invalid BNIS backup file: missing centers or children arrays.' };
  }

  const centers = parsed.centers.map(sanitizeCenter).filter((c): c is Center => c !== null);
  const children = parsed.children.map(sanitizeChild).filter((c): c is ChildRecord => c !== null);
  const attendance = Array.isArray(parsed.attendance)
    ? parsed.attendance.map(sanitizeAttendance).filter((a): a is AttendanceRecord => a !== null)
    : [];

  let safeSettings: Partial<AppSettings> | undefined;
  if (parsed.settings && typeof parsed.settings === 'object') {
    const s = parsed.settings as Record<string, unknown>;
    safeSettings = {};
    if (s.defaultPaperSize === 'legal' || s.defaultPaperSize === 'folio' || s.defaultPaperSize === 'a4') {
      safeSettings.defaultPaperSize = s.defaultPaperSize as PaperSize;
    }
    if (s.helpLanguage === 'en' || s.helpLanguage === 'tl') {
      safeSettings.helpLanguage = s.helpLanguage as HelpLanguage;
    }
    if (s.customLogoDataUrl === null || isSafeRasterDataUrl(s.customLogoDataUrl)) {
      safeSettings.customLogoDataUrl = s.customLogoDataUrl as string | null;
    }
    if (s.lguLogoDataUrl === null || isSafeRasterDataUrl(s.lguLogoDataUrl)) {
      safeSettings.lguLogoDataUrl = s.lguLogoDataUrl as string | null;
    }
    if (s.bagongPilipinasLogoDataUrl === null || isSafeRasterDataUrl(s.bagongPilipinasLogoDataUrl)) {
      safeSettings.bagongPilipinasLogoDataUrl = s.bagongPilipinasLogoDataUrl as string | null;
    }
  }

  return {
    payload: {
      app: 'BNIS Intake DSWD XII',
      schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1,
      exportedAt: asCleanStr(parsed.exportedAt, 40, new Date().toISOString()),
      centers,
      children,
      attendance,
      settings: safeSettings,
    },
  };
}
