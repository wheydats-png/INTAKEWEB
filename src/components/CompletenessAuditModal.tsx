import React, { useMemo } from 'react';
import { AlertCircle, CheckCircle2, Wrench, X } from 'lucide-react';
import { ChildRecord } from '../types/bnis';
import { auditCenterCompleteness, beneficiaryTypeLabel } from '../utils/formatters';

interface CompletenessAuditModalProps {
  centerName: string;
  childrenRecords: ChildRecord[];
  onFixChild: (childId: string, step: 1 | 2 | 3 | 4) => void;
  onClose: () => void;
}

export const CompletenessAuditModal: React.FC<CompletenessAuditModalProps> = ({
  centerName,
  childrenRecords,
  onFixChild,
  onClose,
}) => {
  const issues = useMemo(() => auditCenterCompleteness(childrenRecords), [childrenRecords]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-3xl rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shadow-2xl flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              BNIS Encoding Completeness Audit · {centerName}
            </h3>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
              {issues.length === 0
                ? 'All encoded children have complete required BNIS fields.'
                : `${issues.length} of ${childrenRecords.length} beneficiary records have missing required BNIS fields.`}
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

        <div className="p-6 overflow-y-auto flex-1">
          {issues.length === 0 ? (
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
          )}
        </div>
      </div>
    </div>
  );
};
