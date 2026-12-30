import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Check,
  CheckCheck,
  Download,
  Edit3,
  FileText,
  Printer,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { AppSettings, AttendanceRecord, Center, ChildRecord } from '../types/bnis';
import {
  FEEDING_DAY_PRESETS,
  calculateFeedingEndDate,
  countScheduledFeedingDaysBetween,
  findPreviousCenterFeedingHistory,
  formatFeedingScheduleLabel,
  getChildFeedingTotals,
  getFacilityFeedingSummary,
  getWeekdayName,
  isScheduledFeedingDate,
} from '../utils/feedingSchedule';
import {
  beneficiaryTypeLabel,
  formatChildIntakeName,
  formatDswdDate,
  sortBeneficiariesOfficial,
  todayIsoDate,
} from '../utils/formatters';
import { generateAttendancePdf } from '../utils/pdfStudio';
import { DswdDateInput } from './DswdDateInput';
import { FeedbackVariant, InlineFeedbackBanner } from './StatusFeedback';

interface FeedingAttendanceViewProps {
  center: Center;
  childrenRecords: ChildRecord[];
  attendanceRecords: AttendanceRecord[];
  allCenters?: Center[];
  allChildren?: ChildRecord[];
  allAttendance?: AttendanceRecord[];
  settings: AppSettings;
  onSaveAttendance: (record: AttendanceRecord) => Promise<void>;
  onDeleteAttendance: (attendanceId: string) => Promise<void>;
  onUpdateCenter?: (center: Center) => Promise<void>;
  onUpdateChild?: (child: ChildRecord) => Promise<void>;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

const MEAL_OPTIONS = ['Hotmeal and Milk', 'Hotmeal Only', 'Milk Only', 'Nutri-Pack / Ration'];

export const FeedingAttendanceView: React.FC<FeedingAttendanceViewProps> = ({
  center,
  childrenRecords,
  attendanceRecords,
  allCenters = [],
  allChildren = [],
  allAttendance = [],
  settings,
  onSaveAttendance,
  onDeleteAttendance,
  onUpdateCenter,
  onUpdateChild,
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

  // Inline Facility Feeding Schedule Editor state
  const [scheduleEditorOpen, setScheduleEditorOpen] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [draftTargetDays, setDraftTargetDays] = useState<number>(center.feedingTargetDays || 120);
  const [draftStartDate, setDraftStartDate] = useState<string>(center.feedingStartDate || '');
  const [draftEndDate, setDraftEndDate] = useState<string>(center.feedingEndDate || '');
  const [draftIncludeSat, setDraftIncludeSat] = useState<boolean>(
    Boolean(center.feedingIncludeSaturday)
  );
  const [draftIncludeSun, setDraftIncludeSun] = useState<boolean>(
    Boolean(center.feedingIncludeSunday)
  );

  // Inline Transferee Previous-Center Days Editor state
  const [editingTransfereeId, setEditingTransfereeId] = useState<string | null>(null);
  const [draftPrevDays, setDraftPrevDays] = useState<string>('');
  const [draftPrevCenter, setDraftPrevCenter] = useState<string>('');
  const [savingTransferee, setSavingTransferee] = useState(false);

  // Inline Error / Success Indicator state
  const [inlineFeedback, setInlineFeedback] = useState<{
    variant: FeedbackVariant;
    title?: string;
    message: string;
  } | null>(null);
  const [savedIndicator, setSavedIndicator] = useState<string | null>(null);

  useEffect(() => {
    if (!savedIndicator) return;
    const t = setTimeout(() => setSavedIndicator(null), 3200);
    return () => clearTimeout(t);
  }, [savedIndicator]);

  useEffect(() => {
    const cfg = getFacilityFeedingSummary(center, []);
    setDraftTargetDays(cfg.targetDays);
    setDraftStartDate(cfg.startDate);
    setDraftEndDate(cfg.endDate);
    setDraftIncludeSat(cfg.includeSaturday);
    setDraftIncludeSun(cfg.includeSunday);
  }, [center]);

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

  const scheduleSummary = useMemo(
    () => getFacilityFeedingSummary(center, centerAttendance),
    [center, centerAttendance]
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
  // Strictly counts ONLY days where the child was marked Present / Received Meal.
  const childDaysFedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const rec of centerAttendance) {
      for (const cid of rec.presentChildIds) {
        map.set(cid, (map.get(cid) || 0) + 1);
      }
    }
    return map;
  }, [centerAttendance]);

