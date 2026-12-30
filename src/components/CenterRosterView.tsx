import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Keyboard,
  MoreHorizontal,
  Plus,
  Printer,
  Scale,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
} from 'lucide-react';
import { AttendanceRecord, BeneficiaryType, Center, ChildRecord } from '../types/bnis';
import { getFacilityFeedingSummary } from '../utils/feedingSchedule';
import {
  auditAllDuplicates,
  auditAllPossibleSiblings,
  auditCenterCompleteness,
  beneficiaryTypeLabel,
  calculateAgeInDays,
  duplicateReasonLabel,
  formatChildIntakeName,
  formatDateInWords,
  formatDswdDate,
  formatParentIntakeName,
  siblingReasonLabel,
  sortBeneficiariesOfficial,
} from '../utils/formatters';
import { auditNsDataIssues } from '../utils/nsDataQuality';
import { evaluateChildWho, whoSeverityClasses } from '../utils/whoGrowth';

type RosterTab = BeneficiaryType | 'ALL';
type NsFilter =
  | 'ALL'
  | 'AT_RISK'
  | 'NS_DATA_ISSUES'
  | 'MISSING_BASELINE'
  | 'PENDING_MIDLINE'
  | 'PENDING_ENDLINE';

interface CenterRosterViewProps {
  center: Center;
  childrenRecords: ChildRecord[];
  allCenters?: Center[];
  allChildren?: ChildRecord[];
  attendanceRecords?: AttendanceRecord[];
  onBack: () => void;
  onEditCenter: () => void;
  onNewChild: (defaultType: BeneficiaryType) => void;
  onEditChild: (child: ChildRecord, step?: 1 | 2 | 3 | 4) => void;
  onAddSibling: (templateChild: ChildRecord) => void;
  onChangeStatus: (child: ChildRecord, nextType: BeneficiaryType) => Promise<void>;
  onDeleteChild: (child: ChildRecord) => void;
  onOpenBatchWeighing: () => void;
  onOpenFastBatch: () => void;
  onOpenFeedingAttendance: () => void;
  onOpenRecovery: () => void;
  onOpenBnisTracker: () => void;
  onOpenAudit: () => void;
  onOpenReEnroll: () => void;
  onQuickPrintList: (listType: BeneficiaryType) => void;
  attendanceDaysCount?: number;
}

