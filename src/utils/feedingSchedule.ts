import { AttendanceRecord, Center, ChildRecord } from '../types/bnis';
import { normalizePsn, todayIsoDate } from './formatters';

export const DEFAULT_FEEDING_TARGET_DAYS = 120;
export const FEEDING_DAY_PRESETS = [60, 90, 120, 150, 180] as const;

export interface FacilityFeedingScheduleConfig {
  targetDays: number;
  startDate: string; // ISO YYYY-MM-DD or ''
  endDate: string; // ISO YYYY-MM-DD or ''
  includeSaturday: boolean;
  includeSunday: boolean;
  scheduleLabel: string;
}

export interface FacilityFeedingSummary extends FacilityFeedingScheduleConfig {
  autoElapsedDays: number; // Auto-counted scheduled feeding days from startDate up to referenceDate (capped at endDate/targetDays)
  remainingScheduledDays: number;
  loggedDays: number; // Actual daily attendance records logged with >= 1 meal served (or saved day logs)
  effectiveCycleDay: number; // Uses autoElapsedDays when startDate is set, else loggedDays
  effectiveCyclePct: number;
  status: 'unscheduled' | 'upcoming' | 'ongoing' | 'completed';
}

export interface PreviousCenterFeedingMatch {
  previousChild: ChildRecord;
  previousCenterName: string;
  previousCenterCycle: string;
  daysFed: number;
}

function parseIsoUtc(isoDate: string): Date | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim())) return null;
  const [y, m, d] = isoDate.trim().split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function formatUtcIso(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekdayName(isoDate: string): string {
  const dt = parseIsoUtc(isoDate);
  if (!dt) return '';
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
    dt.getUTCDay()
  ];
}

export function isScheduledFeedingDate(
  isoDate: string,
  includeSaturday: boolean,
  includeSunday: boolean
): boolean {
  const dt = parseIsoUtc(isoDate);
  if (!dt) return false;
  const day = dt.getUTCDay(); // 0 = Sun, 6 = Sat
  if (day === 6) return includeSaturday;
  if (day === 0) return includeSunday;
  return true;
}

export function formatFeedingScheduleLabel(
  includeSaturday: boolean,
  includeSunday: boolean
): string {
  if (includeSaturday && includeSunday) return 'Daily (Mon–Sun)';
  if (includeSaturday) return 'Mon–Sat';
  if (includeSunday) return 'Mon–Fri + Sun';
  return 'Mon–Fri (Weekdays)';
}

/**
 * Given a start date, target feeding days, and Sat/Sun inclusion rules,
 * computes the exact calendar ISO end date when the final feeding day lands.
 */