  // Auto-detect previous-center feeding history for TRANSFEREE children in this center
  const transfereeAutoMatches = useMemo(() => {
    const map = new Map<string, { daysFed: number; centerName: string; cycle: string }>();
    if (allChildren.length === 0 || allCenters.length === 0) return map;
    for (const child of activeChildren) {
      if (child.beneficiaryType !== 'TRANSFEREE') continue;
      const matches = findPreviousCenterFeedingHistory(
        {
          firstName: child.firstName,
          lastName: child.lastName,
          dob: child.dob,
          childPsn: child.childPsn,
        },
        allChildren,
        allCenters,
        allAttendance,
        center.id,
        child.id
      );
      if (matches.length > 0) {
        map.set(child.id, {
          daysFed: matches[0].daysFed,
          centerName: matches[0].previousCenterName,
          cycle: matches[0].previousCenterCycle,
        });
      }
    }
    return map;
  }, [activeChildren, allChildren, allCenters, allAttendance, center.id]);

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

  const totalMealsAllTime = centerAttendance.reduce((sum, a) => sum + a.presentChildIds.length, 0);
  const selectedDateScheduled = isScheduledFeedingDate(
    selectedDate,
    scheduleSummary.includeSaturday,
    scheduleSummary.includeSunday
  );
  const selectedWeekday = getWeekdayName(selectedDate);
  const absentCountToday = Math.max(0, activeChildren.length - presentIds.size);

  // Schedule editor sync helpers
  const handleDraftTargetChange = (rawDays: number) => {
    const clamped = Math.max(1, Math.min(365, Math.round(rawDays || 1)));
    setDraftTargetDays(clamped);
    if (draftStartDate) {
      setDraftEndDate(
        calculateFeedingEndDate(draftStartDate, clamped, draftIncludeSat, draftIncludeSun)
      );
    }
  };

  const handleDraftStartChange = (iso: string) => {
    setDraftStartDate(iso);
    if (iso) {
      setDraftEndDate(
        calculateFeedingEndDate(iso, draftTargetDays, draftIncludeSat, draftIncludeSun)
      );
    } else {
      setDraftEndDate('');
    }
  };

  const handleDraftEndChange = (iso: string) => {
    setDraftEndDate(iso);
    if (draftStartDate && iso && iso >= draftStartDate) {
      const counted = countScheduledFeedingDaysBetween(
        draftStartDate,
        iso,
        draftIncludeSat,
        draftIncludeSun
      );
      if (counted >= 1) {
        setDraftTargetDays(Math.min(365, counted));
      }
    }
  };

  const handleDraftWeekendToggle = (day: 'sat' | 'sun', checked: boolean) => {
    const nextSat = day === 'sat' ? checked : draftIncludeSat;
    const nextSun = day === 'sun' ? checked : draftIncludeSun;
    setDraftIncludeSat(nextSat);
    setDraftIncludeSun(nextSun);
    if (draftStartDate) {
      setDraftEndDate(calculateFeedingEndDate(draftStartDate, draftTargetDays, nextSat, nextSun));
    }
  };

