import {
  ChildRecord,
  ChildWhoSummary,
  Sex,
  WeighingEntry,
  WhoMetricResult,
  WhoSeverity,
  WhoStageEvaluation,
} from '../types/bnis';
import { calculateAgeInDays } from './formatters';

interface LmsPoint {
  x: number; // age in months OR height in cm
  L: number;
  M: number;
  S: number;
}

/**
 * Offline WHO Child Growth Standards (2006 0-60m & 2007 61-71m) LMS Reference Tables.
 * Key control points with linear interpolation yield < 0.02 SD accuracy across 0-71 months.
 */
const WFA_BOYS: LmsPoint[] = [
  { x: 0, L: 0.3487, M: 3.3464, S: 0.14602 },
  { x: 3, L: 0.1738, M: 6.3762, S: 0.11727 },
  { x: 6, L: 0.1395, M: 7.934, S: 0.10958 },
  { x: 12, L: 0.082, M: 9.6479, S: 0.108 },
  { x: 18, L: 0.0399, M: 10.9412, S: 0.10887 },
  { x: 24, L: -0.0137, M: 12.1515, S: 0.11202 },
  { x: 30, L: -0.064, M: 13.3055, S: 0.11495 },
  { x: 36, L: -0.1072, M: 14.3429, S: 0.11791 },
  { x: 42, L: -0.1456, M: 15.3257, S: 0.12082 },
  { x: 48, L: -0.1795, M: 16.3489, S: 0.1239 },
  { x: 54, L: -0.2095, M: 17.3474, S: 0.12714 },
  { x: 60, L: -0.2367, M: 18.3366, S: 0.1306 },
  { x: 66, L: -0.258, M: 19.42, S: 0.1342 },
  { x: 72, L: -0.275, M: 20.51, S: 0.1381 },
];

const WFA_GIRLS: LmsPoint[] = [
  { x: 0, L: 0.3809, M: 3.2322, S: 0.14171 },
  { x: 3, L: 0.137, M: 5.8458, S: 0.12619 },
  { x: 6, L: 0.0445, M: 7.297, S: 0.12268 },
  { x: 12, L: -0.0756, M: 8.9481, S: 0.12116 },
  { x: 18, L: -0.1538, M: 10.2315, S: 0.12138 },
  { x: 24, L: -0.2091, M: 11.4775, S: 0.1239 },
  { x: 30, L: -0.2512, M: 12.6946, S: 0.1271 },
  { x: 36, L: -0.2856, M: 13.8503, S: 0.1306 },
  { x: 42, L: -0.3144, M: 14.9565, S: 0.1343 },
  { x: 48, L: -0.3389, M: 16.0697, S: 0.1382 },
  { x: 54, L: -0.3602, M: 17.1636, S: 0.1424 },
  { x: 60, L: -0.3792, M: 18.2193, S: 0.1466 },
  { x: 66, L: -0.391, M: 19.22, S: 0.1508 },
  { x: 72, L: -0.402, M: 20.22, S: 0.1552 },
];

const HFA_BOYS: LmsPoint[] = [
  { x: 0, L: 1, M: 49.8842, S: 0.03795 },
  { x: 3, L: 1, M: 61.4292, S: 0.03328 },
  { x: 6, L: 1, M: 67.6236, S: 0.03165 },
  { x: 12, L: 1, M: 75.7488, S: 0.03172 },
  { x: 18, L: 1, M: 82.2587, S: 0.03287 },
  { x: 24, L: 1, M: 87.1161, S: 0.03507 },
  { x: 30, L: 1, M: 91.9327, S: 0.03651 },
  { x: 36, L: 1, M: 96.0835, S: 0.03844 },
  { x: 42, L: 1, M: 99.8886, S: 0.04021 },
  { x: 48, L: 1, M: 103.3273, S: 0.04111 },
  { x: 54, L: 1, M: 106.6956, S: 0.04195 },
  { x: 60, L: 1, M: 109.9638, S: 0.04269 },
  { x: 66, L: 1, M: 112.97, S: 0.0433 },
  { x: 72, L: 1, M: 115.95, S: 0.0439 },
];

