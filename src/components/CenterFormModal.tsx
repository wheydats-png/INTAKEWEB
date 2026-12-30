import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, Search, X } from 'lucide-react';
import { REGION_12_LGUS, REGION_12_PROVINCES, findProvinceForLgu } from '../data/region12Lgus';
import { Center, FacilityCategory } from '../types/bnis';
import {
  DEFAULT_FEEDING_TARGET_DAYS,
  FEEDING_DAY_PRESETS,
  calculateFeedingEndDate,
  countScheduledFeedingDaysBetween,
  formatFeedingScheduleLabel,
  getFacilityFeedingSummary,
} from '../utils/feedingSchedule';
import { formatDswdDate, generateId, todayIsoDate } from '../utils/formatters';
import { DswdDateInput } from './DswdDateInput';
import { InlineFeedbackBanner } from './StatusFeedback';

interface CenterFormModalProps {
  initialCenter?: Center | null;
  onSave: (center: Center) => Promise<void> | void;
  onClose: () => void;
}

export const CenterFormModal: React.FC<CenterFormModalProps> = ({
  initialCenter,
  onSave,
  onClose,
}) => {
  const [cycleYear, setCycleYear] = useState(initialCenter?.cycleYear || 'CY 2026');
  const [cityMunicipality, setCityMunicipality] = useState(initialCenter?.cityMunicipality || '');
  const [province, setProvince] = useState(initialCenter?.province || '');
  const [facilityName, setFacilityName] = useState(initialCenter?.facilityName || '');
  const [locationBarangay, setLocationBarangay] = useState(initialCenter?.locationBarangay || '');
  const [cdwName, setCdwName] = useState(initialCenter?.cdwName || '');
  const [category, setCategory] = useState<FacilityCategory>(initialCenter?.category || 'CDC');
  const [ppanPriority, setPpanPriority] = useState(initialCenter?.ppanPriority ?? false);
  const [communityGarden, setCommunityGarden] = useState(initialCenter?.communityGarden ?? false);
  const [washFacility, setWashFacility] = useState(initialCenter?.washFacility ?? true);

  // Per-facility feeding schedule configuration
  const initialTargetDays =
    typeof initialCenter?.feedingTargetDays === 'number' && initialCenter.feedingTargetDays >= 1
      ? initialCenter.feedingTargetDays
      : DEFAULT_FEEDING_TARGET_DAYS;
  const initialSat = Boolean(initialCenter?.feedingIncludeSaturday);
  const initialSun = Boolean(initialCenter?.feedingIncludeSunday);
  const initialStart = initialCenter?.feedingStartDate || '';
  const initialEnd =
    initialCenter?.feedingEndDate ||
    (initialStart
      ? calculateFeedingEndDate(initialStart, initialTargetDays, initialSat, initialSun)
      : '');

  const [feedingTargetDays, setFeedingTargetDays] = useState<number>(initialTargetDays);
  const [feedingStartDate, setFeedingStartDate] = useState<string>(initialStart);
  const [feedingEndDate, setFeedingEndDate] = useState<string>(initialEnd);
  const [feedingIncludeSaturday, setFeedingIncludeSaturday] = useState<boolean>(initialSat);
  const [feedingIncludeSunday, setFeedingIncludeSunday] = useState<boolean>(initialSun);

  const [preparedByName, setPreparedByName] = useState(initialCenter?.preparedByName || '');
  const [preparedByTitle, setPreparedByTitle] = useState(initialCenter?.preparedByTitle || '');
  const [preparedByDate, setPreparedByDate] = useState(initialCenter?.preparedByDate || todayIsoDate());
  const [notedByName, setNotedByName] = useState(initialCenter?.notedByName || '');
  const [notedByTitle, setNotedByTitle] = useState(initialCenter?.notedByTitle || '');
  const [notedByDate, setNotedByDate] = useState(initialCenter?.notedByDate || '');
  const [approvedByName, setApprovedByName] = useState(initialCenter?.approvedByName || '');
  const [approvedByTitle, setApprovedByTitle] = useState(initialCenter?.approvedByTitle || '');
  const [approvedByDate, setApprovedByDate] = useState(initialCenter?.approvedByDate || '');

  const [lguOpen, setLguOpen] = useState(false);
  const [lguQuery, setLguQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleFeedingTargetDaysChange = (rawDays: number) => {
    const clamped = Math.max(1, Math.min(365, Math.round(rawDays || 1)));
    setFeedingTargetDays(clamped);
    if (feedingStartDate) {
      setFeedingEndDate(
        calculateFeedingEndDate(
          feedingStartDate,
          clamped,
          feedingIncludeSaturday,
          feedingIncludeSunday
        )
      );
    }
  };

  const handleFeedingStartDateChange = (iso: string) => {
    setFeedingStartDate(iso);
    if (iso) {
      setFeedingEndDate(
        calculateFeedingEndDate(
          iso,
          feedingTargetDays,
          feedingIncludeSaturday,
          feedingIncludeSunday
        )
      );
    } else {
      setFeedingEndDate('');
    }
  };

  const handleFeedingEndDateChange = (iso: string) => {
    setFeedingEndDate(iso);
    if (feedingStartDate && iso && iso >= feedingStartDate) {
      const counted = countScheduledFeedingDaysBetween(
        feedingStartDate,
        iso,
        feedingIncludeSaturday,
        feedingIncludeSunday
      );
      if (counted >= 1) {
        setFeedingTargetDays(Math.min(365, counted));
      }
    }
  };

  const handleToggleWeekend = (day: 'sat' | 'sun', checked: boolean) => {
    const nextSat = day === 'sat' ? checked : feedingIncludeSaturday;
    const nextSun = day === 'sun' ? checked : feedingIncludeSunday;
    setFeedingIncludeSaturday(nextSat);
    setFeedingIncludeSunday(nextSun);
    if (feedingStartDate) {
      setFeedingEndDate(
        calculateFeedingEndDate(feedingStartDate, feedingTargetDays, nextSat, nextSun)
      );
    }
  };

  const schedulePreview = useMemo(() => {
    const dummyCenter = {
      id: initialCenter?.id || 'preview',
      feedingTargetDays,
      feedingStartDate: feedingStartDate || undefined,
      feedingEndDate: feedingEndDate || undefined,
      feedingIncludeSaturday,
      feedingIncludeSunday,
    } as Center;
    return getFacilityFeedingSummary(dummyCenter, []);
  }, [
    initialCenter?.id,
    feedingTargetDays,
    feedingStartDate,
    feedingEndDate,
    feedingIncludeSaturday,
    feedingIncludeSunday,
  ]);

  const filteredLgus = useMemo(() => {
    const q = lguQuery.trim().toLowerCase();
    if (!q) return REGION_12_LGUS;
    return REGION_12_LGUS.filter(
      (l) => l.name.toLowerCase().includes(q) || l.province.toLowerCase().includes(q)
    );
  }, [lguQuery]);

  const handleSelectLgu = (name: string) => {
    setCityMunicipality(name);
    const autoProv = findProvinceForLgu(name);
    if (autoProv) setProvince(autoProv);
    setLguOpen(false);
    setLguQuery('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cityMunicipality.trim()) {
      setError('Please select a City / Municipality in Region XII.');
      return;
    }
    if (!province.trim()) {
      setError('Please enter or select the Province.');
      return;
    }
    if (!facilityName.trim()) {
      setError('Please enter the CDC / SNP Facility Name.');
      return;
    }
    if (!locationBarangay.trim()) {
      setError('Please enter the Barangay / Purok location.');
      return;
    }
    if (!cdwName.trim()) {
      setError('Please enter the Child Development Worker (CDW) Name.');
      return;
    }
    if (feedingStartDate && feedingEndDate && feedingEndDate < feedingStartDate) {
      setError('Feeding End Date cannot be earlier than the Feeding Start Date.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const safeTargetDays = Math.max(1, Math.min(365, Math.round(feedingTargetDays || DEFAULT_FEEDING_TARGET_DAYS)));
      const resolvedEndDate =
        feedingStartDate && !feedingEndDate
          ? calculateFeedingEndDate(
              feedingStartDate,
              safeTargetDays,
              feedingIncludeSaturday,
              feedingIncludeSunday
            )
          : feedingEndDate;

      const record: Center = {
        id: initialCenter?.id || generateId('ctr'),
        cycleYear: cycleYear.trim() || 'CY 2026',
        cityMunicipality: cityMunicipality.trim(),
        province: province.trim(),
        facilityName: facilityName.trim(),
        locationBarangay: locationBarangay.trim(),
        cdwName: cdwName.trim(),
        category,
        ppanPriority,
        communityGarden,
        washFacility,
        feedingTargetDays: safeTargetDays,
        feedingStartDate: feedingStartDate || undefined,
        feedingEndDate: resolvedEndDate || undefined,
        feedingIncludeSaturday,
        feedingIncludeSunday,
        preparedByName: preparedByName.trim() || cdwName.trim(),
        preparedByTitle: preparedByTitle.trim() || undefined,
        preparedByDate,
        notedByName: notedByName.trim(),
        notedByTitle: notedByTitle.trim() || undefined,
        notedByDate,
        approvedByName: approvedByName.trim(),
        approvedByTitle: approvedByTitle.trim() || undefined,
        approvedByDate,
        createdAt: initialCenter?.createdAt || now,
        updatedAt: now,
      };
      await onSave(record);
      onClose();
    } catch {
      setError('Could not save facility profile. Please check local storage and try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#11161F] px-3 py-2 text-sm text-[#141923] dark:text-[#EDF2FA] placeholder:text-[#4B5669]/60 focus:border-[#2962B2] dark:focus:border-[#8FB8FF] focus:outline-none';
  const labelCls = 'block text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] mb-1.5';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shadow-xl my-6">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#CBD5E4] dark:border-[#2D394D]">
          <div>
            <h2 className="text-lg font-bold text-[#141923] dark:text-[#EDF2FA]">
              {initialCenter ? 'Edit CDC / SNP Facility Header' : 'New CDC / SNP Center (Region XII)'}
            </h2>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
              Official DSWD Region XII facility profile printed on all intake sheets and summaries
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:text-[#9AA7BC] dark:hover:bg-[#263143] cursor-pointer"
            aria-label="Close facility form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {error && (
            <InlineFeedbackBanner
              variant="error"
              title="Cannot Save Facility"
              message={error}
              onDismiss={() => setError(null)}
            />
          )}

          {/* Location & Identification */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Cycle Year</label>
              <input
                type="text"
                value={cycleYear}
                onChange={(e) => setCycleYear(e.target.value)}
                className={`${inputCls} font-mono-num`}
                placeholder="CY 2026"
                required
              />
            </div>

            {/* Searchable 49-LGU Combobox */}
            <div className="relative">
              <label className={labelCls}>City / Municipality (49 Region XII LGUs) *</label>
              <button
                type="button"
                onClick={() => setLguOpen((o) => !o)}
                className={`${inputCls} flex items-center justify-between text-left cursor-pointer`}
              >
                <span className={cityMunicipality ? '' : 'text-[#4B5669]/60'}>
                  {cityMunicipality || 'Select Region XII LGU...'}
                </span>
                <ChevronDown className="w-4 h-4 text-[#4B5669] shrink-0" />
              </button>

              {lguOpen && (
                <div className="absolute left-0 right-0 mt-1 z-30 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shadow-lg overflow-hidden">
                  <div className="flex items-center gap-2 px-3 py-2 border-b border-[#CBD5E4] dark:border-[#2D394D]">
                    <Search className="w-3.5 h-3.5 text-[#4B5669]" />
                    <input
                      type="text"
                      value={lguQuery}
                      onChange={(e) => setLguQuery(e.target.value)}
                      placeholder="Search 49 LGUs or province..."
                      className="w-full bg-transparent text-xs text-[#141923] dark:text-[#EDF2FA] focus:outline-none"
                      autoFocus
                    />
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-[#CBD5E4]/40 dark:divide-[#2D394D]/60">
                    {filteredLgus.map((lgu) => (
                      <button
                        key={`${lgu.province}-${lgu.name}`}
                        type="button"
                        onClick={() => handleSelectLgu(lgu.name)}
                        className="w-full px-3 py-2 text-left hover:bg-[#DCE9FF]/50 dark:hover:bg-[#1A335C]/60 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                          {lgu.name}
                        </span>
                        <span className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                          {lgu.province}
                        </span>
                      </button>
                    ))}
                    {filteredLgus.length === 0 && (
                      <div className="px-3 py-4 text-xs text-center text-[#4B5669] dark:text-[#9AA7BC]">
                        No matching Region XII LGU found.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={labelCls}>Province (Auto-filled, Editable) *</label>
              <input
                type="text"
                list="region12-provinces"
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                className={inputCls}
                placeholder="e.g., South Cotabato"
                required
              />
              <datalist id="region12-provinces">
                {REGION_12_PROVINCES.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>CDC / SNP Facility Name *</label>
              <input
                type="text"
                value={facilityName}
                onChange={(e) => setFacilityName(e.target.value)}
                className={inputCls}
                placeholder="e.g., Zone III Child Development Center"
                required
              />
            </div>

            <div>
              <label className={labelCls}>Location of Facility (Barangay / Purok) *</label>
              <input
                type="text"
                value={locationBarangay}
                onChange={(e) => setLocationBarangay(e.target.value)}
                className={inputCls}
                placeholder="e.g., Brgy. Zone III, Purok Maligaya"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Child Development Worker (CDW) Name *</label>
              <input
                type="text"
                value={cdwName}
                onChange={(e) => {
                  setCdwName(e.target.value);
                  if (!preparedByName) setPreparedByName(e.target.value);
                }}
                className={inputCls}
                placeholder="Full name of assigned CDW / SNP Worker"
                required
              />
            </div>

            <div>
              <label className={labelCls}>Facility Category</label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#F2F5FA] dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D]">
                {(['CDC', 'SNP'] as FacilityCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      category === cat
                        ? 'bg-[#2962B2] text-white'
                        : 'text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#141923] dark:hover:text-white'
                    }`}
                  >
                    {cat === 'CDC' ? 'CDC (Child Dev. Center)' : 'SNP (Supervised Play)'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Facility Indicators */}
          <div className="pt-2 border-t border-[#CBD5E4] dark:border-[#2D394D]">
            <p className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] mb-3">
              Facility Program Indicators
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center gap-2.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2.5 cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]">
                <input
                  type="checkbox"
                  checked={ppanPriority}
                  onChange={(e) => setPpanPriority(e.target.checked)}
                  className="w-4 h-4 accent-[#2962B2]"
                />
                <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                  PPAN Priority Area
                </span>
              </label>

              <label className="flex items-center gap-2.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2.5 cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]">
                <input
                  type="checkbox"
                  checked={communityGarden}
                  onChange={(e) => setCommunityGarden(e.target.checked)}
                  className="w-4 h-4 accent-[#6B9E2E]"
                />
                <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                  Community Garden Available
                </span>
              </label>

              <label className="flex items-center gap-2.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2.5 cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]">
                <input
                  type="checkbox"
                  checked={washFacility}
                  onChange={(e) => setWashFacility(e.target.checked)}
                  className="w-4 h-4 accent-[#2962B2]"
                />
                <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                  WASH Facility Available
                </span>
              </label>
            </div>
          </div>

          {/* Per-Facility Feeding Days & Schedule Setup */}
          <div className="pt-2 border-t border-[#CBD5E4] dark:border-[#2D394D] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-[#6B9E2E] dark:text-[#A8D96B]" />
                  Facility Feeding Days &amp; Auto-Count Schedule
                </p>
                <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                  Set total feeding days, weekend options, and start date so the system auto-counts elapsed days and computes the end date.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#6B9E2E] dark:text-[#A8D96B]">
                {formatFeedingScheduleLabel(feedingIncludeSaturday, feedingIncludeSunday)}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              {/* Target Feeding Days Presets + Custom Input */}
              <div className="md:col-span-6">
                <label className={labelCls}>Target Feeding Days for This Facility</label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {FEEDING_DAY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleFeedingTargetDaysChange(preset)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold font-mono-num border transition-colors cursor-pointer ${
                        feedingTargetDays === preset
                          ? 'bg-[#6B9E2E] border-[#6B9E2E] text-white'
                          : 'bg-white dark:bg-[#11161F] border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735]'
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
                      value={feedingTargetDays}
                      onChange={(e) => handleFeedingTargetDaysChange(Number(e.target.value))}
                      aria-label="Custom Feeding Target Days"
                      className="w-20 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                    />
                    <span className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">days</span>
                  </div>
                </div>
              </div>

              {/* Weekend Options */}
              <div className="md:col-span-6">
                <label className={labelCls}>Weekend Feeding Options</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]">
                    <input
                      type="checkbox"
                      checked={feedingIncludeSaturday}
                      onChange={(e) => handleToggleWeekend('sat', e.target.checked)}
                      className="w-4 h-4 accent-[#6B9E2E]"
                    />
                    <span className="text-xs font-medium text-[#141923] dark:text-[#EDF2FA]">
                      Include Saturday
                    </span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 cursor-pointer hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]">
                    <input
                      type="checkbox"
                      checked={feedingIncludeSunday}
                      onChange={(e) => handleToggleWeekend('sun', e.target.checked)}
                      className="w-4 h-4 accent-[#6B9E2E]"
                    />
                    <span className="text-xs font-medium text-[#141923] dark:text-[#EDF2FA]">
                      Include Sunday
                    </span>
                  </label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Feeding Start Date (MMMM/DD/YYYY)</label>
                <DswdDateInput
                  value={feedingStartDate}
                  onChange={handleFeedingStartDateChange}
                  placeholder="MMMM/DD/YYYY"
                  ariaLabel="Feeding Start Date"
                />
              </div>

              <div>
                <label className={labelCls}>
                  Feeding End Date (Auto-Calculated, Editable)
                </label>
                <DswdDateInput
                  value={feedingEndDate}
                  onChange={handleFeedingEndDateChange}
                  placeholder="Auto-computed from Start + Days"
                  ariaLabel="Feeding End Date"
                />
              </div>
            </div>

            <div className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              {feedingStartDate ? (
                <>
                  <span className="text-[#4B5669] dark:text-[#9AA7BC]">
                    Schedule:{' '}
                    <strong className="font-mono-num text-[#141923] dark:text-[#EDF2FA]">
                      {formatDswdDate(feedingStartDate)}
                    </strong>
                    {' → '}
                    <strong className="font-mono-num text-[#141923] dark:text-[#EDF2FA]">
                      {feedingEndDate ? formatDswdDate(feedingEndDate) : '—'}
                    </strong>
                  </span>
                  <span className="font-mono-num font-semibold text-[#6B9E2E] dark:text-[#A8D96B]">
                    {schedulePreview.status === 'upcoming'
                      ? `Starts soon · 0 / ${feedingTargetDays} days elapsed`
                      : `Auto-Count Today: Day ${schedulePreview.autoElapsedDays} / ${feedingTargetDays} (${schedulePreview.remainingScheduledDays} left)`}
                  </span>
                </>
              ) : (
                <span className="text-[#4B5669] dark:text-[#9AA7BC]">
                  Set a <strong>Feeding Start Date</strong> above to auto-calculate the end date and enable automatic daily cycle counting.
                </span>
              )}
            </div>
          </div>

          {/* Signatory Block */}
          <div className="pt-2 border-t border-[#CBD5E4] dark:border-[#2D394D]">
            <p className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] mb-1">
              Official Intake Sheet Signatory Block
            </p>
            <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mb-3">
              Names and custom role titles are printed automatically on all official PDFs and Child Growth Cards.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className={labelCls}>Prepared By (Name &amp; Role)</label>
                <input
                  type="text"
                  value={preparedByName}
                  onChange={(e) => setPreparedByName(e.target.value)}
                  className={inputCls}
                  placeholder="CDW / SNP Worker Name"
                />
                <input
                  type="text"
                  value={preparedByTitle}
                  onChange={(e) => setPreparedByTitle(e.target.value)}
                  className={inputCls}
                  placeholder="Role (e.g., CDW / SNP Worker)"
                />
                <DswdDateInput
                  value={preparedByDate}
                  onChange={setPreparedByDate}
                  placeholder="MMMM/DD/YYYY"
                  ariaLabel="Prepared By Date"
                />
              </div>

              <div className="space-y-2">
                <label className={labelCls}>Noted By (Name &amp; Role)</label>
                <input
                  type="text"
                  value={notedByName}
                  onChange={(e) => setNotedByName(e.target.value)}
                  className={inputCls}
                  placeholder="Full name"
                />
                <input
                  type="text"
                  value={notedByTitle}
                  onChange={(e) => setNotedByTitle(e.target.value)}
                  className={inputCls}
                  placeholder="Role (e.g., C/MSWDO / Punong Barangay)"
                />
                <DswdDateInput
                  value={notedByDate}
                  onChange={setNotedByDate}
                  placeholder="MMMM/DD/YYYY"
                  ariaLabel="Noted By Date"
                />
              </div>

              <div className="space-y-2">
                <label className={labelCls}>Approved By (Name &amp; Role)</label>
                <input
                  type="text"
                  value={approvedByName}
                  onChange={(e) => setApprovedByName(e.target.value)}
                  className={inputCls}
                  placeholder="Full name"
                />
                <input
                  type="text"
                  value={approvedByTitle}
                  onChange={(e) => setApprovedByTitle(e.target.value)}
                  className={inputCls}
                  placeholder="Role (e.g., Municipal Mayor / Head)"
                />
                <DswdDateInput
                  value={approvedByDate}
                  onChange={setApprovedByDate}
                  placeholder="MMMM/DD/YYYY"
                  ariaLabel="Approved By Date"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#CBD5E4] dark:border-[#2D394D]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#2962B2] text-white hover:bg-[#215195] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving ? 'Saving...' : initialCenter ? 'Save Changes' : 'Create Center'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
