import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  Download,
  FileText,
  Printer,
  Stethoscope,
  X,
} from 'lucide-react';
import { AppSettings, Center, ChildRecord, ReferralStatus } from '../types/bnis';
import {
  formatChildIntakeName,
  formatDswdDate,
  referralStatusLabel,
  sortBeneficiariesOfficial,
  todayIsoDate,
} from '../utils/formatters';
import { generateOfficialPdf } from '../utils/pdfStudio';
import { evaluateChildWho, formatZScore } from '../utils/whoGrowth';

interface NutritionRecoveryViewProps {
  center: Center;
  childrenRecords: ChildRecord[];
  settings: AppSettings;
  onSaveChild: (child: ChildRecord) => Promise<void>;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

type MetricKey = 'wfa' | 'hfa' | 'wfh';

export const NutritionRecoveryView: React.FC<NutritionRecoveryViewProps> = ({
  center,
  childrenRecords,
  settings,
  onSaveChild,
  onBack,
  onNotify,
}) => {
  const [activeMetric, setActiveMetric] = useState<MetricKey>('wfa');
  const [editingChildId, setEditingChildId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<ReferralStatus>('PENDING');
  const [draftDate, setDraftDate] = useState<string>(todayIsoDate());
  const [draftFacility, setDraftFacility] = useState<string>('');
  const [draftNotes, setDraftNotes] = useState<string>('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);
  const [previewPdf, setPreviewPdf] = useState<{ blobUrl: string; filename: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    return () => {
      if (previewPdf?.blobUrl) URL.revokeObjectURL(previewPdf.blobUrl);
    };
  }, [previewPdf]);

  const centerChildren = useMemo(
    () => sortBeneficiariesOfficial(childrenRecords.filter((c) => c.centerId === center.id)),
    [childrenRecords, center.id]
  );

  const evaluations = useMemo(
    () => centerChildren.map((child) => ({ child, who: evaluateChildWho(child) })),
    [centerChildren]
  );

  // Compute Baseline, 90d, 180d Normal / Moderate / Severe counts for selected WHO metric
  const stageStats = useMemo(() => {
    const stages: { key: 'baseline' | 'midline90' | 'endline180'; label: string }[] = [
      { key: 'baseline', label: 'Baseline (Day 1)' },
      { key: 'midline90', label: 'Midline (90d)' },
      { key: 'endline180', label: 'Endline (180d)' },
    ];
    return stages.map((st) => {
      let normal = 0;
      let moderate = 0;
      let severe = 0;
      let weighed = 0;
      for (const { who } of evaluations) {
        const res = who[st.key][activeMetric];
        if (res.severity === 'missing') continue;
        weighed++;
        if (res.severity === 'severe') severe++;
        else if (res.severity === 'moderate') moderate++;
        else normal++;
      }
      return { ...st, normal, moderate, severe, weighed };
    });
  }, [evaluations, activeMetric]);

  // Weight & height gain averages from Baseline to latest follow-up
  const gainStats = useMemo(() => {
    const wtGains90: number[] = [];
    const wtGains180: number[] = [];
    const htGains90: number[] = [];
    const htGains180: number[] = [];
    let baselineAtRisk = 0;
    let recovered = 0;

    for (const { who } of evaluations) {
      if (who.midline90.weightGainKg !== null) wtGains90.push(who.midline90.weightGainKg);
      if (who.endline180.weightGainKg !== null) wtGains180.push(who.endline180.weightGainKg);
      if (who.midline90.heightGainCm !== null) htGains90.push(who.midline90.heightGainCm);
      if (who.endline180.heightGainCm !== null) htGains180.push(who.endline180.heightGainCm);
      if (who.baseline.isAtRisk) {
        baselineAtRisk++;
        if ((who.latestStage === 'midline90' || who.latestStage === 'endline180') && !who.latestEvaluation.isAtRisk) {
          recovered++;
        }
      }
    }

    const avg = (arr: number[]) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
    return {
      avgWt90: avg(wtGains90),
      avgWt180: avg(wtGains180),
      avgHt90: avg(htGains90),
      avgHt180: avg(htGains180),
      n90: wtGains90.length,
      n180: wtGains180.length,
      baselineAtRisk,
      recovered,
      recoveryPct: baselineAtRisk > 0 ? Math.round((recovered / baselineAtRisk) * 100) : 0,
    };
  }, [evaluations]);

  // Children needing referral attention (at-risk at Baseline or latest, OR already has a referral status logged)
  const referralCases = useMemo(
    () =>
      evaluations.filter(
        ({ child, who }) =>
          who.isAtRisk ||
          who.baseline.isAtRisk ||
          (child.referralStatus && child.referralStatus !== 'NONE')
      ),
    [evaluations]
  );

  const startEditReferral = (child: ChildRecord) => {
    setEditingChildId(child.id);
    setDraftStatus(child.referralStatus || 'PENDING');
    setDraftDate(child.referralDate || todayIsoDate());
    setDraftFacility(child.referralFacility || `Brgy. ${center.locationBarangay} BHS / RHU`);
    setDraftNotes(child.referralNotes || '');
  };

  const saveReferral = async (child: ChildRecord) => {
    setSavingId(child.id);
    try {
      const updated: ChildRecord = {
        ...child,
        referredSocialServices: draftStatus !== 'NONE' ? true : child.referredSocialServices,
        referralStatus: draftStatus,
        referralDate: draftDate,
        referralFacility: draftFacility.trim(),
        referralNotes: draftNotes.trim(),
        updatedAt: new Date().toISOString(),
      };
      await onSaveChild(updated);
      setEditingChildId(null);
      onNotify(`Saved RHU/BHS referral follow-up for ${formatChildIntakeName(child)}.`);
    } finally {
      setSavingId(null);
    }
  };

  const handlePrintGrowthCard = async (targetChildren: ChildRecord[], labelId: string) => {
    setPdfBusyId(labelId);
    try {
      const res = await generateOfficialPdf(
        'CHILD_GROWTH_CARDS',
        center,
        targetChildren,
        settings.defaultPaperSize || 'legal',
        settings.customLogoDataUrl,
        settings.lguLogoDataUrl,
        settings.bagongPilipinasLogoDataUrl
      );
      if (previewPdf?.blobUrl) URL.revokeObjectURL(previewPdf.blobUrl);
      setPreviewPdf({ blobUrl: res.blobUrl, filename: res.filename });
    } catch {
      onNotify('Could not generate the Child Growth Card PDF.');
    } finally {
      setPdfBusyId(null);
    }
  };

  const maxStageTotal = Math.max(1, ...stageStats.map((s) => s.weighed));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to {center.facilityName} Roster
          </button>
          <h1 className="text-xl font-bold text-[#141923] dark:text-[#F4F7FC] tracking-tight">
            Baseline → 180d Nutrition Recovery & RHU Referral Follow-Up
          </h1>
          <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
            {center.facilityName} · Brgy. {center.locationBarangay}, {center.cityMunicipality} · {centerChildren.length} encoded children
          </p>
        </div>

        <button
          type="button"
          disabled={pdfBusyId !== null || centerChildren.length === 0}
          onClick={() => handlePrintGrowthCard(centerChildren, 'ALL')}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white disabled:opacity-50 transition-colors cursor-pointer self-start lg:self-auto"
        >
          <FileText className="w-4 h-4" />
          {pdfBusyId === 'ALL' ? 'Building Cards…' : 'Print All Growth Cards (2-Up PDF)'}
        </button>
      </div>

      {/* Top Charts Grid (Offline Inline SVG Charts — Single Flat Elevation) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Chart: WHO Classification Shift (Baseline -> 90d -> 180d) */}
        <div className="xl:col-span-7 bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
                WHO Nutritional Shift (Baseline → 90d → 180d)
              </h2>
              <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
                Distribution of Normal, Moderate, and Severe classifications across feeding stages
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] overflow-hidden text-xs font-semibold">
              {(['wfa', 'hfa', 'wfh'] as MetricKey[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setActiveMetric(m)}
                  className={`px-3 py-1.5 uppercase cursor-pointer transition-colors ${
                    activeMetric === m
                      ? 'bg-[#2962B2] text-white'
                      : 'bg-white dark:bg-[#141A24] text-[#4B5669] dark:text-[#A3B0C5] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Offline Responsive SVG Horizontal Stacked Bar Chart */}
          <svg
            viewBox="0 0 560 190"
            className="w-full h-auto"
            role="img"
            aria-label="Baseline to 180d WHO Nutritional Status Comparison Chart"
          >
            {stageStats.map((st, idx) => {
              const rowY = 18 + idx * 54;
              const barX = 128;
              const barMaxW = 350;
              const total = st.weighed;
              const normW = total > 0 ? (st.normal / maxStageTotal) * barMaxW : 0;
              const modW = total > 0 ? (st.moderate / maxStageTotal) * barMaxW : 0;
              const sevW = total > 0 ? (st.severe / maxStageTotal) * barMaxW : 0;

              return (
                <g key={st.key}>
                  <text
                    x="0"
                    y={rowY + 14}
                    className="fill-[#141923] dark:fill-[#F4F7FC] text-[12px] font-semibold"
                  >
                    {st.label}
                  </text>
                  <text
                    x="0"
                    y={rowY + 29}
                    className="fill-[#4B5669] dark:fill-[#A3B0C5] text-[10px] font-mono"
                  >
                    {total} weighed
                  </text>

                  {/* Track */}
                  <rect
                    x={barX}
                    y={rowY + 2}
                    width={barMaxW}
                    height="24"
                    rx="4"
                    className="fill-[#EEF2F7] dark:fill-[#242F42]"
                  />

                  {/* Normal Segment */}
                  {normW > 0 && (
                    <rect
                      x={barX}
                      y={rowY + 2}
                      width={normW}
                      height="24"
                      rx="3"
                      fill="#6B9E2E"
                    >
                      <title>{`${st.label}: ${st.normal} Normal / Elevated`}</title>
                    </rect>
                  )}

                  {/* Moderate Segment */}
                  {modW > 0 && (
                    <rect
                      x={barX + normW}
                      y={rowY + 2}
                      width={modW}
                      height="24"
                      fill="#E05D3C"
                    >
                      <title>{`${st.label}: ${st.moderate} Moderate At-Risk`}</title>
                    </rect>
                  )}

                  {/* Severe Segment */}
                  {sevW > 0 && (
                    <rect
                      x={barX + normW + modW}
                      y={rowY + 2}
                      width={sevW}
                      height="24"
                      rx="2"
                      fill="#D32F2F"
                    >
                      <title>{`${st.label}: ${st.severe} Severe At-Risk`}</title>
                    </rect>
                  )}

                  {/* Right Count Readout */}
                  <text
                    x={barX + barMaxW + 10}
                    y={rowY + 18}
                    className="fill-[#141923] dark:fill-[#F4F7FC] text-[11px] font-mono font-semibold"
                  >
                    {st.normal}N · {st.moderate}M · {st.severe}S
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-[#E4EAF3] dark:border-[#242F42] text-xs text-[#4B5669] dark:text-[#A3B0C5]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-[#6B9E2E]" /> Normal / Elevated (N)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-[#E05D3C]" /> Moderate Underweight / Stunted / Wasted (M)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-[#D32F2F]" /> Severe At-Risk (S)
            </span>
          </div>
        </div>

        {/* Right Card: Weight & Height Gain + Recovery Rate Summary */}
        <div className="xl:col-span-5 bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC]">
              Growth Gain & Recovery Summary
            </h2>
            <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
              Average child weight & height progress relative to Baseline
            </p>

            <div className="grid grid-cols-2 gap-4 mt-4">
              <div>
                <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">Avg Weight Gain (90d)</p>
                <p className="text-xl font-bold font-mono-num text-[#2962B2] dark:text-[#8FB8FF] mt-0.5">
                  {gainStats.avgWt90 !== null
                    ? `${gainStats.avgWt90 >= 0 ? '+' : ''}${gainStats.avgWt90.toFixed(2)} kg`
                    : '—'}
                </p>
                <p className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">
                  {gainStats.n90} children measured
                </p>
              </div>

              <div>
                <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">Avg Weight Gain (180d)</p>
                <p className="text-xl font-bold font-mono-num text-[#6B9E2E] dark:text-[#A8D96B] mt-0.5">
                  {gainStats.avgWt180 !== null
                    ? `${gainStats.avgWt180 >= 0 ? '+' : ''}${gainStats.avgWt180.toFixed(2)} kg`
                    : '—'}
                </p>
                <p className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">
                  {gainStats.n180} children measured
                </p>
              </div>

              <div>
                <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">Avg Height Gain (90d)</p>
                <p className="text-xl font-bold font-mono-num text-[#141923] dark:text-[#F4F7FC] mt-0.5">
                  {gainStats.avgHt90 !== null
                    ? `${gainStats.avgHt90 >= 0 ? '+' : ''}${gainStats.avgHt90.toFixed(1)} cm`
                    : '—'}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">Avg Height Gain (180d)</p>
                <p className="text-xl font-bold font-mono-num text-[#141923] dark:text-[#F4F7FC] mt-0.5">
                  {gainStats.avgHt180 !== null
                    ? `${gainStats.avgHt180 >= 0 ? '+' : ''}${gainStats.avgHt180.toFixed(1)} cm`
                    : '—'}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-[#E4EAF3] dark:border-[#242F42]">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                Baseline At-Risk Recovery Rate
              </span>
              <span className="font-mono-num font-bold text-[#6B9E2E] dark:text-[#A8D96B]">
                {gainStats.recovered} / {gainStats.baselineAtRisk} ({gainStats.recoveryPct}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#E4EAF3] dark:bg-[#242F42] overflow-hidden">
              <div
                className="h-full bg-[#6B9E2E] dark:bg-[#A8D96B]"
                style={{ width: `${gainStats.recoveryPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* At-Risk RHU / BHS Referral Follow-Up Table */}
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#CBD5E4] dark:border-[#2D394D] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-[#D32F2F] dark:text-[#F87171]" />
            <h2 className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC]">
              At-Risk Case Follow-Up & RHU / BHS Referral Notes ({referralCases.length})
            </h2>
          </div>
          <span className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
            Log referral dates, facility, and health worker follow-up notes directly per child
          </span>
        </div>

        {referralCases.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-[#6B9E2E] dark:text-[#A8D96B]">
              No Moderate or Severe At-Risk Cases Flagged
            </p>
            <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-1">
              All weighed children in this facility are currently within Normal / Elevated WHO Z-score ranges.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F9FD] dark:bg-[#141A24] border-b border-[#CBD5E4] dark:border-[#2D394D] text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5]">
                  <th className="py-2.5 px-4">Child Name & Code</th>
                  <th className="py-2.5 px-3">Latest WHO Status</th>
                  <th className="py-2.5 px-3">Referral Status</th>
                  <th className="py-2.5 px-3">RHU / BHS & Notes</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                {referralCases.map(({ child, who }) => {
                  const isEditing = editingChildId === child.id;
                  const ev = who.latestEvaluation;
                  return (
                    <tr key={child.id} className="align-top">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                          {formatChildIntakeName(child)}
                        </div>
                        <div className="text-xs font-mono-num text-[#4B5669] dark:text-[#A3B0C5]">
                          {child.childCode} · {child.sex} · DOB {formatDswdDate(child.dob)}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-xs">
                        <div className="font-semibold text-[#D32F2F] dark:text-[#FCA5A5]">
                          {who.isAtRisk ? 'At-Risk (Latest)' : 'Normalized (Was At-Risk)'}
                        </div>
                        <div className="font-mono-num text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
                          WFA: {ev.wfa.shortLabel} ({formatZScore(ev.wfa.zScore)}) · HFA: {ev.hfa.shortLabel} · WFH: {ev.wfh.shortLabel}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-xs">
                        {isEditing ? (
                          <div className="space-y-2 min-w-[165px]">
                            <select
                              value={draftStatus}
                              onChange={(e) => setDraftStatus(e.target.value as ReferralStatus)}
                              className="w-full h-8 px-2 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-xs text-[#141923] dark:text-[#F4F7FC]"
                            >
                              <option value="PENDING">Pending Referral</option>
                              <option value="UNDER_CARE">Under BHS / RHU Care</option>
                              <option value="RECOVERED">Recovered / Normalized</option>
                              <option value="NONE">No Referral Logged</option>
                            </select>
                            <input
                              type="date"
                              value={draftDate}
                              onChange={(e) => setDraftDate(e.target.value)}
                              className="w-full h-8 px-2 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-xs font-mono-num text-[#141923] dark:text-[#F4F7FC]"
                            />
                          </div>
                        ) : (
                          <div>
                            <span
                              className={`font-semibold ${
                                child.referralStatus === 'RECOVERED'
                                  ? 'text-[#6B9E2E] dark:text-[#A8D96B]'
                                  : child.referralStatus === 'UNDER_CARE'
                                  ? 'text-[#2962B2] dark:text-[#8FB8FF]'
                                  : 'text-[#E05D3C] dark:text-[#FDBA74]'
                              }`}
                            >
                              {referralStatusLabel(child.referralStatus)}
                            </span>
                            {child.referralDate && (
                              <div className="font-mono-num text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
                                {formatDswdDate(child.referralDate)}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 text-xs max-w-xs">
                        {isEditing ? (
                          <div className="space-y-2 min-w-[220px]">
                            <input
                              type="text"
                              value={draftFacility}
                              onChange={(e) => setDraftFacility(e.target.value)}
                              placeholder="RHU / Barangay Health Station"
                              className="w-full h-8 px-2.5 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-xs text-[#141923] dark:text-[#F4F7FC]"
                            />
                            <textarea
                              rows={2}
                              value={draftNotes}
                              onChange={(e) => setDraftNotes(e.target.value)}
                              placeholder="Follow-up action, RUTF/micronutrients given, next BHS checkup…"
                              className="w-full p-2 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-xs text-[#141923] dark:text-[#F4F7FC]"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-[#141923] dark:text-[#F4F7FC]">
                              {child.referralFacility || '—'}
                            </div>
                            <div className="text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
                              {child.referralNotes || 'No follow-up notes yet.'}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingId === child.id}
                              onClick={() => saveReferral(child)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#6B9E2E] hover:bg-[#588324] text-white cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingChildId(null)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEditReferral(child)}
                              className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                            >
                              Update Note
                            </button>
                            <button
                              type="button"
                              disabled={pdfBusyId !== null}
                              onClick={() => handlePrintGrowthCard([child], child.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#2962B2] dark:text-[#8FB8FF]" />
                              {pdfBusyId === child.id ? '…' : 'Growth Card'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline PDF Preview Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC]">
                  Individual Child Growth & Referral Card Preview
                </h3>
                <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">{previewPdf.filename}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const win = iframeRef.current?.contentWindow;
                    if (win) {
                      win.focus();
                      win.print();
                    }
                  }}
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
              title="Child Growth Card PDF Preview"
              className="flex-1 w-full bg-[#E4EAF3]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
