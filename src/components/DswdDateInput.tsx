import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, X } from 'lucide-react';
import {
  MONTH_NAMES_TITLE,
  MONTH_NAMES_UPPER,
  formatDateInWords,
  formatDswdDate,
  parseDswdDateInput,
  todayIsoDate,
} from '../utils/formatters';

interface DswdDateInputProps {
  value: string; // Canonical ISO YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  displayFormat?: 'slash' | 'words'; // 'slash' = MMMM/DD/YYYY, 'words' = January 15, 2022
  placeholder?: string;
  compact?: boolean;
  className?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  ariaLabel?: string;
  allowClear?: boolean;
}

function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

function findCanonicalMonthTitle(word: string): string | null {
  const lower = word.toLowerCase();
  return MONTH_NAMES_TITLE.find((m) => m.toLowerCase() === lower) ?? null;
}

/**
 * Live keystroke formatter for Date of Birth ("words" mode):
 * Typing a month number immediately expands it to the full English month word
 * (e.g., "4" -> "April ", "01" or "1 " or "1/" -> "January ", "12" -> "December "),
 * while keeping the day and year numeric (e.g., "April 15, 2022").
 */
function autoFormatWordsDateInput(prev: string, next: string): string {
  // Handle pasted complete dates (e.g., "04/15/2022" or "2022-04-15")
  if (Math.abs(next.length - prev.length) > 1) {
    const pastedIso = parseDswdDateInput(next.trim());
    if (pastedIso) {
      return formatDateInWords(pastedIso);
    }
  }

  // Never fight Backspace / Delete, unless the user replaced a full/partial text date with a single month digit 2-9
  if (next.length < prev.length) {
    if (/^[2-9]$/.test(next) && !/^\d+$/.test(prev)) {
      return `${MONTH_NAMES_TITLE[Number(next) - 1]} `;
    }
    return next;
  }

  // 1. Single digit 2-9 at start -> immediately convert to Month word + space (e.g., "4" -> "April ")
  if (/^[2-9]$/.test(next)) {
    return `${MONTH_NAMES_TITLE[Number(next) - 1]} `;
  }

  // 2. "1" + separator (space, slash, dash, comma) -> "January "
  if (/^1[\/\-\s,]$/.test(next)) {
    return `${MONTH_NAMES_TITLE[0]} `;
  }

  // 3. Two-digit month 01-09 or 10-12 (optional trailing separator) -> Month word + space
  const twoDigitMonth = next.match(/^(0[1-9]|1[0-2])[\/\-\s,]?$/);
  if (twoDigitMonth) {
    const monthNum = parseInt(twoDigitMonth[1], 10);
    return `${MONTH_NAMES_TITLE[monthNum - 1]} `;
  }

  // 4. Absorb stray separator right after an already-expanded month word (e.g., user typed "4/" -> "April /")
  const strayAfterMonth = next.match(/^([A-Za-z]+)\s+[\/\-\s,]+$/);
  if (strayAfterMonth) {
    const monthWord = findCanonicalMonthTitle(strayAfterMonth[1]);
    if (monthWord) {
      return `${monthWord} `;
    }
  }

  // 5. Month + 1-2 digit day + separator -> "April 15, "
  const monthDaySep = next.match(/^([A-Za-z]+)\s+(\d{1,2})[\/\-\s,]$/);
  if (monthDaySep) {
    const monthWord = findCanonicalMonthTitle(monthDaySep[1]);
    const dayNum = parseInt(monthDaySep[2], 10);
    if (monthWord && dayNum >= 1 && dayNum <= 31) {
      return `${monthWord} ${dayNum}, `;
    }
  }

  // 6. Continuous typing: Month + single day digit + year start digit where 2-digit day > 31 (e.g., "April 52" -> "April 5, 2")
  const monthOneDayAndYear = next.match(/^([A-Za-z]+)\s+([1-9])(\d)$/);
  if (monthOneDayAndYear) {
    const monthWord = findCanonicalMonthTitle(monthOneDayAndYear[1]);
    const combinedDay = parseInt(monthOneDayAndYear[2] + monthOneDayAndYear[3], 10);
    if (monthWord && combinedDay > 31) {
      return `${monthWord} ${parseInt(monthOneDayAndYear[2], 10)}, ${monthOneDayAndYear[3]}`;
    }
  }

  // 7. Continuous typing: Month + 2-digit day + first digit of year (e.g., "April 152" -> "April 15, 2")
  const monthTwoDayAndYear = next.match(/^([A-Za-z]+)\s+(\d{2})(\d)$/);
  if (monthTwoDayAndYear) {
    const monthWord = findCanonicalMonthTitle(monthTwoDayAndYear[1]);
    const dayNum = parseInt(monthTwoDayAndYear[2], 10);
    if (monthWord && dayNum >= 1 && dayNum <= 31) {
      return `${monthWord} ${dayNum}, ${monthTwoDayAndYear[3]}`;
    }
  }

  // 8. Absorb stray separator right after "Month DD, " (e.g., "April 15, /" -> "April 15, ")
  const strayAfterDay = next.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*[\/\-\s,]+$/);
  if (strayAfterDay) {
    const monthWord = findCanonicalMonthTitle(strayAfterDay[1]);
    const dayNum = parseInt(strayAfterDay[2], 10);
    if (monthWord && dayNum >= 1 && dayNum <= 31) {
      return `${monthWord} ${dayNum}, `;
    }
  }

  return next;
}

