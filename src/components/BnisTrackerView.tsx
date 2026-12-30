import React, { useMemo, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Circle, Copy, Search } from 'lucide-react';
import { Center, ChildRecord } from '../types/bnis';
import {
  beneficiaryTypeLabel,
  formatChildIntakeName,
  formatDateInWords,
  formatParentIntakeName,
  sortBeneficiariesOfficial,
} from '../utils/formatters';

interface BnisTrackerViewProps {
  center: Center;
  childrenRecords: ChildRecord[];
  onToggleEncoded: (child: ChildRecord) => Promise<void>;
  onBack: () => void;
}

export const BnisTrackerView: React.FC<BnisTrackerViewProps> = ({
  center,
  childrenRecords,
  onToggleEncoded,
  onBack,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'PENDING' | 'ENCODED'>('ALL');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const sorted = useMemo(() => sortBeneficiariesOfficial(childrenRecords), [childrenRecords]);
  const encodedCount = useMemo(() => sorted.filter((c) => c.bnisEncoded).length, [sorted]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sorted.filter((c) => {
      if (filterMode === 'PENDING' && c.bnisEncoded) return false;
      if (filterMode === 'ENCODED' && !c.bnisEncoded) return false;
      if (!q) return true;
      return (
        formatChildIntakeName(c).toLowerCase().includes(q) ||
        formatParentIntakeName(c).toLowerCase().includes(q) ||
        c.childPsn.toLowerCase().includes(q) ||
        c.childCode.toLowerCase().includes(q)
      );
    });
  }, [sorted, search, filterMode]);

  const copyText = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    } catch {
      // Clipboard fallback
    }
  };

  const renderCopyChip = (chipKey: string, label: string, value: string) => {
    const isCopied = copiedKey === chipKey;
    return (
      <button
        type="button"
        disabled={!value}
        onClick={() => void copyText(chipKey, value)}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          isCopied
            ? 'border-[#6B9E2E] bg-[#E1F3C6] text-[#1F3806] dark:bg-[#243812] dark:text-[#E1F3C6]'
            : 'border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-[#141923] dark:text-[#EDF2FA] hover:border-[#2962B2]'
        }`}
        title={value ? `Copy ${label}: ${value}` : `${label} is empty`}
      >
        {isCopied ? <Check className="w-3 h-3 text-[#6B9E2E]" /> : <Copy className="w-3 h-3 text-[#4B5669]" />}
        <span className="font-semibold text-[#4B5669] dark:text-[#9AA7BC]">{label}:</span>
        <span className="font-mono-num truncate max-w-[180px]">{value || '—'}</span>
      </button>
    );
  };

  const pct = sorted.length > 0 ? Math.round((encodedCount / sorted.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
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
              BNIS Portal Encoding Tracker · {center.facilityName}
            </h2>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">
              Click any field button to copy directly into the online BNIS Portal and mark records encoded
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-[160px]">
            <div className="flex items-center justify-between text-xs font-mono-num mb-1">
              <span className="font-semibold text-[#6B9E2E] dark:text-[#A8D96B]">
                {encodedCount} / {sorted.length} Encoded
              </span>
              <span className="text-[#4B5669] dark:text-[#9AA7BC]">{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#F2F5FA] dark:bg-[#11161F] overflow-hidden">
              <div className="h-full bg-[#6B9E2E] transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#4B5669] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search child or PSN..."
              className="w-48 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] pl-8 pr-3 py-1.5 text-xs"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F2F5FA] dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D]">
            {(['ALL', 'PENDING', 'ENCODED'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setFilterMode(m)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  filterMode === m ? 'bg-[#2962B2] text-white' : 'text-[#4B5669] dark:text-[#9AA7BC]'
                }`}
              >
                {m === 'ALL' ? 'All' : m === 'PENDING' ? 'Pending' : 'Encoded'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] divide-y divide-[#CBD5E4]/70 dark:divide-[#2D394D]">
        {filtered.map((child, idx) => {
          const fullName = formatChildIntakeName(child);
          const parentName = formatParentIntakeName(child);
          const dobFmt = formatDateInWords(child.dob);
          const measText = [
            child.baseline.weightKg ? `Base: ${child.baseline.weightKg}kg / ${child.baseline.heightCm ?? '—'}cm` : '',
            child.midline90.weightKg ? `90d: ${child.midline90.weightKg}kg / ${child.midline90.heightCm ?? '—'}cm` : '',
            child.endline180.weightKg ? `180d: ${child.endline180.weightKg}kg / ${child.endline180.heightCm ?? '—'}cm` : '',
          ]
            .filter(Boolean)
            .join(' | ');

          return (
            <div key={child.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2.5 flex-1 min-w-0">
                <div className="flex items-center gap-2.5 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                  <span className="font-mono-num font-semibold">#{idx + 1}</span>
                  <span>·</span>
                  <span className="font-mono-num">{child.childCode}</span>
                  <span>·</span>
                  <span>{child.sex === 'M' ? 'Male' : 'Female'}</span>
                  <span>·</span>
                  <span>{beneficiaryTypeLabel(child.beneficiaryType)}</span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {renderCopyChip(`${child.id}-name`, 'Full Name', fullName)}
                  {renderCopyChip(`${child.id}-dob`, 'DOB', dobFmt)}
                  {renderCopyChip(`${child.id}-psn`, 'Child PSN', child.childPsn)}
                  {renderCopyChip(`${child.id}-parent`, 'Parent', parentName)}
                  {renderCopyChip(`${child.id}-ppsn`, 'Parent PSN', child.parentPsn)}
                  {renderCopyChip(`${child.id}-4ps`, '4Ps #', child.pantawidHouseholdNo)}
                  {renderCopyChip(`${child.id}-wt`, 'Weights/Heights', measText)}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void onToggleEncoded(child)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  child.bnisEncoded
                    ? 'border-[#6B9E2E] bg-[#E1F3C6] text-[#1F3806] dark:bg-[#243812] dark:text-[#E1F3C6]'
                    : 'border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC] hover:border-[#2962B2]'
                }`}
              >
                {child.bnisEncoded ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#6B9E2E] dark:text-[#A8D96B]" />
                    BNIS Encoded
                  </>
                ) : (
                  <>
                    <Circle className="w-4 h-4" />
                    Mark Encoded
                  </>
                )}
              </button>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="py-12 text-center text-sm text-[#4B5669] dark:text-[#9AA7BC]">
            No beneficiary records match this filter.
          </div>
        )}
      </div>
    </div>
  );
};
