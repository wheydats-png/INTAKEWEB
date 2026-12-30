import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Search, UserCheck, Users, X } from 'lucide-react';
import { BeneficiaryType, Center, ChildRecord } from '../types/bnis';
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

interface ReEnrollChildrenModalProps {
  targetCenter: Center;
  targetCenterChildren: ChildRecord[];
  allCenters: Center[];
  allChildren: ChildRecord[];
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
  const [targetType, setTargetType] = useState<BeneficiaryType>('ORIGINAL');
  const [includeTypes, setIncludeTypes] = useState<Record<BeneficiaryType, boolean>>({
    ORIGINAL: true,
    ADDITIONAL: true,
    REPLACEMENT: true,
    TRANSFEREE: true,
    DROP_OUT: false,
  });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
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

  const filteredChildren = useMemo(() => {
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

  const availableIds = useMemo(
    () => filteredChildren.filter((c) => !isAlreadyEnrolled(c)).map((c) => c.id),
    [filteredChildren, alreadyEnrolledMatchers]
  );

  // Auto-select all available non-duplicate children whenever source center changes
  useEffect(() => {
    const next = new Set<string>();
    for (const c of sourceChildren) {
      if (includeTypes[c.beneficiaryType] && !isAlreadyEnrolled(c)) {
        next.add(c.id);
      }
    }
    setSelectedIds(next);
  }, [sourceCenterId]);

  const toggleChild = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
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
        (c) => selectedIds.has(c.id) && includeTypes[c.beneficiaryType] && !isAlreadyEnrolled(c)
      ),
    [sourceChildren, selectedIds, includeTypes, alreadyEnrolledMatchers]
  );

  const selectedSourceCenter = sourceCenters.find((c) => c.id === sourceCenterId) || null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (childrenToReEnroll.length === 0) return;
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
          createdAt: now,
          updatedAt: now,
        };
      });
      await onConfirmReEnroll(cloned);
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
                Re-Enroll Children from Previous Cycle Year
              </h2>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] truncate">
                Target Center: <strong className="text-[#141923] dark:text-[#EDF2FA]">{targetCenter.facilityName}</strong> ({targetCenter.cycleYear})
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
              To re-enroll children from a previous cycle year, keep your previous cycle center saved in this system (or import its backup first), then open your new cycle center and click <strong>Re-Enroll Prev. Cycle</strong>.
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
                      const count = allChildren.filter((c) => c.centerId === sc.id).length;
                      return (
                        <option key={sc.id} value={sc.id}>
                          [{sc.cycleYear}] {sc.facilityName} — {sc.locationBarangay}, {sc.cityMunicipality} ({count} children)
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

              {/* Source Status Filters + Search */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
                    Show from source:
                  </span>
                  {(['ORIGINAL', 'ADDITIONAL', 'REPLACEMENT', 'TRANSFEREE', 'DROP_OUT'] as BeneficiaryType[]).map(
                    (t) => {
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
                    }
                  )}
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
                    <button
                      type="button"
                      onClick={selectAllAvailable}
                      className="font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                    >
                      Select All Available ({availableIds.length})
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
                      No children match the current filter in{' '}
                      {selectedSourceCenter?.facilityName || 'the selected center'}.
                    </div>
                  ) : (
                    filteredChildren.map((child) => {
                      const enrolled = isAlreadyEnrolled(child);
                      const checked = !enrolled && selectedIds.has(child.id);
                      const ageDays = calculateAgeInDays(child.dob);

                      return (
                        <label
                          key={child.id}
                          className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors ${
                            enrolled
                              ? 'bg-[#F8FAFD] dark:bg-[#11161F]/60 opacity-65 cursor-not-allowed'
                              : checked
                              ? 'bg-[#DCE9FF]/25 dark:bg-[#1A335C]/30 cursor-pointer'
                              : 'hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]/50 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <input
                              type="checkbox"
                              disabled={enrolled}
                              checked={checked}
                              onChange={() => toggleChild(child.id)}
                              className="w-4 h-4 accent-[#2962B2] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-[#141923] dark:text-[#EDF2FA] truncate">
                                  {formatChildIntakeName(child)}
                                </span>
                                <span className="text-[11px] font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                                  ({child.sex})
                                </span>
                                {enrolled && (
                                  <span className="inline-flex items-center gap-1 rounded bg-[#E1F3C6] dark:bg-[#243812] px-1.5 py-0.5 text-[10px] font-semibold text-[#1F3806] dark:text-[#A8D96B]">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Already Enrolled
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
                Re-enrolled children keep their full profile, Date of Birth, PhilSys PSN, Parent/Guardian, 4Ps, and PES details, receive new child codes, and start fresh with empty Baseline / 90d / 180d weighings. Your previous cycle archive stays 100% untouched.
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold font-mono-num text-[#141923] dark:text-[#EDF2FA]">
                {childrenToReEnroll.length} child(ren) selected → {beneficiaryTypeLabel(targetType)}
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
                    : `Re-Enroll ${childrenToReEnroll.length} Child${childrenToReEnroll.length === 1 ? '' : 'ren'}`}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