  const handleSaveFacilitySchedule = async () => {
    if (!onUpdateCenter) return;
    if (!Number.isFinite(draftTargetDays) || draftTargetDays < 1 || draftTargetDays > 365) {
      const msg = 'Target feeding days must be between 1 and 365 days.';
      setInlineFeedback({ variant: 'error', title: 'Invalid Schedule', message: msg });
      onNotify(msg);
      return;
    }
    if (draftStartDate && draftEndDate && draftEndDate < draftStartDate) {
      const msg = 'Feeding End Date cannot be earlier than the Feeding Start Date.';
      setInlineFeedback({ variant: 'error', title: 'Invalid Date Range', message: msg });
      onNotify(msg);
      return;
    }
    setSavingSchedule(true);
    try {
      const safeTarget = Math.max(1, Math.min(365, Math.round(draftTargetDays || 120)));
      const resolvedEnd =
        draftStartDate && !draftEndDate
          ? calculateFeedingEndDate(draftStartDate, safeTarget, draftIncludeSat, draftIncludeSun)
          : draftEndDate;
      const updatedCenter: Center = {
        ...center,
        feedingTargetDays: safeTarget,
        feedingStartDate: draftStartDate || undefined,
        feedingEndDate: resolvedEnd || undefined,
        feedingIncludeSaturday: draftIncludeSat,
        feedingIncludeSunday: draftIncludeSun,
        updatedAt: new Date().toISOString(),
      };
      await onUpdateCenter(updatedCenter);
      setScheduleEditorOpen(false);
      const msg = `Saved facility schedule: ${safeTarget} feeding days (${formatFeedingScheduleLabel(
        draftIncludeSat,
        draftIncludeSun
      )}).`;
      setInlineFeedback({ variant: 'success', title: 'Schedule Updated', message: msg });
      onNotify(msg);
    } catch {
      const msg = 'Failed to save facility feeding schedule. Please try again.';
      setInlineFeedback({ variant: 'error', title: 'Save Failed', message: msg });
      onNotify(msg);
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleStartEditTransferee = (child: ChildRecord) => {
    setEditingTransfereeId(child.id);
    setDraftPrevDays(
      typeof child.previousFeedingDays === 'number' && child.previousFeedingDays > 0
        ? String(child.previousFeedingDays)
        : ''
    );
    setDraftPrevCenter(child.previousCenterName || '');
  };

  const handleSaveTransfereeCarryOver = async (
    child: ChildRecord,
    overrideDays?: number,
    overrideCenterName?: string
  ) => {
    if (!onUpdateChild) return;
    setSavingTransferee(true);
    try {
      const parsedDays =
        typeof overrideDays === 'number'
          ? Math.max(0, Math.min(365, Math.round(overrideDays)))
          : draftPrevDays.trim() !== ''
          ? Math.max(0, Math.min(365, Math.round(Number(draftPrevDays) || 0)))
          : 0;
      const parsedCenter = (
        typeof overrideCenterName === 'string' ? overrideCenterName : draftPrevCenter
      ).trim();

      const updated: ChildRecord = {
        ...child,
        previousFeedingDays: parsedDays > 0 ? parsedDays : undefined,
        previousCenterName: parsedCenter || undefined,
        updatedAt: new Date().toISOString(),
      };
      await onUpdateChild(updated);
      setEditingTransfereeId(null);
      const msg = `Updated previous center feeding days for ${formatChildIntakeName(
        child
      )} (${parsedDays} days${parsedCenter ? ` from ${parsedCenter}` : ''}).`;
      setInlineFeedback({ variant: 'success', title: 'Transferee Updated', message: msg });
      onNotify(msg);
    } catch {
      const msg = 'Failed to save transferee previous-center feeding days.';
      setInlineFeedback({ variant: 'error', title: 'Update Failed', message: msg });
      onNotify(msg);
    } finally {
      setSavingTransferee(false);
    }
  };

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
      setSavedIndicator(`Saved (${nextPresent.size} fed)`);
    } catch {
      setInlineFeedback({
        variant: 'error',
        title: 'Save Failed',
        message: 'Could not save attendance changes. Please try again.',
      });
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
    const msg = `Marked all ${allIds.size} active children as Received Meal for ${formatDswdDate(
      selectedDate
    )}.`;
    setInlineFeedback({ variant: 'success', title: 'Roll Call Updated', message: msg });
    onNotify(msg);
  };

  const handleClearDay = async () => {
    try {
      setPresentIds(new Set());
      if (existingDayRecord) {
        await onDeleteAttendance(existingDayRecord.id);
        const msg = `Cleared feeding log for ${formatDswdDate(selectedDate)}.`;
        setInlineFeedback({ variant: 'warning', title: 'Day Cleared', message: msg });
        onNotify(msg);
      }
    } catch {
      setInlineFeedback({
        variant: 'error',
        title: 'Clear Failed',
        message: 'Could not clear this day log. Please try again.',
      });
    }
  };

  const handleSaveNotesAndMeal = async () => {
    await persistDay(presentIds, mealType, notes);
    const msg = `Saved feeding attendance sheet for ${formatDswdDate(selectedDate)} (${
      presentIds.size
    } received meal, ${absentCountToday} absent).`;
    setInlineFeedback({ variant: 'success', title: 'Day Log Saved', message: msg });
    onNotify(msg);
  };

  const handlePrintPdf = async () => {
    setPdfBusy(true);
    try {
      const scopedAttendance =
        monthFilter === 'ALL'
          ? centerAttendance
          : centerAttendance.filter((a) => a.date.startsWith(monthFilter));
      const label =
        monthFilter === 'ALL' ? `Full Cycle (${center.cycleYear})` : `Month ${monthFilter}`;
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

  const statusText =
    scheduleSummary.status === 'completed'
      ? 'Cycle Completed'
      : scheduleSummary.status === 'upcoming'
      ? 'Upcoming Start'
      : scheduleSummary.status === 'ongoing'
      ? 'Ongoing'
      : 'Start Date Not Set';

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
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
            {scheduleSummary.targetDays}-Day Daily Feeding Attendance &amp; Meal Tracker
          </h1>
          <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] mt-0.5">
            {center.facilityName} · Brgy. {center.locationBarangay}, {center.cityMunicipality} ·{' '}
            {center.cycleYear}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            aria-label="Filter PDF month"
            className="h-9 px-3 rounded-lg bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] text-xs font-medium text-[#141923] dark:text-[#F4F7FC]"
          >
            <option value="ALL">PDF: Full {scheduleSummary.targetDays}-Day Cycle</option>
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
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            {pdfBusy ? 'Building PDF…' : 'Print Attendance Summary PDF'}
          </button>
        </div>
      </div>

      {/* Inline Success / Error Feedback Banner */}
      {inlineFeedback && (
        <InlineFeedbackBanner
          variant={inlineFeedback.variant}
          title={inlineFeedback.title}
          message={inlineFeedback.message}
          onDismiss={() => setInlineFeedback(null)}
        />
      )}

      {/* Facility Feeding Cycle & Auto-Count Progress Card */}
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Utensils className="w-4 h-4 text-[#6B9E2E] dark:text-[#A8D96B]" />
              <span className="text-sm font-bold text-[#141923] dark:text-[#F4F7FC]">
                Facility Feeding Cycle:{' '}
                <span className="font-mono-num text-[#6B9E2E] dark:text-[#A8D96B]">
                  Day {scheduleSummary.effectiveCycleDay} / {scheduleSummary.targetDays}
                </span>
              </span>
              <span className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF]">
                · {scheduleSummary.scheduleLabel}
              </span>
            </div>
            <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
              {scheduleSummary.startDate ? (
                <>
                  Auto-counted from{' '}
                  <strong className="font-mono-num text-[#141923] dark:text-[#F4F7FC]">
                    {formatDswdDate(scheduleSummary.startDate)}
                  </strong>{' '}
                  to{' '}
                  <strong className="font-mono-num text-[#141923] dark:text-[#F4F7FC]">
                    {scheduleSummary.endDate ? formatDswdDate(scheduleSummary.endDate) : '—'}
                  </strong>{' '}
                  · {scheduleSummary.remainingScheduledDays} scheduled feeding day
                  {scheduleSummary.remainingScheduledDays === 1 ? '' : 's'} remaining
                </>
              ) : (
                <>
                  No start date set yet — counting from logged roll calls ({scheduleSummary.loggedDays}{' '}
                  days). Set Start Date to auto-count elapsed days and compute End Date.
                </>
              )}
            </p>
          </div>

          {onUpdateCenter && (
            <button
              type="button"
              onClick={() => setScheduleEditorOpen((open) => !open)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#2962B2] dark:text-[#8FB8FF]" />
              {scheduleEditorOpen ? 'Hide Schedule Setup' : 'Configure Feeding Schedule'}
            </button>
          )}
        </div>

        {/* Unboxed 4-Column Cycle Telemetry Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[#E4EAF3] dark:border-[#242F42]">
          <div>
            <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#A3B0C5]">
              Facility Auto-Count
            </p>
            <p className="mt-0.5 text-base font-bold font-mono-num text-[#6B9E2E] dark:text-[#A8D96B]">
              {scheduleSummary.startDate
                ? `Day ${scheduleSummary.autoElapsedDays} / ${scheduleSummary.targetDays}`
                : 'Set Start Date'}
            </p>
            <p className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5]">{statusText}</p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#A3B0C5]">
              Logged Roll-Call Days
            </p>
            <p className="mt-0.5 text-base font-bold font-mono-num text-[#141923] dark:text-[#F4F7FC]">
              {scheduleSummary.loggedDays} / {scheduleSummary.targetDays}
            </p>
            <p className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">
              {totalMealsAllTime.toLocaleString()} meals served
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#A3B0C5]">
              Scheduled Dates
            </p>
            <p className="mt-0.5 text-xs font-bold font-mono-num text-[#141923] dark:text-[#F4F7FC]">
              {scheduleSummary.startDate ? formatDswdDate(scheduleSummary.startDate) : '—'} →{' '}
              {scheduleSummary.endDate ? formatDswdDate(scheduleSummary.endDate) : '—'}
            </p>
            <p className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5]">
              {scheduleSummary.includeSaturday ? 'Sat Included' : 'No Sat'} ·{' '}
              {scheduleSummary.includeSunday ? 'Sun Included' : 'No Sun'}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#A3B0C5]">
              Active Beneficiaries
            </p>
            <p className="mt-0.5 text-base font-bold font-mono-num text-[#2962B2] dark:text-[#8FB8FF]">
              {activeChildren.length}
            </p>
            <p className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">
              {scheduleSummary.effectiveCyclePct}% cycle progress
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2.5 rounded-full bg-[#E4EAF3] dark:bg-[#242F42] overflow-hidden">
          <div
            className="h-full bg-[#6B9E2E] dark:bg-[#A8D96B] transition-all duration-300"
            style={{ width: `${scheduleSummary.effectiveCyclePct}%` }}
          />
        </div>

        {/* Inline Facility Feeding Schedule Editor */}
        {scheduleEditorOpen && onUpdateCenter && (
          <div className="pt-4 border-t border-[#CBD5E4] dark:border-[#2D394D] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#141923] dark:text-[#F4F7FC]">
                <CalendarDays className="w-4 h-4 text-[#6B9E2E] dark:text-[#A8D96B]" />
                Facility Feeding Schedule Settings ({center.facilityName})
              </div>
              <span className="text-xs font-semibold text-[#6B9E2E] dark:text-[#A8D96B]">
                {formatFeedingScheduleLabel(draftIncludeSat, draftIncludeSun)}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-6">
                <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1.5">
                  Total Target Feeding Days
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {FEEDING_DAY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleDraftTargetChange(preset)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold font-mono-num border transition-colors cursor-pointer ${
                        draftTargetDays === preset
                          ? 'bg-[#6B9E2E] border-[#6B9E2E] text-white'
                          : 'bg-white dark:bg-[#11161F] border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC]'
                      }`}
                    >
                      {preset}d
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5 ml-1">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={draftTargetDays}
                      onChange={(e) => handleDraftTargetChange(Number(e.target.value))}
                      aria-label="Target Feeding Days"
                      className="w-20 h-[34px] rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#11161F] px-2.5 text-xs font-mono-num font-semibold text-[#141923] dark:text-[#F4F7FC]"
                    />
                    <span className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">days</span>
                  </div>
                </div>
              </div>

              <div className="md:col-span-6">
                <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1.5">
                  Weekend Feeding Inclusion
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]">
                    <input
                      type="checkbox"
                      checked={draftIncludeSat}
                      onChange={(e) => handleDraftWeekendToggle('sat', e.target.checked)}
                      className="w-4 h-4 accent-[#6B9E2E]"
                    />
                    <span className="text-xs font-medium text-[#141923] dark:text-[#F4F7FC]">
                      Include Saturday
                    </span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]">
                    <input
                      type="checkbox"
                      checked={draftIncludeSun}
                      onChange={(e) => handleDraftWeekendToggle('sun', e.target.checked)}
                      className="w-4 h-4 accent-[#6B9E2E]"
                    />
                    <span className="text-xs font-medium text-[#141923] dark:text-[#F4F7FC]">
                      Include Sunday
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-5">
                <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1.5">
                  Feeding Start Date (MMMM/DD/YYYY)
                </label>
                <DswdDateInput
                  value={draftStartDate}
                  onChange={handleDraftStartChange}
                  placeholder="MMMM/DD/YYYY"
                  ariaLabel="Facility Feeding Start Date"
                />
              </div>

              <div className="md:col-span-5">
                <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1.5">
                  Feeding End Date (Auto-Computed, Editable)
                </label>
                <DswdDateInput
                  value={draftEndDate}
                  onChange={handleDraftEndChange}
                  placeholder="Auto-calculated from Start + Days"
                  ariaLabel="Facility Feeding End Date"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={handleSaveFacilitySchedule}
                  className="w-full h-[38px] px-3 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {savingSchedule ? 'Saving…' : 'Save Schedule'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Daily Roll Call Controls */}
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1.5">
              Feeding Date (MMMM/DD/YYYY){selectedWeekday ? ` · ${selectedWeekday}` : ''}
            </label>
            <DswdDateInput
              value={selectedDate}
              onChange={(iso) => {
                if (iso) setSelectedDate(iso);
              }}
              placeholder="MMMM/DD/YYYY"
              allowClear={false}
              ariaLabel="Feeding Date"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1.5">
              Meal Served Today
            </label>
            <select
              value={mealType}
              onChange={(e) => setMealType(e.target.value)}
              className="w-full h-[38px] px-3 rounded-lg bg-white dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D] text-sm text-[#141923] dark:text-[#F4F7FC]"
            >
              {MEAL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5] mb-1.5">
              Menu / Daily Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Arroz Caldo with Egg & Fresh Milk"
              className="w-full h-[38px] px-3 rounded-lg bg-white dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D] text-sm text-[#141923] dark:text-[#F4F7FC]"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveNotesAndMeal}
              className="w-full h-[38px] px-3 rounded-lg text-xs font-semibold bg-[#6B9E2E] hover:bg-[#588324] text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Day Log'}
            </button>
          </div>
        </div>

        {/* Non-Scheduled Weekend Notice */}
        {!selectedDateScheduled && selectedWeekday && (
          <div className="rounded-lg border border-[#E6A23C]/45 bg-[#FFF7E6] dark:bg-[#3A2B12] px-4 py-2.5 flex items-start gap-2.5 text-xs text-[#8C5A00] dark:text-[#FFD27D]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>{formatDswdDate(selectedDate)}</strong> is a <strong>{selectedWeekday}</strong>,
              which is currently excluded from this facility&apos;s{' '}
              <strong>{scheduleSummary.scheduleLabel}</strong> schedule. You can still log a make-up
              feeding session here, or enable {selectedWeekday} in{' '}
              <strong>Configure Feeding Schedule</strong> above.
            </div>
          </div>
        )}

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
              Mark All Received Meal ({activeChildren.length})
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
              Received Meal:{' '}
              <span className="text-[#6B9E2E] dark:text-[#A8D96B]">
                {presentIds.size} / {activeChildren.length}
              </span>
              <span className="text-[#4B5669] dark:text-[#A3B0C5] font-normal ml-1.5">
                ({absentCountToday} absent — not counted)
              </span>
            </span>

            {savedIndicator && (
              <span className="inline-flex items-center gap-1 rounded-md bg-[#EFF8E4] dark:bg-[#1B2D14] border border-[#6B9E2E]/40 px-2 py-0.5 text-[11px] font-semibold text-[#1F3806] dark:text-[#A8D96B]">
                <Check className="w-3 h-3" />
                {savedIndicator}
              </span>
            )}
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

        <p className="text-[11px] text-[#4B5669] dark:text-[#A3B0C5]">
          <strong>Strict Meal Counting:</strong> Only children marked <strong>Received Meal</strong>{' '}
          are counted toward their feeding days. Children who are absent and did not receive food are
          excluded from their count. Transferee records automatically include previous-center feeding
          days.
        </p>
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
                Encode Original, Additional, Replacement, or Transferee children first to record
                daily feeding attendance.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-[#F6F9FD] dark:bg-[#141A24] border-b border-[#CBD5E4] dark:border-[#2D394D] text-xs font-semibold text-[#4B5669] dark:text-[#A3B0C5]">
                    <th className="py-2.5 px-4 w-12 text-center">#</th>
                    <th className="py-2.5 px-3">Child Name &amp; Code</th>
                    <th className="py-2.5 px-3 text-center">Sex</th>
                    <th className="py-2.5 px-3">List</th>
                    <th className="py-2.5 px-3 text-center">Feeding Days Received</th>
                    <th className="py-2.5 px-4 text-right">
                      Meal Status ({formatDswdDate(selectedDate)})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
                  {filteredChildren.map((child, idx) => {
                    const isPresent = presentIds.has(child.id);
                    const currentCenterDays = childDaysFedMap.get(child.id) || 0;
                    const totals = getChildFeedingTotals(
                      child,
                      currentCenterDays,
                      scheduleSummary.targetDays
                    );
                    const isTransferee = child.beneficiaryType === 'TRANSFEREE';
                    const autoMatch = isTransferee ? transfereeAutoMatches.get(child.id) : undefined;
                    const isEditingCarryOver = editingTransfereeId === child.id;

                    return (
                      <React.Fragment key={child.id}>
                        <tr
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
                          <td className="py-2.5 px-3 text-xs">
                            <span
                              className={
                                isTransferee
                                  ? 'font-semibold text-[#0D7A7A] dark:text-[#8BE6E4]'
                                  : 'text-[#4B5669] dark:text-[#A3B0C5]'
                              }
                            >
                              {beneficiaryTypeLabel(child.beneficiaryType)}
                            </span>
                          </td>
                          <td
                            className="py-2.5 px-3 text-center"
                            onClick={(e) => {
                              if (isTransferee) e.stopPropagation();
                            }}
                          >
                            <div className="font-mono-num text-xs font-bold text-[#141923] dark:text-[#F4F7FC]">
                              {totals.totalDays} / {scheduleSummary.targetDays}{' '}
                              <span className="font-normal text-[#4B5669] dark:text-[#A3B0C5]">
                                ({totals.progressPct}%)
                              </span>
                            </div>

                            {isTransferee && (
                              <div className="mt-0.5 space-y-1">
                                <div className="text-[11px] font-mono-num text-[#0D7A7A] dark:text-[#8BE6E4]">
                                  Prev: {totals.previousDays}d + Here: {totals.currentDays}d
                                  {child.previousCenterName ? ` · ${child.previousCenterName}` : ''}
                                </div>
                                {onUpdateChild && (
                                  <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                    {totals.previousDays === 0 && autoMatch && autoMatch.daysFed > 0 && (
                                      <button
                                        type="button"
                                        disabled={savingTransferee}
                                        onClick={() =>
                                          void handleSaveTransfereeCarryOver(
                                            child,
                                            autoMatch.daysFed,
                                            autoMatch.centerName
                                          )
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-[#0D7A7A] hover:bg-[#096161] text-white cursor-pointer"
                                        title={`Auto-detected ${autoMatch.daysFed} days from ${autoMatch.centerName}`}
                                      >
                                        <Sparkles className="w-2.5 h-2.5" />
                                        Pull {autoMatch.daysFed}d ({autoMatch.centerName})
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditTransferee(child)}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border border-[#0D7A7A]/40 text-[#084C4C] dark:text-[#8BE6E4] hover:bg-[#D7F3F2]/50 dark:hover:bg-[#123A3B] cursor-pointer"
                                    >
                                      <Edit3 className="w-2.5 h-2.5" />
                                      {totals.previousDays > 0 ? 'Edit Prev' : 'Set Prev Days'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void toggleChild(child.id);
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                                isPresent
                                  ? 'bg-[#6B9E2E] border-[#6B9E2E] text-white'
                                  : 'bg-white dark:bg-[#141A24] border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5]'
                              }`}
                            >
                              {isPresent ? <Check className="w-3.5 h-3.5" /> : null}
                              {isPresent ? 'Received Meal' : 'Absent (Not Counted)'}
                            </button>
                          </td>
                        </tr>

                        {/* Inline Transferee Carry-Over Editor Row */}
                        {isEditingCarryOver && onUpdateChild && (
                          <tr className="bg-[#D7F3F2]/30 dark:bg-[#123A3B]/40">
                            <td colSpan={6} className="px-4 py-3">
                              <div className="flex flex-wrap items-end gap-3">
                                <div>
                                  <label className="block text-[11px] font-semibold text-[#084C4C] dark:text-[#8BE6E4] mb-1">
                                    Previous Center Feeding Days Received
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={365}
                                    value={draftPrevDays}
                                    onChange={(e) => setDraftPrevDays(e.target.value)}
                                    placeholder="e.g., 35"
                                    className="w-32 h-8 px-2.5 rounded-lg border border-[#0D7A7A]/40 bg-white dark:bg-[#11161F] text-xs font-mono-num text-[#141923] dark:text-[#F4F7FC]"
                                  />
                                </div>
                                <div className="flex-1 min-w-[200px]">
                                  <label className="block text-[11px] font-semibold text-[#084C4C] dark:text-[#8BE6E4] mb-1">
                                    Previous CDC / SNP Center Name (Optional)
                                  </label>
                                  <input
                                    type="text"
                                    value={draftPrevCenter}
                                    onChange={(e) => setDraftPrevCenter(e.target.value)}
                                    placeholder="e.g., Brgy. Morales CDC"
                                    className="w-full h-8 px-2.5 rounded-lg border border-[#0D7A7A]/40 bg-white dark:bg-[#11161F] text-xs text-[#141923] dark:text-[#F4F7FC]"
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={savingTransferee}
                                    onClick={() => void handleSaveTransfereeCarryOver(child)}
                                    className="h-8 px-3 rounded-lg text-xs font-semibold bg-[#0D7A7A] hover:bg-[#096161] text-white cursor-pointer"
                                  >
                                    {savingTransferee ? 'Saving…' : 'Save Carry-Over'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingTransfereeId(null)}
                                    className="h-8 px-2.5 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#A3B0C5] hover:bg-white dark:hover:bg-[#19202C] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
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
              No feeding days recorded yet. Mark Day 1 attendance on the left to start tracking the{' '}
              {scheduleSummary.targetDays}-day feeding cycle.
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
                  {scheduleSummary.targetDays}-Day Feeding Attendance PDF
                </h3>
                <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5] font-mono-num">
                  {previewPdf.filename}
                </p>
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
