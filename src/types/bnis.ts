export type Sex = 'M' | 'F';

export type FacilityCategory = 'CDC' | 'SNP';

export type BeneficiaryType = 'ORIGINAL' | 'ADDITIONAL' | 'REPLACEMENT' | 'DROP_OUT';

export type PaperSize = 'legal' | 'folio' | 'a4';

export type ThemeMode = 'light' | 'dark';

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
  preparedByDate: string; // ISO YYYY-MM-DD
  notedByName: string;
  notedByDate: string;
  approvedByName: string;
  approvedByDate: string;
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

  createdAt: string;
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
  schemaVersion: number;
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

export interface DuplicateMatch {
  existingChild: ChildRecord;
  centerName: string;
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
  getSettings: () => Promise<AppSettings | null>;
  saveSettings: (settings: AppSettings) => Promise<void>;
  getSnapshots: () => Promise<LocalSnapshot[]>;
  saveSnapshot: (snapshot: LocalSnapshot) => Promise<void>;
  replaceAllData: (centers: Center[], children: ChildRecord[]) => Promise<void>;
  checkForUpdates?: (feedUrl: string) => Promise<SystemUpdateCheckResult>;
  downloadAndInstallUpdate?: (downloadUrl: string) => Promise<{ ok: boolean; message: string }>;
}

declare global {
  interface Window {
    bnisDesktop?: BnisDesktopBridge;
  }
}
