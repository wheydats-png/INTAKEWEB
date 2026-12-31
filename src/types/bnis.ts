export type Sex = 'M' | 'F';

export type FacilityCategory = 'CDC' | 'SNP';

export type BeneficiaryType = 'ORIGINAL' | 'ADDITIONAL' | 'REPLACEMENT' | 'TRANSFEREE' | 'DROP_OUT';

export type PaperSize = 'legal' | 'folio' | 'a4';

export type ThemeMode = 'light' | 'dark';

export type ReferralStatus = 'NONE' | 'PENDING' | 'UNDER_CARE' | 'RECOVERED';

export type HelpLanguage = 'en' | 'tl';

export interface WeighingEntry {
  date: string; // ISO YYYY-MM-DD or ''
  heightCm: number | null;
  weightKg: number | null;
}

export interface Center {
  id: string;
  cycleYear: string; // default 'CY 2026'
  cityMunicipality: string;
  province: string;
  facilityName: string;
  locationBarangay: string;
  cdwName: string;
  category: FacilityCategory;
  ppanPriority: boolean;
  communityGarden: boolean;
  washFacility: boolean;
  preparedByName: string;
  preparedByTitle?: string;
  preparedByDate: string; // ISO YYYY-MM-DD
  notedByName: string;
  notedByTitle?: string;
  notedByDate: string;
  approvedByName: string;
  approvedByTitle?: string;
  approvedByDate: string;

  // Per-facility feeding schedule & auto-counting configuration
  feedingTargetDays?: number; // default 120
  feedingStartDate?: string; // ISO YYYY-MM-DD
  feedingEndDate?: string; // ISO YYYY-MM-DD (auto-computed from start + target + Sat/Sun)
  feedingIncludeSaturday?: boolean; // default false
  feedingIncludeSunday?: boolean; // default false

  createdAt: string;
  updatedAt: string;
}

export interface ChildRecord {
  id: string;
  centerId: string;
  childCode: string; // CDC26-XXXXXX
  beneficiaryType: BeneficiaryType;
  bnisEncoded: boolean;

  // Step 1: Child Profile
  firstName: string;
  middleName: string;
  noMiddleName: boolean;
  lastName: string;
  extensionName: string;
  sex: Sex;
  dob: string; // ISO YYYY-MM-DD
  childPsn: string;
  disabilityType: string;
  childOfSoloParent: boolean;
  monitoredEo70: boolean;

  // Step 2: Health, Nutrition & Meal Services
  mealType: string; // default 'Hotmeal and Milk'
  dewormed: boolean;
  vitaminA: boolean;
  foodAllergy: string;
  otherMedicalConditions: string;
  referredSocialServices: boolean;

  // Step 3: Parent / Guardian & PES
  parentFirstName: string;
  parentMiddleName: string;
  parentNoMiddleName: boolean;
  parentLastName: string;
  parentExtensionName: string;
  parentSex: Sex;
  parentPsn: string;
  sourceOfIncome: string;
  ipAffiliation: string;
  pantawidHouseholdNo: string;
  parentWithDisability: boolean;
  attendedPes: boolean;
  pesModules: number[]; // 1..13

  // Step 4: Nutritional Status (3 Stages Only: Baseline, Midline 90d, Endline 180d)
  baseline: WeighingEntry;
  midline90: WeighingEntry;
  endline180: WeighingEntry;

  // v1.2.0: RHU / BHS Referral Follow-up (strictly additive)
  referralStatus?: ReferralStatus;
  referralDate?: string; // ISO YYYY-MM-DD
  referralFacility?: string;
  referralNotes?: string;

  // v1.3.1: Transferee previous-center feeding carry-over (strictly additive)
  previousFeedingDays?: number;
  previousCenterName?: string;

  // v1.4.2: RA 10173 Parent / Guardian Data Privacy Consent (strictly additive)
  dataPrivacyConsent?: boolean;
  dataPrivacyConsentDate?: string;

  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  id: string; // `${centerId}__${date}`
  centerId: string;
  date: string; // ISO YYYY-MM-DD
  mealType: string; // e.g., 'Hotmeal and Milk' | 'Hotmeal Only' | 'Milk Only'
  presentChildIds: string[];
  notes: string;
  updatedAt: string;
}