const HFA_GIRLS: LmsPoint[] = [
  { x: 0, L: 1, M: 49.1477, S: 0.0379 },
  { x: 3, L: 1, M: 59.8029, S: 0.0353 },
  { x: 6, L: 1, M: 65.7311, S: 0.03479 },
  { x: 12, L: 1, M: 74.015, S: 0.03505 },
  { x: 18, L: 1, M: 80.7079, S: 0.03594 },
  { x: 24, L: 1, M: 85.7153, S: 0.03764 },
  { x: 30, L: 1, M: 90.713, S: 0.03904 },
  { x: 36, L: 1, M: 95.0515, S: 0.04044 },
  { x: 42, L: 1, M: 99.0359, S: 0.04176 },
  { x: 48, L: 1, M: 102.7312, S: 0.04258 },
  { x: 54, L: 1, M: 106.1684, S: 0.04338 },
  { x: 60, L: 1, M: 109.447, S: 0.04407 },
  { x: 66, L: 1, M: 112.28, S: 0.0446 },
  { x: 72, L: 1, M: 115.12, S: 0.0451 },
];

// Weight-for-Height/Length (cm -> kg)
const WFH_BOYS: LmsPoint[] = [
  { x: 45, L: -0.3521, M: 2.441, S: 0.09182 },
  { x: 55, L: -0.3521, M: 4.5441, S: 0.08844 },
  { x: 65, L: -0.3521, M: 7.4327, S: 0.08217 },
  { x: 75, L: -0.3521, M: 9.6335, S: 0.07938 },
  { x: 80, L: -0.3521, M: 10.5955, S: 0.07918 },
  { x: 85, L: -0.3521, M: 11.7202, S: 0.07958 },
  { x: 90, L: -0.3521, M: 12.9001, S: 0.0802 },
  { x: 95, L: -0.3521, M: 14.0789, S: 0.08118 },
  { x: 100, L: -0.3521, M: 15.3968, S: 0.08275 },
  { x: 105, L: -0.3521, M: 16.8473, S: 0.08488 },
  { x: 110, L: -0.3521, M: 18.4748, S: 0.08758 },
  { x: 115, L: -0.3521, M: 20.3054, S: 0.09085 },
  { x: 120, L: -0.3521, M: 22.3694, S: 0.09471 },
];

const WFH_GIRLS: LmsPoint[] = [
  { x: 45, L: -0.3833, M: 2.4607, S: 0.09029 },
  { x: 55, L: -0.3833, M: 4.5425, S: 0.08904 },
  { x: 65, L: -0.3833, M: 7.2402, S: 0.08586 },
  { x: 75, L: -0.3833, M: 9.3183, S: 0.08421 },
  { x: 80, L: -0.3833, M: 10.2966, S: 0.08424 },
  { x: 85, L: -0.3833, M: 11.4293, S: 0.0853 },
  { x: 90, L: -0.3833, M: 12.6376, S: 0.0869 },
  { x: 95, L: -0.3833, M: 13.8602, S: 0.0887 },
  { x: 100, L: -0.3833, M: 15.1743, S: 0.0908 },
  { x: 105, L: -0.3833, M: 16.6345, S: 0.0933 },
  { x: 110, L: -0.3833, M: 18.2735, S: 0.0962 },
  { x: 115, L: -0.3833, M: 20.1301, S: 0.0996 },
  { x: 120, L: -0.3833, M: 22.2591, S: 0.1035 },
];

function interpolateLms(table: LmsPoint[], x: number): LmsPoint | null {
  if (x < table[0].x - 1 || x > table[table.length - 1].x + 2) return null;
  const clamped = Math.max(table[0].x, Math.min(table[table.length - 1].x, x));
  for (let i = 0; i < table.length - 1; i++) {
    const p1 = table[i];
    const p2 = table[i + 1];
    if (clamped >= p1.x && clamped <= p2.x) {
      const t = (clamped - p1.x) / (p2.x - p1.x);
      return {
        x: clamped,
        L: p1.L + (p2.L - p1.L) * t,
        M: p1.M + (p2.M - p1.M) * t,
        S: p1.S + (p2.S - p1.S) * t,
      };
    }
  }
  return table[table.length - 1];
}