export const CenterRosterView: React.FC<CenterRosterViewProps> = ({
  center,
  childrenRecords,
  allCenters = [],
  allChildren = [],
  attendanceRecords = [],
  onBack,
  onEditCenter,
  onNewChild,
  onEditChild,
  onAddSibling,
  onChangeStatus,
  onDeleteChild,
  onOpenBatchWeighing,
  onOpenFastBatch,
  onOpenFeedingAttendance,
  onOpenRecovery,
  onOpenBnisTracker,
  onOpenAudit,
  onOpenReEnroll,
  onQuickPrintList,
  attendanceDaysCount = 0,
}) => {
  const [activeTab, setActiveTab] = useState<RosterTab>('ORIGINAL');
  const [search, setSearch] = useState('');
  const [nsFilter, setNsFilter] = useState<NsFilter>('ALL');
  const [openStatusMenuId, setOpenStatusMenuId] = useState<string | null>(null);

  const feedingSummary = useMemo(
    () => getFacilityFeedingSummary(center, attendanceRecords),
    [center, attendanceRecords]
  );
  const feedingEffectiveDay = feedingSummary.startDate
    ? feedingSummary.autoElapsedDays
    : Math.max(feedingSummary.loggedDays, attendanceDaysCount);

  const counts = useMemo(() => {
    const c = {
      ORIGINAL: 0,
      ADDITIONAL: 0,
      REPLACEMENT: 0,
      TRANSFEREE: 0,
      DROP_OUT: 0,
      ALL: childrenRecords.length,
    };
    for (const ch of childrenRecords) {
      c[ch.beneficiaryType]++;
    }
    return c;
  }, [childrenRecords]);

  const auditCount = useMemo(() => auditCenterCompleteness(childrenRecords).length, [childrenRecords]);

  const { duplicatePairs, duplicateByChildId, siblingByChildId } = useMemo(() => {
    const scopeChildren = allChildren.length > 0 ? allChildren : childrenRecords;
    const scopeCenters = allCenters.length > 0 ? allCenters : [center];
    const dupPairs = auditAllDuplicates(scopeChildren, scopeCenters, center.id);
    const sibPairs = auditAllPossibleSiblings(scopeChildren, scopeCenters, center.id);

    const dupMap = new Map<string, string[]>();
    for (const pair of dupPairs) {
      const noteA = `${duplicateReasonLabel(pair.matchReason)} with ${formatChildIntakeName(pair.childB)} (${pair.centerBName})`;
      const noteB = `${duplicateReasonLabel(pair.matchReason)} with ${formatChildIntakeName(pair.childA)} (${pair.centerAName})`;
      dupMap.set(pair.childA.id, [...(dupMap.get(pair.childA.id) || []), noteA]);
      dupMap.set(pair.childB.id, [...(dupMap.get(pair.childB.id) || []), noteB]);
    }

    const sibMap = new Map<string, { count: number; hasTwin: boolean; notes: string[] }>();
    const addSib = (childId: string, otherName: string, otherCenter: string, reason: string, isTwin: boolean) => {
      const cur = sibMap.get(childId) || { count: 0, hasTwin: false, notes: [] };
      cur.count += 1;
      if (isTwin) cur.hasTwin = true;
      cur.notes.push(`${reason}: ${otherName} (${otherCenter})`);
      sibMap.set(childId, cur);
    };
    for (const pair of sibPairs) {
      const isTwin = pair.matchReason === 'POSSIBLE_TWINS';
      const label = siblingReasonLabel(pair.matchReason);
      addSib(pair.childA.id, formatChildIntakeName(pair.childB), pair.centerBName, label, isTwin);
      addSib(pair.childB.id, formatChildIntakeName(pair.childA), pair.centerAName, label, isTwin);
    }

    return { duplicatePairs: dupPairs, duplicateByChildId: dupMap, siblingByChildId: sibMap };
  }, [allChildren, allCenters, childrenRecords, center]);

  const nsAudit = useMemo(
    () => auditNsDataIssues(childrenRecords, [center]),
    [childrenRecords, center]
  );

  const nsIssuesByChildId = useMemo(() => {
    const map = new Map<string, (typeof nsAudit.byChild)[number]>();
    for (const row of nsAudit.byChild) {
      map.set(row.child.id, row);
    }
    return map;
  }, [nsAudit]);

  const totalAuditAlerts = auditCount + duplicatePairs.length + nsAudit.byChild.length;

  const displayedRows = useMemo(() => {
    const byTab =
      activeTab === 'ALL'
        ? childrenRecords
        : childrenRecords.filter((c) => c.beneficiaryType === activeTab);

    const sorted = sortBeneficiariesOfficial(byTab);
    const q = search.trim().toLowerCase();

    return sorted
      .map((child, idx) => ({
        seq: idx + 1,
        child,
        who: evaluateChildWho(child),
      }))
      .filter(({ seq, child, who }) => {
        // NS Filter
        if (nsFilter === 'AT_RISK' && !who.isAtRisk) return false;
        if (nsFilter === 'NS_DATA_ISSUES' && !nsIssuesByChildId.has(child.id)) return false;
        if (
          nsFilter === 'MISSING_BASELINE' &&
          child.baseline.weightKg !== null &&
          child.baseline.heightCm !== null
        ) {
          return false;
        }
        if (
          nsFilter === 'PENDING_MIDLINE' &&
          child.midline90.weightKg !== null &&
          child.midline90.heightCm !== null
        ) {
          return false;
        }
        if (
          nsFilter === 'PENDING_ENDLINE' &&
          child.endline180.weightKg !== null &&
          child.endline180.heightCm !== null
        ) {
          return false;
        }

        if (!q) return true;
        return (
          formatChildIntakeName(child).toLowerCase().includes(q) ||
          formatParentIntakeName(child).toLowerCase().includes(q) ||
          child.childPsn.toLowerCase().includes(q) ||
          child.pantawidHouseholdNo.toLowerCase().includes(q) ||
          child.childCode.toLowerCase().includes(q) ||
          String(seq) === q
        );
      });
  }, [childrenRecords, activeTab, search, nsFilter, nsIssuesByChildId]);

  const activePrintTarget: BeneficiaryType = activeTab === 'ALL' ? 'ORIGINAL' : activeTab;

  return (
    <div className="space-y-6">
      {/* Center Header Card */}
      <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-6 py-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 p-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] shrink-0 cursor-pointer"
            title="Back to Centers Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA] truncate">
                {center.facilityName}
              </h2>
              <span className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF]">
                {center.category}
              </span>
              <span className="text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                · {center.cycleYear}
              </span>
              <button
                type="button"
                onClick={onEditCenter}
                className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
              >
                Edit Header
              </button>
            </div>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] truncate mt-1">
              {center.cityMunicipality}, {center.province} · {center.locationBarangay} · CDW: {center.cdwName}
              {feedingSummary.startDate
                ? ` · Feeding: ${formatDswdDate(feedingSummary.startDate)}–${formatDswdDate(feedingSummary.endDate)} (${feedingSummary.scheduleLabel})`
                : ''}
            </p>
          </div>
        </div>

        {/* Direct Center Actions (Encode Child lives in Top Header; Document Studio lives in Sidebar) */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNewChild('ADDITIONAL')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B9E2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5A8726] whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            + Additional
          </button>
          <button
            type="button"
            onClick={() => onQuickPrintList(activePrintTarget)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#1F2735] px-3.5 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#2962B2] dark:text-[#8FB8FF]" />
            Print {beneficiaryTypeLabel(activePrintTarget)}
          </button>
        </div>
      </div>

      {/* Dedicated Center Workspace Tools Bar (Uncluttered Single-Purpose Strip) */}
      <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-6 py-4 flex flex-wrap items-center gap-2.5">
        <span className="text-[11px] font-semibold text-[#4B5669] dark:text-[#9AA7BC] mr-1">
          Center Tools:
        </span>
        <button
          type="button"
          onClick={onOpenFastBatch}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Keyboard className="w-3.5 h-3.5 text-[#2962B2] dark:text-[#8FB8FF]" />
          Fast Batch Entry
        </button>
        <button
          type="button"
          onClick={onOpenFeedingAttendance}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Utensils className="w-3.5 h-3.5 text-[#6B9E2E] dark:text-[#A8D96B]" />
          Feeding (
          <span className="font-mono-num">
            Day {feedingEffectiveDay}/{feedingSummary.targetDays}
          </span>
          )
        </button>
        <button
          type="button"
          onClick={onOpenRecovery}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Activity className="w-3.5 h-3.5 text-[#E05D3C] dark:text-[#FFA58C]" />
          Recovery &amp; Referrals
        </button>
        <button
          type="button"
          onClick={onOpenBatchWeighing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Scale className="w-3.5 h-3.5 text-[#2962B2] dark:text-[#8FB8FF]" />
          Batch Weighing
        </button>
        <button
          type="button"
          onClick={onOpenBnisTracker}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ClipboardCheck className="w-3.5 h-3.5 text-[#6B9E2E] dark:text-[#A8D96B]" />
          BNIS Tracker
        </button>
        <button
          type="button"
          onClick={onOpenAudit}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap shrink-0 cursor-pointer"
          title="Audit missing BNIS fields, possible duplicates, and detected sibling/twin relations"
        >
          <AlertTriangle
            className={`w-3.5 h-3.5 ${
              totalAuditAlerts > 0 ? 'text-[#E05D3C]' : 'text-[#6B9E2E]'
            }`}
          />
          Audit &amp; Duplicates (<span className="font-mono-num">{totalAuditAlerts}</span>)
        </button>
        <button
          type="button"
          onClick={onOpenReEnroll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#0D7A7A]/40 dark:border-[#8BE6E4]/30 bg-[#D7F3F2]/40 dark:bg-[#123A3B]/40 px-3 py-2 text-xs font-semibold text-[#084C4C] dark:text-[#8BE6E4] hover:bg-[#D7F3F2]/80 dark:hover:bg-[#123A3B]/80 whitespace-nowrap shrink-0 cursor-pointer"
          title="Re-enroll continuing children from a previous cycle year into this center"
        >
          <UserCheck className="w-3.5 h-3.5" />
          Re-Enroll Prev. Cycle
        </button>
      </div>

      {/* Pinned Roster Status Tabs + Search & NS Filters */}
      <div className="sticky top-0 z-20 rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-6 py-4 space-y-3.5">
        {/* 5 Dedicated Lists + All Lists Tab Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'ORIGINAL', label: 'Original', count: counts.ORIGINAL },
              { id: 'ADDITIONAL', label: 'Additional', count: counts.ADDITIONAL },
              { id: 'REPLACEMENT', label: 'Replacement', count: counts.REPLACEMENT },
              { id: 'TRANSFEREE', label: 'Transferee', count: counts.TRANSFEREE },
              { id: 'DROP_OUT', label: 'Drop Out', count: counts.DROP_OUT },
              { id: 'ALL', label: 'All Lists', count: counts.ALL },
            ] as { id: RosterTab; label: string; count: number }[]
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? tab.id === 'DROP_OUT'
                      ? 'bg-[#D32F2F] text-white'
                      : tab.id === 'ADDITIONAL'
                      ? 'bg-[#6B9E2E] text-white'
                      : tab.id === 'REPLACEMENT'
                      ? 'bg-[#E05D3C] text-white'
                      : tab.id === 'TRANSFEREE'
                      ? 'bg-[#0D7A7A] text-white'
                      : 'bg-[#2962B2] text-white'
                    : 'text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono-num opacity-90">({tab.count})</span>
              </button>
            );
          })}
        </div>

        {/* Search & Nutritional Status Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#CBD5E4]/60 dark:border-[#2D394D]/70">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-[#4B5669] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search child, parent, PSN, 4Ps #, code, or #seq..."
              className="w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] pl-8 pr-3 py-2 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'ALL', label: 'All NS' },
                { id: 'AT_RISK', label: 'At-Risk NS' },
                {
                  id: 'NS_DATA_ISSUES',
                  label: `NS Data Issues (${nsAudit.byChild.length})`,
                },
                { id: 'MISSING_BASELINE', label: 'Missing Baseline' },
                { id: 'PENDING_MIDLINE', label: 'Pending Midline (90d)' },
                { id: 'PENDING_ENDLINE', label: 'Pending Endline (180d)' },
              ] as { id: NsFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setNsFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  nsFilter === f.id
                    ? f.id === 'NS_DATA_ISSUES'
                      ? 'bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494] font-semibold'
                      : 'bg-[#DCE9FF] text-[#0A2454] dark:bg-[#1A335C] dark:text-[#DCE9FF] font-semibold'
                    : f.id === 'NS_DATA_ISSUES' && nsAudit.byChild.length > 0
                    ? 'text-[#B71C1C] dark:text-[#FF9494] hover:bg-[#FFE0DF]/60 dark:hover:bg-[#441618]/60 font-semibold'
                    : 'text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Official Roster Table with Generous Column Spacing */}
      <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[1180px]">
          <thead>
            <tr className="border-b border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-[11px] font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
              <th className="py-3.5 px-4 w-14">#</th>
              <th className="py-3.5 px-4 min-w-[230px]">Child Full Name (FIRST, MIDDLE, LAST)</th>
              <th className="py-3.5 px-4 w-16">Sex</th>
              <th className="py-3.5 px-4 w-40">DOB / Age (Days)</th>
              <th className="py-3.5 px-4 min-w-[200px]">Parent / 4Ps / PSN</th>
              <th className="py-3.5 px-4 w-44">Latest Anthropometry</th>
              <th className="py-3.5 px-4 w-56">WHO NS (WFA · HFA · WFH)</th>
              <th className="py-3.5 px-4 text-right w-48">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CBD5E4]/60 dark:divide-[#2D394D]/70 text-xs">
            {displayedRows.map(({ seq, child, who }) => {
              const ageDays = calculateAgeInDays(child.dob, child.baseline.date);
              const latestEntry =
                who.latestStage === 'endline180'
                  ? child.endline180
                  : who.latestStage === 'midline90'
                  ? child.midline90
                  : child.baseline;
              const stageTag =
                who.latestStage === 'endline180'
                  ? '180d'
                  : who.latestStage === 'midline90'
                  ? '90d'
                  : who.latestStage === 'baseline'
                  ? 'Base'
                  : 'None';

              return (
                <tr
                  key={child.id}
                  className="hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]/60 transition-colors"
                >
                  <td className="py-3.5 px-4 font-mono-num text-[#4B5669] dark:text-[#9AA7BC] font-medium">
                    {seq}
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onEditChild(child, 1)}
                        className="font-bold text-[#141923] dark:text-[#EDF2FA] hover:text-[#2962B2] dark:hover:text-[#8FB8FF] text-left cursor-pointer"
                      >
                        {formatChildIntakeName(child)}
                      </button>
                      {child.bnisEncoded && (
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-[#6B9E2E] shrink-0"
                          aria-label="BNIS Encoded"
                        />
                      )}
                      {duplicateByChildId.has(child.id) && (
                        <button
                          type="button"
                          onClick={onOpenAudit}
                          title={duplicateByChildId.get(child.id)?.join(' | ')}
                          className="inline-flex items-center gap-1 rounded bg-[#FFE0DF] dark:bg-[#441618] px-1.5 py-0.5 text-[10px] font-bold text-[#B71C1C] dark:text-[#FF9494] hover:opacity-85 cursor-pointer"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          Possible Duplicate
                        </button>
                      )}
                      {siblingByChildId.has(child.id) && (
                        <button
                          type="button"
                          onClick={onOpenAudit}
                          title={siblingByChildId.get(child.id)?.notes.join(' | ')}
                          className="inline-flex items-center gap-1 rounded bg-[#D7F3F2] dark:bg-[#123A3B] px-1.5 py-0.5 text-[10px] font-semibold text-[#084C4C] dark:text-[#8BE6E4] hover:opacity-85 cursor-pointer"
                        >
                          <Users className="w-3 h-3" />
                          {siblingByChildId.get(child.id)?.hasTwin
                            ? 'Possible Twin'
                            : `${siblingByChildId.get(child.id)?.count} Sibling${
                                (siblingByChildId.get(child.id)?.count || 0) > 1 ? 's' : ''
                              }`}
                        </button>
                      )}
                      {nsIssuesByChildId.has(child.id) && (() => {
                        const nsRow = nsIssuesByChildId.get(child.id)!;
                        return (
                          <button
                            type="button"
                            onClick={() => onEditChild(child, 4)}
                            title={nsRow.issues.map((i) => `[${i.stage}] ${i.title}: ${i.detail}`).join(' | ')}
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold hover:opacity-85 cursor-pointer ${
                              nsRow.errorCount > 0
                                ? 'bg-[#FFE0DF] dark:bg-[#441618] text-[#B71C1C] dark:text-[#FF9494]'
                                : 'bg-[#FFF0D1] dark:bg-[#3D2B0D] text-[#9C5900] dark:text-[#FFCA6B]'
                            }`}
                          >
                            <Activity className="w-3 h-3" />
                            NS Issue ({nsRow.issues.length})
                          </button>
                        );
                      })()}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-[#4B5669] dark:text-[#9AA7BC] font-mono-num">
                      <span>{child.childCode}</span>
                      {activeTab === 'ALL' && (
                        <>
                          <span>·</span>
                          <span className="font-sans font-medium">{beneficiaryTypeLabel(child.beneficiaryType)}</span>
                        </>
                      )}
                      {child.childPsn && (
                        <>
                          <span>·</span>
                          <span>PSN {child.childPsn}</span>
                        </>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 font-mono-num font-bold text-[#141923] dark:text-[#EDF2FA]">
                    {child.sex}
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="font-medium text-[#141923] dark:text-[#EDF2FA]">{formatDateInWords(child.dob) || '—'}</div>
                    <div className="text-[11px] font-mono-num text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                      {ageDays !== null ? `${ageDays} days` : 'No DOB'}
                    </div>
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="text-[#141923] dark:text-[#EDF2FA] truncate max-w-[220px]">
                      {formatParentIntakeName(child) || '—'}
                    </div>
                    <div className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] font-mono-num truncate max-w-[220px] mt-0.5">
                      {child.pantawidHouseholdNo ? `4Ps: ${child.pantawidHouseholdNo}` : child.sourceOfIncome || 'No 4Ps'}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 font-mono-num">
                    {latestEntry.weightKg || latestEntry.heightCm ? (
                      <>
                        <div className="font-semibold text-[#141923] dark:text-[#EDF2FA]">
                          {latestEntry.weightKg ?? '—'} kg · {latestEntry.heightCm ?? '—'} cm
                        </div>
                        <div className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                          Stage: {stageTag}
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onEditChild(child, 4)}
                        className="text-[#E05D3C] dark:text-[#FFA58C] font-sans font-semibold hover:underline cursor-pointer"
                      >
                        + Add Weighing
                      </button>
                    )}
                  </td>

                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { k: 'WFA', r: who.latestEvaluation.wfa },
                        { k: 'HFA', r: who.latestEvaluation.hfa },
                        { k: 'WFH', r: who.latestEvaluation.wfh },
                      ].map((m) => (
                        <span
                          key={m.k}
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${whoSeverityClasses(
                            m.r.severity
                          )}`}
                          title={`${m.k}: ${m.r.label}`}
                        >
                          {m.k}:{m.r.shortLabel}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 text-right">
                    <div className="inline-flex items-center gap-1.5 relative">
                      <button
                        type="button"
                        onClick={() => onEditChild(child, 4)}
                        className="p-1.5 rounded-md text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#2962B2] hover:bg-[#DCE9FF]/50 dark:hover:bg-[#1A335C] cursor-pointer"
                        title="Weighing & WHO status (Step 4)"
                      >
                        <Scale className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddSibling(child)}
                        className="p-1.5 rounded-md text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#6B9E2E] hover:bg-[#E1F3C6]/50 dark:hover:bg-[#243812] cursor-pointer"
                        title="Add Sibling (Reuse Parent & PES)"
                      >
                        <Users className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditChild(child, 1)}
                        className="p-1.5 rounded-md text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#2962B2] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] cursor-pointer"
                        title="Edit Child Intake"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      {/* 2-Tap Change Status Menu */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenStatusMenuId((prev) => (prev === child.id ? null : child.id))
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E4] dark:border-[#2D394D] px-2 py-1 text-[11px] font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] cursor-pointer"
                          title="Change Beneficiary List Status (2-Tap Move)"
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                          Status
                        </button>

                        {openStatusMenuId === child.id && (
                          <div className="absolute right-0 mt-1 w-44 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shadow-xl z-30 py-1 text-left">
                            <p className="px-3 py-1 text-[10px] font-semibold text-[#4B5669] dark:text-[#9AA7BC] border-b border-[#CBD5E4]/60 dark:border-[#2D394D]">
                              Move Child Immediately To:
                            </p>
                            {(
                              [
                                { id: 'ORIGINAL', label: 'Original List' },
                                { id: 'ADDITIONAL', label: 'Additional List' },
                                { id: 'REPLACEMENT', label: 'Replacement List' },
                                { id: 'TRANSFEREE', label: 'Transferee List' },
                                { id: 'DROP_OUT', label: 'Drop Out List' },
                              ] as { id: BeneficiaryType; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  setOpenStatusMenuId(null);
                                  if (opt.id !== child.beneficiaryType) {
                                    void onChangeStatus(child, opt.id);
                                  }
                                }}
                                className={`w-full px-3 py-1.5 text-xs text-left hover:bg-[#DCE9FF]/50 dark:hover:bg-[#1A335C] flex items-center justify-between cursor-pointer ${
                                  child.beneficiaryType === opt.id
                                    ? 'font-bold text-[#2962B2] dark:text-[#8FB8FF]'
                                    : 'text-[#141923] dark:text-[#EDF2FA]'
                                }`}
                              >
                                <span>{opt.label}</span>
                                {child.beneficiaryType === opt.id && <span>✓</span>}
                              </button>
                            ))}
                            <div className="border-t border-[#CBD5E4]/60 dark:border-[#2D394D] mt-1 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenStatusMenuId(null);
                                  onDeleteChild(child);
                                }}
                                className="w-full px-3 py-1.5 text-xs text-left text-[#D32F2F] dark:text-[#FF9494] hover:bg-[#FFE0DF]/60 dark:hover:bg-[#441618] flex items-center gap-1.5 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete Record
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}

            {displayedRows.length === 0 && (
              <tr>
                <td colSpan={8} className="py-12 text-center">
                  <p className="text-sm font-semibold text-[#141923] dark:text-[#EDF2FA]">
                    No beneficiaries in {activeTab === 'ALL' ? 'this center' : `the ${beneficiaryTypeLabel(activeTab)} list`}
                  </p>
                  <p className="mt-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                    {search || nsFilter !== 'ALL'
                      ? 'Try clearing your search or nutritional status filter.'
                      : 'Encode a child record using the guided 4-step intake wizard.'}
                  </p>
                  {!search && nsFilter === 'ALL' && (
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onNewChild(activeTab === 'ALL' ? 'ORIGINAL' : activeTab)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Encode First {activeTab === 'ALL' ? 'Child' : beneficiaryTypeLabel(activeTab)} Beneficiary
                      </button>
                      <button
                        type="button"
                        onClick={onOpenReEnroll}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#0D7A7A]/50 bg-[#D7F3F2]/50 dark:bg-[#123A3B]/50 px-4 py-2 text-xs font-semibold text-[#084C4C] dark:text-[#8BE6E4] hover:bg-[#D7F3F2] dark:hover:bg-[#123A3B] cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4" />
                        Re-Enroll from Previous Cycle
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
