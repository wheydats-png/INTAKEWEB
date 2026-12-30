import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Building2,
  CalendarSync,
  Database,
  Edit3,
  FileSpreadsheet,
  FolderPlus,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { Center, ChildRecord } from '../types/bnis';
import { evaluateChildWho } from '../utils/whoGrowth';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';

interface DashboardViewProps {
  centers: Center[];
  childrenRecords: ChildRecord[];
  customLogoDataUrl: string | null;
  onOpenCenter: (centerId: string) => void;
  onNewCenter: () => void;
  onEditCenter: (center: Center) => void;
  onDeleteCenter: (center: Center) => void;
  onLoadSampleCenter: () => void;
  onOpenBackup: () => void;
  onOpenDocumentStudio: (centerId?: string) => void;
  onOpenLguReports: () => void;
  onRollForwardCenter: (center: Center) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  centers,
  childrenRecords,
  customLogoDataUrl,
  onOpenCenter,
  onNewCenter,
  onEditCenter,
  onDeleteCenter,
  onLoadSampleCenter,
  onOpenBackup,
  onOpenDocumentStudio,
  onOpenLguReports,
  onRollForwardCenter,
}) => {
  const [search, setSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState<string>('ALL');

  const stats = useMemo(() => {
    let atRisk = 0;
    let bnisEncoded = 0;
    const perCenter = new Map<
      string,
      {
        total: number;
        original: number;
        additional: number;
        replacement: number;
        transferee: number;
        dropOut: number;
        atRisk: number;
        encoded: number;
      }
    >();

    for (const c of centers) {
      perCenter.set(c.id, {
        total: 0,
        original: 0,
        additional: 0,
        replacement: 0,
        transferee: 0,
        dropOut: 0,
        atRisk: 0,
        encoded: 0,
      });
    }

    for (const ch of childrenRecords) {
      const summary = evaluateChildWho(ch);
      if (summary.isAtRisk) atRisk++;
      if (ch.bnisEncoded) bnisEncoded++;

      const bucket = perCenter.get(ch.centerId);
      if (bucket) {
        bucket.total++;
        if (ch.beneficiaryType === 'ORIGINAL') bucket.original++;
        if (ch.beneficiaryType === 'ADDITIONAL') bucket.additional++;
        if (ch.beneficiaryType === 'REPLACEMENT') bucket.replacement++;
        if (ch.beneficiaryType === 'TRANSFEREE') bucket.transferee++;
        if (ch.beneficiaryType === 'DROP_OUT') bucket.dropOut++;
        if (summary.isAtRisk) bucket.atRisk++;
        if (ch.bnisEncoded) bucket.encoded++;
      }
    }

    return {
      totalCenters: centers.length,
      totalChildren: childrenRecords.length,
      atRisk,
      bnisEncoded,
      perCenter,
    };
  }, [centers, childrenRecords]);

  const filteredCenters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return centers
      .filter((c) => {
        if (provinceFilter !== 'ALL' && c.province !== provinceFilter) return false;
        if (!q) return true;
        return (
          c.facilityName.toLowerCase().includes(q) ||
          c.cityMunicipality.toLowerCase().includes(q) ||
          c.province.toLowerCase().includes(q) ||
          c.locationBarangay.toLowerCase().includes(q) ||
          c.cdwName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.facilityName.localeCompare(b.facilityName));
  }, [centers, search, provinceFilter]);

  return (
    <div className="space-y-6">
      {/* Official Batang Nutri-Care Horizontal Banner Card */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <BatangNutriCareLogo customLogoDataUrl={customLogoDataUrl} />
        <div className="flex flex-wrap items-center gap-3">
          {centers.length > 0 && (
            <button
              type="button"
              onClick={onOpenLguReports}
              className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#1F2735] px-4 py-2.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#6B9E2E] dark:text-[#A8D96B]" />
              LGU Reports
            </button>
          )}
          <button
            type="button"
            onClick={onOpenBackup}
            className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#1F2735] px-4 py-2.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5 text-[#2962B2] dark:text-[#8FB8FF]" />
            Settings &amp; Backup
          </button>
          <button
            type="button"
            onClick={onNewCenter}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2962B2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#215195] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New CDC / SNP Center
          </button>
        </div>
      </section>

      {/* 4-Column Flat KPI Strip with Generous Card Spacing */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6">
          <p className="text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC]">Total Centers</p>
          <p className="mt-2.5 text-3xl font-bold font-mono-num text-[#141923] dark:text-[#EDF2FA]">
            {stats.totalCenters}
          </p>
          <p className="mt-2 text-xs text-[#4B5669] dark:text-[#9AA7BC]">Region XII CDC &amp; SNP</p>
        </div>

        <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6">
          <p className="text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC]">Total Children</p>
          <p className="mt-2.5 text-3xl font-bold font-mono-num text-[#2962B2] dark:text-[#8FB8FF]">
            {stats.totalChildren}
          </p>
          <p className="mt-2 text-xs text-[#4B5669] dark:text-[#9AA7BC]">Encoded beneficiaries</p>
        </div>

        <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6">
          <p className="text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC]">At-Risk Nutritional Status</p>
          <p className="mt-2.5 text-3xl font-bold font-mono-num text-[#E05D3C] dark:text-[#FFA58C]">
            {stats.atRisk}
          </p>
          <p className="mt-2 text-xs text-[#4B5669] dark:text-[#9AA7BC]">Moderate or severe WHO</p>
        </div>

        <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6">
          <p className="text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC]">BNIS Portal Encoded</p>
          <p className="mt-2.5 text-3xl font-bold font-mono-num text-[#6B9E2E] dark:text-[#A8D96B]">
            {stats.bnisEncoded}
            <span className="text-sm font-normal text-[#4B5669] dark:text-[#9AA7BC]">
              {' '}
              / {stats.totalChildren}
            </span>
          </p>
          <p className="mt-2 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
            {stats.totalChildren > 0
              ? `${Math.round((stats.bnisEncoded / stats.totalChildren) * 100)}% portal completion`
              : 'Ready for encoding'}
          </p>
        </div>
      </section>

      {/* Centers Masterlist Directory */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C]">
        <div className="px-6 py-5 border-b border-[#CBD5E4] dark:border-[#2D394D] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              Encoded CDC / SNP Centers
            </h2>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
              Select a center to manage Original, Additional, Replacement, Transferee, and Drop Out rosters
            </p>
          </div>

          {centers.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#4B5669] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search facility, LGU, barangay, CDW..."
                  className="w-64 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] pl-9 pr-3.5 py-2 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                />
              </div>

              <select
                value={provinceFilter}
                onChange={(e) => setProvinceFilter(e.target.value)}
                aria-label="Filter by Province"
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3.5 py-2 text-xs font-medium text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
              >
                <option value="ALL">All Provinces</option>
                <option value="Cotabato">Cotabato</option>
                <option value="Sarangani">Sarangani</option>
                <option value="South Cotabato">South Cotabato</option>
                <option value="Sultan Kudarat">Sultan Kudarat</option>
              </select>
            </div>
          )}
        </div>

        {centers.length === 0 ? (
          <div className="px-6 py-16 text-center max-w-lg mx-auto">
            <div className="mx-auto w-12 h-12 rounded-xl bg-[#DCE9FF] dark:bg-[#1A335C] flex items-center justify-center text-[#2962B2] dark:text-[#8FB8FF]">
              <Building2 className="w-6 h-6" />
            </div>
            <h3 className="mt-4 text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              No CDC or SNP Centers Encoded Yet
            </h3>
            <p className="mt-2 text-sm text-[#4B5669] dark:text-[#9AA7BC] leading-relaxed">
              Start a new DSWD Region XII facility masterlist for CY 2026, restore a JSON backup from another
              computer, or load a sample Koronadal City center to explore WHO calculations and printable sheets.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNewCenter}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2962B2] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#215195] transition-colors cursor-pointer"
              >
                <FolderPlus className="w-4 h-4" />
                Create First Center
              </button>
              <button
                type="button"
                onClick={onLoadSampleCenter}
                className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#1F2735] px-4 py-2.5 text-sm font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4 text-[#6B9E2E] dark:text-[#A8D96B]" />
                Load Sample Region XII Center
              </button>
            </div>
          </div>
        ) : filteredCenters.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#4B5669] dark:text-[#9AA7BC]">
            No centers match your current search filter.
          </div>
        ) : (
          <div className="divide-y divide-[#CBD5E4]/80 dark:divide-[#2D394D]">
            {filteredCenters.map((center) => {
              const cStats = stats.perCenter.get(center.id) || {
                total: 0,
                original: 0,
                additional: 0,
                replacement: 0,
                transferee: 0,
                dropOut: 0,
                atRisk: 0,
                encoded: 0,
              };
              return (
                <div
                  key={center.id}
                  className="px-6 py-5 flex flex-col xl:flex-row xl:items-center justify-between gap-6 hover:bg-[#F8FAFD] dark:hover:bg-[#1F2735]/50 transition-colors"
                >
                  <div
                    className="min-w-0 flex-1 cursor-pointer space-y-3.5"
                    onClick={() => onOpenCenter(center.id)}
                  >
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA] hover:text-[#2962B2] dark:hover:text-[#8FB8FF] transition-colors">
                          {center.facilityName}
                        </h3>
                        <span className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF]">
                          {center.category}
                        </span>
                        <span className="text-xs text-[#4B5669] dark:text-[#9AA7BC]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs text-[#4B5669] dark:text-[#9AA7BC] font-mono-num">
                          {center.cycleYear}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                        <span>{center.cityMunicipality}, {center.province}</span>
                        <span aria-hidden="true">·</span>
                        <span>{center.locationBarangay}</span>
                        <span aria-hidden="true">·</span>
                        <span>CDW: <strong className="font-semibold text-[#141923] dark:text-[#EDF2FA]">{center.cdwName}</strong></span>
                      </div>
                    </div>

                    {/* Clean Unboxed Metric Strip (Zero Nested Card Clutter) */}
                    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-x-5 gap-y-2.5 pt-3 border-t border-[#CBD5E4]/50 dark:border-[#2D394D]/70">
                      <div>
                        <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#9AA7BC]">Original</p>
                        <p className="mt-0.5 text-sm font-bold font-mono-num text-[#141923] dark:text-[#EDF2FA]">{cStats.original}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#9AA7BC]">Additional</p>
                        <p className="mt-0.5 text-sm font-bold font-mono-num text-[#6B9E2E] dark:text-[#A8D96B]">{cStats.additional}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#9AA7BC]">Replacement</p>
                        <p className="mt-0.5 text-sm font-bold font-mono-num text-[#E05D3C] dark:text-[#FFA58C]">{cStats.replacement}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#9AA7BC]">Transferee</p>
                        <p className="mt-0.5 text-sm font-bold font-mono-num text-[#0D7A7A] dark:text-[#8BE6E4]">{cStats.transferee}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#9AA7BC]">Drop Out</p>
                        <p className="mt-0.5 text-sm font-bold font-mono-num text-[#D32F2F] dark:text-[#FF9494]">{cStats.dropOut}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#9AA7BC]">At-Risk NS</p>
                        <p className={`mt-0.5 text-sm font-bold font-mono-num ${cStats.atRisk > 0 ? 'text-[#E05D3C] dark:text-[#FFA58C]' : 'text-[#141923] dark:text-[#EDF2FA]'}`}>
                          {cStats.atRisk}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#4B5669] dark:text-[#9AA7BC]">BNIS Portal</p>
                        <p className="mt-0.5 text-sm font-bold font-mono-num text-[#2962B2] dark:text-[#8FB8FF]">
                          {cStats.encoded}/{cStats.total}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenCenter(center.id)}
                      className="rounded-lg bg-[#2962B2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#215195] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open Roster
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenDocumentStudio(center.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3.5 py-2.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] whitespace-nowrap shrink-0 cursor-pointer"
                      title="Open Document Studio for this center"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#6B9E2E] dark:text-[#A8D96B]" />
                      Print / Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => onRollForwardCenter(center)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3 py-2.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] whitespace-nowrap shrink-0 cursor-pointer"
                      title="Roll forward center to next cycle year"
                    >
                      <CalendarSync className="w-3.5 h-3.5 text-[#2962B2] dark:text-[#8FB8FF]" />
                      Roll Forward
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditCenter(center)}
                      className="p-2.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#2962B2] dark:hover:text-[#8FB8FF] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] cursor-pointer"
                      title="Edit center header"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCenter(center)}
                      className="p-2.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#D32F2F] hover:bg-[#FFE0DF]/60 dark:hover:bg-[#441618] cursor-pointer"
                      title="Delete center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
