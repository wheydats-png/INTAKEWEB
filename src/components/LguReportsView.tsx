import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Printer,
  Users,
  X,
} from 'lucide-react';
import { AppSettings, AttendanceRecord, Center, ChildRecord, PaperSize } from '../types/bnis';
import { exportLguConsolidatedExcel } from '../utils/excelExport';
import { getFacilityFeedingSummary } from '../utils/feedingSchedule';
import {
  auditAllDuplicates,
  auditAllPossibleSiblings,
  duplicateReasonLabel,
  formatChildIntakeName,
  formatDateInWords,
  siblingReasonLabel,
} from '../utils/formatters';
import { auditNsDataIssues, nsIssueCodeLabel } from '../utils/nsDataQuality';
import { generateLguConsolidatedPdf } from '../utils/pdfStudio';
import { evaluateChildWho } from '../utils/whoGrowth';

interface LguReportsViewProps {
  centers: Center[];
  childrenRecords: ChildRecord[];
  attendanceRecords: AttendanceRecord[];
  settings: AppSettings;
  onOpenCenter: (centerId: string) => void;
  onNotify: (msg: string) => void;
}

export const LguReportsView: React.FC<LguReportsViewProps> = ({
  centers,
  childrenRecords,
  attendanceRecords,
  settings,
  onOpenCenter,
  onNotify,
}) => {
  const [selectedLgu, setSelectedLgu] = useState<string>('ALL');
  const [selectedCycle, setSelectedCycle] = useState<string>('ALL');
  const [paperSize, setPaperSize] = useState<PaperSize>(settings.defaultPaperSize || 'legal');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [previewPdf, setPreviewPdf] = useState<{ blobUrl: string; filename: string } | null>(null);
  const [activeAuditDrawer, setActiveAuditDrawer] = useState<'none' | 'duplicates' | 'siblings' | 'ns_issues'>('none');
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    return () => {
      if (previewPdf?.blobUrl) URL.revokeObjectURL(previewPdf.blobUrl);
    };
  }, [previewPdf]);

  const lguOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of centers) {
      const key = `${c.cityMunicipality}, ${c.province}`;
      map.set(key, c.cityMunicipality);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [centers]);

  const cycleOptions = useMemo(() => {
    const set = new Set(centers.map((c) => c.cycleYear));
    return Array.from(set).sort().reverse();
  }, [centers]);

  const filteredCenters = useMemo(() => {
    return centers.filter((c) => {
      const lguKey = `${c.cityMunicipality}, ${c.province}`;
      if (selectedLgu !== 'ALL' && lguKey !== selectedLgu) return false;
      if (selectedCycle !== 'ALL' && c.cycleYear !== selectedCycle) return false;
      return true;
    });
  }, [centers, selectedLgu, selectedCycle]);

  const filteredCenterIds = useMemo(
    () => new Set(filteredCenters.map((c) => c.id)),
    [filteredCenters]
  );

  const filteredChildren = useMemo(
    () => childrenRecords.filter((ch) => filteredCenterIds.has(ch.centerId)),
    [childrenRecords, filteredCenterIds]
  );

  const filteredAttendance = useMemo(
    () => attendanceRecords.filter((a) => filteredCenterIds.has(a.centerId)),
    [attendanceRecords, filteredCenterIds]
  );

  const crossCenterDuplicates = useMemo(
    () => auditAllDuplicates(filteredChildren, filteredCenters),
    [filteredChildren, filteredCenters]
  );

  const possibleSiblings = useMemo(
    () => auditAllPossibleSiblings(filteredChildren, filteredCenters),
    [filteredChildren, filteredCenters]
  );

  const lguNsAudit = useMemo(
    () => auditNsDataIssues(filteredChildren, filteredCenters),
    [filteredChildren, filteredCenters]
  );

  const stats = useMemo(() => {
    const active = filteredChildren.filter((c) => c.beneficiaryType !== 'DROP_OUT');
    const orig = filteredChildren.filter((c) => c.beneficiaryType === 'ORIGINAL').length;
    const add = filteredChildren.filter((c) => c.beneficiaryType === 'ADDITIONAL').length;
    const rep = filteredChildren.filter((c) => c.beneficiaryType === 'REPLACEMENT').length;
    const trans = filteredChildren.filter((c) => c.beneficiaryType === 'TRANSFEREE').length;
    const drop = filteredChildren.filter((c) => c.beneficiaryType === 'DROP_OUT').length;
    const male = active.filter((c) => c.sex === 'M').length;
    const female = active.filter((c) => c.sex === 'F').length;
    const atRiskLatest = active.filter((c) => evaluateChildWho(c).isAtRisk).length;
    const bnisEncoded = filteredChildren.filter((c) => c.bnisEncoded).length;

    // Recovery rate: children at-risk at Baseline who normalized at Midline/Endline
    let baselineAtRisk = 0;
    let recovered = 0;
    for (const c of active) {
      const who = evaluateChildWho(c);
      if (who.baseline.isAtRisk) {
        baselineAtRisk++;
        if ((who.latestStage === 'midline90' || who.latestStage === 'endline180') && !who.latestEvaluation.isAtRisk) {
          recovered++;
        }
      }
    }

    const totalMeals = filteredAttendance.reduce((sum, a) => sum + a.presentChildIds.length, 0);
    const centerFeedingSummaries = filteredCenters.map((c) =>
      getFacilityFeedingSummary(c, filteredAttendance)
    );
    const avgFeedingDays =
      centerFeedingSummaries.length > 0
        ? Math.round(
            centerFeedingSummaries.reduce((sum, s) => sum + s.effectiveCycleDay, 0) /
              centerFeedingSummaries.length
          )
        : 0;
    const avgTargetFeedingDays =
      centerFeedingSummaries.length > 0
        ? Math.round(
            centerFeedingSummaries.reduce((sum, s) => sum + s.targetDays, 0) /
              centerFeedingSummaries.length
          )
        : 120;

    return {
      activeCount: active.length,
      orig,
      add,
      rep,
      trans,
      drop,
      male,
      female,
      atRiskLatest,
      bnisEncoded,
      baselineAtRisk,
      recovered,
      recoveryPct: baselineAtRisk > 0 ? Math.round((recovered / baselineAtRisk) * 100) : 0,
      totalMeals,
      avgFeedingDays,
      avgTargetFeedingDays,
    };
  }, [filteredCenters, filteredChildren, filteredAttendance]);

  const lguDisplayLabel = selectedLgu === 'ALL' ? 'All Region XII Centers' : selectedLgu.split(',')[0].trim();
  const provinceDisplayLabel =
    selectedLgu === 'ALL'
      ? 'SOCCSKSARGEN (Region XII)'
      : selectedLgu.split(',')[1]?.trim() || 'Region XII';
  const cycleDisplayLabel = selectedCycle === 'ALL' ? 'All Cycles' : selectedCycle;

  const handleGeneratePdf = async (mode: 'preview' | 'download') => {
    if (filteredCenters.length === 0) return;
    setBusyAction(mode);
    try {
      const res = await generateLguConsolidatedPdf(
        lguDisplayLabel,
        provinceDisplayLabel,
        cycleDisplayLabel,
        filteredCenters,
        filteredChildren,
        filteredAttendance,
        paperSize,
        settings.customLogoDataUrl,
        settings.lguLogoDataUrl,
        settings.bagongPilipinasLogoDataUrl
      );
      if (mode === 'download') {
        res.doc.save(res.filename);
        URL.revokeObjectURL(res.blobUrl);
        onNotify(`Saved LGU Consolidated PDF: ${res.filename}`);
      } else {
        if (previewPdf?.blobUrl) URL.revokeObjectURL(previewPdf.blobUrl);
        setPreviewPdf({ blobUrl: res.blobUrl, filename: res.filename });
      }
    } catch {
      onNotify('Could not generate the LGU Consolidated PDF. Please try again.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportExcel = async () => {
    if (filteredCenters.length === 0) return;
    setBusyAction('excel');
    try {
      const filename = await exportLguConsolidatedExcel(
        lguDisplayLabel,
        cycleDisplayLabel,
        filteredCenters,
        filteredChildren,
        filteredAttendance
      );
      onNotify(`Exported LGU Consolidated Excel: ${filename}`);
    } catch {
      onNotify('Could not export LGU Consolidated Excel file.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrintPreview = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2962B2] dark:text-[#8FB8FF]">
            C/MSWDO & Municipal SFP Focal Consolidation
          </p>
          <h1 className="text-2xl font-bold text-[#141923] dark:text-[#F4F7FC] tracking-tight mt-0.5">
            LGU-Wide Consolidated Reports
          </h1>
          <p className="text-sm text-[#4B5669] dark:text-[#A3B0C5] mt-1">
            Aggregate masterlist counts, WHO recovery status, cross-center duplicates, and feeding cycle meals across all facilities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedLgu}
            onChange={(e) => setSelectedLgu(e.target.value)}
            aria-label="Filter by LGU"
            className="h-9 px-3 rounded-lg bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] text-sm font-medium text-[#141923] dark:text-[#F4F7FC]"
          >
            <option value="ALL">All LGUs ({centers.length} Centers)</option>
            {lguOptions.map(([key]) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>

          <select
            value={selectedCycle}
            onChange={(e) => setSelectedCycle(e.target.value)}
            aria-label="Filter by Cycle Year"
            className="h-9 px-3 rounded-lg bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] text-sm font-medium text-[#141923] dark:text-[#F4F7FC]"
          >
            <option value="ALL">All Cycles</option>
            {cycleOptions.map((cy) => (
              <option key={cy} value={cy}>
                {cy}
              </option>
            ))}
          </select>

          <select
            value={paperSize}
            onChange={(e) => setPaperSize(e.target.value as PaperSize)}
            aria-label="PDF Paper Size"
            className="h-9 px-2.5 rounded-lg bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] text-xs font-medium text-[#141923] dark:text-[#F4F7FC]"
          >
            <option value="legal">Legal (8.5×14)</option>
            <option value="folio">Folio (8.5×13)</option>
            <option value="a4">A4 Landscape</option>
          </select>
        </div>
      </div>

      {/* Empty State */}
      {centers.length === 0 ? (
        <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-10 text-center">
          <Building2 className="w-10 h-10 text-[#4B5669] dark:text-[#A3B0C5] mx-auto mb-3" />
          <h2 className="text-base font-bold text-[#141923] dark:text-[#F4F7FC]">No Centers Encoded Yet</h2>
          <p className="text-sm text-[#4B5669] dark:text-[#A3B0C5] mt-1 max-w-md mx-auto">
            Create one or more CDC/SNP facilities on the Dashboard first to generate consolidated LGU PDF and Excel reports.
          </p>
        </div>
      ) : (
        <>
          {/* 4-Column Flat KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-6">
              <p className="text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5]">Covered Facilities</p>
              <p className="text-3xl font-bold font-mono-num text-[#141923] dark:text-[#F4F7FC] mt-2">
                {filteredCenters.length}
              </p>
              <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-2">
                {filteredCenters.filter((c) => c.category === 'CDC').length} CDC ·{' '}
                {filteredCenters.filter((c) => c.category === 'SNP').length} SNP
              </p>
            </div>

            <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-6">
              <p className="text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5]">Active Beneficiaries</p>
              <p className="text-3xl font-bold font-mono-num text-[#2962B2] dark:text-[#8FB8FF] mt-2">
                {stats.activeCount}
              </p>
              <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-2 font-mono-num">
                M: {stats.male} · F: {stats.female} · Drop Out: {stats.drop}
              </p>
            </div>

            <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-6">
              <p className="text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5]">At-Risk &amp; Recovery</p>
              <div className="flex items-baseline gap-2.5 mt-2 flex-wrap">
                <p className="text-3xl font-bold font-mono-num text-[#D32F2F] dark:text-[#F87171]">
                  {stats.atRiskLatest}
                </p>
                <span className="text-xs font-semibold text-[#6B9E2E] dark:text-[#A8D96B] font-mono-num">
                  {stats.baselineAtRisk > 0
                    ? `${stats.recovered}/${stats.baselineAtRisk} recovered (${stats.recoveryPct}%)`
                    : 'No baseline at-risk'}
                </span>
              </div>
              <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-2 font-mono-num">
                BNIS Portal Encoded: {stats.bnisEncoded}/{filteredChildren.length}
              </p>
            </div>

            <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-6">
              <p className="text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5]">Feeding Cycle Progress</p>
              <p className="text-3xl font-bold font-mono-num text-[#6B9E2E] dark:text-[#A8D96B] mt-2">
                {stats.avgFeedingDays}{' '}
                <span className="text-sm font-normal text-[#4B5669] dark:text-[#A3B0C5]">
                  / {stats.avgTargetFeedingDays} avg days
                </span>
              </p>
              <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-2 font-mono-num">
                {stats.totalMeals.toLocaleString()} total meals logged
              </p>
            </div>
          </div>

          {/* Export Toolbar + Cross-Center Duplicate Notice */}
          <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busyAction !== null || filteredCenters.length === 0}
                onClick={() => handleGeneratePdf('preview')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                {busyAction === 'preview' ? 'Building PDF…' : 'Preview LGU Consolidated PDF'}
              </button>

              <button
                type="button"
                disabled={busyAction !== null || filteredCenters.length === 0}
                onClick={() => handleGeneratePdf('download')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#222B3B] hover:bg-[#F2F5FA] dark:hover:bg-[#2D394D] text-[#141923] dark:text-[#F4F7FC] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <FileText className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
                {busyAction === 'download' ? 'Saving…' : 'Save PDF'}
              </button>

              <button
                type="button"
                disabled={busyAction !== null || filteredCenters.length === 0}
                onClick={handleExportExcel}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#222B3B] hover:bg-[#F2F5FA] dark:hover:bg-[#2D394D] text-[#141923] dark:text-[#F4F7FC] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#6B9E2E] dark:text-[#A8D96B]" />
                {busyAction === 'excel' ? 'Exporting…' : 'Export LGU Consolidated Excel (.xlsx)'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {crossCenterDuplicates.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveAuditDrawer((prev) => (prev === 'duplicates' ? 'none' : 'duplicates'))
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#FEF2F2] dark:bg-[#3A1E22] text-[#D32F2F] dark:text-[#FCA5A5] border border-[#FECACA] dark:border-[#7F1D1D] whitespace-nowrap cursor-pointer"
                >
                  <AlertTriangle className="w-4 h-4" />
                  {crossCenterDuplicates.length} Duplicate{crossCenterDuplicates.length > 1 ? 's' : ''} — Inspect
                </button>
              )}
              {possibleSiblings.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveAuditDrawer((prev) => (prev === 'siblings' ? 'none' : 'siblings'))
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#D7F3F2]/55 dark:bg-[#123A3B]/65 text-[#084C4C] dark:text-[#8BE6E4] border border-[#0D7A7A]/35 whitespace-nowrap cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  {possibleSiblings.length} Possible Sibling{possibleSiblings.length > 1 ? 's' : ''} / Twin
                  {possibleSiblings.length > 1 ? 's' : ''}
                </button>
              )}
              {lguNsAudit.byChild.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveAuditDrawer((prev) => (prev === 'ns_issues' ? 'none' : 'ns_issues'))
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#FFF3EB] dark:bg-[#3A2116] text-[#B83B1A] dark:text-[#FFB196] border border-[#E05D3C]/45 whitespace-nowrap cursor-pointer"
                >
                  <Activity className="w-4 h-4" />
                  {lguNsAudit.byChild.length} NS Data Issue{lguNsAudit.byChild.length > 1 ? 's' : ''} — Inspect
                </button>
              )}
            </div>
          </div>

          {/* Expandable Cross-Center Duplicate Audit Panel */}
          {activeAuditDrawer === 'duplicates' && crossCenterDuplicates.length > 0 && (
            <div className="bg-white dark:bg-[#19202C] border border-[#FCA5A5] dark:border-[#7F1D1D] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#D32F2F] dark:text-[#FCA5A5]">
                    Cross-Center Duplicate Child &amp; PhilSys PSN Matches ({crossCenterDuplicates.length})
                  </h3>
                  <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
                    Checks identical PhilSys PSNs, exact &amp; phonetic name variants, swapped first/last names, and
                    probable DOB typos across centers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveAuditDrawer('none')}
                  className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5]">
                      <th className="py-2.5 pr-4 font-semibold">Match Type &amp; Reason</th>
                      <th className="py-2.5 pr-4 font-semibold">Record A</th>
                      <th className="py-2.5 pr-4 font-semibold">Record B</th>
                      <th className="py-2.5 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                    {crossCenterDuplicates.map((pair) => (
                      <tr key={pair.id}>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                pair.confidence === 'HIGH'
                                  ? 'bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494]'
                                  : 'bg-[#FFF0D1] text-[#9C5900] dark:bg-[#3D2B0D] dark:text-[#FFCA6B]'
                              }`}
                            >
                              {pair.confidence}
                            </span>
                            <span className="font-semibold text-[#D32F2F] dark:text-[#FCA5A5]">
                              {duplicateReasonLabel(pair.matchReason)}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
                            {pair.detail}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                            {formatChildIntakeName(pair.childA)}
                          </div>
                          <div className="text-[#4B5669] dark:text-[#A3B0C5] font-mono-num mt-0.5">
                            {pair.centerAName} · {pair.childA.childCode} · {formatDateInWords(pair.childA.dob) || 'No DOB'}
                            {pair.childA.childPsn ? ` · PSN: ${pair.childA.childPsn}` : ''}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                            {formatChildIntakeName(pair.childB)}
                          </div>
                          <div className="text-[#4B5669] dark:text-[#A3B0C5] font-mono-num mt-0.5">
                            {pair.centerBName} · {pair.childB.childCode} · {formatDateInWords(pair.childB.dob) || 'No DOB'}
                            {pair.childB.childPsn ? ` · PSN: ${pair.childB.childPsn}` : ''}
                          </div>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenCenter(pair.childA.centerId)}
                            className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                          >
                            Open Center A
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Expandable Possible Siblings & Twins Panel */}
          {activeAuditDrawer === 'siblings' && possibleSiblings.length > 0 && (
            <div className="bg-white dark:bg-[#19202C] border border-[#0D7A7A]/40 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#084C4C] dark:text-[#8BE6E4]">
                    Detected Possible Sibling &amp; Twin Relations ({possibleSiblings.length})
                  </h3>
                  <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
                    Legitimate household sibling/twin pairs linked by 4Ps Household ID, Parent/Guardian name, Middle +
                    Last Name, or shared DOB with different first names.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveAuditDrawer('none')}
                  className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5]">
                      <th className="py-2.5 pr-4 font-semibold">Relationship Link</th>
                      <th className="py-2.5 pr-4 font-semibold">Child A</th>
                      <th className="py-2.5 pr-4 font-semibold">Child B</th>
                      <th className="py-2.5 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                    {possibleSiblings.map((pair) => (
                      <tr key={pair.id}>
                        <td className="py-3 pr-4">
                          <span className="rounded bg-[#D7F3F2] dark:bg-[#123A3B] px-2 py-0.5 text-[11px] font-bold text-[#084C4C] dark:text-[#8BE6E4]">
                            {siblingReasonLabel(pair.matchReason)}
                          </span>
                          <div className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] mt-1">
                            {pair.detail}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                            {formatChildIntakeName(pair.childA)}
                          </div>
                          <div className="text-[#4B5669] dark:text-[#A3B0C5] font-mono-num mt-0.5">
                            {pair.centerAName} · {formatDateInWords(pair.childA.dob) || 'No DOB'}
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                            {formatChildIntakeName(pair.childB)}
                          </div>
                          <div className="text-[#4B5669] dark:text-[#A3B0C5] font-mono-num mt-0.5">
                            {pair.centerBName} · {formatDateInWords(pair.childB.dob) || 'No DOB'}
                          </div>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenCenter(pair.childA.centerId)}
                            className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                          >
                            Open Center
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Expandable LGU-Wide NS Data Issues Panel */}
          {activeAuditDrawer === 'ns_issues' && lguNsAudit.byChild.length > 0 && (
            <div className="bg-white dark:bg-[#19202C] border border-[#E05D3C]/50 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#B83B1A] dark:text-[#FFB196]">
                    LGU-Wide Nutritional Status (NS) Data Issues ({lguNsAudit.byChild.length} children ·{' '}
                    {lguNsAudit.issues.length} flags)
                  </h3>
                  <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
                    Flags height decreases, rapid Midline/Endline height or weight jumps, sharp weight drops, swapped
                    height/weight, implausible WHO Z-scores, and invalid weighing dates across facilities.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveAuditDrawer('none')}
                  className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse min-w-[920px]">
                  <thead>
                    <tr className="border-b border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5]">
                      <th className="py-2.5 pr-4 font-semibold">Child &amp; Center</th>
                      <th className="py-2.5 pr-4 font-semibold">Base → 90d → 180d</th>
                      <th className="py-2.5 pr-4 font-semibold">Flagged NS Data Issues</th>
                      <th className="py-2.5 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                    {lguNsAudit.byChild.map((row) => (
                      <tr key={row.child.id}>
                        <td className="py-3 pr-4 align-top">
                          <div className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                            {formatChildIntakeName(row.child)}
                          </div>
                          <div className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] font-mono-num mt-0.5">
                            {row.centerName} · {row.child.childCode}
                          </div>
                        </td>
                        <td className="py-3 pr-4 align-top font-mono-num text-[11px] text-[#4B5669] dark:text-[#A3B0C5] whitespace-nowrap">
                          <div>
                            Base: {row.child.baseline.heightCm ?? '—'}cm / {row.child.baseline.weightKg ?? '—'}kg
                          </div>
                          <div>
                            90d: {row.child.midline90.heightCm ?? '—'}cm / {row.child.midline90.weightKg ?? '—'}kg
                          </div>
                          <div>
                            180d: {row.child.endline180.heightCm ?? '—'}cm / {row.child.endline180.weightKg ?? '—'}kg
                          </div>
                        </td>
                        <td className="py-3 pr-4 align-top space-y-1.5">
                          {row.issues.map((issue) => (
                            <div key={issue.id} className="space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                    issue.severity === 'ERROR'
                                      ? 'bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494]'
                                      : 'bg-[#FFF0D1] text-[#9C5900] dark:bg-[#3D2B0D] dark:text-[#FFCA6B]'
                                  }`}
                                >
                                  {issue.severity === 'ERROR' ? 'Critical' : 'Warning'}
                                </span>
                                <span className="rounded bg-[#E6EDF8] dark:bg-[#223047] px-1.5 py-0.5 text-[10px] font-semibold text-[#1B3A6B] dark:text-[#B4D0FF]">
                                  {issue.stage}
                                </span>
                                <span className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                                  {nsIssueCodeLabel(issue.code)}: {issue.title}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5]">
                                {issue.detail}
                              </div>
                            </div>
                          ))}
                        </td>
                        <td className="py-3 text-right align-top whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenCenter(row.child.centerId)}
                            className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                          >
                            Open Center
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Center-by-Center Consolidation Table */}
          <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#CBD5E4] dark:border-[#2D394D] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC]">
                Center-by-Center Consolidation ({filteredCenters.length})
              </h2>
              <span className="text-xs text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">
                Orig: {stats.orig} · Add: {stats.add} · Repl: {stats.rep} · Transf: {stats.trans} · Drop: {stats.drop}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-[#F6F9FD] dark:bg-[#141A24] border-b border-[#CBD5E4] dark:border-[#2D394D] text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5]">
                    <th className="py-2.5 px-4">Facility / Barangay</th>
                    <th className="py-2.5 px-3">LGU · Cycle</th>
                    <th className="py-2.5 px-3 text-center">Orig</th>
                    <th className="py-2.5 px-3 text-center">Add</th>
                    <th className="py-2.5 px-3 text-center">Repl</th>
                    <th className="py-2.5 px-3 text-center">Transf</th>
                    <th className="py-2.5 px-3 text-center">Drop</th>
                    <th className="py-2.5 px-3 text-center">Active (M/F)</th>
                    <th className="py-2.5 px-3 text-center">At-Risk</th>
                    <th className="py-2.5 px-3 text-center">BNIS Done</th>
                    <th className="py-2.5 px-3 text-center">Feeding Days</th>
                    <th className="py-2.5 px-4 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                  {filteredCenters.map((c) => {
                    const cKids = filteredChildren.filter((ch) => ch.centerId === c.id);
                    const active = cKids.filter((ch) => ch.beneficiaryType !== 'DROP_OUT');
                    const orig = cKids.filter((ch) => ch.beneficiaryType === 'ORIGINAL').length;
                    const add = cKids.filter((ch) => ch.beneficiaryType === 'ADDITIONAL').length;
                    const rep = cKids.filter((ch) => ch.beneficiaryType === 'REPLACEMENT').length;
                    const trans = cKids.filter((ch) => ch.beneficiaryType === 'TRANSFEREE').length;
                    const drop = cKids.filter((ch) => ch.beneficiaryType === 'DROP_OUT').length;
                    const m = active.filter((ch) => ch.sex === 'M').length;
                    const f = active.filter((ch) => ch.sex === 'F').length;
                    const risk = active.filter((ch) => evaluateChildWho(ch).isAtRisk).length;
                    const bnis = cKids.filter((ch) => ch.bnisEncoded).length;
                    const feedSummary = getFacilityFeedingSummary(c, filteredAttendance);

                    return (
                      <tr
                        key={c.id}
                        className="hover:bg-[#F6F9FD] dark:hover:bg-[#222B3B]/60 transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                            {c.facilityName}{' '}
                            <span className="text-xs font-normal text-[#4B5669] dark:text-[#A3B0C5]">
                              ({c.category})
                            </span>
                          </div>
                          <div className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
                            Brgy. {c.locationBarangay} · {c.cdwName || 'No CDW listed'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#4B5669] dark:text-[#A3B0C5]">
                          <div className="font-medium text-[#141923] dark:text-[#F4F7FC]">
                            {c.cityMunicipality}
                          </div>
                          <div>
                            {c.province} · {c.cycleYear}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num text-[#141923] dark:text-[#F4F7FC]">
                          {orig}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num text-[#141923] dark:text-[#F4F7FC]">
                          {add}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num text-[#141923] dark:text-[#F4F7FC]">
                          {rep}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num text-[#0D7A7A] dark:text-[#8BE6E4]">
                          {trans}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num text-[#4B5669] dark:text-[#A3B0C5]">
                          {drop}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num font-semibold text-[#2962B2] dark:text-[#8FB8FF]">
                          {active.length}{' '}
                          <span className="text-xs font-normal text-[#4B5669] dark:text-[#A3B0C5]">
                            ({m}/{f})
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num">
                          <span
                            className={
                              risk > 0
                                ? 'font-semibold text-[#D32F2F] dark:text-[#F87171]'
                                : 'text-[#6B9E2E] dark:text-[#A8D96B]'
                            }
                          >
                            {risk}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num text-xs text-[#141923] dark:text-[#F4F7FC]">
                          {bnis}/{cKids.length}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num text-xs text-[#6B9E2E] dark:text-[#A8D96B] font-semibold">
                          <div>
                            {feedSummary.effectiveCycleDay}/{feedSummary.targetDays}
                          </div>
                          <div className="text-[10px] font-normal text-[#4B5669] dark:text-[#A3B0C5]">
                            {feedSummary.scheduleLabel}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenCenter(c.id)}
                            className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                          >
                            Roster →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Inline PDF Preview Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC]">
                  LGU Consolidated Report Preview
                </h3>
                <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">{previewPdf.filename}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintPreview}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <a
                  href={previewPdf.blobUrl}
                  download={previewPdf.filename}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewPdf.blobUrl);
                    setPreviewPdf(null);
                  }}
                  className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              ref={iframeRef}
              src={previewPdf.blobUrl}
              title="LGU Consolidated PDF Preview"
              className="flex-1 w-full bg-[#E4EAF3]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