export const DswdDateInput: React.FC<DswdDateInputProps> = ({
  value,
  onChange,
  displayFormat = 'slash',
  placeholder,
  compact = false,
  className = '',
  inputRef,
  onKeyDown,
  ariaLabel,
  allowClear = true,
}) => {
  const isWords = displayFormat === 'words';
  const formatIso = (iso: string) => (isWords ? formatDateInWords(iso) : formatDswdDate(iso));
  const resolvedPlaceholder = placeholder || (isWords ? 'e.g., 4 → April 15, 2022' : 'MMMM/DD/YYYY');

  const [text, setText] = useState<string>(() => (value ? formatIso(value) : ''));
  const [invalid, setInvalid] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  // Sync external ISO value into formatted display text
  useEffect(() => {
    setText(value ? (isWords ? formatDateInWords(value) : formatDswdDate(value)) : '');
    setInvalid(false);
  }, [value, isWords]);

  // Close picker when clicking outside
  useEffect(() => {
    if (!pickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [pickerOpen]);

  // Parse current ISO value for picker selectors
  const pickerParts = useMemo(() => {
    const base = value || todayIsoDate();
    const parts = base.split('-');
    const yr = parseInt(parts[0], 10) || new Date().getFullYear();
    const mo = parseInt(parts[1], 10) || new Date().getMonth() + 1;
    const dy = parseInt(parts[2], 10) || new Date().getDate();
    return { year: yr, month: mo, day: dy };
  }, [value]);

  const [selMonth, setSelMonth] = useState<number>(pickerParts.month);
  const [selDay, setSelDay] = useState<number>(pickerParts.day);
  const [selYear, setSelYear] = useState<number>(pickerParts.year);

  const openPicker = () => {
    setSelMonth(pickerParts.month);
    setSelDay(pickerParts.day);
    setSelYear(pickerParts.year);
    setPickerOpen((o) => !o);
  };

  const commitText = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setInvalid(false);
      setText('');
      if (value !== '') onChange('');
      return;
    }
    const parsed = parseDswdDateInput(trimmed);
    if (parsed) {
      setInvalid(false);
      setText(formatIso(parsed));
      if (parsed !== value) onChange(parsed);
    } else {
      setInvalid(true);
    }
  };

  const applyPickerSelection = (y: number, m: number, d: number) => {
    const maxDay = getDaysInMonth(y, m);
    const clampedDay = Math.min(d, maxDay);
    const iso = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(
      clampedDay
    ).padStart(2, '0')}`;
    setSelYear(y);
    setSelMonth(m);
    setSelDay(clampedDay);
    setInvalid(false);
    setText(formatIso(iso));
    onChange(iso);
  };

  const daysInSelectedMonth = getDaysInMonth(selYear, selMonth);
  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const list: number[] = [];
    for (let y = currentYear + 4; y >= 2005; y--) {
      list.push(y);
    }
    if (!list.includes(selYear) && selYear >= 1950 && selYear <= 2100) {
      list.push(selYear);
      list.sort((a, b) => b - a);
    }
    return list;
  }, [currentYear, selYear]);

  const monthLabels = isWords ? MONTH_NAMES_TITLE : MONTH_NAMES_UPPER;
  const clampedSelDay = Math.min(selDay, daysInSelectedMonth);
  const previewHeader = isWords
    ? `${MONTH_NAMES_TITLE[selMonth - 1]} ${clampedSelDay}, ${selYear}`
    : `${MONTH_NAMES_UPPER[selMonth - 1]}/${String(clampedSelDay).padStart(2, '0')}/${selYear}`;

  const baseInputClasses = compact
    ? `w-full h-8 pl-2 pr-7 rounded bg-white dark:bg-[#141A24] border text-xs ${
        isWords ? '' : 'font-mono-num uppercase'
      } text-[#141923] dark:text-[#EDF2FA] placeholder:normal-case placeholder:text-[#4B5669]/60 focus:border-[#2962B2] dark:focus:border-[#8FB8FF] focus:outline-none`
    : `w-full rounded-lg border bg-white dark:bg-[#11161F] pl-3 pr-9 py-2 text-sm ${
        isWords ? '' : 'font-mono-num uppercase'
      } text-[#141923] dark:text-[#EDF2FA] placeholder:normal-case placeholder:text-[#4B5669]/60 focus:border-[#2962B2] dark:focus:border-[#8FB8FF] focus:outline-none`;

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <input
        ref={inputRef}
        type="text"
        value={text}
        aria-label={ariaLabel || (isWords ? 'Date in words (e.g., January 15, 2022)' : 'Date in MMMM/DD/YYYY format')}
        placeholder={resolvedPlaceholder}
        onChange={(e) => {
          const rawNext = e.target.value;
          const next = isWords ? autoFormatWordsDateInput(text, rawNext) : rawNext;
          setText(next);
          if (!next.trim()) {
            setInvalid(false);
            if (value !== '') onChange('');
            return;
          }
          // Live-parse when user completes a full valid date without needing blur
          const maybeIso = parseDswdDateInput(next);
          if (maybeIso) {
            setInvalid(false);
            if (maybeIso !== value) onChange(maybeIso);
          }
        }}
        onBlur={() => commitText(text)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitText(text);
          }
          onKeyDown?.(e);
        }}
        className={`${baseInputClasses} ${
          invalid
            ? 'border-[#D32F2F] dark:border-[#FF9494]'
            : 'border-[#CBD5E4] dark:border-[#2D394D]'
        }`}
      />

      <button
        type="button"
        tabIndex={-1}
        onClick={openPicker}
        title={isWords ? 'Pick Month, Day, Year (in words)' : 'Pick Month / Day / Year (MMMM/DD/YYYY)'}
        aria-label="Open date picker"
        className={`absolute top-1/2 -translate-y-1/2 text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#2962B2] dark:hover:text-[#8FB8FF] cursor-pointer ${
          compact ? 'right-1.5 p-0.5' : 'right-2.5 p-1'
        }`}
      >
        <Calendar className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      </button>

      {invalid && !compact && (
        <p className="mt-1 text-[11px] font-medium text-[#D32F2F] dark:text-[#FF9494]">
          {isWords
            ? 'Type month # + day + year (e.g., 4 → April 15, 2022) or click the calendar icon.'
            : 'Use MMMM/DD/YYYY (e.g., JANUARY/15/2026) or click the calendar icon.'}
        </p>
      )}

      {pickerOpen && (
        <div className="absolute left-0 mt-1.5 z-50 w-72 rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-3.5 shadow-xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-bold text-[#141923] dark:text-[#EDF2FA] ${isWords ? '' : 'font-mono-num'}`}>
              {previewHeader}
            </span>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="p-0.5 rounded text-[#4B5669] hover:text-[#141923] dark:text-[#9AA7BC] dark:hover:text-white cursor-pointer"
              aria-label="Close date picker"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-6">
              <label className="block text-[10px] font-semibold text-[#4B5669] dark:text-[#9AA7BC] mb-1">
                Month
              </label>
              <select
                value={selMonth}
                onChange={(e) => applyPickerSelection(selYear, parseInt(e.target.value, 10), selDay)}
                className="w-full h-8 px-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]"
              >
                {monthLabels.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-3">
              <label className="block text-[10px] font-semibold text-[#4B5669] dark:text-[#9AA7BC] mb-1">
                Day
              </label>
              <select
                value={clampedSelDay}
                onChange={(e) => applyPickerSelection(selYear, selMonth, parseInt(e.target.value, 10))}
                className="w-full h-8 px-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-xs font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA]"
              >
                {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    {isWords ? String(d) : String(d).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-3">
              <label className="block text-[10px] font-semibold text-[#4B5669] dark:text-[#9AA7BC] mb-1">
                Year
              </label>
              <select
                value={selYear}
                onChange={(e) => applyPickerSelection(parseInt(e.target.value, 10), selMonth, selDay)}
                className="w-full h-8 px-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-xs font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA]"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#E4EAF3] dark:border-[#2D394D]">
            <button
              type="button"
              onClick={() => {
                const today = todayIsoDate();
                const [y, m, d] = today.split('-').map((n) => parseInt(n, 10));
                applyPickerSelection(y, m, d);
                setPickerOpen(false);
              }}
              className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
            >
              Today
            </button>
            <div className="flex items-center gap-2">
              {allowClear && value && (
                <button
                  type="button"
                  onClick={() => {
                    setText('');
                    setInvalid(false);
                    onChange('');
                    setPickerOpen(false);
                  }}
                  className="text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#D32F2F] cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  applyPickerSelection(selYear, selMonth, selDay);
                  setPickerOpen(false);
                }}
                className="rounded-md bg-[#2962B2] px-3 py-1 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
