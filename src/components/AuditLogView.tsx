import React, { useMemo, useState } from 'react';
import { Download, History, Search, ShieldCheck } from 'lucide-react';
import writeXlsxFile, { type FileContent, type Row, type Sheet } from 'write-excel-file/browser';
import { AuditLogAction, AuditLogEntry, Center } from '../types/bnis';
import { sanitizeSpreadsheetCell } from '../utils/security';

interface AuditLogViewProps {
  auditLogs: AuditLogEntry[];
  centers: Center[];
  onNotify: (msg: string) => void;
}

const ACTION_OPTIONS: { id: 'ALL' | AuditLogAction; label: string }[] = [
  { id: 'ALL', label: 'All Actions' },
  { id: 'CREATE', label: 'Created' },
  { id: 'UPDATE', label: 'Edited / Updated' },
  { id: 'DELETE', label: 'Deleted' },
  { id: 'MERGE', label: 'Excel Merge' },
  { id: 'BACKUP', label: 'Backup / USB Sync' },
  { id: 'RESTORE', label: 'Restore / Rollback' },
  { id: 'SESSION', label: 'Sign-In / Logout' },
];

function formatAuditTimestamp(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function actionBadgeStyle(action: AuditLogAction): string {
  switch (action) {
    case 'CREATE':
      return 'bg-[#D8F3E4] text-[#126639] dark:bg-[#123624] dark:text-[#7BE0A8]';
    case 'UPDATE':
      return 'bg-[#DCEAFF] text-[#1B4D9E] dark:bg-[#162E54] dark:text-[#94BFFF]';
    case 'DELETE':
      return 'bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494]';
    case 'MERGE':
      return 'bg-[#FFF0D1] text-[#9C5900] dark:bg-[#3D2B0D] dark:text-[#FFCA6B]';
    case 'BACKUP':
      return 'bg-[#E1F2CC] text-[#1D3507] dark:bg-[#223511] dark:text-[#A8D96B]';
    case 'RESTORE':
      return 'bg-[#FCE0D6] text-[#4E1607] dark:bg-[#4A2014] dark:text-[#FF9E82]';
    default:
      return 'bg-[#E6ECF4] text-[#425066] dark:bg-[#222B3B] dark:text-[#B0B8C5]';
  }
}

export const AuditLogView: React.FC<AuditLogViewProps> = ({ auditLogs, centers, onNotify }) => {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'ALL' | AuditLogAction>('ALL');
  const [centerFilter, setCenterFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (actionFilter !== 'ALL' && entry.action !== actionFilter) return false;
      if (centerFilter !== 'ALL' && entry.centerId !== centerFilter) return false;
      if (!q) return true;
      return (
        entry.recordLabel.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.operatorName.toLowerCase().includes(q) ||
        (entry.centerName || '').toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, actionFilter, centerFilter, search]);

  const handleExportExcel = async () => {
    if (filtered.length === 0) {
      onNotify('No audit log rows match the current filter to export.');
      return;
    }
    setExporting(true);
    try {
      const headerRow: Row = [
        { value: 'Timestamp', fontWeight: 'bold', backgroundColor: '#1E4D8C', textColor: '#FFFFFF' },
        { value: 'Operator', fontWeight: 'bold', backgroundColor: '#1E4D8C', textColor: '#FFFFFF' },
        { value: 'Action', fontWeight: 'bold', backgroundColor: '#1E4D8C', textColor: '#FFFFFF' },
        { value: 'Entity', fontWeight: 'bold', backgroundColor: '#1E4D8C', textColor: '#FFFFFF' },
        { value: 'Center', fontWeight: 'bold', backgroundColor: '#1E4D8C', textColor: '#FFFFFF' },
        { value: 'Record', fontWeight: 'bold', backgroundColor: '#1E4D8C', textColor: '#FFFFFF' },
        { value: 'Summary / Details', fontWeight: 'bold', backgroundColor: '#1E4D8C', textColor: '#FFFFFF' },
      ];
      const bodyRows: Row[] = filtered.map((entry) => [
        { value: String(sanitizeSpreadsheetCell(formatAuditTimestamp(entry.timestamp))) },
        { value: String(sanitizeSpreadsheetCell(entry.operatorName || 'Workstation Operator')) },
        { value: String(sanitizeSpreadsheetCell(entry.action)) },
        { value: String(sanitizeSpreadsheetCell(entry.entityType)) },
        { value: String(sanitizeSpreadsheetCell(entry.centerName || 'System')) },
        { value: String(sanitizeSpreadsheetCell(entry.recordLabel)) },
        { value: String(sanitizeSpreadsheetCell(entry.summary)) },
      ]);

      const sheet: Sheet<FileContent> = {
        sheet: 'Audit_Log',
        orientation: 'landscape',
        columns: [
          { width: 24 },
          { width: 22 },
          { width: 12 },
          { width: 14 },
          { width: 24 },
          { width: 28 },
          { width: 52 },
        ],
        data: [headerRow, ...bodyRows],
      };

      const stamp = new Date().toISOString().slice(0, 10);
      await writeXlsxFile([sheet], { fontFamily: 'Calibri', fontSize: 10 }).toFile(
        `BNIS_Intake_Offline_Audit_Log_${stamp}.xlsx`
      );
      onNotify(`Exported ${filtered.length} encrypted audit log entries to Excel (.xlsx).`);
    } catch {
      onNotify('Could not export audit log to Excel.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Classic Java Swing Panel Header & Filter Toolbar */}
      <div className="java-panel overflow-hidden">
        <div className="px-4 py-2.5 java-panel-header flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#1E4D8C] dark:text-[#6DA3F5]" />
            <h2 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
              Offline Activity &amp; Change Audit Log
            </h2>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#425066] dark:text-[#B0B8C5]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#4D7C1F] dark:text-[#98CE5B]" />
            <span>Stored Encrypted (AES-256-GCM) · Rolling 2,000-entry history</span>
          </div>
        </div>

        <div className="p-3 bg-[#EDF1F7] dark:bg-[#151B26] border-b border-[#BCC6D6] dark:border-[#2B364A] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#556070] dark:text-[#9AA8BE] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search child name, center, operator, or details..."
                className="w-full border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] pl-8 pr-2.5 py-1.5 text-xs text-[#1C1E21] dark:text-[#E4E6EB]"
              />
            </div>

            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value as 'ALL' | AuditLogAction)}
              className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs font-medium text-[#1C1E21] dark:text-[#E4E6EB]"
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={centerFilter}
              onChange={(e) => setCenterFilter(e.target.value)}
              className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] px-2.5 py-1.5 text-xs font-medium text-[#1C1E21] dark:text-[#E4E6EB]"
            >
              <option value="ALL">All Centers &amp; System</option>
              {centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.facilityName}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={exporting || filtered.length === 0}
            onClick={() => void handleExportExcel()}
            className="inline-flex items-center gap-1.5 java-btn-primary px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : `Export Filtered Log (${filtered.length})`}
          </button>
        </div>

        {/* Full-Grid Audit JTable */}
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className="w-44">Date &amp; Time</th>
                <th className="w-36">Operator</th>
                <th className="w-24 text-center">Action</th>
                <th className="w-24">Module</th>
                <th className="w-48">Center / Facility</th>
                <th className="w-52">Record</th>
                <th>Change Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-xs text-[#556070] dark:text-[#B0B8C5]">
                    {auditLogs.length === 0
                      ? 'No activity recorded yet. Every create, edit, delete, Excel merge, backup, and sign-in action will appear here automatically.'
                      : 'No audit log entries match your current search or filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => {
                  const selected = selectedId === entry.id;
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setSelectedId(entry.id)}
                      className={`cursor-pointer ${selected ? 'java-row-selected' : ''}`}
                    >
                      <td className="font-mono-num text-xs whitespace-nowrap text-[#425066] dark:text-[#B0B8C5]">
                        {formatAuditTimestamp(entry.timestamp)}
                      </td>
                      <td className="text-xs font-medium text-[#1C1E21] dark:text-[#E4E6EB] whitespace-nowrap">
                        {entry.operatorName || 'Workstation Operator'}
                      </td>
                      <td className="text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-semibold ${actionBadgeStyle(
                            entry.action
                          )}`}
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td className="text-xs font-medium text-[#425066] dark:text-[#B0B8C5] whitespace-nowrap">
                        {entry.entityType}
                      </td>
                      <td className="text-xs text-[#1C1E21] dark:text-[#E4E6EB]">
                        {entry.centerName || 'System'}
                      </td>
                      <td className="text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                        {entry.recordLabel}
                      </td>
                      <td className="text-xs text-[#425066] dark:text-[#B0B8C5]">
                        {entry.summary}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Classic Footer Status Bar */}
        <div className="px-4 py-2 bg-[#EDF1F7] dark:bg-[#151B26] border-t border-[#BCC6D6] dark:border-[#2B364A] flex flex-wrap items-center justify-between gap-2 text-xs text-[#425066] dark:text-[#B0B8C5] font-mono-num">
          <span>
            Showing <strong>{filtered.length}</strong> of <strong>{auditLogs.length}</strong> encrypted audit entries
          </span>
          <span className="font-sans">Tamper-evident local record for DSWD XII LGU / COA verification</span>
        </div>
      </div>
    </div>
  );
};