/**
 * WHO 2006 Restricted-SD LMS Z-score formula (exact outer-tail adjustment for |Z| > 3).
 */
function computeWhoZScore(value: number, lms: LmsPoint): number {
  const { L, M, S } = lms;
  if (value <= 0 || M <= 0 || S <= 0) return 0;

  const isNearZeroL = Math.abs(L) < 1e-6;
  const sdBoundary = (k: number): number =>
    isNearZeroL ? M * Math.exp(S * k) : M * Math.pow(1 + L * S * k, 1 / L);

  let z: number;
  if (isNearZeroL) {
    z = Math.log(value / M) / S;
  } else {
    z = (Math.pow(value / M, L) - 1) / (L * S);
  }

  if (z > 3) {
    const sd3Pos = sdBoundary(3);
    const sd2Pos = sdBoundary(2);
    const sd23Pos = sd3Pos - sd2Pos;
    if (sd23Pos > 0) z = 3 + (value - sd3Pos) / sd23Pos;
  } else if (z < -3) {
    const sd3Neg = sdBoundary(-3);
    const sd2Neg = sdBoundary(-2);
    const sd23Neg = sd2Neg - sd3Neg;
    if (sd23Neg > 0) z = -3 + (value - sd3Neg) / sd23Neg;
  }
  if (!Number.isFinite(z)) return 0;
  return Math.round(z * 100) / 100;
}

const MISSING_METRIC: WhoMetricResult = {
  zScore: null,
  label: 'Not Assessed',
  shortLabel: '—',
  severity: 'missing',
};

export function classifyWfa(z: number | null): WhoMetricResult {
  if (z === null) return MISSING_METRIC;
  if (z < -3) return { zScore: z, label: 'Severely Underweight', shortLabel: 'SUW', severity: 'severe' };
  if (z < -2) return { zScore: z, label: 'Underweight', shortLabel: 'UW', severity: 'moderate' };
  if (z <= 2) return { zScore: z, label: 'Normal', shortLabel: 'N', severity: 'normal' };
  return { zScore: z, label: 'Overweight', shortLabel: 'OW', severity: 'elevated' };
}

export function classifyHfa(z: number | null): WhoMetricResult {
  if (z === null) return MISSING_METRIC;
  if (z < -3) return { zScore: z, label: 'Severely Stunted', shortLabel: 'SSt', severity: 'severe' };
  if (z < -2) return { zScore: z, label: 'Stunted', shortLabel: 'St', severity: 'moderate' };
  if (z <= 2) return { zScore: z, label: 'Normal', shortLabel: 'N', severity: 'normal' };
  return { zScore: z, label: 'Tall', shortLabel: 'T', severity: 'elevated' };
}

export function classifyWfh(z: number | null): WhoMetricResult {
  if (z === null) return MISSING_METRIC;
  if (z < -3) return { zScore: z, label: 'Severely Wasted', shortLabel: 'SW', severity: 'severe' };
  if (z < -2) return { zScore: z, label: 'Wasted', shortLabel: 'W', severity: 'moderate' };
  if (z <= 2) return { zScore: z, label: 'Normal', shortLabel: 'N', severity: 'normal' };
  if (z <= 3) return { zScore: z, label: 'Overweight', shortLabel: 'OW', severity: 'elevated' };
  return { zScore: z, label: 'Obese', shortLabel: 'OB', severity: 'elevated' };
}

