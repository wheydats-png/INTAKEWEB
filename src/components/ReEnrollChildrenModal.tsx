import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Lock, Search, UserCheck, Users, X } from 'lucide-react';
import { AttendanceRecord, BeneficiaryType, Center, ChildRecord } from '../types/bnis';
import {
  RE_ENROLL_REQUIRED_FEEDING_DAYS,
  ReEnrollmentEligibility,
  evaluateReEnrollmentEligibility,
} from '../utils/feedingSchedule';
import {
  beneficiaryTypeLabel,
  calculateAgeInDays,
  formatAgeHuman,
  formatChildIntakeName,
  formatDateInWords,
  generateChildCode,
  generateId,
  normalizePsn,
  sortBeneficiariesOfficial,
} from '../utils/formatters';
import { InlineFeedbackBanner } from './StatusFeedback';

interface ReEnrollChildrenModalProps {
  targetCenter: Center;
  targetCenterChildren: ChildRecord[];
  allCenters: Center[];
  allChildren: ChildRecord[];
  allAttendance?: AttendanceRecord[];
  onClose: () => void;
  onConfirmReEnroll: (clonedChildren: ChildRecord[]) => Promise<void>;
}

function extractYearNumber(cycleYear: string): number {
  const m = cycleYear.match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : 0;
}

