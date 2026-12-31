import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  GitMerge,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { Center, ChildRecord } from '../types/bnis';
import {
  ColumnMapping,
  MergeFieldKey,
  MergeResolution,
  MergeRowStatus,
  ParsedWorkbookResult,
  StagedMergeRow,
  buildMergedChildRecord,
  buildStagedMergeRows,
  parseSpreadsheetFile,
} from '../utils/excelMerge';
import { generateId, todayIsoDate } from '../utils/formatters';

interface ExcelMergeModalProps {
  centers: Center[];
  childrenRecords: ChildRecord[];
  defaultCenterId?: string | null;
  onClose: () => void;
  onCreateQuickCenter: (center: Center) => Promise<void>;
  onCommitMerge: (params: {
    targetCenter: Center;
    recordsToSave: ChildRecord[];
    newCount: number;
    updatedCount: number;
    skippedCount: number;
    fileName: string;
  }) => Promise<void>;
}

const KEY_MAPPING_FIELDS: { key: MergeFieldKey; label: string }[] = [
  { key: 'lastName', label: 'Last Name' },
  { key: 'firstName', label: 'First Name' },
  { key: 'middleName', label: 'Middle Name' },
  { key: 'fullName', label: 'Full Name (if 1 col)' },
  { key: 'sex', label: 'Sex' },
  { key: 'dob', label: 'Date of Birth' },
  { key: 'beneficiaryType', label: 'List Type' },
  { key: 'childPsn', label: 'PhilSys PSN' },
  { key: 'pantawidHouseholdNo', label: '4Ps Household #' },
  { key: 'parentFullName', label: 'Parent / Guardian' },
  { key: 'baselineWeight', label: 'Baseline Wt (kg)' },
  { key: 'baselineHeight', label: 'Baseline Ht (cm)' },
  { key: 'midlineWeight', label: 'Midline Wt (kg)' },
  { key: 'midlineHeight', label: 'Midline Ht (cm)' },
  { key: 'endlineWeight', label: 'Endline Wt (kg)' },
  { key: 'endlineHeight', label: 'Endline Ht (cm)' },
];

