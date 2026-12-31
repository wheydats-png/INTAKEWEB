import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { Center, ChildRecord } from '../types/bnis';
import {
  auditAllDuplicates,
  auditAllPossibleSiblings,
  auditCenterCompleteness,
  beneficiaryTypeLabel,
  duplicateReasonLabel,
  formatChildIntakeName,
  formatDateInWords,
  siblingReasonLabel,
} from '../utils/formatters';
import { auditNsDataIssues, nsIssueCodeLabel } from '../utils/nsDataQuality';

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
  const [tab, setTab] = useState<'missing' | 'ns_issues' | 'duplicates' | 'siblings'>('missing');

  const issues = useMemo(() => auditCenterCompleteness(childrenRecords), [childrenRecords]);
  const nsAudit = useMemo(
    () => auditNsDataIssues(childrenRecords, allCenters),
    [childrenRecords, allCenters]
  );
  const duplicates = useMemo(
    () =>
      allChildren.length > 0 && allCenters.length > 0
        ? auditAllDuplicates(allChildren, allCenters, activeCenterId)
        : [],
    [allChildren, allCenters, activeCenterId]
  );
  const siblings = useMemo(
    () =>
      allChildren.length > 0 && allCenters.length > 0
        ? auditAllPossibleSiblings(allChildren, allCenters, activeCenterId)
        : [],
    [allChildren, allCenters, activeCenterId]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-3xl border border-[#8E9BAE] dark:border-[#35435A] bg-white dark:bg-[#19202C] shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
        <div className="px-4 py-2.5 java-dialog-titlebar flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white">
              BNIS Encoding, NS Data Issues, Duplicate &amp; Sibling Audit · {centerName}
            </h3>
            <p className="text-[11px] text-white/80">
              {issues.length} missing field(s) · {nsAudit.byChild.length} NS data issue(s) ·{' '}
              {duplicates.length} duplicate(s) · {siblings.length} possible sibling/twin link(s)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 border border-white/30 text-white hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Classic Java JTabbedPane Audit Tabs */}
        <div className="px-3 pt-2 border-b border-[#9AA7BA] dark:border-[#2B364A] bg-[#DCE2EC] dark:bg-[#141A24] flex items-end gap-1 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('missing')}
            className={`px-3 py-1.5 text-xs font-bold border-t border-l border-r whitespace-nowrap cursor-pointer -mb-px ${
              tab === 'missing'
                ? 'bg-white dark:bg-[#19202C] border-[#8E9BAE] dark:border-[#35435A] text-[#1E4D8C] dark:text-[#6DA3F5] border-b border-b-white dark:border-b-[#19202C]'
                : 'bg-[#E5EAF2] dark:bg-[#1E2634] border-[#AEB8C8] dark:border-[#2B364A] text-[#425066] dark:text-[#9AA8BE] hover:bg-[#EFF3FA]'
            }`}
          >
            Missing Fields <span className="font-mono-num">({issues.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('ns_issues')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border-t border-l border-r whitespace-nowrap cursor-pointer -mb-px ${
              tab === 'ns_issues'
                ? 'bg-white dark:bg-[#19202C] border-[#8E9BAE] dark:border-[#35435A] text-[#C62828] dark:text-[#FF9494] border-b border-b-white dark:border-b-[#19202C]'
                : 'bg-[#E5EAF2] dark:bg-[#1E2634] border-[#AEB8C8] dark:border-[#2B364A] text-[#425066] dark:text-[#9AA8BE] hover:bg-[#EFF3FA]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            NS Data Issues <span className="font-mono-num">({nsAudit.byChild.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('duplicates')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border-t border-l border-r whitespace-nowrap cursor-pointer -mb-px ${
              tab === 'duplicates'
                ? 'bg-white dark:bg-[#19202C] border-[#8E9BAE] dark:border-[#35435A] text-[#C84B2A] dark:text-[#FF9E82] border-b border-b-white dark:border-b-[#19202C]'
                : 'bg-[#E5EAF2] dark:bg-[#1E2634] border-[#AEB8C8] dark:border-[#2B364A] text-[#425066] dark:text-[#9AA8BE] hover:bg-[#EFF3FA]'
            }`}
          >
            <Copy className="w-3.5 h-3.5" />
            Possible Duplicates <span className="font-mono-num">({duplicates.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('siblings')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border-t border-l border-r whitespace-nowrap cursor-pointer -mb-px ${
              tab === 'siblings'
                ? 'bg-white dark:bg-[#19202C] border-[#8E9BAE] dark:border-[#35435A] text-[#0D7A7A] dark:text-[#8BE6E4] border-b border-b-white dark:border-b-[#19202C]'
                : 'bg-[#E5EAF2] dark:bg-[#1E2634] border-[#AEB8C8] dark:border-[#2B364A] text-[#425066] dark:text-[#9AA8BE] hover:bg-[#EFF3FA]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Siblings &amp; Twins <span className="font-mono-num">({siblings.length})</span>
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
          ) : tab === 'ns_issues' ? (
            nsAudit.byChild.length === 0 ? (
              <div className="py-10 text-center">
                <CheckCircle2 className="w-10 h-10 text-[#6B9E2E] mx-auto" />
                <p className="mt-3 text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
                  All Nutritional Status (NS) Data Verified Clean
                </p>
                <p className="mt-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                  No height decreases, rapid midline/endline jumps, swapped values, extreme WHO Z-scores,
                  or out-of-order weighing dates were found.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#CBD5E4]/70 dark:divide-[#2D394D] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl overflow-hidden">
                {nsAudit.byChild.map((row) => (
                  <div
                    key={row.child.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-2 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Activity className="w-4 h-4 text-[#D32F2F] dark:text-[#FF9494] shrink-0" />
                        <span className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
                          {formatChildIntakeName(row.child)}
                        </span>
                        <span className="text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                          {row.child.childCode} · {beneficiaryTypeLabel(row.child.beneficiaryType)}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {row.issues.map((iss) => (
                          <div key={iss.id} className="text-xs">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  iss.severity === 'ERROR'
                                    ? 'bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494]'
                                    : 'bg-[#FFF0D1] text-[#9C5900] dark:bg-[#3D2B0D] dark:text-[#FFCA6B]'
                                }`}
                              >
                                {nsIssueCodeLabel(iss.code)}
                              </span>
                              <span className="font-semibold text-[#141923] dark:text-[#EDF2FA]">
                                {iss.title}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                              {iss.detail} · {iss.suggestion}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onFixChild(row.child.id, 4)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#215195] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Fix NS (Step 4)
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : tab === 'duplicates' ? (
            duplicates.length === 0 ? (
              <div className="py-10 text-center">
                <CheckCircle2 className="w-10 h-10 text-[#6B9E2E] mx-auto" />
                <p className="mt-3 text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
                  No Duplicate Children Detected
                </p>
                <p className="mt-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                  Checked PhilSys PSNs, exact &amp; phonetic spellings, swapped first/last names, and likely DOB typos
                  across all encoded centers.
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
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                              pair.confidence === 'HIGH'
                                ? 'bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494]'
                                : 'bg-[#FFF0D1] text-[#9C5900] dark:bg-[#3D2B0D] dark:text-[#FFCA6B]'
                            }`}
                          >
                            {pair.confidence} Confidence
                          </span>
                          <span className="rounded bg-[#FFF0D1] dark:bg-[#3D2B0D] px-2 py-0.5 text-[11px] font-bold text-[#9C5900] dark:text-[#FFCA6B]">
                            {duplicateReasonLabel(pair.matchReason)}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC]">{pair.detail}</p>
                        <div className="text-xs text-[#141923] dark:text-[#EDF2FA] space-y-0.5">
                          <p>
                            <strong>Record A:</strong> {formatChildIntakeName(pair.childA)}{' '}
                            <span className="font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                              ({pair.childA.childCode})
                            </span>{' '}
                            · DOB: {formatDateInWords(pair.childA.dob) || '—'} · {pair.centerAName}
                          </p>
                          <p>
                            <strong>Record B:</strong> {formatChildIntakeName(pair.childB)}{' '}
                            <span className="font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                              ({pair.childB.childCode})
                            </span>{' '}
                            · DOB: {formatDateInWords(pair.childB.dob) || '—'} · {pair.centerBName}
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
            )
          ) : siblings.length === 0 ? (
            <div className="py-10 text-center">
              <Users className="w-10 h-10 text-[#0D7A7A] dark:text-[#8BE6E4] mx-auto" />
              <p className="mt-3 text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
                No Possible Sibling or Twin Pairs Detected
              </p>
              <p className="mt-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                Automatically links children sharing a 4Ps Household ID, Parent/Guardian name, Middle + Last Name, or
                matching DOB with different first names (twins).
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#CBD5E4]/70 dark:divide-[#2D394D] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl overflow-hidden">
              {siblings.map((pair, idx) => {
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
                        <Users className="w-4 h-4 text-[#0D7A7A] dark:text-[#8BE6E4] shrink-0" />
                        <span className="rounded bg-[#D7F3F2] dark:bg-[#123A3B] px-2 py-0.5 text-[11px] font-bold text-[#084C4C] dark:text-[#8BE6E4]">
                          {siblingReasonLabel(pair.matchReason)}
                        </span>
                        <span className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC]">
                          {pair.confidence === 'HIGH' ? 'Strong family match' : 'Probable family match'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC]">{pair.detail}</p>
                      <div className="text-xs text-[#141923] dark:text-[#EDF2FA] space-y-0.5">
                        <p>
                          <strong>Child A:</strong> {formatChildIntakeName(pair.childA)}{' '}
                          <span className="font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                            ({pair.childA.childCode})
                          </span>{' '}
                          · DOB: {formatDateInWords(pair.childA.dob) || '—'} · {pair.centerAName}
                        </p>
                        <p>
                          <strong>Child B:</strong> {formatChildIntakeName(pair.childB)}{' '}
                          <span className="font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                            ({pair.childB.childCode})
                          </span>{' '}
                          · DOB: {formatDateInWords(pair.childB.dob) || '—'} · {pair.centerBName}
                        </p>
                      </div>
                    </div>
                    {editableChildId && (
                      <button
                        type="button"
                        onClick={() => onFixChild(editableChildId, 3)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#1F2735] px-3 py-1.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Verify Family Info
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
