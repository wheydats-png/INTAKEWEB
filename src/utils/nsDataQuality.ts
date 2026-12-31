import { Center, ChildRecord, WeighingEntry } from '../types/bnis';
import { formatChildIntakeName, formatDateInWords, todayIsoDate } from './formatters';
import { evaluateChildWho } from './whoGrowth';

export type NsIssueSeverity = 'ERROR' | 'WARNING';

export type NsIssueCode =
  | 'HEIGHT_DECREASE'
  | 'RAPID_HEIGHT_INCREASE'
  | 'RAPID_WEIGHT_INCREASE'
  | 'RAPID_WEIGHT_DROP'
  | 'SWAPPED_HEIGHT_WEIGHT'
  | 'OUT_OF_RANGE_MEASUREMENT'
  | 'IMPLAUSIBLE_WHO_ZSCORE'
  | 'INVALID_WEIGHING_DATE'
  | 'INCOMPLETE_STAGE_ENTRY'
  | 'SKIPPED_STAGE';

export type NsStageLabel = 'Baseline' | 'Midline (90d)' | 'Endline (180d)' | 'Cross-Stage';

export interface NsDataIssue {
  id: string;
  childId: string;
  child: ChildRecord;
  centerName: string;
  code: NsIssueCode;
  severity: NsIssueSeverity;
  stage: NsStageLabel;
  title: string;
  detail: string;
  suggestion: string;
}

export interface ChildNsAuditSummary {
  child: ChildRecord;
  centerName: string;
  issues: NsDataIssue[];
  errorCount: number;
  warningCount: number;
}

export function nsIssueCodeLabel(code: NsIssueCode): string {
  switch (code) {
    case 'HEIGHT_DECREASE':
      return 'Height Decreased';
    case 'RAPID_HEIGHT_INCREASE':
      return 'Rapid Height Increase';
    case 'RAPID_WEIGHT_INCREASE':
      return 'Rapid Weight Increase';
    case 'RAPID_WEIGHT_DROP':
      return 'Sharp Weight Drop';
    case 'SWAPPED_HEIGHT_WEIGHT':
      return 'Swapped Height & Weight';
    case 'OUT_OF_RANGE_MEASUREMENT':
      return 'Out-of-Range Value';
    case 'IMPLAUSIBLE_WHO_ZSCORE':
      return 'Implausible WHO Z-Score';
    case 'INVALID_WEIGHING_DATE':
      return 'Invalid Weighing Date';
    case 'INCOMPLETE_STAGE_ENTRY':
      return 'Incomplete Stage Entry';
    case 'SKIPPED_STAGE':
      return 'Missing Prior Stage';
  }
}

