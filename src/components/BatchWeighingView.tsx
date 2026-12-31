import React, { useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Check, Save } from 'lucide-react';
import { Center, ChildRecord, WeighingEntry } from '../types/bnis';
import {
  beneficiaryTypeLabel,
  formatChildIntakeName,
  sortBeneficiariesOfficial,
  todayIsoDate,
} from '../utils/formatters';
import { evaluateStage, formatZScore, whoSeverityClasses } from '../utils/whoGrowth';
import { DswdDateInput } from './DswdDateInput';

type StageKey = 'baseline' | 'midline90' | 'endline180';

interface BatchWeighingViewProps {
  center: Center;
  childrenRecords: ChildRecord[];
  onSaveBulk: (updated: ChildRecord[]) => Promise<void>;
  onBack: () => void;
}

export const BatchWeighingView: React.FC<BatchWeighingViewProps> = ({
  center,
  childrenRecords,
  onSaveBulk,
  onBack,
}) => {
  const [stage, setStage] = useState<StageKey>('baseline');
  const [batchDate, setBatchDate] = useState(todayIsoDate());
  const [drafts, setDrafts] = useState<Record<string, WeighingEntry>>({});
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const sorted = useMemo(() => sortBeneficiariesOfficial(childrenRecords), [childrenRecords]);

  const getEntry = (child: ChildRecord): WeighingEntry => {
    return drafts[child.id] ?? child[stage];
  };

  const updateRow = (child: ChildRecord, patch: Partial<WeighingEntry>) => {
    setSavedNotice(false);
    setDrafts((prev) => ({
      ...prev,
      [child.id]: {
        ...(prev[child.id] ?? child[stage]),
        ...patch,
      },
    }));
  };

  const applyDateToAll = () => {
    if (!batchDate) return;
    setSavedNotice(false);
    setDrafts((prev) => {
      const next = { ...prev };
      for (const ch of sorted) {
        const cur = next[ch.id] ?? ch[stage];
        next[ch.id] = { ...cur, date: batchDate };
      }
      return next;
    });
  };

  const parseNum = (v: string): number | null => {
    const t = v.trim();
    if (!t) return null;
    const n = parseFloat(t);
    return isNaN(n) || n <= 0 ? null : n;
  };

  const dirtyCount = Object.keys(drafts).length;

  const handleSaveAll = async () => {
    if (dirtyCount === 0) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const updated: ChildRecord[] = [];
      for (const ch of sorted) {
        if (drafts[ch.id]) {
          updated.push({
            ...ch,
            [stage]: drafts[ch.id],
            updatedAt: now,
          });
        }
      }
      await onSaveBulk(updated);
      setDrafts({});
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
            title="Back to Roster"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              Batch Weighing Mode · {center.facilityName}
            </h2>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">
              Rapid spreadsheet entry with live offline WHO WFA / HFA / WFH calculation · Use Tab to move across cells
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Stage Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F2F5FA] dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D]">
            {(
              [
                { id: 'baseline', label: 'Baseline' },
                { id: 'midline90', label: 'Midline (90d)' },
                { id: 'endline180', label: 'Endline (180d)' },
              ] as { id: StageKey; label: string }[]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setStage(s.id);
                  setDrafts({});
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                  stage === s.id
                    ? 'bg-[#2962B2] text-white'
                    : 'text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#141923] dark:hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <DswdDateInput
              compact
              value={batchDate}
              onChange={setBatchDate}
              displayFormat="words"
              placeholder="e.g., 4 → April 15, 2026"
              ariaLabel="Batch fill weighing date in words"
              className="w-48"
            />
            <button
              type="button"
              onClick={applyDateToAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-1.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              Fill Date All
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleSaveAll()}
            disabled={dirtyCount === 0 || saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B9E2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5A8726] disabled:opacity-45 whitespace-nowrap transition-colors cursor-pointer"
          >
            {savedNotice ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : dirtyCount > 0 ? `Save Changes (${dirtyCount})` : savedNotice ? 'All Saved' : 'Saved'}
          </button>
        </div>
      </div>

      {/* Fast Spreadsheet Table with Comfortable Column Spacing */}
      <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[1140px]">
          <thead>
            <tr className="border-b border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-[11px] font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
              <th className="py-3.5 px-4 w-12">#</th>
              <th className="py-3.5 px-4 min-w-[210px]">Child Name (Male → Female A–Z)</th>
              <th className="py-3.5 px-3.5 w-14">Sex</th>
              <th className="py-3.5 px-3.5 w-28">List</th>
              <th className="py-3.5 px-3.5 w-52">Weighing Date (In Words)</th>
              <th className="py-3.5 px-3.5 w-32">Height (cm)</th>
              <th className="py-3.5 px-3.5 w-32">Weight (kg)</th>
              <th className="py-3.5 px-3.5 w-32">WFA</th>
              <th className="py-3.5 px-3.5 w-32">HFA</th>
              <th className="py-3.5 px-4 w-32">WFH</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CBD5E4]/60 dark:divide-[#2D394D]/70 text-xs">
            {sorted.map((child, idx) => {
              const entry = getEntry(child);
              const ev = evaluateStage(
                child.sex,
                child.dob,
                entry,
                stage !== 'baseline' ? child.baseline : undefined
              );
              const isDirty = Boolean(drafts[child.id]);
              return (
                <tr
                  key={child.id}
                  className={`${
                    isDirty ? 'bg-[#DCE9FF]/25 dark:bg-[#1A335C]/30' : 'hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]/50'
                  }`}
                >
                  <td className="py-3 px-4 font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">{idx + 1}</td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#141923] dark:text-[#EDF2FA]">
                      {formatChildIntakeName(child)}
                    </div>
                    <div className="text-[11px] font-mono-num text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                      {child.childCode} · {ev.ageDays !== null ? `${ev.ageDays}d` : 'No DOB'}
                    </div>
                  </td>
                  <td className="py-3 px-3.5 font-mono-num font-semibold">{child.sex}</td>
                  <td className="py-3 px-3.5 text-[#4B5669] dark:text-[#9AA7BC]">
                    {beneficiaryTypeLabel(child.beneficiaryType)}
                  </td>
                  <td className="py-3 px-3.5">
                    <DswdDateInput
                      compact
                      value={entry.date}
                      onChange={(iso) => updateRow(child, { date: iso })}
                      displayFormat="words"
                      placeholder="e.g., 4 → April 15, 2026"
                      ariaLabel={`Weighing date for ${formatChildIntakeName(child)}`}
                    />
                  </td>
                  <td className="py-3 px-3.5">
                    <input
                      type="number"
                      step="0.1"
                      value={entry.heightCm ?? ''}
                      onChange={(e) => updateRow(child, { heightCm: parseNum(e.target.value) })}
                      placeholder="cm"
                      className="w-full rounded-md border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs font-mono-num text-right text-[#141923] dark:text-[#EDF2FA]"
                    />
                  </td>
                  <td className="py-3 px-3.5">
                    <input
                      type="number"
                      step="0.1"
                      value={entry.weightKg ?? ''}
                      onChange={(e) => updateRow(child, { weightKg: parseNum(e.target.value) })}
                      placeholder="kg"
                      className="w-full rounded-md border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs font-mono-num text-right text-[#141923] dark:text-[#EDF2FA]"
                    />
                  </td>
                  {[ev.wfa, ev.hfa, ev.wfh].map((metric, mIdx) => (
                    <td key={mIdx} className="py-3 px-3.5">
                      <span
                        className={`inline-block rounded px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${whoSeverityClasses(
                          metric.severity
                        )}`}
                        title={`Z-score: ${formatZScore(metric.zScore)}`}
                      >
                        {metric.shortLabel} {metric.zScore !== null ? `(${formatZScore(metric.zScore)})` : ''}
                      </span>
                    </td>
                  ))}
                </tr>
              );
            })}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={10} className="py-10 text-center text-sm text-[#4B5669] dark:text-[#9AA7BC]">
                  No children encoded in this center yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
