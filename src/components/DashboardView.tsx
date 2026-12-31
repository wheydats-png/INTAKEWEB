import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Building2,
  CalendarSync,
  Edit3,
  FileSpreadsheet,
  FolderOpen,
  FolderPlus,
  HardDrive,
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
  onRollForwardCenter: (center: Center) => void;
  onOpenExcelMerge?: () => void;
  onOpenUsbBackup?: () => void;
}

type SortField = 'facilityName' | 'lgu' | 'total' | 'atRisk';

export const DashboardView: React.FC<DashboardViewProps> = ({
  centers,
  childrenRecords,
  customLogoDataUrl,
  onOpenCenter,
  onNewCenter,
  onEditCenter,
  onDeleteCenter,
  onLoadSampleCenter,
  onRollForwardCenter,
  onOpenExcelMerge,
  onOpenUsbBackup,
}) => {
  const [search, setSearch] = useState('');
  const [provinceFilter, setProvinceFilter] = useState<string>('ALL');
  const [selectedCenterId, setSelectedCenterId] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>('facilityName');
  const [sortAsc, setSortAsc] = useState(true);

  const stats = useMemo(() => {
    let atRisk = 0;
    let bnisEncoded = 0;
    let original = 0;
    let additional = 0;
    let replacement = 0;
    let transferee = 0;
    let dropOut = 0;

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
      if (ch.beneficiaryType === 'ORIGINAL') original++;
      if (ch.beneficiaryType === 'ADDITIONAL') additional++;
      if (ch.beneficiaryType === 'REPLACEMENT') replacement++;
      if (ch.beneficiaryType === 'TRANSFEREE') transferee++;
      if (ch.beneficiaryType === 'DROP_OUT') dropOut++;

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
      original,
      additional,
      replacement,
      transferee,
      dropOut,
      atRisk,
      bnisEncoded,
      perCenter,
    };
  }, [centers, childrenRecords]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((a) => !a);
    } else {
      setSortField(field);
      setSortAsc(field === 'facilityName' || field === 'lgu');
    }
  };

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
      .sort((a, b) => {
        const sA = stats.perCenter.get(a.id);
        const sB = stats.perCenter.get(b.id);
        let cmp = 0;
        if (sortField === 'facilityName') {
          cmp = a.facilityName.localeCompare(b.facilityName);
        } else if (sortField === 'lgu') {
          cmp = `${a.cityMunicipality} ${a.province}`.localeCompare(
            `${b.cityMunicipality} ${b.province}`
          );
        } else if (sortField === 'total') {
          cmp = (sA?.total || 0) - (sB?.total || 0);
        } else if (sortField === 'atRisk') {
          cmp = (sA?.atRisk || 0) - (sB?.atRisk || 0);
        }
        return sortAsc ? cmp : -cmp;
      });
  }, [centers, search, provinceFilter, sortField, sortAsc, stats.perCenter]);

  const selectedCenter = useMemo(
    () => filteredCenters.find((c) => c.id === selectedCenterId) || null,
    [filteredCenters, selectedCenterId]
  );

  return (
    <div className="space-y-3">
      {/* Compact Classic Program Header + Tabular Summary Ledger */}
      <section className="java-panel overflow-hidden">
        <div className="px-4 py-2.5 bg-white dark:bg-[#181F2B] border-b border-[#9AA7BA] dark:border-[#2B364A] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <BatangNutriCareLogo customLogoDataUrl={customLogoDataUrl} compact />
          <div className="text-xs text-[#425066] dark:text-[#9AA8BE] lg:text-right">
            <p className="font-bold text-[#111824] dark:text-[#ECF2FA]">
              DSWD Field Office XII — Supplementary Feeding Program (CY 2026)
            </p>
            <p className="text-[11px]">
              Double-click any CDC/SNP row below to open its Beneficiary Roster Table
            </p>
          </div>
        </div>

        {/* Classic Tabular Summary Ledger Strip (Replaces Fluffy KPI Cards) */}
        <div className="overflow-x-auto">
          <table className="w-full text-center border-collapse">
            <thead>
              <tr>
                <th>Total Centers</th>
                <th>Total Beneficiaries</th>
                <th>Original</th>
                <th>Additional</th>
                <th>Replacement</th>
                <th>Transferee</th>
                <th>Drop Out</th>
                <th>At-Risk NS</th>
                <th>BNIS Portal Encoded</th>
              </tr>
            </thead>
            <tbody>
              <tr className="font-mono-num text-sm font-bold">
                <td className="text-[#111824] dark:text-[#ECF2FA]">{stats.totalCenters}</td>
                <td className="text-[#1E4D8C] dark:text-[#6DA3F5]">{stats.totalChildren}</td>
                <td className="text-[#111824] dark:text-[#ECF2FA]">{stats.original}</td>
                <td className="text-[#4D7C1F] dark:text-[#98CE5B]">{stats.additional}</td>
                <td className="text-[#C84B2A] dark:text-[#FF9E82]">{stats.replacement}</td>
                <td className="text-[#0D7A7A] dark:text-[#8BE6E4]">{stats.transferee}</td>
                <td className="text-[#C62828] dark:text-[#F87171]">{stats.dropOut}</td>
                <td className={stats.atRisk > 0 ? 'text-[#C84B2A] dark:text-[#FF9E82]' : ''}>
                  {stats.atRisk}
                </td>
                <td className="text-[#4D7C1F] dark:text-[#98CE5B]">
                  {stats.bnisEncoded} / {stats.totalChildren}{' '}
                  <span className="text-[11px] font-normal text-[#425066] dark:text-[#9AA8BE]">
                    (
                    {stats.totalChildren > 0
                      ? `${Math.round((stats.bnisEncoded / stats.totalChildren) * 100)}%`
                      : '0%'}
                    )
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Main Classic Java JTable Centers Masterlist Window */}
      <section className="java-panel overflow-hidden">
        {/* Classic Panel Title Header */}
        <div className="java-panel-header px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#1E4D8C] dark:text-[#6DA3F5]" />
            <h2 className="text-xs font-bold text-[#111824] dark:text-[#ECF2FA]">
              Encoded CDC / SNP Centers Masterlist Table
            </h2>
            <span className="text-[11px] font-mono-num text-[#425066] dark:text-[#9AA8BE]">
              ({filteredCenters.length} of {centers.length} records)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {selectedCenter && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenCenter(selectedCenter.id)}
                  className="inline-flex items-center gap-1 java-btn-primary px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Open Selected
                </button>
                <button
                  type="button"
                  onClick={() => onEditCenter(selectedCenter)}
                  className="inline-flex items-center gap-1 java-btn px-2.5 py-1 text-xs font-semibold cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
                <span className="h-4 w-px bg-[#9AA7BA] dark:bg-[#35435A] mx-0.5" />
              </>
            )}
            {onOpenExcelMerge && (
              <button
                type="button"
                onClick={onOpenExcelMerge}
                className="inline-flex items-center gap-1 java-btn px-2.5 py-1 text-xs font-semibold cursor-pointer"
                title="Import or merge CDW Excel masterlist (.xlsx / .csv) with conflict preview"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#4D7C1F] dark:text-[#98CE5B]" />
                Import / Merge Excel
              </button>
            )}
            {onOpenUsbBackup && (
              <button
                type="button"
                onClick={onOpenUsbBackup}
                className="inline-flex items-center gap-1 java-btn px-2.5 py-1 text-xs font-semibold cursor-pointer"
                title="Open One-Click USB Flash Drive Backup & Recovery Snapshots"
              >
                <HardDrive className="w-3.5 h-3.5 text-[#1E4D8C] dark:text-[#6DA3F5]" />
                USB Backup
              </button>
            )}
            <button
              type="button"
              onClick={onNewCenter}
              className="inline-flex items-center gap-1 java-btn-success px-2.5 py-1 text-xs font-semibold cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              New Center
            </button>
          </div>
        </div>

        {/* Classic Search & Filter Toolbar */}
        {centers.length > 0 && (
          <div className="px-3 py-2 bg-[#EDF1F7] dark:bg-[#1B222F] border-b border-[#9AA7BA] dark:border-[#2B364A] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-[#111824] dark:text-[#ECF2FA]">
                Filter:
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#425066] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search facility, LGU, barangay, CDW..."
                  className="w-64 sm:w-72 border border-[#8E9BAE] dark:border-[#35435A] bg-white dark:bg-[#141A24] pl-8 pr-2.5 py-1 text-xs text-[#111824] dark:text-[#ECF2FA] focus:border-[#1E4D8C] focus:outline-none"
                />
              </div>

              <select
                value={provinceFilter}
                onChange={(e) => setProvinceFilter(e.target.value)}
                aria-label="Filter by Province"
                className="border border-[#8E9BAE] dark:border-[#35435A] bg-white dark:bg-[#141A24] px-2.5 py-1 text-xs font-medium text-[#111824] dark:text-[#ECF2FA] focus:border-[#1E4D8C] focus:outline-none"
              >
                <option value="ALL">All Provinces (Region XII)</option>
                <option value="Cotabato">Cotabato</option>
                <option value="Sarangani">Sarangani</option>
                <option value="South Cotabato">South Cotabato</option>
                <option value="Sultan Kudarat">Sultan Kudarat</option>
              </select>

              {(search || provinceFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setProvinceFilter('ALL');
                  }}
                  className="java-btn px-2 py-1 text-[11px] font-semibold cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            <span className="text-[11px] text-[#425066] dark:text-[#9AA8BE]">
              Tip: Click row to select · Double-click row to open roster
            </span>
          </div>
        )}

        {/* Data Grid / Empty State */}
        {centers.length === 0 ? (
          <div className="px-6 py-12 text-center bg-white dark:bg-[#171D28]">
            <Building2 className="w-8 h-8 text-[#1E4D8C] dark:text-[#6DA3F5] mx-auto mb-2.5" />
            <h3 className="text-sm font-bold text-[#111824] dark:text-[#ECF2FA]">
              No CDC or SNP Centers Encoded Yet
            </h3>
            <p className="mt-1.5 text-xs text-[#425066] dark:text-[#9AA8BE] max-w-md mx-auto leading-relaxed">
              Create your first DSWD Region XII facility masterlist for CY 2026, restore an encrypted backup in Settings, or load a sample Koronadal City center.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onNewCenter}
                className="inline-flex items-center gap-1.5 java-btn-primary px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Create First Center
              </button>
              {onOpenExcelMerge && (
                <button
                  type="button"
                  onClick={onOpenExcelMerge}
                  className="inline-flex items-center gap-1.5 java-btn px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#4D7C1F] dark:text-[#98CE5B]" />
                  Import CDW Excel (.xlsx)
                </button>
              )}
              <button
                type="button"
                onClick={onLoadSampleCenter}
                className="inline-flex items-center gap-1.5 java-btn px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-[#4D7C1F] dark:text-[#98CE5B]" />
                Load Sample Region XII Center
              </button>
            </div>
          </div>
        ) : filteredCenters.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#425066] dark:text-[#9AA8BE] bg-white dark:bg-[#171D28]">
            No centers match your current search or province filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1160px] text-xs">
              <thead>
                <tr>
                  <th className="w-10 text-center">#</th>
                  <th className="min-w-[210px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('facilityName')}
                      className="inline-flex items-center gap-1 font-bold hover:underline cursor-pointer"
                    >
                      Facility Name
                      <ArrowUpDown className="w-3 h-3 opacity-70" />
                    </button>
                  </th>
                  <th className="w-14 text-center">Type</th>
                  <th className="w-20 text-center">Cycle</th>
                  <th className="min-w-[165px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('lgu')}
                      className="inline-flex items-center gap-1 font-bold hover:underline cursor-pointer"
                    >
                      City / Municipality &amp; Province
                      <ArrowUpDown className="w-3 h-3 opacity-70" />
                    </button>
                  </th>
                  <th className="min-w-[110px]">Barangay</th>
                  <th className="min-w-[130px]">CDW / Focal</th>
                  <th className="w-12 text-right">Orig</th>
                  <th className="w-12 text-right">Add</th>
                  <th className="w-12 text-right">Repl</th>
                  <th className="w-12 text-right">Trsf</th>
                  <th className="w-12 text-right">Drop</th>
                  <th className="w-14 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('total')}
                      className="inline-flex items-center gap-0.5 font-bold hover:underline cursor-pointer ml-auto"
                    >
                      Total
                      <ArrowUpDown className="w-3 h-3 opacity-70" />
                    </button>
                  </th>
                  <th className="w-16 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('atRisk')}
                      className="inline-flex items-center gap-0.5 font-bold hover:underline cursor-pointer ml-auto"
                    >
                      At-Risk
                      <ArrowUpDown className="w-3 h-3 opacity-70" />
                    </button>
                  </th>
                  <th className="w-16 text-right">BNIS</th>
                  <th className="w-44 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCenters.map((center, index) => {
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
                  const isSelected = selectedCenterId === center.id;

                  return (
                    <tr
                      key={center.id}
                      onClick={() => setSelectedCenterId(center.id)}
                      onDoubleClick={() => onOpenCenter(center.id)}
                      className={`cursor-pointer ${isSelected ? 'java-row-selected' : ''}`}
                    >
                      <td className="text-center font-mono-num text-[#425066] dark:text-[#9AA8BE]">
                        {index + 1}
                      </td>
                      <td className="font-bold text-[#111824] dark:text-[#ECF2FA]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCenter(center.id);
                          }}
                          className="text-left hover:text-[#1E4D8C] dark:hover:text-[#6DA3F5] hover:underline cursor-pointer"
                        >
                          {center.facilityName}
                        </button>
                      </td>
                      <td className="text-center font-mono-num font-bold text-[#1E4D8C] dark:text-[#6DA3F5]">
                        {center.category}
                      </td>
                      <td className="text-center font-mono-num text-[#425066] dark:text-[#9AA8BE]">
                        {center.cycleYear}
                      </td>
                      <td>
                        {center.cityMunicipality}, {center.province}
                      </td>
                      <td>{center.locationBarangay}</td>
                      <td>{center.cdwName}</td>
                      <td className="text-right font-mono-num font-semibold">{cStats.original}</td>
                      <td className="text-right font-mono-num font-semibold text-[#4D7C1F] dark:text-[#98CE5B]">
                        {cStats.additional}
                      </td>
                      <td className="text-right font-mono-num font-semibold text-[#C84B2A] dark:text-[#FF9E82]">
                        {cStats.replacement}
                      </td>
                      <td className="text-right font-mono-num font-semibold text-[#0D7A7A] dark:text-[#8BE6E4]">
                        {cStats.transferee}
                      </td>
                      <td className="text-right font-mono-num font-semibold text-[#C62828] dark:text-[#F87171]">
                        {cStats.dropOut}
                      </td>
                      <td className="text-right font-mono-num font-bold text-[#1E4D8C] dark:text-[#6DA3F5]">
                        {cStats.total}
                      </td>
                      <td
                        className={`text-right font-mono-num font-bold ${
                          cStats.atRisk > 0
                            ? 'text-[#C84B2A] dark:text-[#FF9E82]'
                            : 'text-[#425066] dark:text-[#9AA8BE]'
                        }`}
                      >
                        {cStats.atRisk}
                      </td>
                      <td className="text-right font-mono-num text-[#425066] dark:text-[#9AA8BE]">
                        {cStats.encoded}/{cStats.total}
                      </td>
                      <td className="text-center whitespace-nowrap">
                        <div
                          className="inline-flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onOpenCenter(center.id)}
                            className="java-btn-primary px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => onRollForwardCenter(center)}
                            className="java-btn px-1.5 py-0.5 text-[11px] font-semibold cursor-pointer"
                            title="Roll forward center to next cycle year"
                          >
                            <CalendarSync className="w-3 h-3 text-[#1E4D8C] dark:text-[#6DA3F5]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditCenter(center)}
                            className="java-btn px-1.5 py-0.5 text-[11px] font-semibold cursor-pointer"
                            title="Edit center header"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCenter(center)}
                            className="java-btn px-1.5 py-0.5 text-[11px] font-semibold text-[#C62828] dark:text-[#F87171] cursor-pointer"
                            title="Delete center"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Classic Table Footer Bar */}
        <div className="px-3 py-1.5 bg-[#EDF1F7] dark:bg-[#1B222F] border-t border-[#9AA7BA] dark:border-[#2B364A] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#425066] dark:text-[#9AA8BE]">
          <span className="font-mono-num">
            Showing {filteredCenters.length} center(s) · {stats.totalChildren} total child record(s)
          </span>
          <span>
            {selectedCenter
              ? `Selected: ${selectedCenter.facilityName} (${selectedCenter.cityMunicipality})`
              : 'No row selected'}
          </span>
        </div>
      </section>
    </div>
  );
};
