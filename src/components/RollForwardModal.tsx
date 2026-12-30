import React, { useMemo, useState } from 'react';
import { AlertCircle, CalendarSync, Check, Lock, X } from 'lucide-react';
import { AttendanceRecord, BeneficiaryType, Center, ChildRecord } from '../types/bnis';
import {
  RE_ENROLL_REQUIRED_FEEDING_DAYS,
  ReEnrollmentEligibility,
  evaluateReEnrollmentEligibility,
} from '../utils/feedingSchedule';
import {
  beneficiaryTypeLabel,
  formatChildIntakeName,
  formatDateInWords,
  generateChildCode,
  generateId,
  nextCycleYearLabel,
  sortBeneficiariesOfficial,
  todayIsoDate,
} from '../utils/formatters';
import { InlineFeedbackBanner } from './StatusFeedback';

interface RollForwardModalProps {
  center: Center;
  centerChildren: ChildRecord[];
  allChildren: ChildRecord[];
  allAttendance?: AttendanceRecord[];
  onClose: () => void;
  onConfirmRollForward: (newCenter: Center, clonedChildren: ChildRecord[]) => Promise<void>;
}

export const RollForwardModal: React.FC<RollForwardModalProps> = ({
  center,
  centerChildren,
  allChildren,
  allAttendance = [],
  onClose,
  onConfirmRollForward,
}) => {
  const [targetCycleYear, setTargetCycleYear] = useState<string>(nextCycleYearLabel(center.cycleYear));
  const [facilityName, setFacilityName] = useState<string>(center.facilityName);
  const [cdwName, setCdwName] = useState<string>(center.cdwName);
  const [includeTypes, setIncludeTypes] = useState<Record<BeneficiaryType, boolean>>({
    ORIGINAL: true,
    ADDITIONAL: true,
    REPLACEMENT: true,
    TRANSFEREE: true,
    DROP_OUT: false,
  });
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [showChildList, setShowChildList] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sortedChildren = useMemo(
    () => sortBeneficiariesOfficial(centerChildren),
    [centerChildren]
  );

  const eligibilityMap = useMemo(() => {
    const map = new Map<string, ReEnrollmentEligibility>();
    for (const c of sortedChildren) {
      map.set(c.id, evaluateReEnrollmentEligibility(c, allAttendance, RE_ENROLL_REQUIRED_FEEDING_DAYS));
    }
    return map;
  }, [sortedChildren, allAttendance]);

  const typeMatchedChildren = useMemo(
    () => sortedChildren.filter((c) => includeTypes[c.beneficiaryType]),
    [sortedChildren, includeTypes]
  );

  const eligibleChildren = useMemo(
    () => typeMatchedChildren.filter((c) => Boolean(eligibilityMap.get(c.id)?.eligible)),
    [typeMatchedChildren, eligibilityMap]
  );

  const ineligibleCount = Math.max(0, typeMatchedChildren.length - eligibleChildren.length);

  const selectedChildren = useMemo(
    () => eligibleChildren.filter((c) => !excludedIds.has(c.id)),
    [eligibleChildren, excludedIds]
  );

  const toggleChildExcluded = (child: ChildRecord) => {
    const elig = eligibilityMap.get(child.id);
    if (!elig?.eligible) {
      setErrorMsg(
        `Cannot carry over ${formatChildIntakeName(child)}: ${elig?.missingReasons.join(' and ') || 'Requires Endline (180d) and 180 feeding days'}.`
      );
      return;
    }
    setErrorMsg(null);
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(child.id)) next.delete(child.id);
      else next.add(child.id);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCycleYear.trim()) {
      setErrorMsg('Please enter the Target Cycle Year (e.g., CY 2027).');
      return;
    }
    if (!facilityName.trim()) {
      setErrorMsg('Please enter the New Cycle Facility Name.');
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const today = todayIsoDate();
      const newCenterId = generateId('center');
      const newCenter: Center = {
        ...center,
        id: newCenterId,
        cycleYear: targetCycleYear.trim(),
        facilityName: facilityName.trim(),
        cdwName: cdwName.trim(),
        feedingStartDate: undefined,
        feedingEndDate: undefined,
        preparedByDate: today,
        notedByDate: today,
        approvedByDate: today,
        createdAt: now,
        updatedAt: now,
      };

      const existingCodes = new Set(allChildren.map((c) => c.childCode));
      const clonedChildren: ChildRecord[] = selectedChildren.map((c) => {
        const nextCode = generateChildCode(existingCodes);
        existingCodes.add(nextCode);
        return {
          ...c,
          id: generateId('child'),
          centerId: newCenterId,
          childCode: nextCode,
          beneficiaryType: 'ORIGINAL',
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

      await onConfirmRollForward(newCenter, clonedChildren);
    } catch {
      setErrorMsg('Could not roll forward center. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CalendarSync className="w-5 h-5 text-[#2962B2] dark:text-[#8FB8FF]" />
            <div>
              <h2 className="text-base font-bold text-[#141923] dark:text-[#F4F7FC]">
                Roll Forward Center to Next Cycle Year
              </h2>
              <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
                Source: {center.facilityName} ({center.cycleYear})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Mandatory Eligibility Requirement Banner */}
          <div className="rounded-lg border border-[#2962B2]/35 bg-[#EBF2FC]/70 dark:bg-[#1A335C]/40 px-3.5 py-2.5 flex items-start gap-2 text-xs">
            <AlertCircle className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF] shrink-0 mt-0.5" />
            <div className="text-[#141923] dark:text-[#F4F7FC] leading-relaxed">
              <strong>Re-Enrollment Rule:</strong> Only children with a completed{' '}
              <strong>Endline (180d) Height &amp; Weight</strong> AND at least{' '}
              <strong>{RE_ENROLL_REQUIRED_FEEDING_DAYS} feeding days received</strong> are eligible
              to carry over automatically. You can still create the new cycle center now and re-enroll
              remaining children later once they qualify.
            </div>
          </div>

          {errorMsg && (
            <InlineFeedbackBanner
              variant="error"
              title="Cannot Carry Over"
              message={errorMsg}
              onDismiss={() => setErrorMsg(null)}
            />
          )}

          {selectedChildren.length > 0 && !errorMsg && (
            <InlineFeedbackBanner
              variant="success"
              title="Eligible Ready"
              message={`${selectedChildren.length} eligible child${
                selectedChildren.length === 1 ? '' : 'ren'
              } met Endline (180d) + ${RE_ENROLL_REQUIRED_FEEDING_DAYS} feeding day requirements and will roll forward.`}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1">
                Target Cycle Year *
              </label>
              <input
                type="text"
                required
                value={targetCycleYear}
                onChange={(e) => setTargetCycleYear(e.target.value)}
                placeholder="CY 2027"
                className="w-full h-9 px-3 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-sm font-semibold text-[#141923] dark:text-[#F4F7FC]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1">
                CDW / SNP Worker
              </label>
              <input
                type="text"
                value={cdwName}
                onChange={(e) => setCdwName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-sm text-[#141923] dark:text-[#F4F7FC]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1">
              New Cycle Facility Name *
            </label>
            <input
              type="text"
              required
              value={facilityName}
              onChange={(e) => setFacilityName(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-sm text-[#141923] dark:text-[#F4F7FC]"
            />
          </div>

          {/* Beneficiary list checkboxes */}
          <div>
            <p className="text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-2">
              Include Continuing Eligible Beneficiaries From:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                ['ORIGINAL', 'ADDITIONAL', 'REPLACEMENT', 'TRANSFEREE', 'DROP_OUT'] as BeneficiaryType[]
              ).map((type) => {
                const typeKids = centerChildren.filter((c) => c.beneficiaryType === type);
                const eligCnt = typeKids.filter((c) =>
                  Boolean(eligibilityMap.get(c.id)?.eligible)
                ).length;
                return (
                  <label
                    key={type}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                      includeTypes[type]
                        ? 'bg-[#EBF2FC] dark:bg-[#222B3B] border-[#2962B2] dark:border-[#8FB8FF] text-[#141923] dark:text-[#F4F7FC]'
                        : 'bg-[#F6F9FD] dark:bg-[#141A24] border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={includeTypes[type]}
                      onChange={(e) =>
                        setIncludeTypes((prev) => ({ ...prev, [type]: e.target.checked }))
                      }
                    />
                    <span>
                      {beneficiaryTypeLabel(type)} ({eligCnt}/{typeKids.length})
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Inspect eligible & ineligible children */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#141923] dark:text-[#F4F7FC] font-mono-num">
                <span className="text-[#6B9E2E] dark:text-[#A8D96B]">
                  {selectedChildren.length} of {eligibleChildren.length} eligible
                </span>{' '}
                will carry over as Original
                {ineligibleCount > 0 ? (
                  <span className="text-[#D32F2F] dark:text-[#FCA5A5] font-normal">
                    {' '}
                    · {ineligibleCount} locked (missing Endline or &lt;180d)
                  </span>
                ) : null}
              </span>
              {typeMatchedChildren.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowChildList((p) => !p)}
                  className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                >
                  {showChildList ? 'Hide checklist' : 'Inspect checklist'}
                </button>
              )}
            </div>

            {showChildList && typeMatchedChildren.length > 0 && (
              <div className="mt-2 max-h-48 overflow-y-auto border border-[#CBD5E4] dark:border-[#2D394D] rounded-lg divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                {typeMatchedChildren.map((c) => {
                  const elig =
                    eligibilityMap.get(c.id) ||
                    evaluateReEnrollmentEligibility(c, allAttendance, RE_ENROLL_REQUIRED_FEEDING_DAYS);
                  const checked = elig.eligible && !excludedIds.has(c.id);
                  return (
                    <label
                      key={c.id}
                      onClick={(e) => {
                        if (!elig.eligible) {
                          e.preventDefault();
                          toggleChildExcluded(c);
                        }
                      }}
                      className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                        elig.eligible
                          ? 'hover:bg-[#F6F9FD] dark:hover:bg-[#222B3B] cursor-pointer'
                          : 'bg-[#F8FAFD] dark:bg-[#11161F]/65 opacity-75 cursor-not-allowed'
                      }`}
                    >
                      <span className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          disabled={!elig.eligible}
                          checked={checked}
                          onChange={() => toggleChildExcluded(c)}
                          className="mt-0.5 shrink-0"
                        />
                        <span className="min-w-0">
                          <span className="font-semibold text-[#141923] dark:text-[#F4F7FC] flex items-center gap-1.5 flex-wrap">
                            {formatChildIntakeName(c)}
                            {!elig.eligible && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-[#FFE0DF] dark:bg-[#441618] px-1.5 py-0.5 text-[10px] font-semibold text-[#B71C1C] dark:text-[#FF9494]">
                                <Lock className="w-2.5 h-2.5" />
                                Not Eligible
                              </span>
                            )}
                          </span>
                          <span className="block text-[11px] font-mono-num text-[#4B5669] dark:text-[#A3B0C5]">
                            {elig.hasEndline ? '✓ Endline' : '✕ No Endline'} · Feeding:{' '}
                            {elig.totalFeedingDays}/{elig.requiredFeedingDays}d
                          </span>
                        </span>
                      </span>
                      <span className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] shrink-0">
                        {formatDateInWords(c.dob) || 'No DOB'} · {beneficiaryTypeLabel(c.beneficiaryType)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Safety summary */}
          <div className="text-xs text-[#4B5669] dark:text-[#A3B0C5] bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] rounded-lg p-3 space-y-1">
            <p className="font-semibold text-[#141923] dark:text-[#F4F7FC]">What happens on Roll-Forward:</p>
            <p>
              • Your existing <strong>{center.cycleYear}</strong> center and records stay 100%
              untouched for archives.
            </p>
            <p>
              • Eligible carried-over children keep their Name, Sex, DOB, PhilSys PSN, Parent &amp;
              PES details, get fresh child codes, and start with empty Baseline / 90d / 180d weighings
              and BNIS status reset.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {saving
                ? 'Rolling Forward…'
                : `Create ${targetCycleYear} Center (${selectedChildren.length} Eligible)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