export function calculateFeedingEndDate(
  startDate: string,
  targetDays: number,
  includeSaturday: boolean,
  includeSunday: boolean
): string {
  const start = parseIsoUtc(startDate);
  const clampedTarget = Math.max(1, Math.min(365, Math.round(targetDays || DEFAULT_FEEDING_TARGET_DAYS)));
  if (!start) return '';

  let counted = 0;
  const cursor = new Date(start.getTime());
  // Safety upper bound (max ~600 calendar days for 365 feeding days)
  for (let guard = 0; guard < 1000; guard++) {
    const dow = cursor.getUTCDay();
    const isFeedingDay =
      (dow !== 0 && dow !== 6) || (dow === 6 && includeSaturday) || (dow === 0 && includeSunday);
    if (isFeedingDay) {
      counted++;
      if (counted >= clampedTarget) {
        return formatUtcIso(cursor);
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return formatUtcIso(cursor);
}

/**
 * Counts how many scheduled feeding days fall between startDate and endDate (inclusive),
 * respecting the facility's Saturday and Sunday inclusion settings.
 */
export function countScheduledFeedingDaysBetween(
  startDate: string,
  endDate: string,
  includeSaturday: boolean,
  includeSunday: boolean
): number {
  const start = parseIsoUtc(startDate);
  const end = parseIsoUtc(endDate);
  if (!start || !end || end.getTime() < start.getTime()) return 0;

  let count = 0;
  const cursor = new Date(start.getTime());
  for (let guard = 0; guard < 1200 && cursor.getTime() <= end.getTime(); guard++) {
    const dow = cursor.getUTCDay();
    const isFeedingDay =
      (dow !== 0 && dow !== 6) || (dow === 6 && includeSaturday) || (dow === 0 && includeSunday);
    if (isFeedingDay) {
      count++;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

export function getFacilityFeedingConfig(center: Center): FacilityFeedingScheduleConfig {
  const targetDays =
    typeof center.feedingTargetDays === 'number' &&
    Number.isFinite(center.feedingTargetDays) &&
    center.feedingTargetDays >= 1
      ? Math.min(365, Math.round(center.feedingTargetDays))
      : DEFAULT_FEEDING_TARGET_DAYS;
  const includeSaturday = Boolean(center.feedingIncludeSaturday);
  const includeSunday = Boolean(center.feedingIncludeSunday);
  const startDate = (center.feedingStartDate || '').trim();

  // Compute endDate automatically from startDate + targetDays + weekend rules if missing
  const endDate =
    (center.feedingEndDate || '').trim() ||
    (startDate
      ? calculateFeedingEndDate(startDate, targetDays, includeSaturday, includeSunday)
      : '');

  return {
    targetDays,
    startDate,
    endDate,
    includeSaturday,
    includeSunday,
    scheduleLabel: formatFeedingScheduleLabel(includeSaturday, includeSunday),
  };
}

/**
 * Computes auto-counted feeding progress for a facility based on its configured Start Date,
 * End Date, Target Days, and Sat/Sun schedule, alongside actual logged attendance days.
 */
export function getFacilityFeedingSummary(
  center: Center,
  centerAttendance: AttendanceRecord[],
  referenceIsoDate: string = todayIsoDate()
): FacilityFeedingSummary {
  const cfg = getFacilityFeedingConfig(center);
  const loggedDays = centerAttendance.filter((a) => a.centerId === center.id).length;

  let autoElapsedDays = 0;
  let status: FacilityFeedingSummary['status'] = 'unscheduled';

  if (cfg.startDate) {
    if (referenceIsoDate < cfg.startDate) {
      status = 'upcoming';
      autoElapsedDays = 0;
    } else {
      const capDate =
        cfg.endDate && referenceIsoDate > cfg.endDate ? cfg.endDate : referenceIsoDate;
      autoElapsedDays = Math.min(
        cfg.targetDays,
        countScheduledFeedingDaysBetween(
          cfg.startDate,
          capDate,
          cfg.includeSaturday,
          cfg.includeSunday
        )
      );
      if (autoElapsedDays >= cfg.targetDays || (cfg.endDate && referenceIsoDate >= cfg.endDate)) {
        status = 'completed';
      } else {
        status = 'ongoing';
      }
    }
  } else if (loggedDays >= cfg.targetDays) {
    status = 'completed';
  } else if (loggedDays > 0) {
    status = 'ongoing';
  }

  const effectiveCycleDay = cfg.startDate ? autoElapsedDays : loggedDays;
  const remainingScheduledDays = Math.max(0, cfg.targetDays - effectiveCycleDay);
  const effectiveCyclePct = Math.min(
    100,
    Math.round((effectiveCycleDay / Math.max(1, cfg.targetDays)) * 100)
  );

  return {
    ...cfg,
    autoElapsedDays,
    remainingScheduledDays,
    loggedDays,
    effectiveCycleDay,
    effectiveCyclePct,
    status,
  };
}

/**
 * Counts how many days a child ACTUALLY received food (marked Present) in a given list of attendance records.
 * Absent days (childId not in presentChildIds) are strictly NOT counted.
 */
export function countChildReceivedFeedingDays(
  childId: string,
  attendanceRecords: AttendanceRecord[],
  centerId?: string
): number {
  let count = 0;
  for (const rec of attendanceRecords) {
    if (centerId && rec.centerId !== centerId) continue;
    if (rec.presentChildIds.includes(childId)) {
      count++;
    }
  }
  return count;
}

/**
 * Returns a child's previous-center feeding days (only applicable for TRANSFEREE records),
 * current-center meal-received days (absent days excluded), and combined total.
 */
export function getChildFeedingTotals(
  child: ChildRecord,
  currentCenterReceivedDays: number,
  facilityTargetDays: number
): {
  currentDays: number;
  previousDays: number;
  totalDays: number;
  remainingDays: number;
  progressPct: number;
} {
  const previousDays =
    child.beneficiaryType === 'TRANSFEREE' &&
    typeof child.previousFeedingDays === 'number' &&
    Number.isFinite(child.previousFeedingDays) &&
    child.previousFeedingDays > 0
      ? Math.round(child.previousFeedingDays)
      : 0;
  const currentDays = Math.max(0, currentCenterReceivedDays);
  const totalDays = currentDays + previousDays;
  const safeTarget = Math.max(1, facilityTargetDays || DEFAULT_FEEDING_TARGET_DAYS);
  const remainingDays = Math.max(0, safeTarget - totalDays);
  const progressPct = Math.min(100, Math.round((totalDays / safeTarget) * 100));

  return {
    currentDays,
    previousDays,
    totalDays,
    remainingDays,
    progressPct,
  };
}

/**
 * Scans OTHER centers on this device to auto-detect if a Transferee child was previously enrolled
 * in another CDC/SNP center and counts how many feeding days they actually received food there.
 */
export function findPreviousCenterFeedingHistory(
  candidate: {
    firstName: string;
    lastName: string;
    dob: string;
    childPsn?: string;
  },
  allChildren: ChildRecord[],
  allCenters: Center[],
  allAttendance: AttendanceRecord[],
  currentCenterId: string,
  excludeChildId?: string
): PreviousCenterFeedingMatch[] {
  const normPsn = normalizePsn(candidate.childPsn);
  const hasPsn = normPsn.length >= 6;
  const f = candidate.firstName.trim().toLowerCase().replace(/\s+/g, ' ');
  const l = candidate.lastName.trim().toLowerCase().replace(/\s+/g, ' ');
  const d = (candidate.dob || '').trim();
  const hasNameDob = Boolean(f && l && d);

  if (!hasPsn && !hasNameDob) return [];

  const centerMap = new Map(allCenters.map((c) => [c.id, c]));
  const matches: PreviousCenterFeedingMatch[] = [];

  for (const existing of allChildren) {
    if (existing.centerId === currentCenterId) continue;
    if (excludeChildId && existing.id === excludeChildId) continue;

    const existingPsn = normalizePsn(existing.childPsn);
    const psnMatch = hasPsn && existingPsn.length >= 6 && existingPsn === normPsn;
    const ef = existing.firstName.trim().toLowerCase().replace(/\s+/g, ' ');
    const el = existing.lastName.trim().toLowerCase().replace(/\s+/g, ' ');
    const nameDobMatch = hasNameDob && existing.dob === d && ef === f && el === l;

    if (psnMatch || nameDobMatch) {
      const prevCenter = centerMap.get(existing.centerId);
      const prevDirectDays = countChildReceivedFeedingDays(
        existing.id,
        allAttendance,
        existing.centerId
      );
      const prevCarryOver =
        existing.beneficiaryType === 'TRANSFEREE' && typeof existing.previousFeedingDays === 'number'
          ? Math.max(0, Math.round(existing.previousFeedingDays))
          : 0;

      matches.push({
        previousChild: existing,
        previousCenterName: prevCenter?.facilityName || 'Previous Center',
        previousCenterCycle: prevCenter?.cycleYear || '',
        daysFed: prevDirectDays + prevCarryOver,
      });
    }
  }

  return matches.sort((a, b) => b.daysFed - a.daysFed);
}

export const RE_ENROLL_REQUIRED_FEEDING_DAYS = 180;

export interface ReEnrollmentEligibility {
  eligible: boolean;
  hasEndline: boolean;
  hasRequiredFeedingDays: boolean;
  totalFeedingDays: number;
  currentCenterDays: number;
  previousCenterDays: number;
  requiredFeedingDays: number;
  missingReasons: string[];
}

/**
 * Checks whether a child has a completed Endline (180d) nutritional measurement
 * (both Height in cm and Weight in kg recorded).
 */
export function hasCompletedEndlineWeighing(child: ChildRecord): boolean {
  const endline = child.endline180;
  return Boolean(
    endline &&
      typeof endline.weightKg === 'number' &&
      Number.isFinite(endline.weightKg) &&
      endline.weightKg > 0 &&
      typeof endline.heightCm === 'number' &&
      Number.isFinite(endline.heightCm) &&
      endline.heightCm > 0
  );
}

/**
 * Evaluates whether a child is eligible for re-enrollment into a new cycle year.
 * Requires BOTH:
 * 1. Completed Endline (180d) height & weight measurement
 * 2. At least 180 feeding days received (absent/no-meal days excluded; transferee previous-center days included)
 */
export function evaluateReEnrollmentEligibility(
  child: ChildRecord,
  allAttendance: AttendanceRecord[],
  requiredFeedingDays: number = RE_ENROLL_REQUIRED_FEEDING_DAYS
): ReEnrollmentEligibility {
  const hasEndline = hasCompletedEndlineWeighing(child);
  const currentCenterDays = countChildReceivedFeedingDays(
    child.id,
    allAttendance,
    child.centerId
  );
  const previousCenterDays =
    child.beneficiaryType === 'TRANSFEREE' &&
    typeof child.previousFeedingDays === 'number' &&
    Number.isFinite(child.previousFeedingDays) &&
    child.previousFeedingDays > 0
      ? Math.round(child.previousFeedingDays)
      : 0;
  const totalFeedingDays = currentCenterDays + previousCenterDays;
  const hasRequiredFeedingDays = totalFeedingDays >= requiredFeedingDays;

  const missingReasons: string[] = [];
  if (!hasEndline) {
    missingReasons.push('No Endline (180d) weighing');
  }
  if (!hasRequiredFeedingDays) {
    missingReasons.push(
      `Feeding ${totalFeedingDays}/${requiredFeedingDays} days (${requiredFeedingDays - totalFeedingDays} more needed)`
    );
  }

  return {
    eligible: hasEndline && hasRequiredFeedingDays,
    hasEndline,
    hasRequiredFeedingDays,
    totalFeedingDays,
    currentCenterDays,
    previousCenterDays,
    requiredFeedingDays,
    missingReasons,
  };
}

