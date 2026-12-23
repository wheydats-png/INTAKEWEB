import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Copy, Wrench, X } from 'lucide-react';
import { Center, ChildRecord } from '../types/bnis';
import {
  auditAllDuplicates,
  auditCenterCompleteness,
  beneficiaryTypeLabel,
  duplicateReasonLabel,
  formatChildIntakeName,
} from '../utils/formatters';

interface CompletenessAuditModalProps {
  centerName: string;
  childrenRecords: ChildRecord[];
  allCenters?: Center[];
  allChildren?: ChildRecord[];
  activeCenterId?: string;
  onFixChild: (childId: string, step: 1 | 2 | 3 | 4) => void;
  onClose: () => void;
}

export const CompletenessAuditModal: React.FC<CompletenessAuditModalProps> = ({
  centerName,
  childrenRecords,
  allCenters = [],
  allChildren = [],
  activeCenterId,
  onFixChild,
  onClose,
}) => {
  const [tab, setTab] = useState<'missing' | 'duplicates'>('missing');

  const issues = useMemo(() => auditCenterCompleteness(childrenRecords), [childrenRecords]);
  const duplicates = useMemo(
    () =>
      allChildren.length > 0 && allCenters.length > 0
        ? auditAllDuplicates(allChildren, allCenters, activeCenterId)
        : [],
    [allChildren, allCenters, activeCenterId]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-3xl rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shadow-2xl flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              BNIS Encoding &amp; Duplicate Audit · {centerName}
            </h3>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
              {issues.length} completeness issue(s) · {duplicates.length} possible duplicate match(es)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Two Clean Audit Tabs */}
        <div className="px-6 pt-3 border-b border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('missing')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'missing'
                ? 'border-[#2962B2] text-[#2962B2] dark:border-[#8FB8FF] dark:text-[#8FB8FF]'
                : 'border-transparent text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#141923] dark:hover:text-white'
            }`}
          >
            Missing BNIS Fields <span className="font-mono-num">({issues.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('duplicates')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === 'duplicates'
                ? 'border-[#E05D3C] text-[#E05D3C] dark:border-[#FFA58C] dark:text-[#FFA58C]'
                : 'border-transparent text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#141923] dark:hover:text-white'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            Cross-Center Duplicates <span className="font-mono-num">({duplicates.length})</span>
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {tab === 'missing' ? (
            issues.length === 0 ? (
              <div className="py-10 text-center">
                <CheckCircle2 className="w-10 h-10 text-[#6B9E2E] mx-auto" />
                <p className="mt-3 text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
                  100% BNIS Intake Ready
                </p>
                <p className="mt-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                  Every child has valid full names, DOB, PSN, parent details, and baseline measurements.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#CBD5E4]/70 dark:divide-[#2D394D] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl overflow-hidden">
                {issues.map((item) => (
                  <div key={item.childId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-[#E05D3C] shrink-0" />
                        <span className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] truncate">
                          {item.childName}
                        </span>
                        <span className="text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                          {item.childCode} · {beneficiaryTypeLabel(item.beneficiaryType)}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {item.missingFields.map((mf, i) => (
                          <button
                            key={`${mf.field}-${i}`}
                            type="button"
                            onClick={() => onFixChild(item.childId, mf.step)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#FFF0D1] dark:bg-[#3D2B0D] px-2 py-0.5 text-[11px] font-semibold text-[#9C5900] dark:text-[#FFCA6B] hover:opacity-85 cursor-pointer"
                          >
                            {mf.field} (Step {mf.step})
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onFixChild(item.childId, item.missingFields[0].step)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#215195] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Fix Now
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : duplicates.length === 0 ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="w-10 h-10 text-[#6B9E2E] mx-auto" />
              <p className="mt-3 text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
                No Duplicate Children Detected
              </p>
              <p className="mt-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                Checked PhilSys PSN numbers, exact Name + DOB, and similar spelling across all encoded centers.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#CBD5E4]/70 dark:divide-[#2D394D] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl overflow-hidden">
              {duplicates.map((pair, idx) => {
                const editableChildId =
                  pair.childA.centerId === activeCenterId
                    ? pair.childA.id
                    : pair.childB.centerId === activeCenterId
                    ? pair.childB.id
                    : null;
                return (
                  <div
                    key={`${pair.childA.id}-${pair.childB.id}-${idx}`}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <AlertTriangle className="w-4 h-4 text-[#E05D3C] shrink-0" />
                        <span className="rounded bg-[#FFF0D1] dark:bg-[#3D2B0D] px-2 py-0.5 text-[11px] font-bold text-[#9C5900] dark:text-[#FFCA6B]">
                          {duplicateReasonLabel(pair.matchReason)}
                        </span>
                      </div>
                      <div className="text-xs text-[#141923] dark:text-[#EDF2FA] space-y-0.5">
                        <p>
                          <strong>Record A:</strong> {formatChildIntakeName(pair.childA)}{' '}
                          <span className="font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                            ({pair.childA.childCode})
                          </span>{' '}
                          · {pair.centerAName}
                        </p>
                        <p>
                          <strong>Record B:</strong> {formatChildIntakeName(pair.childB)}{' '}
                          <span className="font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                            ({pair.childB.childCode})
                          </span>{' '}
                          · {pair.centerBName}
                        </p>
                      </div>
                    </div>
                    {editableChildId && (
                      <button
                        type="button"
                        onClick={() => onFixChild(editableChildId, 1)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#215195] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Review Record
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