export interface AppSettings {
  id: 'singleton';
  theme: ThemeMode;
  defaultPaperSize: PaperSize;
  customLogoDataUrl: string | null;
  lguLogoDataUrl: string | null;
  bagongPilipinasLogoDataUrl: string | null;
  updateFeedUrl: string;
  lastUpdateCheckAt: string | null;
  pinEnabled: boolean;
  pinHash: string | null;
  pinSalt: string | null;
  lastBackupAt: string | null;
  backupReminderDismissedAt?: string | null;
  usbBackupDirPath?: string | null;
  lastUsbBackupAt?: string | null;
  autoDailySnapshotEnabled?: boolean;
  lastAutoSnapshotDate?: string | null;
  helpLanguage?: HelpLanguage;
  privacyAgreementAccepted?: boolean;
  privacyAgreementVersion?: string | null;
  privacyAcceptedAt?: string | null;
  privacyAcceptedBy?: string | null;
  schemaVersion: number;
}

export type AuditLogAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'MERGE'
  | 'BACKUP'
  | 'RESTORE'
  | 'SESSION';

export type AuditLogEntity = 'CENTER' | 'CHILD' | 'ATTENDANCE' | 'SYSTEM';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  operatorName: string;
  action: AuditLogAction;
  entityType: AuditLogEntity;
  entityId: string;
  centerId?: string;
  centerName?: string;
  recordLabel: string;
  summary: string;
  changedFields?: string[];
}

export interface SystemUpdateCheckResult {
  status: 'up-to-date' | 'update-available' | 'pwa-ready' | 'offline' | 'unconfigured' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseNotes?: string;
  downloadUrl?: string;
  publishedAt?: string;
  message: string;
  checkedAt: string;
}

export interface LocalSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  centerCount: number;
  childCount: number;
  payload: BackupPayload;
}

export interface BackupPayload {
  app: 'BNIS Intake DSWD XII';
  schemaVersion: number;
  exportedAt: string;
  centers: Center[];
  children: ChildRecord[];
  attendance?: AttendanceRecord[];
  settings?: Partial<AppSettings>;
}

export type WhoSeverity = 'normal' | 'moderate' | 'severe' | 'elevated' | 'missing';

export interface WhoMetricResult {
  zScore: number | null;
  label: string;
  shortLabel: string;
  severity: WhoSeverity;
}

export interface WhoStageEvaluation {
  ageDays: number | null;
  ageMonths: number | null;
  wfa: WhoMetricResult;
  hfa: WhoMetricResult;
  wfh: WhoMetricResult;
  isAtRisk: boolean;
  weightGainKg: number | null;
  heightGainCm: number | null;
}

export interface ChildWhoSummary {
  baseline: WhoStageEvaluation;
  midline90: WhoStageEvaluation;
  endline180: WhoStageEvaluation;
  latestStage: 'endline180' | 'midline90' | 'baseline' | 'none';
  latestEvaluation: WhoStageEvaluation;
  isAtRisk: boolean;
}

export interface AuditIssue {
  childId: string;
  childName: string;
  childCode: string;
  beneficiaryType: BeneficiaryType;
  missingFields: { field: string; step: 1 | 2 | 3 | 4 }[];
}

export type DuplicateMatchReason =
  | 'SAME_PSN'
  | 'SAME_NAME_DOB'
  | 'SWAPPED_NAME_DOB'
  | 'SIMILAR_NAME_DOB'
  | 'SAME_NAME_CLOSE_DOB';

export type MatchConfidence = 'HIGH' | 'MEDIUM';

export interface DuplicateMatch {
  existingChild: ChildRecord;
  centerName: string;
  matchReason: DuplicateMatchReason;
  confidence: MatchConfidence;
  detail: string;
}

export interface CrossCenterDuplicatePair {
  id: string;
  childA: ChildRecord;
  centerAName: string;
  childB: ChildRecord;
  centerBName: string;
  matchReason: DuplicateMatchReason;
  confidence: MatchConfidence;
  detail: string;
}

export type SiblingMatchReason =
  | 'POSSIBLE_TWINS'
  | 'SAME_4PS_HOUSEHOLD'
  | 'SAME_PARENT_NAME'
  | 'SAME_SURNAME_AND_MIDDLE';

export interface SiblingMatch {
  existingChild: ChildRecord;
  centerName: string;
  matchReason: SiblingMatchReason;
  confidence: MatchConfidence;
  detail: string;
}

export interface SiblingRelationPair {
  id: string;
  childA: ChildRecord;
  centerAName: string;
  childB: ChildRecord;
  centerBName: string;
  matchReason: SiblingMatchReason;
  confidence: MatchConfidence;
  detail: string;
}

