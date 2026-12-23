import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCheck,
  Download,
  FileText,
  Printer,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { AppSettings, AttendanceRecord, Center, ChildRecord } from '../types/bnis';
import {
  beneficiaryTypeLabel,
  formatChildIntakeName,
  formatDswdDate,
  sortBeneficiariesOfficial,
  todayIsoDate,
} from '../utils/formatters';
import { generateAttendancePdf } from '../utils/pdfStudio';

interface FeedingAttendanceViewProps {
  center: Center;
  childrenRecords: ChildRecord[];
  attendanceRecords: AttendanceRecord[];
  settings: AppSettings;
  onSaveAttendance: (record: AttendanceRecord) => Promise<void>;
  onDeleteAttendance: (attendanceId: string) => Promise<void>;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

const MEAL_OPTIONS = ['Hotmeal and Milk', 'Hotmeal Only', 'Milk Only', 'Nutri-Pack / Ration'];

export const FeedingAttendanceView: React.FC<FeedingAttendanceViewProps> = ({
  center,
  childrenRecords,
  attendanceRecords,
  settings,
  onSaveAttendance,
  onDeleteAttendance,
  onBack,
  onNotify,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(todayIsoDate());
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [saving, setSaving] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [previewPdf, setPreviewPdf] = useState<{ blobUrl: string; filename: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    return () => {
      if (previewPdf?.blobUrl) URL.revokeObjectURL(previewPdf.blobUrl);
    };
  }, [previewPdf]);

  const activeChildren = useMemo(
    () =>
      sortBeneficiariesOfficial(
        childrenRecords.filter((c) => c.centerId === center.id && c.beneficiaryType !== 'DROP_OUT')
      ),
    [childrenRecords, center.id]
  );

  const centerAttendance = useMemo(
    () =>
      attendanceRecords
        .filter((a) => a.centerId === center.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [attendanceRecords, center.id]
  );

  const existingDayRecord = useMemo(
    () => centerAttendance.find((a) => a.date === selectedDate) || null,
    [centerAttendance, selectedDate]
  );

  const [mealType, setMealType] = useState<string>('Hotmeal and Milk');
  const [presentIds, setPresentIds] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<string>('');

  // Sync local draft whenever selectedDate or existingDayRecord changes
  useEffect(() => {
    if (existingDayRecord) {
      setMealType(existingDayRecord.mealType || 'Hotmeal and Milk');
      setPresentIds(new Set(existingDayRecord.presentChildIds));
      setNotes(existingDayRecord.notes || '');
    } else {
      setMealType('Hotmeal and Milk');
      setPresentIds(new Set());
      setNotes('');
    }
  }, [existingDayRecord, selectedDate]);

  // Running Days Fed per child across all logged days in this center
  const childDaysFedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const rec of centerAttendance) {
      for (const cid of rec.presentChildIds) {
        map.set(cid, (map.get(cid) || 0) + 1);
      }
    }
    return map;
  }, [centerAttendance]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const rec of centerAttendance) {
      if (rec.date.length >= 7) set.add(rec.date.slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [centerAttendance]);

  const filteredChildren = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeChildren;
    return activeChildren.filter(
      (c) =>
        formatChildIntakeName(c).toLowerCase().includes(q) ||
        c.childCode.toLowerCase().includes(q)
    );
  }, [activeChildren, search]);

  const totalDaysLogged = centerAttendance.length;
  const cyclePct = Math.min(100, Math.round((totalDaysLogged / 120) * 100));
  const totalMealsAllTime = centerAttendance.reduce((sum, a) => sum + a.presentChildIds.length, 0);

  const persistDay = async (nextPresent: Set<string>, nextMeal: string, nextNotes: string) => {
    setSaving(true);
    try {
      const record: AttendanceRecord = {
        id: `${center.id}__${selectedDate}`,
        centerId: center.id,
        date: selectedDate,
        mealType: nextMeal,
        presentChildIds: Array.from(nextPresent),
        notes: nextNotes.trim(),
        updatedAt: new Date().toISOString(),
      };
      await onSaveAttendance(record);
    } finally {
      setSaving(false);
    }
  };

  const toggleChild = async (childId: string) => {
    const next = new Set(presentIds);
    if (next.has(childId)) {
      next.delete(childId);
    } else {
      next.add(childId);
    }
    setPresentIds(next);
    await persistDay(next, mealType, notes);
  };

  const handleMarkAllPresent = async () => {
    const allIds = new Set(activeChildren.map((c) => c.id));
    setPresentIds(allIds);
    await persistDay(allIds, mealType, notes);
    onNotify(`Marked all ${allIds.size} active children present for ${formatDswdDate(selectedDate)}.`);
  };

  const handleClearDay = async () => {
    setPresentIds(new Set());
    if (existingDayRecord) {
      await onDeleteAttendance(existingDayRecord.id);
      onNotify(`Cleared feeding log for ${formatDswdDate(selectedDate)}.`);
    }
  };

  const handleSaveNotesAndMeal = async () => {
    await persistDay(presentIds, mealType, notes);
    onNotify(`Saved feeding attendance sheet for ${formatDswdDate(selectedDate)}.`);
  };

  const handlePrintPdf = async () => {
    setPdfBusy(true);
    try {
      const scopedAttendance =
        monthFilter === 'ALL'
          ? centerAttendance
          : centerAttendance.filter((a) => a.date.startsWith(monthFilter));
      const label = monthFilter === 'ALL' ? `Full Cycle (${center.cycleYear})` : `Month ${monthFilter}`;
      const res = await generateAttendancePdf(
        center,
        childrenRecords.filter((c) => c.centerId === center.id),
        scopedAttendance,
        label,
        settings.defaultPaperSize || 'legal',
        settings.customLogoDataUrl,
        settings.lguLogoDataUrl,
        settings.bagongPilipinasLogoDataUrl
      );
      if (previewPdf?.blobUrl) URL.revokeObjectURL(previewPdf.blobUrl);
      setPreviewPdf({ blobUrl: res.blobUrl, filename: res.filename });
    } catch {
      onNotify('Could not generate the Feeding Attendance PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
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
            120-Day Daily Feeding Attendance & Meal Tracker
          </h1>
          <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
            {center.facilityName} · Brgy. {center.locationBarangay}, {center.cityMunicipality} · {center.cycleYear}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label="Filter PDF month"
            className="h-9 px-2.5 rounded-lg bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] text-xs font-medium text-[#141923] dark:text-[#F4F7FC]"
          >
            <option value="ALL">PDF: Full 120-Day Cycle</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                PDF: {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={pdfBusy}
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white disabled:opacity-50 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            {pdfBusy ? 'Building PDF…' : 'Print Attendance Summary PDF'}
          </button>
        </div>
      </div>

      {/* 120-Day Progress Bar Strip */}
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <Utensils className="w-4 h-4 text-[#6B9E2E] dark:text-[#A8D96B]" />
            <span className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC]">
              Feeding Cycle Progress: <span className="font-mono-num text-[#6B9E2E] dark:text-[#A8D96B]">Day {totalDaysLogged} / 120</span>
            </span>
          </div>
          <div className="text-xs text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">
            {cyclePct}% complete · {totalMealsAllTime.toLocaleString()} meals served · {activeChildren.length} active beneficiaries
          </div>
        </div>
        <div className="w-full h-2.5 rounded-full bg-[#E4EAF3] dark:bg-[#242F42] overflow-hidden">
          <div
            className="h-full bg-[#6B9E2E] dark:bg-[#A8D96B] transition-all duration-300"
            style={{ width: `${cyclePct}%` }}
          />
        </div>
      </div>

      {/* Daily Roll Call Controls */}
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1">
              Feeding Date
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-[#4B5669] absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-sm font-mono-num text-[#141923] dark:text-[#F4F7FC]"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1">
              Meal Served Today
            </label>
            <select
              value={mealType}
              onChange={(e) => setMealType(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-sm text-[#141923] dark:text-[#F4F7FC]"
            >
              {MEAL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1">
              Menu / Daily Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Arroz Caldo with Egg & Fresh Milk"
              className="w-full h-9 px-3 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-sm text-[#141923] dark:text-[#F4F7FC]"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveNotesAndMeal}
              className="w-full h-9 px-3 rounded-lg text-xs font-semibold bg-[#6B9E2E] hover:bg-[#588324] text-white transition-colors cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Day Log'}
            </button>
          </div>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4EAF3] dark:border-[#242F42]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleMarkAllPresent}
              disabled={activeChildren.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white disabled:opacity-50 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              Mark All Active Present ({activeChildren.length})
            </button>

            <button
              type="button"
              onClick={handleClearDay}
              disabled={!existingDayRecord && presentIds.size === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] text-[#D32F2F] dark:text-[#FCA5A5] hover:bg-[#FEF2F2] dark:hover:bg-[#3A1E22] disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Day
            </button>

            <span className="text-xs font-semibold text-[#141923] dark:text-[#F4F7FC] font-mono-num ml-1">
              Present on {formatDswdDate(selectedDate)}:{' '}
              <span className="text-[#6B9E2E] dark:text-[#A8D96B]">
                {presentIds.size} / {activeChildren.length}
              </span>
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#4B5669] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter child name or code…"
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-xs text-[#141923] dark:text-[#F4F7FC]"
            />
          </div>
        </div>
      </div>

      {/* Main Split: Attendance Roster + Logged Feeding Dates History */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Roster Table */}
        <div className="xl:col-span-9 bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl overflow-hidden">
          {activeChildren.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-[#141923] dark:text-[#F4F7FC]">
                No Active Beneficiaries in This Center
              </p>
              <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-1">
                Encode Original, Additional, or Replacement children first to record daily feeding attendance.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-[#F6F9FD] dark:bg-[#141A24] border-b border-[#CBD5E4] dark:border-[#2D394D] text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5]">
                    <th className="py-2.5 px-4 w-12 text-center">#</th>
                    <th className="py-2.5 px-3">Child Name & Code</th>
                    <th className="py-2.5 px-3 text-center">Sex</th>
                    <th className="py-2.5 px-3">List</th>
                    <th className="py-2.5 px-3 text-center">Total Days Fed</th>
                    <th className="py-2.5 px-4 text-right">Status ({formatDswdDate(selectedDate)})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                  {filteredChildren.map((child, idx) => {
                    const isPresent = presentIds.has(child.id);
                    const totalFed = childDaysFedMap.get(child.id) || 0;
                    return (
                      <tr
                        key={child.id}
                        onClick={() => toggleChild(child.id)}
                        className={`cursor-pointer transition-colors ${
                          isPresent
                            ? 'bg-[#F4FAEC] dark:bg-[#1F2E1A]/50 hover:bg-[#EAF5DB] dark:hover:bg-[#1F2E1A]/80'
                            : 'hover:bg-[#F6F9FD] dark:hover:bg-[#222B3B]/60'
                        }`}
                      >
                        <td className="py-2.5 px-4 text-center font-mono-num text-xs text-[#4B5669] dark:text-[#A3B0C5]">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[#141923] dark:text-[#F4F7FC]">
                            {formatChildIntakeName(child)}
                          </div>
                          <div className="text-xs font-mono-num text-[#4B5669] dark:text-[#A3B0C5]">
                            {child.childCode} · {child.mealType}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono-num text-xs font-semibold text-[#141923] dark:text-[#F4F7FC]">
                          {child.sex}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-[#4B5669] dark:text-[#A3B0C5]">
                          {beneficiaryTypeLabel(child.beneficiaryType)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono-num text-xs font-semibold text-[#141923] dark:text-[#F4F7FC]">
                          {totalFed} / 120
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleChild(child.id);
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              isPresent
                                ? 'bg-[#6B9E2E] border-[#6B9E2E] text-white'
                                : 'bg-white dark:bg-[#141A24] border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5]'
                            }`}
                          >
                            {isPresent ? <Check className="w-3.5 h-3.5" /> : null}
                            {isPresent ? 'Present' : 'Absent'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Feeding Dates Sidebar */}
        <div className="xl:col-span-3 bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-4 h-fit">
          <h3 className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC] mb-1">
            Logged Feeding Days ({centerAttendance.length})
          </h3>
          <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mb-3">
            Click any date below to inspect or edit that day&apos;s roll call.
          </p>

          {centerAttendance.length === 0 ? (
            <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] py-4 text-center border border-dashed border-[#CBD5E4] dark:border-[#2D394D] rounded-lg">
              No feeding days recorded yet. Mark Day 1 attendance on the left to start the 120-day counter.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
              {centerAttendance.map((rec) => {
                const isSelected = rec.date === selectedDate;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => setSelectedDate(rec.date)}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EBF2FC] dark:bg-[#222B3B] border-[#2962B2] dark:border-[#8FB8FF]'
                        : 'bg-[#F6F9FD] dark:bg-[#141A24] border-[#E4EAF3] dark:border-[#242F42] hover:border-[#CBD5E4]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold text-[#141923] dark:text-[#F4F7FC]">
                      <span className="font-mono-num">{formatDswdDate(rec.date)}</span>
                      <span className="font-mono-num text-[#6B9E2E] dark:text-[#A8D96B]">
                        {rec.presentChildIds.length} fed
                      </span>
                    </div>
                    <div className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] truncate mt-0.5">
                      {rec.mealType}
                      {rec.notes ? ` · ${rec.notes}` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* PDF Preview Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl w-full max-w-6xl h-[88vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC]">
                  120-Day Feeding Attendance PDF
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
              title="Feeding Attendance PDF Preview"
              className="flex-1 w-full bg-[#E4EAF3]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