function hasVal(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function hasAnyEntry(e: WeighingEntry | undefined): boolean {
  if (!e) return false;
  return hasVal(e.heightCm) || hasVal(e.weightKg);
}

/**
 * Inspects a single child's Baseline, Midline (90d), and Endline (180d) measurements
 * for anthropometric plausibility errors, height decreases, rapid increases, swapped values,
 * WHO extreme Z-score flags, and out-of-order weighing dates.
 */
export function auditChildNsDataIssues(
  child: ChildRecord,
  centerName: string = ''
): NsDataIssue[] {
  const issues: NsDataIssue[] = [];
  const today = todayIsoDate();
  const who = evaluateChildWho(child);

  const push = (
    code: NsIssueCode,
    severity: NsIssueSeverity,
    stage: NsStageLabel,
    title: string,
    detail: string,
    suggestion: string
  ) => {
    issues.push({
      id: `${child.id}__${code}__${stage}__${issues.length}`,
      childId: child.id,
      child,
      centerName,
      code,
      severity,
      stage,
      title,
      detail,
      suggestion,
    });
  };

  const stages: {
    key: 'baseline' | 'midline90' | 'endline180';
    label: NsStageLabel;
    entry: WeighingEntry;
    evalResult: typeof who.baseline;
  }[] = [
    { key: 'baseline', label: 'Baseline', entry: child.baseline, evalResult: who.baseline },
    { key: 'midline90', label: 'Midline (90d)', entry: child.midline90, evalResult: who.midline90 },
    { key: 'endline180', label: 'Endline (180d)', entry: child.endline180, evalResult: who.endline180 },
  ];

  // 1. Per-stage sanity checks
  for (const st of stages) {
    const { entry, label, evalResult } = st;
    const h = hasVal(entry.heightCm) ? entry.heightCm : null;
    const w = hasVal(entry.weightKg) ? entry.weightKg : null;
    const date = (entry.date || '').trim();

    if (h === null && w === null) continue;

    // Incomplete height/weight pair or missing date
    if ((h !== null && w === null) || (w !== null && h === null)) {
      push(
        'INCOMPLETE_STAGE_ENTRY',
        'WARNING',
        label,
        `Incomplete ${label} measurement`,
        h === null
          ? `Weight (${w} kg) is recorded without Height (cm).`
          : `Height (${h} cm) is recorded without Weight (kg).`,
        'Encode both Height (cm) and Weight (kg) so WHO WFH/WFA/HFA scores compute accurately.'
      );
    } else if (!date) {
      push(
        'INCOMPLETE_STAGE_ENTRY',
        'WARNING',
        label,
        `Missing ${label} weighing date`,
        `Height (${h} cm) and Weight (${w} kg) were entered without a weighing date.`,
        'Add the exact weighing date so age-in-months and WHO Z-scores use the proper age.'
      );
    }

    // Swapped Height & Weight check (e.g., weight > 45 kg and height < 35 cm)
    let isSwapped = false;
    if (h !== null && w !== null && w > 45 && h < 35) {
      isSwapped = true;
      push(
        'SWAPPED_HEIGHT_WEIGHT',
        'ERROR',
        label,
        `Height & Weight appear swapped (${label})`,
        `Entered Weight is ${w} kg and Height is ${h} cm.`,
        `Check if Height should be ${w} cm and Weight should be ${h} kg.`
      );
    }

    // Out-of-range measurements for preschool CDC/SNP beneficiaries
    if (!isSwapped) {
      if (h !== null && (h < 45 || h > 145)) {
        push(
          'OUT_OF_RANGE_MEASUREMENT',
          'ERROR',
          label,
          `Implausible ${label} height (${h} cm)`,
          `Height ${h} cm is outside the expected 45–145 cm range for CDC/SNP children.`,
          'Verify the height measurement in centimeters (cm) and check for a missing or extra digit.'
        );
      }
      if (w !== null && (w < 4 || w > 45)) {
        push(
          'OUT_OF_RANGE_MEASUREMENT',
          'ERROR',
          label,
          `Implausible ${label} weight (${w} kg)`,
          `Weight ${w} kg is outside the expected 4–45 kg range for CDC/SNP children.`,
          'Verify the weighing scale reading in kilograms (kg) and check decimal placement.'
        );
      }
    }

    // WHO Biologically Implausible Z-score Flags (WHO Anthro standards)
    if (!isSwapped) {
      const flaggedMetrics: string[] = [];
      const wfaZ = evalResult.wfa.zScore;
      const hfaZ = evalResult.hfa.zScore;
      const wfhZ = evalResult.wfh.zScore;

      if (wfaZ !== null && (wfaZ < -6 || wfaZ > 5)) {
        flaggedMetrics.push(`WFA Z=${wfaZ > 0 ? '+' : ''}${wfaZ.toFixed(2)}`);
      }
      if (hfaZ !== null && (hfaZ < -6 || hfaZ > 6)) {
        flaggedMetrics.push(`HFA Z=${hfaZ > 0 ? '+' : ''}${hfaZ.toFixed(2)}`);
      }
      if (wfhZ !== null && (wfhZ < -5 || wfhZ > 5)) {
        flaggedMetrics.push(`WFH Z=${wfhZ > 0 ? '+' : ''}${wfhZ.toFixed(2)}`);
      }

      if (flaggedMetrics.length > 0) {
        push(
          'IMPLAUSIBLE_WHO_ZSCORE',
          'ERROR',
          label,
          `WHO implausible Z-score flag (${label})`,
          `Extreme Z-score detected (${flaggedMetrics.join(', ')}) at ${h ?? '—'} cm / ${w ?? '—'} kg.`,
          'Re-check Date of Birth, Sex, Height (cm), and Weight (kg) for encoding or decimal-point typos.'
        );
      }
    }

    // Weighing Date checks (before DOB or in the future)
    if (date) {
      if (child.dob && date < child.dob) {
        push(
          'INVALID_WEIGHING_DATE',
          'ERROR',
          label,
          `${label} date is before Date of Birth`,
          `Weighing date (${formatDateInWords(date)}) is earlier than child DOB (${formatDateInWords(child.dob)}).`,
          'Correct the weighing date or verify the child Date of Birth.'
        );
      } else if (date > today) {
        push(
          'INVALID_WEIGHING_DATE',
          'WARNING',
          label,
          `${label} date is in the future`,
          `Weighing date (${formatDateInWords(date)}) is later than today (${formatDateInWords(today)}).`,
          'Verify the year/month on the weighing date.'
        );
      }
    }
  }

  // 2. Stage sequence & date ordering checks
  const hasBase = hasAnyEntry(child.baseline);
  const hasMid = hasAnyEntry(child.midline90);
  const hasEnd = hasAnyEntry(child.endline180);

  if ((hasMid || hasEnd) && !hasBase) {
    push(
      'SKIPPED_STAGE',
      'WARNING',
      'Cross-Stage',
      'Follow-up recorded without Baseline',
      `${hasMid && hasEnd ? 'Midline and Endline are' : hasMid ? 'Midline (90d) is' : 'Endline (180d) is'} encoded, but Baseline weighing is blank.`,
      'Encode Baseline (Day 1) Height and Weight to track recovery accurately.'
    );
  } else if (hasEnd && !hasMid) {
    push(
      'SKIPPED_STAGE',
      'WARNING',
      'Cross-Stage',
      'Endline (180d) recorded without Midline (90d)',
      'Endline weighing is filled in, while Midline (90d) is blank.',
      'Check if Midline (90d) measurements are available in the facility logbook.'
    );
  }

  const baseDate = (child.baseline.date || '').trim();
  const midDate = (child.midline90.date || '').trim();
  const endDate = (child.endline180.date || '').trim();

  if (hasBase && hasMid && baseDate && midDate && midDate < baseDate) {
    push(
      'INVALID_WEIGHING_DATE',
      'ERROR',
      'Midline (90d)',
      'Midline date is earlier than Baseline date',
      `Midline (${formatDateInWords(midDate)}) precedes Baseline (${formatDateInWords(baseDate)}).`,
      'Correct the Baseline or Midline weighing date.'
    );
  }
  if (hasMid && hasEnd && midDate && endDate && endDate < midDate) {
    push(
      'INVALID_WEIGHING_DATE',
      'ERROR',
      'Endline (180d)',
      'Endline date is earlier than Midline date',
      `Endline (${formatDateInWords(endDate)}) precedes Midline (${formatDateInWords(midDate)}).`,
      'Correct the Midline or Endline weighing date.'
    );
  } else if (hasBase && hasEnd && baseDate && endDate && endDate < baseDate) {
    push(
      'INVALID_WEIGHING_DATE',
      'ERROR',
      'Endline (180d)',
      'Endline date is earlier than Baseline date',
      `Endline (${formatDateInWords(endDate)}) precedes Baseline (${formatDateInWords(baseDate)}).`,
      'Correct the Baseline or Endline weighing date.'
    );
  }

  // 3. Cross-stage Growth Velocity & Height Decrease checks (Baseline -> Midline -> Endline)
  const checkHeightPair = (
    fromLabel: string,
    toLabel: NsStageLabel,
    hFrom: number | null,
    hTo: number | null,
    warnJumpCm: number,
    errorJumpCm: number
  ) => {
    if (!hasVal(hFrom) || !hasVal(hTo)) return;
    const diff = Math.round((hTo - hFrom) * 10) / 10;
    if (diff < -0.1) {
      push(
        'HEIGHT_DECREASE',
        'ERROR',
        toLabel,
        `Height decreased at ${toLabel} (${diff.toFixed(1)} cm)`,
        `${fromLabel} ${hFrom.toFixed(1)} cm → ${toLabel} ${hTo.toFixed(1)} cm (${diff.toFixed(1)} cm drop).`,
        'A child’s height should not decrease. Re-measure height or check for an encoding typo.'
      );
    } else if (diff >= errorJumpCm) {
      push(
        'RAPID_HEIGHT_INCREASE',
        'ERROR',
        toLabel,
        `Extreme rapid height increase at ${toLabel} (+${diff.toFixed(1)} cm)`,
        `${fromLabel} ${hFrom.toFixed(1)} cm → ${toLabel} ${hTo.toFixed(1)} cm (+${diff.toFixed(1)} cm jump).`,
        'Height jumped unusually fast for this interval. Verify both measurements for typos.'
      );
    } else if (diff >= warnJumpCm) {
      push(
        'RAPID_HEIGHT_INCREASE',
        'WARNING',
        toLabel,
        `Rapid height increase at ${toLabel} (+${diff.toFixed(1)} cm)`,
        `${fromLabel} ${hFrom.toFixed(1)} cm → ${toLabel} ${hTo.toFixed(1)} cm (+${diff.toFixed(1)} cm).`,
        'Confirm both height readings in the tally sheet (normal 90-day growth is ~1.5–3 cm).'
      );
    }
  };

  const checkWeightPair = (
    fromLabel: string,
    toLabel: NsStageLabel,
    wFrom: number | null,
    wTo: number | null,
    warnGainKg: number,
    errorGainKg: number,
    dropWarnKg: number,
    dropErrorKg: number
  ) => {
    if (!hasVal(wFrom) || !hasVal(wTo)) return;
    const diff = Math.round((wTo - wFrom) * 100) / 100;
    const pctChange = wFrom > 0 ? (diff / wFrom) * 100 : 0;

    if (diff >= errorGainKg || pctChange >= 35) {
      push(
        'RAPID_WEIGHT_INCREASE',
        'ERROR',
        toLabel,
        `Extreme rapid weight increase at ${toLabel} (+${diff.toFixed(2)} kg)`,
        `${fromLabel} ${wFrom.toFixed(2)} kg → ${toLabel} ${wTo.toFixed(2)} kg (+${diff.toFixed(2)} kg / +${Math.round(pctChange)}%).`,
        'Weight spiked sharply. Verify scale reading and decimal point in both stages.'
      );
    } else if (diff >= warnGainKg || pctChange >= 25) {
      push(
        'RAPID_WEIGHT_INCREASE',
        'WARNING',
        toLabel,
        `Rapid weight increase at ${toLabel} (+${diff.toFixed(2)} kg)`,
        `${fromLabel} ${wFrom.toFixed(2)} kg → ${toLabel} ${wTo.toFixed(2)} kg (+${diff.toFixed(2)} kg / +${Math.round(pctChange)}%).`,
        'Double-check weighing logbook to confirm this rapid weight gain is accurate.'
      );
    } else if (diff <= -dropErrorKg || pctChange <= -18) {
      push(
        'RAPID_WEIGHT_DROP',
        'ERROR',
        toLabel,
        `Severe weight drop at ${toLabel} (${diff.toFixed(2)} kg)`,
        `${fromLabel} ${wFrom.toFixed(2)} kg → ${toLabel} ${wTo.toFixed(2)} kg (${diff.toFixed(2)} kg / ${Math.round(pctChange)}%).`,
        'Check for a weight typo first; if accurate, flag immediately for BHS/RHU health referral.'
      );
    } else if (diff <= -dropWarnKg || pctChange <= -10) {
      push(
        'RAPID_WEIGHT_DROP',
        'WARNING',
        toLabel,
        `Noticeable weight drop at ${toLabel} (${diff.toFixed(2)} kg)`,
        `${fromLabel} ${wFrom.toFixed(2)} kg → ${toLabel} ${wTo.toFixed(2)} kg (${diff.toFixed(2)} kg / ${Math.round(pctChange)}%).`,
        'Verify weight reading and follow up on child health or illness history.'
      );
    }
  };

  // Baseline -> Midline (90d)
  checkHeightPair('Baseline', 'Midline (90d)', child.baseline.heightCm, child.midline90.heightCm, 6.0, 10.0);
  checkWeightPair('Baseline', 'Midline (90d)', child.baseline.weightKg, child.midline90.weightKg, 3.0, 5.0, 1.5, 3.0);

  // Midline (90d) -> Endline (180d)
  checkHeightPair('Midline (90d)', 'Endline (180d)', child.midline90.heightCm, child.endline180.heightCm, 6.0, 10.0);
  checkWeightPair('Midline (90d)', 'Endline (180d)', child.midline90.weightKg, child.endline180.weightKg, 3.0, 5.0, 1.5, 3.0);

  // Baseline -> Endline (180d) when Midline is missing, OR always catch Baseline > Endline height drop
  if (!hasVal(child.midline90.heightCm)) {
    checkHeightPair('Baseline', 'Endline (180d)', child.baseline.heightCm, child.endline180.heightCm, 10.0, 15.0);
  } else if (
    hasVal(child.baseline.heightCm) &&
    hasVal(child.endline180.heightCm) &&
    child.endline180.heightCm < child.baseline.heightCm - 0.1 &&
    !issues.some((i) => i.code === 'HEIGHT_DECREASE' && i.stage === 'Endline (180d)')
  ) {
    const diff = Math.round((child.endline180.heightCm - child.baseline.heightCm) * 10) / 10;
    push(
      'HEIGHT_DECREASE',
      'ERROR',
      'Endline (180d)',
      `Endline height is lower than Baseline (${diff.toFixed(1)} cm)`,
      `Baseline ${child.baseline.heightCm.toFixed(1)} cm → Endline ${child.endline180.heightCm.toFixed(1)} cm (${diff.toFixed(1)} cm).`,
      'Re-check Baseline, Midline, and Endline height measurements.'
    );
  }

  if (!hasVal(child.midline90.weightKg)) {
    checkWeightPair('Baseline', 'Endline (180d)', child.baseline.weightKg, child.endline180.weightKg, 5.5, 8.0, 2.0, 3.5);
  }

  return issues;
}

/**
 * Audits a collection of children across one or more centers for Nutritional Status (NS) data issues.
 * Returns both a flat list of issues and per-child grouped summaries sorted by severity (errors first).
 */
export function auditNsDataIssues(
  children: ChildRecord[],
  centers: Center[] = []
): {
  issues: NsDataIssue[];
  byChild: ChildNsAuditSummary[];
  errorCount: number;
  warningCount: number;
} {
  const centerMap = new Map(centers.map((c) => [c.id, c.facilityName]));
  const allIssues: NsDataIssue[] = [];
  const byChild: ChildNsAuditSummary[] = [];

  for (const child of children) {
    const cName = centerMap.get(child.centerId) || '';
    const childIssues = auditChildNsDataIssues(child, cName);
    if (childIssues.length > 0) {
      const errorCount = childIssues.filter((i) => i.severity === 'ERROR').length;
      const warningCount = childIssues.filter((i) => i.severity === 'WARNING').length;
      allIssues.push(...childIssues);
      byChild.push({
        child,
        centerName: cName,
        issues: childIssues,
        errorCount,
        warningCount,
      });
    }
  }

  // Sort: errors first, then most issues, then alphabetical name
  byChild.sort((a, b) => {
    if (b.errorCount !== a.errorCount) return b.errorCount - a.errorCount;
    if (b.issues.length !== a.issues.length) return b.issues.length - a.issues.length;
    return formatChildIntakeName(a.child).localeCompare(formatChildIntakeName(b.child));
  });

  const errorCount = allIssues.filter((i) => i.severity === 'ERROR').length;
  const warningCount = allIssues.filter((i) => i.severity === 'WARNING').length;

  return { issues: allIssues, byChild, errorCount, warningCount };
}