export interface BnisDesktopBridge {
  isElectron: true;
  getAppVersion?: () => Promise<string>;
  getDbPath: () => Promise<string>;
  getAllCenters: () => Promise<Center[]>;
  saveCenter: (center: Center) => Promise<void>;
  deleteCenter: (centerId: string) => Promise<void>;
  getAllChildren: () => Promise<ChildRecord[]>;
  saveChild: (child: ChildRecord) => Promise<void>;
  saveChildrenBulk: (children: ChildRecord[]) => Promise<void>;
  deleteChild: (childId: string) => Promise<void>;
  getAllAttendance?: () => Promise<AttendanceRecord[]>;
  saveAttendance?: (record: AttendanceRecord) => Promise<void>;
  deleteAttendance?: (attendanceId: string) => Promise<void>;
  getSettings: () => Promise<AppSettings | null>;
  saveSettings: (settings: AppSettings) => Promise<void>;
  getSnapshots: () => Promise<LocalSnapshot[]>;
  saveSnapshot: (snapshot: LocalSnapshot) => Promise<void>;
  replaceAllData: (centers: Center[], children: ChildRecord[], attendance?: AttendanceRecord[]) => Promise<void>;
  getEncryptionStatus?: () => Promise<{
    active: boolean;
    algorithm: 'AES-256-GCM';
    keyProtection: string;
    blindedIndexes: boolean;
  }>;
  getVaultMeta?: () => Promise<unknown | null>;
  saveVaultMeta?: (meta: unknown) => Promise<void>;
  checkForUpdates?: (feedUrl: string) => Promise<SystemUpdateCheckResult>;
  downloadAndInstallUpdate?: (
    downloadUrl: string
  ) => Promise<{ ok: boolean; message: string; filePath?: string }>;
  onUpdateDownloadProgress?: (
    callback: (progress: {
      receivedBytes: number;
      totalBytes: number;
      percent: number;
      phase: 'downloading' | 'verifying' | 'launching' | 'error';
    }) => void
  ) => () => void;
  openOfficialReleasePage?: (url?: string) => Promise<boolean>;
  getPackageInfo?: () => Promise<DesktopPackageInfo>;
  openSystemLocation?: (
    target:
      | 'install-dir'
      | 'resources-dir'
      | 'licenses-dir'
      | 'data-dir'
      | 'license-file'
      | 'third-party-licenses'
      | 'security-doc'
      | 'readme-doc'
      | 'privacy-doc'
  ) => Promise<{ ok: boolean; path?: string; message?: string }>;
  readLicenseDocument?: (
    docId: 'license' | 'third-party' | 'security' | 'readme' | 'privacy'
  ) => Promise<{ ok: boolean; name?: string; label?: string; path?: string; content: string; message?: string }>;
  launchUninstaller?: () => Promise<{ ok: boolean; message: string }>;
  getAuditLogs?: () => Promise<AuditLogEntry[]>;
  saveAuditLog?: (entry: AuditLogEntry) => Promise<void>;
  chooseUsbBackupDirectory?: () => Promise<{ ok: boolean; canceled?: boolean; dirPath?: string }>;
  checkUsbBackupDirectory?: (dirPath: string) => Promise<{ ok: boolean; writable: boolean; message?: string }>;
  writeUsbEncryptedBackup?: (
    dirPath: string,
    filename: string,
    encryptedJson: string
  ) => Promise<{ ok: boolean; filePath?: string; sizeBytes?: number; message: string }>;
}

export interface DesktopPackageInfo {
  isPackaged: boolean;
  appVersion: string;
  installDir: string;
  exePath: string;
  resourcesDir: string;
  docsDir: string;
  dbPath: string;
  dataDir: string;
  asarProtected: boolean;
  devToolsLocked: boolean;
  uninstallerPath: string;
  uninstallerExists: boolean;
  encryptionStatus: {
    active: boolean;
    algorithm: string;
    keyProtection: string;
    blindedIndexes: boolean;
  };
  licenseFiles: {
    id: 'license' | 'third-party' | 'security' | 'readme' | 'privacy';
    name: string;
    label: string;
    path: string;
    exists: boolean;
    sizeBytes: number;
  }[];
  runtimeLicenses: {
    name: string;
    path: string;
    sizeBytes: number;
  }[];
}

declare global {
  const __APP_VERSION__: string | undefined;
  interface Window {
    bnisDesktop?: BnisDesktopBridge;
  }
}