export const ReEnrollChildrenModal: React.FC<ReEnrollChildrenModalProps> = ({
  targetCenter,
  targetCenterChildren,
  allCenters,
  allChildren,
  allAttendance = [],
  onClose,
  onConfirmReEnroll,
}) => {
  // Candidate source centers: all other centers, prioritizing same facility/barangay and earlier cycle years
  const sourceCenters = useMemo(() => {
    const targetYr = extractYearNumber(targetCenter.cycleYear);
    const targetName = targetCenter.facilityName.trim().toLowerCase();
    const targetBrgy = targetCenter.locationBarangay.trim().toLowerCase();

    return allCenters
      .filter((c) => c.id !== targetCenter.id)
      .sort((a, b) => {
        const aSameName = a.facilityName.trim().toLowerCase() === targetName ? 1 : 0;
        const bSameName = b.facilityName.trim().toLowerCase() === targetName ? 1 : 0;
        if (aSameName !== bSameName) return bSameName - aSameName;

        const aSameBrgy = a.locationBarangay.trim().toLowerCase() === targetBrgy ? 1 : 0;
        const bSameBrgy = b.locationBarangay.trim().toLowerCase() === targetBrgy ? 1 : 0;
        if (aSameBrgy !== bSameBrgy) return bSameBrgy - aSameBrgy;

        const aYr = extractYearNumber(a.cycleYear);
        const bYr = extractYearNumber(b.cycleYear);
        const aEarlier = targetYr && aYr && aYr < targetYr ? 1 : 0;
        const bEarlier = targetYr && bYr && bYr < targetYr ? 1 : 0;
        if (aEarlier !== bEarlier) return bEarlier - aEarlier;

        if (aYr !== bYr) return bYr - aYr;
        return a.facilityName.localeCompare(b.facilityName);
      });
  }, [allCenters, targetCenter]);

  const [sourceCenterId, setSourceCenterId] = useState<string>(() => sourceCenters[0]?.id || '');
  const [search, setSearch] = useState('');
  const [eligibilityFilter, setEligibilityFilter] = useState<'ALL' | 'ELIGIBLE_ONLY'>('ALL');
  const [targetType, setTargetType] = useState<BeneficiaryType>('ORIGINAL');
  const [includeTypes, setIncludeTypes] = useState<Record<BeneficiaryType, boolean>>({
    ORIGINAL: true,
    ADDITIONAL: true,
    REPLACEMENT: true,
    TRANSFEREE: true,
    DROP_OUT: false,
  });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Lookup sets to detect children already enrolled in the target center (zero duplicates)
  const alreadyEnrolledMatchers = useMemo(() => {
    const psns = new Set<string>();
    const nameDob = new Set<string>();
    for (const c of targetCenterChildren) {
      const p = normalizePsn(c.childPsn);
      if (p.length >= 6) psns.add(p);
      const f = c.firstName.trim().toLowerCase().replace(/\s+/g, ' ');
      const l = c.lastName.trim().toLowerCase().replace(/\s+/g, ' ');
      if (f && l && c.dob) {
        nameDob.add(`${f}|${l}|${c.dob}`);
      }
    }
    return { psns, nameDob };
  }, [targetCenterChildren]);

  const isAlreadyEnrolled = (c: ChildRecord): boolean => {
    const p = normalizePsn(c.childPsn);
    if (p.length >= 6 && alreadyEnrolledMatchers.psns.has(p)) return true;
    const f = c.firstName.trim().toLowerCase().replace(/\s+/g, ' ');
    const l = c.lastName.trim().toLowerCase().replace(/\s+/g, ' ');
    if (f && l && c.dob && alreadyEnrolledMatchers.nameDob.has(`${f}|${l}|${c.dob}`)) {
      return true;
    }
    return false;
  };

  const sourceChildren = useMemo(() => {
    if (!sourceCenterId) return [];
    return sortBeneficiariesOfficial(allChildren.filter((c) => c.centerId === sourceCenterId));
  }, [allChildren, sourceCenterId]);

  // Evaluate strict re-enrollment eligibility (Endline weighing + >= 180 feeding days received)
  const eligibilityMap = useMemo(() => {
    const map = new Map<string, ReEnrollmentEligibility>();
    for (const c of sourceChildren) {
      map.set(c.id, evaluateReEnrollmentEligibility(c, allAttendance, RE_ENROLL_REQUIRED_FEEDING_DAYS));
    }
    return map;
  }, [sourceChildren, allAttendance]);

  const typeAndSearchChildren = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceChildren.filter((c) => {
      if (!includeTypes[c.beneficiaryType]) return false;
      if (!q) return true;
      return (
        formatChildIntakeName(c).toLowerCase().includes(q) ||
        c.childPsn.toLowerCase().includes(q) ||
        c.childCode.toLowerCase().includes(q)
      );
    });
  }, [sourceChildren, includeTypes, search]);

  const eligibilityCounts = useMemo(() => {
    let eligible = 0;
    let ineligible = 0;
    let enrolled = 0;
    for (const c of typeAndSearchChildren) {
      if (isAlreadyEnrolled(c)) {
        enrolled++;
      } else if (eligibilityMap.get(c.id)?.eligible) {
        eligible++;
      } else {
        ineligible++;
      }
    }
    return { eligible, ineligible, enrolled };
  }, [typeAndSearchChildren, eligibilityMap, alreadyEnrolledMatchers]);

  const filteredChildren = useMemo(() => {
    if (eligibilityFilter === 'ALL') return typeAndSearchChildren;
    return typeAndSearchChildren.filter(
      (c) => !isAlreadyEnrolled(c) && Boolean(eligibilityMap.get(c.id)?.eligible)
    );
  }, [typeAndSearchChildren, eligibilityFilter, eligibilityMap, alreadyEnrolledMatchers]);

  const availableIds = useMemo(
    () =>
      filteredChildren
        .filter((c) => !isAlreadyEnrolled(c) && Boolean(eligibilityMap.get(c.id)?.eligible))
        .map((c) => c.id),
    [filteredChildren, eligibilityMap, alreadyEnrolledMatchers]
  );

  // Auto-select ONLY eligible, non-duplicate children whenever source center changes
  useEffect(() => {
    const next = new Set<string>();
    for (const c of sourceChildren) {
      if (
        includeTypes[c.beneficiaryType] &&
        !isAlreadyEnrolled(c) &&
        Boolean(eligibilityMap.get(c.id)?.eligible)
      ) {
        next.add(c.id);
      }
    }
    setSelectedIds(next);
  }, [sourceCenterId, eligibilityMap]);

  const toggleChild = (child: ChildRecord) => {
    const elig = eligibilityMap.get(child.id);
    if (isAlreadyEnrolled(child)) {
      setErrorMsg(
        `${formatChildIntakeName(child)} is already enrolled in ${targetCenter.facilityName}.`
      );
      return;
    }
    if (!elig?.eligible) {
      setErrorMsg(
        `Cannot re-enroll ${formatChildIntakeName(child)}: ${elig?.missingReasons.join(' and ') || 'Does not meet Endline + 180 feeding days requirement'}.`
      );
      return;
    }
    setErrorMsg(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(child.id)) next.delete(child.id);
      else next.add(child.id);
      return next;
    });
  };

  const selectAllAvailable = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of availableIds) next.add(id);
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const childrenToReEnroll = useMemo(
    () =>
      sourceChildren.filter(
        (c) =>
          selectedIds.has(c.id) &&
          includeTypes[c.beneficiaryType] &&
          !isAlreadyEnrolled(c) &&
          Boolean(eligibilityMap.get(c.id)?.eligible)
      ),
    [sourceChildren, selectedIds, includeTypes, eligibilityMap, alreadyEnrolledMatchers]
  );

  const selectedSourceCenter = sourceCenters.find((c) => c.id === sourceCenterId) || null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (childrenToReEnroll.length === 0) {
      setErrorMsg(
        'Select at least one eligible child who has completed Endline (180d) weighing and 180 feeding days.'
      );
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      const existingCodes = new Set(allChildren.map((c) => c.childCode));
      const now = new Date().toISOString();
      const cloned: ChildRecord[] = childrenToReEnroll.map((c) => {
        const nextCode = generateChildCode(existingCodes);
        existingCodes.add(nextCode);
        return {
          ...c,
          id: generateId('child'),
          centerId: targetCenter.id,
          childCode: nextCode,
          beneficiaryType: targetType,
          bnisEncoded: false,
          baseline: { date: '', heightCm: null, weightKg: null },
          midline90: { date: '', heightCm: null, weightKg: null },
          endline180: { date: '', heightCm: null, weightKg: null },
          referralStatus: 'NONE',
          referralDate: undefined,
          referralFacility: undefined,
          referralNotes: undefined,
          previousFeedingDays: undefined,
          previousCenterName: undefined,
          createdAt: now,
          updatedAt: now,
        };
      });
      await onConfirmReEnroll(cloned);
    } catch {
      setErrorMsg('Could not complete re-enrollment. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#D7F3F2] dark:bg-[#123A3B] text-[#084C4C] dark:text-[#8BE6E4] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA] truncate">
                Re-Enroll Eligible Children from Previous Cycle
              </h2>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] truncate">
                Target Center:{' '}
                <strong className="text-[#141923] dark:text-[#EDF2FA]">
                  {targetCenter.facilityName}
                </strong>{' '}
                ({targetCenter.cycleYear})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {sourceCenters.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-xl bg-[#DCE9FF] dark:bg-[#1A335C] text-[#2962B2] dark:text-[#8FB8FF] flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
              No Previous Cycle Center Found Yet
            </h3>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] max-w-md mx-auto leading-relaxed">
              To re-enroll children from a previous cycle year, keep your previous cycle center saved
              in this system (or import its backup first), then open your new cycle center and click{' '}
              <strong>Re-Enroll Prev. Cycle</strong>.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleConfirm(e)} className="flex flex-col flex-1 min-h-0">
            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              {/* Mandatory Eligibility Requirement Banner */}
              <div className="rounded-lg border border-[#2962B2]/35 bg-[#EBF2FC]/70 dark:bg-[#1A335C]/40 px-4 py-3 flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF] shrink-0 mt-0.5" />
                <div className="text-[#141923] dark:text-[#EDF2FA] leading-relaxed">
                  <strong className="font-bold">Re-Enrollment Eligibility Rules:</strong> A child must
                  first have a completed{' '}
                  <strong className="text-[#2962B2] dark:text-[#8FB8FF]">
                    Endline (180d) Height &amp; Weight
                  </strong>{' '}
                  AND at least{' '}
                  <strong className="text-[#6B9E2E] dark:text-[#A8D96B]">
                    {RE_ENROLL_REQUIRED_FEEDING_DAYS} feeding days received
                  </strong>{' '}
                  (absent days excluded; transferee previous-center days included) before they can be
                  re-enrolled.
                </div>
              </div>

              {errorMsg && (
                <InlineFeedbackBanner
                  variant="error"
                  title="Not Eligible"
                  message={errorMsg}
                  onDismiss={() => setErrorMsg(null)}
                />
              )}

              {childrenToReEnroll.length > 0 && !errorMsg && (
                <InlineFeedbackBanner
                  variant="success"
                  title="Ready to Re-Enroll"
                  message={`${childrenToReEnroll.length} eligible child${
                    childrenToReEnroll.length === 1 ? '' : 'ren'
                  } passed both Endline (180d) and ${RE_ENROLL_REQUIRED_FEEDING_DAYS} feeding day checks.`}
                />
              )}

              {/* Source Center & Target Status */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-8">
                  <label className="block text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] mb-1.5">
                    Select Previous Cycle / Source Center
                  </label>
                  <select
                    value={sourceCenterId}
                    onChange={(e) => setSourceCenterId(e.target.value)}
                    className="w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                  >
                    {sourceCenters.map((sc) => {
                      const scChildren = allChildren.filter((c) => c.centerId === sc.id);
                      const eligibleCnt = scChildren.filter(
                        (c) =>
                          evaluateReEnrollmentEligibility(
                            c,
                            allAttendance,
                            RE_ENROLL_REQUIRED_FEEDING_DAYS
                          ).eligible
                      ).length;
                      return (
                        <option key={sc.id} value={sc.id}>
                          [{sc.cycleYear}] {sc.facilityName} — {sc.locationBarangay},{' '}
                          {sc.cityMunicipality} ({eligibleCnt}/{scChildren.length} eligible)
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] mb-1.5">
                    Enroll Into Status
                  </label>
                  <select
                    value={targetType}
                    onChange={(e) => setTargetType(e.target.value as BeneficiaryType)}
                    className="w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                  >
                    <option value="ORIGINAL">Original (Standard Re-Enroll)</option>
                    <option value="ADDITIONAL">Additional</option>
                    <option value="TRANSFEREE">Transferee (From Another Center)</option>
                    <option value="REPLACEMENT">Replacement</option>
                  </select>
                </div>
              </div>

              {/* Source Status Filters + Eligibility View Toggle + Search */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
                      Show from source:
                    </span>
                    {(
                      ['ORIGINAL', 'ADDITIONAL', 'REPLACEMENT', 'TRANSFEREE', 'DROP_OUT'] as BeneficiaryType[]
                    ).map((t) => {
                      const cnt = sourceChildren.filter((c) => c.beneficiaryType === t).length;
                      return (
                        <label
                          key={t}
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                            includeTypes[t]
                              ? 'border-[#2962B2] bg-[#DCE9FF]/50 dark:bg-[#1A335C]/60 text-[#141923] dark:text-[#EDF2FA]'
                              : 'border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={includeTypes[t]}
                            onChange={(e) =>
                              setIncludeTypes((prev) => ({ ...prev, [t]: e.target.checked }))
                            }
                            className="accent-[#2962B2]"
                          />
                          <span>
                            {beneficiaryTypeLabel(t)} ({cnt})
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {/* Eligibility Toggle */}
                  <div className="inline-flex rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] p-0.5 bg-[#F8FAFD] dark:bg-[#11161F] text-[11px]">
                    <button
                      type="button"
                      onClick={() => setEligibilityFilter('ALL')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        eligibilityFilter === 'ALL'
                          ? 'bg-[#2962B2] text-white'
                          : 'text-[#4B5669] dark:text-[#9AA7BC]'
                      }`}
                    >
                      All ({typeAndSearchChildren.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setEligibilityFilter('ELIGIBLE_ONLY')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        eligibilityFilter === 'ELIGIBLE_ONLY'
                          ? 'bg-[#6B9E2E] text-white'
                          : 'text-[#4B5669] dark:text-[#9AA7BC]'
                      }`}
                    >
                      Eligible Only ({eligibilityCounts.eligible})
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#4B5669] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter children by name, PhilSys PSN, or code..."
                      className="w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] pl-8 pr-3 py-1.5 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-xs">
                    <span className="font-mono-num text-[11px] text-[#4B5669] dark:text-[#9AA7BC]">
                      <strong className="text-[#6B9E2E] dark:text-[#A8D96B]">
                        {eligibilityCounts.eligible}
                      </strong>{' '}
                      eligible ·{' '}
                      <strong className="text-[#D32F2F] dark:text-[#FCA5A5]">
                        {eligibilityCounts.ineligible}
                      </strong>{' '}
                      not ready
                    </span>
                    <span className="text-[#CBD5E4] dark:text-[#2D394D]">|</span>
                    <button
                      type="button"
                      onClick={selectAllAvailable}
                      disabled={availableIds.length === 0}
                      className="font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline disabled:opacity-40 cursor-pointer"
                    >
                      Select Eligible ({availableIds.length})
                    </button>
                    <span className="text-[#CBD5E4] dark:text-[#2D394D]">|</span>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="font-medium text-[#4B5669] dark:text-[#9AA7BC] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              </div>

              {/* Selectable Children List */}
              <div className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] overflow-hidden">
                <div className="max-h-72 overflow-y-auto divide-y divide-[#CBD5E4]/60 dark:divide-[#2D394D]/70">
                  {filteredChildren.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                      {eligibilityFilter === 'ELIGIBLE_ONLY'
                        ? `No children in ${
                            selectedSourceCenter?.facilityName || 'the selected center'
                          } have completed both Endline (180d) weighing and ${RE_ENROLL_REQUIRED_FEEDING_DAYS} feeding days yet.`
                        : `No children match the current filter in ${
                            selectedSourceCenter?.facilityName || 'the selected center'
                          }.`}
                    </div>
                  ) : (
                    filteredChildren.map((child) => {
                      const enrolled = isAlreadyEnrolled(child);
                      const elig =
                        eligibilityMap.get(child.id) ||
                        evaluateReEnrollmentEligibility(
                          child,
                          allAttendance,
                          RE_ENROLL_REQUIRED_FEEDING_DAYS
                        );
                      const locked = enrolled || !elig.eligible;
                      const checked = !locked && selectedIds.has(child.id);
                      const ageDays = calculateAgeInDays(child.dob);

                      return (
                        <label
                          key={child.id}
                          onClick={(e) => {
                            if (locked) {
                              e.preventDefault();
                              toggleChild(child);
                            }
                          }}
                          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors ${
                            locked
                              ? 'bg-[#F8FAFD] dark:bg-[#11161F]/65 opacity-80 cursor-not-allowed'
                              : checked
                              ? 'bg-[#DCE9FF]/25 dark:bg-[#1A335C]/30 cursor-pointer'
                              : 'hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]/50 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={checked}
                              onChange={() => toggleChild(child)}
                              className="w-4 h-4 mt-0.5 accent-[#2962B2] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-[#141923] dark:text-[#EDF2FA] truncate">
                                  {formatChildIntakeName(child)}
                                </span>
                                <span className="text-[11px] font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                                  ({child.sex})
                                </span>
                                {enrolled ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-[#E1F3C6] dark:bg-[#243812] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F3806] dark:text-[#A8D96B]">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Already Enrolled
                                  </span>
                                ) : elig.eligible ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-[#E1F3C6] dark:bg-[#243812] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F3806] dark:text-[#A8D96B]">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Eligible
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded bg-[#FFE0DF] dark:bg-[#441618] px-1.5 py-0.5 text-[10px] font-semibold text-[#B71C1C] dark:text-[#FF9494]">
                                    <Lock className="w-3 h-3" />
                                    Not Eligible Yet
                                  </span>
                                )}
                              </div>

                              <div className="mt-0.5 text-[11px] text-[#4B5669] dark:text-[#9AA7BC] flex flex-wrap items-center gap-x-2">
                                <span>DOB: {formatDateInWords(child.dob) || '—'}</span>
                                <span>·</span>
                                <span className="font-mono-num">Age: {formatAgeHuman(ageDays)}</span>
                                {child.childPsn && (
                                  <>
                                    <span>·</span>
                                    <span className="font-mono-num">PSN: {child.childPsn}</span>
                                  </>
                                )}
                              </div>

                              {/* Eligibility Criteria Status Strip */}
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-num">
                                <span
                                  className={
                                    elig.hasEndline
                                      ? 'font-semibold text-[#6B9E2E] dark:text-[#A8D96B]'
                                      : 'font-semibold text-[#D32F2F] dark:text-[#FCA5A5]'
                                  }
                                >
                                  {elig.hasEndline ? '✓ Endline Recorded' : '✕ Missing Endline (180d)'}
                                </span>
                                <span
                                  className={
                                    elig.hasRequiredFeedingDays
                                      ? 'font-semibold text-[#6B9E2E] dark:text-[#A8D96B]'
                                      : 'font-semibold text-[#B45309] dark:text-[#FCD34D]'
                                  }
                                >
                                  {elig.hasRequiredFeedingDays ? '✓' : '✕'} Feeding:{' '}
                                  {elig.totalFeedingDays}/{elig.requiredFeedingDays} days
                                  {elig.previousCenterDays > 0
                                    ? ` (${elig.previousCenterDays} prev + ${elig.currentCenterDays} here)`
                                    : ''}
                                </span>
                              </div>
                            </div>
                          </div>

                          <span className="text-[11px] font-medium text-[#4B5669] dark:text-[#9AA7BC] shrink-0">
                            {beneficiaryTypeLabel(child.beneficiaryType)}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Safety note */}
              <div className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-4 py-3 text-[11px] text-[#4B5669] dark:text-[#9AA7BC] leading-relaxed">
                Eligible re-enrolled children keep their full profile, Date of Birth, PhilSys PSN,
                Parent/Guardian, 4Ps, and PES details, receive new child codes, and start fresh with
                empty Baseline / 90d / 180d weighings. Your previous cycle archive stays 100%
                untouched.
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold font-mono-num text-[#141923] dark:text-[#EDF2FA]">
                {childrenToReEnroll.length} eligible child(ren) selected →{' '}
                {beneficiaryTypeLabel(targetType)}
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-4 py-2 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || childrenToReEnroll.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {saving
                    ? 'Re-Enrolling...'
                    : `Re-Enroll ${childrenToReEnroll.length} Eligible Child${
                        childrenToReEnroll.length === 1 ? '' : 'ren'
                      }`}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