export const ExcelMergeModal: React.FC<ExcelMergeModalProps> = ({
  centers,
  childrenRecords,
  defaultCenterId,
  onClose,
  onCreateQuickCenter,
  onCommitMerge,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [workbook, setWorkbook] = useState<ParsedWorkbookResult | null>(null);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [targetCenterId, setTargetCenterId] = useState<string>(
    defaultCenterId || centers[0]?.id || '__NEW__'
  );
  const [newFacilityName, setNewFacilityName] = useState('');
  const [newBarangay, setNewBarangay] = useState('');
  const [newLgu, setNewLgu] = useState(centers[0]?.cityMunicipality || '');
  const [newProvince, setNewProvince] = useState(centers[0]?.province || 'South Cotabato');

  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [statusTab, setStatusTab] = useState<'ALL' | MergeRowStatus>('ALL');
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, MergeResolution>>({});

  const activeSheet = workbook?.sheets[selectedSheetIdx] || null;

  const existingCenterChildren = useMemo(
    () =>
      targetCenterId && targetCenterId !== '__NEW__'
        ? childrenRecords.filter((c) => c.centerId === targetCenterId)
        : [],
    [childrenRecords, targetCenterId]
  );

  const stagedRows: StagedMergeRow[] = useMemo(() => {
    if (!activeSheet) return [];
    const baseRows = buildStagedMergeRows(
      activeSheet,
      mapping,
      targetCenterId === '__NEW__' ? 'pending-new-center' : targetCenterId,
      existingCenterChildren
    );
    return baseRows.map((r) => ({
      ...r,
      resolution: overrides[r.rowId] || r.resolution,
    }));
  }, [activeSheet, mapping, targetCenterId, existingCenterChildren, overrides]);

  const counts = useMemo(() => {
    const c = { ALL: stagedRows.length, NEW: 0, CONFLICT: 0, IDENTICAL: 0, INVALID: 0 };
    for (const r of stagedRows) c[r.status]++;
    return c;
  }, [stagedRows]);

  const visibleRows = useMemo(
    () => (statusTab === 'ALL' ? stagedRows : stagedRows.filter((r) => r.status === statusTab)),
    [stagedRows, statusTab]
  );

  const approvedSummary = useMemo(() => {
    let toCreate = 0;
    let toUpdate = 0;
    let toSkip = 0;
    for (const r of stagedRows) {
      if (r.status === 'INVALID' || r.resolution === 'SKIP' || r.resolution === 'KEEP_EXISTING') {
        toSkip++;
      } else if (!r.existingChild) {
        toCreate++;
      } else {
        toUpdate++;
      }
    }
    return { toCreate, toUpdate, toSkip };
  }, [stagedRows]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setParsing(true);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setWorkbook(parsed);
      setSelectedSheetIdx(0);
      setMapping(parsed.sheets[0]?.detectedMapping || {});
      setOverrides({});
      setStatusTab('ALL');
      if (!newFacilityName && targetCenterId === '__NEW__') {
        setNewFacilityName(file.name.replace(/\.(xlsx|csv|txt)$/i, '').replace(/[_-]+/g, ' ').slice(0, 60));
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse spreadsheet file.');
      setWorkbook(null);
    } finally {
      setParsing(false);
      e.target.value = '';
    }
  };

  const handleSelectSheet = (idx: number) => {
    if (!workbook) return;
    setSelectedSheetIdx(idx);
    setMapping(workbook.sheets[idx]?.detectedMapping || {});
    setOverrides({});
  };

  const setBulkConflictResolution = (res: MergeResolution) => {
    const next = { ...overrides };
    for (const r of stagedRows) {
      if (r.status === 'CONFLICT') {
        next[r.rowId] = res;
      }
    }
    setOverrides(next);
  };

  const handleApplyMerge = async () => {
    if (!workbook || !activeSheet) return;
    setParseError(null);

    if (approvedSummary.toCreate + approvedSummary.toUpdate === 0) {
      setParseError('No new or updated rows are approved for merge. Adjust row actions first.');
      return;
    }

    let targetCenter = centers.find((c) => c.id === targetCenterId) || null;

    if (targetCenterId === '__NEW__') {
      if (!newFacilityName.trim()) {
        setParseError('Enter a Facility / Center Name before creating a new center for this merge.');
        return;
      }
      const now = new Date().toISOString();
      const today = todayIsoDate();
      targetCenter = {
        id: generateId('center'),
        cycleYear: 'CY 2026',
        cityMunicipality: newLgu.trim() || 'Koronadal City',
        province: newProvince.trim() || 'South Cotabato',
        facilityName: newFacilityName.trim(),
        locationBarangay: newBarangay.trim() || 'Barangay Poblacion',
        cdwName: '',
        category: 'CDC',
        ppanPriority: false,
        communityGarden: false,
        washFacility: false,
        preparedByName: '',
        preparedByDate: today,
        notedByName: '',
        notedByDate: today,
        approvedByName: '',
        approvedByDate: today,
        feedingTargetDays: 120,
        createdAt: now,
        updatedAt: now,
      };
    }

    if (!targetCenter) {
      setParseError('Please select a target center.');
      return;
    }

    const usedCodes = new Set(childrenRecords.map((c) => c.childCode.trim().toUpperCase()).filter(Boolean));
    const recordsToSave: ChildRecord[] = [];
    for (const row of stagedRows) {
      const built = buildMergedChildRecord(row, targetCenter.id, usedCodes);
      if (built) recordsToSave.push(built);
    }

    if (recordsToSave.length === 0) {
      setParseError('No new or updated rows are approved for merge. Adjust row actions first.');
      return;
    }

    setCommitting(true);
    try {
      if (targetCenterId === '__NEW__') {
        await onCreateQuickCenter(targetCenter);
      }
      await onCommitMerge({
        targetCenter,
        recordsToSave,
        newCount: approvedSummary.toCreate,
        updatedCount: approvedSummary.toUpdate,
        skippedCount: approvedSummary.toSkip,
        fileName: workbook.fileName,
      });
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Failed to commit Excel merge. Please try again.'
      );
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] java-panel shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Classic Java Swing Titlebar */}
        <div className="px-4 py-2.5 java-dialog-titlebar flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <GitMerge className="w-4 h-4 shrink-0" />
            <span>Multi-CDW Excel Masterlist Merge &amp; Conflict Preview</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-white/85 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close Excel Merge modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Bar */}
        <div className="p-3.5 bg-[#EDF1F7] dark:bg-[#151B26] border-b border-[#9AA7BA] dark:border-[#2B364A] space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => void handleFileSelected(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={parsing}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 java-btn-primary px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                {parsing
                  ? 'Reading Spreadsheet...'
                  : workbook
                    ? 'Choose Another Excel / CSV'
                    : 'Select CDW Excel (.xlsx / .csv)'}
              </button>

              {workbook && (
                <span className="text-xs font-medium text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-[#4D7C1F] dark:text-[#98CE5B]" />
                  <strong>{workbook.fileName}</strong>
                  <span className="text-[#556070] dark:text-[#B0B8C5]">
                    · {(workbook.fileSizeBytes / 1024).toFixed(1)} KB
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                Target Center:
              </label>
              <select
                value={targetCenterId}
                onChange={(e) => {
                  setTargetCenterId(e.target.value);
                  setOverrides({});
                }}
                className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs font-medium text-[#1C1E21] dark:text-[#E4E6EB]"
              >
                {centers.map((ct) => (
                  <option key={ct.id} value={ct.id}>
                    {ct.facilityName} ({ct.locationBarangay}, {ct.cityMunicipality})
                  </option>
                ))}
                <option value="__NEW__">+ Create New Center from File...</option>
              </select>

              {workbook && workbook.sheets.length > 1 && (
                <select
                  value={selectedSheetIdx}
                  onChange={(e) => handleSelectSheet(Number(e.target.value))}
                  className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs font-medium text-[#1C1E21] dark:text-[#E4E6EB]"
                >
                  {workbook.sheets.map((sh, i) => (
                    <option key={sh.sheetName} value={i}>
                      Sheet: {sh.sheetName} ({sh.rawRows.length} rows)
                    </option>
                  ))}
                </select>
              )}

              {activeSheet && (
                <button
                  type="button"
                  onClick={() => setShowColumnMapper((v) => !v)}
                  className="java-btn px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  {showColumnMapper ? 'Hide Column Mapping' : 'Adjust Column Mapping'}
                </button>
              )}
            </div>
          </div>

          {targetCenterId === '__NEW__' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-[#BCC6D6] dark:border-[#2B364A]">
              <input
                type="text"
                value={newFacilityName}
                onChange={(e) => setNewFacilityName(e.target.value)}
                placeholder="New CDC / SNP Facility Name *"
                className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newBarangay}
                onChange={(e) => setNewBarangay(e.target.value)}
                placeholder="Barangay"
                className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newLgu}
                onChange={(e) => setNewLgu(e.target.value)}
                placeholder="City / Municipality"
                className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={newProvince}
                onChange={(e) => setNewProvince(e.target.value)}
                placeholder="Province"
                className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs"
              />
            </div>
          )}

          {showColumnMapper && activeSheet && (
            <div className="p-3 border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#181F2B] grid grid-cols-2 sm:grid-cols-4 gap-2">
              {KEY_MAPPING_FIELDS.map((field) => (
                <label key={field.key} className="block space-y-1">
                  <span className="block text-[11px] font-semibold text-[#425066] dark:text-[#B0B8C5]">
                    {field.label}
                  </span>
                  <select
                    value={mapping[field.key] ?? -1}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setMapping((prev) => {
                        const next = { ...prev };
                        if (val < 0) delete next[field.key];
                        else next[field.key] = val;
                        return next;
                      });
                    }}
                    className="w-full border border-[#9AA7BA] dark:border-[#35435A] bg-[#F7F9FC] dark:bg-[#11161F] px-2 py-1 text-xs"
                  >
                    <option value={-1}>— Not Mapped —</option>
                    {activeSheet.headers.map((h, i) => (
                      <option key={`${h}-${i}`} value={i}>
                        Col {i + 1}: {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          {parseError && (
            <div className="border border-[#C62828] bg-[#FFE0DF] dark:bg-[#441618] px-3 py-2 text-xs font-medium text-[#B71C1C] dark:text-[#FF9494] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}
        </div>

        {/* Body: Empty State or Conflict Preview JTable */}
        <div className="flex-1 overflow-y-auto bg-[#F7F9FC] dark:bg-[#181F2B] p-3.5 space-y-3">
          {!workbook ? (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#141A24] space-y-3">
              <FileSpreadsheet className="w-10 h-10 text-[#1E4D8C] dark:text-[#6DA3F5]" />
              <div className="max-w-md space-y-1">
                <p className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                  Upload a CDW Center Excel Masterlist (.xlsx or .csv)
                </p>
                <p className="text-xs text-[#556070] dark:text-[#B0B8C5] leading-relaxed">
                  BNIS Intake automatically matches incoming children against your laptop database by Child Code, PhilSys PSN, or Name + Date of Birth—showing side-by-side differences before a single record is modified.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 java-btn-primary px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Select Excel / CSV File
              </button>
            </div>
          ) : (
            <>
              {/* Folder-style Filter Tabs + Bulk Conflict Controls */}
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#9AA7BA] dark:border-[#2B364A]">
                <div className="flex flex-wrap items-end gap-1">
                  {(
                    [
                      { id: 'ALL', label: `All Rows (${counts.ALL})` },
                      { id: 'NEW', label: `New (${counts.NEW})` },
                      { id: 'CONFLICT', label: `Conflicts / Updates (${counts.CONFLICT})` },
                      { id: 'IDENTICAL', label: `Identical (${counts.IDENTICAL})` },
                      { id: 'INVALID', label: `Needs Fix (${counts.INVALID})` },
                    ] as { id: 'ALL' | MergeRowStatus; label: string }[]
                  ).map((tab) => {
                    const active = statusTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStatusTab(tab.id)}
                        className={`px-3 py-1.5 text-xs font-semibold border border-b-0 whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#181F2B] border-[#9AA7BA] dark:border-[#35435A] text-[#1E4D8C] dark:text-[#6DA3F5] -mb-px pb-2'
                            : 'bg-[#E2E8F2] dark:bg-[#1F2735] border-[#BCC6D6] dark:border-[#2B364A] text-[#425066] dark:text-[#B0B8C5] hover:bg-[#EDF1F7]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {counts.CONFLICT > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pb-1.5 text-xs">
                    <span className="font-semibold text-[#425066] dark:text-[#B0B8C5]">
                      All Conflicts:
                    </span>
                    <button
                      type="button"
                      onClick={() => setBulkConflictResolution('SMART_MERGE')}
                      className="java-btn px-2 py-1 text-xs font-semibold cursor-pointer"
                    >
                      Smart Fill (Recommended)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkConflictResolution('USE_INCOMING')}
                      className="java-btn px-2 py-1 text-xs font-semibold cursor-pointer"
                    >
                      Use Incoming Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkConflictResolution('KEEP_EXISTING')}
                      className="java-btn px-2 py-1 text-xs font-semibold cursor-pointer"
                    >
                      Keep Existing
                    </button>
                  </div>
                )}
              </div>

              {/* Conflict Preview JTable */}
              <div className="overflow-x-auto border border-[#9AA7BA] dark:border-[#35435A]">
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      <th className="w-14 text-center">Row</th>
                      <th className="w-28">Status</th>
                      <th className="w-56">Child Name &amp; Profile</th>
                      <th>Field Differences (Current Laptop vs. Incoming Excel)</th>
                      <th className="w-48">Merge Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-6 text-xs text-[#556070] dark:text-[#B0B8C5]">
                          No rows in this filter tab.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((row) => (
                        <tr key={row.rowId}>
                          <td className="text-center font-mono-num text-xs text-[#556070] dark:text-[#B0B8C5]">
                            {row.sourceRowNumber}
                          </td>
                          <td className="whitespace-nowrap">
                            {row.status === 'NEW' && (
                              <span className="inline-block px-2 py-0.5 text-xs font-semibold bg-[#D8F3E4] text-[#126639] dark:bg-[#123624] dark:text-[#7BE0A8]">
                                New Record
                              </span>
                            )}
                            {row.status === 'CONFLICT' && (
                              <span className="inline-block px-2 py-0.5 text-xs font-semibold bg-[#FFF0D1] text-[#9C5900] dark:bg-[#3D2B0D] dark:text-[#FFCA6B]">
                                Conflict ({row.diffs.length})
                              </span>
                            )}
                            {row.status === 'IDENTICAL' && (
                              <span className="inline-block px-2 py-0.5 text-xs font-semibold bg-[#E6ECF4] text-[#425066] dark:bg-[#222B3B] dark:text-[#B0B8C5]">
                                Identical
                              </span>
                            )}
                            {row.status === 'INVALID' && (
                              <span className="inline-block px-2 py-0.5 text-xs font-semibold bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494]">
                                Needs Fix
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                              {row.incomingDraft.lastName || '—'}, {row.incomingDraft.firstName || '—'}
                            </div>
                            <div className="text-xs text-[#556070] dark:text-[#B0B8C5] font-mono-num">
                              {row.incomingDraft.sex} · DOB {row.incomingDraft.dob || 'Missing'} ·{' '}
                              {row.incomingDraft.beneficiaryType}
                            </div>
                            {row.matchReason && (
                              <div className="text-xs text-[#1E4D8C] dark:text-[#6DA3F5] mt-0.5">
                                {row.matchReason}
                              </div>
                            )}
                          </td>
                          <td className="text-xs space-y-1">
                            {row.validationErrors.length > 0 && (
                              <div className="text-[#B71C1C] dark:text-[#FF9494] font-semibold">
                                {row.validationErrors.join(' · ')}
                              </div>
                            )}
                            {row.status === 'NEW' && row.validationErrors.length === 0 && (
                              <span className="text-[#126639] dark:text-[#7BE0A8]">
                                Will be added as a new beneficiary in this center.
                              </span>
                            )}
                            {row.status === 'IDENTICAL' && (
                              <span className="text-[#556070] dark:text-[#B0B8C5]">
                                Already matches existing record — safely skipped.
                              </span>
                            )}
                            {row.diffs.length > 0 && (
                              <div className="space-y-0.5">
                                {row.diffs.map((d) => (
                                  <div key={d.field} className="flex flex-wrap items-baseline gap-1.5">
                                    <span className="font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                                      {d.label}:
                                    </span>
                                    <span className="line-through text-[#556070] dark:text-[#9AA8BE] font-mono-num">
                                      {d.currentValue}
                                    </span>
                                    <span aria-hidden="true">&rarr;</span>
                                    <span className="font-semibold text-[#1E4D8C] dark:text-[#8FB8FF] font-mono-num">
                                      {d.incomingValue}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {row.plausibilityWarnings.length > 0 && (
                              <div className="text-[#9C5900] dark:text-[#FFCA6B] font-medium">
                                NS Note: {row.plausibilityWarnings.join('; ')}
                              </div>
                            )}
                          </td>
                          <td>
                            {row.status === 'INVALID' ? (
                              <span className="text-xs text-[#556070] dark:text-[#9AA8BE]">Skipped (Invalid)</span>
                            ) : (
                              <select
                                value={row.resolution}
                                onChange={(e) =>
                                  setOverrides((prev) => ({
                                    ...prev,
                                    [row.rowId]: e.target.value as MergeResolution,
                                  }))
                                }
                                className="w-full border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2 py-1 text-xs font-medium"
                              >
                                {row.existingChild ? (
                                  <>
                                    <option value="SMART_MERGE">Smart Fill (Recommended)</option>
                                    <option value="USE_INCOMING">Use Incoming Excel</option>
                                    <option value="KEEP_EXISTING">Keep Existing Record</option>
                                    <option value="SKIP">Skip Row</option>
                                  </>
                                ) : (
                                  <>
                                    <option value="USE_INCOMING">Add New Beneficiary</option>
                                    <option value="SKIP">Skip Row</option>
                                  </>
                                )}
                              </select>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Footer Commit Bar */}
        <div className="px-4 py-2.5 bg-[#EDF1F7] dark:bg-[#151B26] border-t border-[#9AA7BA] dark:border-[#2B364A] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-xs text-[#425066] dark:text-[#B0B8C5] flex flex-wrap items-center gap-3 font-mono-num">
            <span>
              Will Add: <strong className="text-[#126639] dark:text-[#7BE0A8]">{approvedSummary.toCreate}</strong>
            </span>
            <span>·</span>
            <span>
              Will Update: <strong className="text-[#9C5900] dark:text-[#FFCA6B]">{approvedSummary.toUpdate}</strong>
            </span>
            <span>·</span>
            <span>
              Skip: <strong>{approvedSummary.toSkip}</strong>
            </span>
            <span className="hidden md:inline font-sans text-[#1E4D8C] dark:text-[#6DA3F5]">
              (Automatic Pre-Merge Recovery Snapshot saved before writing)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="java-btn px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                !workbook ||
                committing ||
                (approvedSummary.toCreate === 0 && approvedSummary.toUpdate === 0)
              }
              onClick={() => void handleApplyMerge()}
              className="inline-flex items-center gap-1.5 java-btn-success px-4 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {committing
                ? 'Saving Snapshot & Merging...'
                : `Apply Approved Merge (${approvedSummary.toCreate + approvedSummary.toUpdate})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
