import React, { useMemo, useState } from 'react';
import { CalendarSync, Check, X } from 'lucide-react';
import { BeneficiaryType, Center, ChildRecord } from '../types/bnis';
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

interface RollForwardModalProps {
  center: Center;
  centerChildren: ChildRecord[];
  allChildren: ChildRecord[];
  onClose: () => void;
  onConfirmRollForward: (newCenter: Center, clonedChildren: ChildRecord[]) => Promise<void>;
}

export const RollForwardModal: React.FC<RollForwardModalProps> = ({
  center,
  centerChildren,
  allChildren,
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
  const [showChildList, setShowChildList] = useState(false);
  const [saving, setSaving] = useState(false);

  const sortedChildren = useMemo(
    () => sortBeneficiariesOfficial(centerChildren),
    [centerChildren]
  );

  const eligibleChildren = useMemo(
    () => sortedChildren.filter((c) => includeTypes[c.beneficiaryType]),
    [sortedChildren, includeTypes]
  );

  const selectedChildren = useMemo(
    () => eligibleChildren.filter((c) => !excludedIds.has(c.id)),
    [eligibleChildren, excludedIds]
  );

  const toggleChildExcluded = (id: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCycleYear.trim() || !facilityName.trim()) return;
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
          createdAt: now,
          updatedAt: now,
        };
      });

      await onConfirmRollForward(newCenter, clonedChildren);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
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
              Include Continuing Beneficiaries From:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(['ORIGINAL', 'ADDITIONAL', 'REPLACEMENT', 'TRANSFEREE', 'DROP_OUT'] as BeneficiaryType[]).map((type) => {
                const count = centerChildren.filter((c) => c.beneficiaryType === type).length;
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
                      {beneficiaryTypeLabel(type)} ({count})
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Inspect & uncheck individual graduating children */}
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#141923] dark:text-[#F4F7FC] font-mono-num">
                {selectedChildren.length} of {eligibleChildren.length} children will carry over as Original
              </span>
              {eligibleChildren.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowChildList((p) => !p)}
                  className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                >
                  {showChildList ? 'Hide checklist' : 'Uncheck graduating children'}
                </button>
              )}
            </div>

            {showChildList && eligibleChildren.length > 0 && (
              <div className="mt-2 max-h-44 overflow-y-auto border border-[#CBD5E4] dark:border-[#2D394D] rounded-lg divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                {eligibleChildren.map((c) => {
                  const checked = !excludedIds.has(c.id);
                  return (
                    <label
                      key={c.id}
                      className="flex items-center justify-between px-3 py-1.5 text-xs hover:bg-[#F6F9FD] dark:hover:bg-[#222B3B] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 text-[#141923] dark:text-[#F4F7FC]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChildExcluded(c.id)}
                        />
                        {formatChildIntakeName(c)}
                      </span>
                      <span className="text-[#4B5669] dark:text-[#A3B0C5]">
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
            <p>• Your existing <strong>{center.cycleYear}</strong> center and records stay 100% untouched for archives.</p>
            <p>• Carried-over children keep their Name, Sex, DOB, PhilSys PSN, Parent & PES details, get fresh child codes, and start with empty Baseline / 90d / 180d weighings and BNIS status reset.</p>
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
              {saving ? 'Rolling Forward…' : `Create ${targetCycleYear} Center (${selectedChildren.length} Children)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