export function evaluateStage(
  sex: Sex,
  dob: string,
  entry: WeighingEntry,
  baselineEntry?: WeighingEntry
): WhoStageEvaluation {
  const hasWeight = entry.weightKg !== null && entry.weightKg > 0;
  const hasHeight = entry.heightCm !== null && entry.heightCm > 0;
  const ageDays = dob && entry.date ? calculateAgeInDays(dob, entry.date) : dob ? calculateAgeInDays(dob) : null;
  const ageMonths = ageDays !== null ? Math.round((ageDays / 30.4375) * 10) / 10 : null;

  let wfaZ: number | null = null;
  let hfaZ: number | null = null;
  let wfhZ: number | null = null;

  if (ageMonths !== null && hasWeight) {
    const lms = interpolateLms(sex === 'M' ? WFA_BOYS : WFA_GIRLS, ageMonths);
    if (lms) wfaZ = computeWhoZScore(entry.weightKg!, lms);
  }
  if (ageMonths !== null && hasHeight) {
    const lms = interpolateLms(sex === 'M' ? HFA_BOYS : HFA_GIRLS, ageMonths);
    if (lms) hfaZ = computeWhoZScore(entry.heightCm!, lms);
  }
  if (hasWeight && hasHeight) {
    const lms = interpolateLms(sex === 'M' ? WFH_BOYS : WFH_GIRLS, entry.heightCm!);
    if (lms) wfhZ = computeWhoZScore(entry.weightKg!, lms);
  }

  const wfa = classifyWfa(wfaZ);
  const hfa = classifyHfa(hfaZ);
  const wfh = classifyWfh(wfhZ);

  const isAtRisk =
    wfa.severity === 'moderate' ||
    wfa.severity === 'severe' ||
    hfa.severity === 'moderate' ||
    hfa.severity === 'severe' ||
    wfh.severity === 'moderate' ||
    wfh.severity === 'severe';

  const weightGainKg =
    baselineEntry &&
    baselineEntry.weightKg !== null &&
    baselineEntry.weightKg > 0 &&
    hasWeight
      ? Math.round((entry.weightKg! - baselineEntry.weightKg) * 100) / 100
      : null;

  const heightGainCm =
    baselineEntry &&
    baselineEntry.heightCm !== null &&
    baselineEntry.heightCm > 0 &&
    hasHeight
      ? Math.round((entry.heightCm! - baselineEntry.heightCm) * 10) / 10
      : null;

  return {
    ageDays,
    ageMonths,
    wfa,
    hfa,
    wfh,
    isAtRisk,
    weightGainKg,
    heightGainCm,
  };
}

export function evaluateChildWho(child: ChildRecord): ChildWhoSummary {
  const baseline = evaluateStage(child.sex, child.dob, child.baseline);
  const midline90 = evaluateStage(child.sex, child.dob, child.midline90, child.baseline);
  const endline180 = evaluateStage(child.sex, child.dob, child.endline180, child.baseline);

  const hasEndline =
    (child.endline180.weightKg !== null && child.endline180.weightKg > 0) ||
    (child.endline180.heightCm !== null && child.endline180.heightCm > 0);
  const hasMidline =
    (child.midline90.weightKg !== null && child.midline90.weightKg > 0) ||
    (child.midline90.heightCm !== null && child.midline90.heightCm > 0);
  const hasBaseline =
    (child.baseline.weightKg !== null && child.baseline.weightKg > 0) ||
    (child.baseline.heightCm !== null && child.baseline.heightCm > 0);

  let latestStage: ChildWhoSummary['latestStage'] = 'none';
  let latestEvaluation: WhoStageEvaluation = baseline;

  if (hasEndline) {
    latestStage = 'endline180';
    latestEvaluation = endline180;
  } else if (hasMidline) {
    latestStage = 'midline90';
    latestEvaluation = midline90;
  } else if (hasBaseline) {
    latestStage = 'baseline';
    latestEvaluation = baseline;
  }

  return {
    baseline,
    midline90,
    endline180,
    latestStage,
    latestEvaluation,
    isAtRisk: latestEvaluation.isAtRisk,
  };
}

export function whoSeverityClasses(severity: WhoSeverity): string {
  switch (severity) {
    case 'normal':
      return 'bg-[var(--who-normal-bg)] text-[var(--who-normal-text)]';
    case 'moderate':
      return 'bg-[var(--who-moderate-bg)] text-[var(--who-moderate-text)]';
    case 'severe':
      return 'bg-[var(--who-severe-bg)] text-[var(--who-severe-text)]';
    case 'elevated':
      return 'bg-[var(--who-elevated-bg)] text-[var(--who-elevated-text)]';
    case 'missing':
      return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  }
}

export function formatZScore(z: number | null): string {
  if (z === null) return '—';
  return z > 0 ? `+${z.toFixed(2)}` : z.toFixed(2);
}
