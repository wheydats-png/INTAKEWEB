import React, { useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  HardDrive,
  History,
  Image as ImageIcon,
  Lock,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
  Unlock,
  Upload,
  Users,
} from 'lucide-react';
import { storageAdapter } from '../storage/storageAdapter';
import { AppSettings, BackupPayload, Center, ChildRecord, LocalSnapshot, PaperSize } from '../types/bnis';
import { hashLocalPin } from '../utils/formatters';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';

interface BackupSecurityViewProps {
  centers: Center[];
  childrenRecords: ChildRecord[];
  settings: AppSettings;
  snapshots: LocalSnapshot[];
  onExportBackup: () => void;
  onImportBackup: (payload: BackupPayload, mode: 'merge' | 'replace') => Promise<void>;
  onCreateSnapshot: (reason: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onLockNow: () => void;
  onLoadSampleCenter: () => void;
  onNotify: (msg: string) => void;
}

export const BackupSecurityView: React.FC<BackupSecurityViewProps> = ({
  centers,
  childrenRecords,
  settings,
  snapshots,
  onExportBackup,
  onImportBackup,
  onCreateSnapshot,
  onUpdateSettings,
  onLockNow,
  onLoadSampleCenter,
  onNotify,
}) => {
  const [storageInfo, setStorageInfo] = useState<{ mode: string; location: string }>({
    mode: 'IndexedDB (Offline PWA)',
    location: 'Local IndexedDB',
  });

  const [pendingImport, setPendingImport] = useState<BackupPayload | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void storageAdapter.getStorageInfo().then(setStorageInfo);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as BackupPayload;
        if (!Array.isArray(parsed.centers) || !Array.isArray(parsed.children)) {
          setImportError('Invalid BNIS backup file: missing centers or children arrays.');
          return;
        }
        setPendingImport(parsed);
      } catch {
        setImportError('Could not read JSON file. Please choose a valid BNIS Intake backup.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    setImporting(true);
    try {
      await onImportBackup(pendingImport, mode);
      setPendingImport(null);
    } finally {
      setImporting(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result);
      await onUpdateSettings({ customLogoDataUrl: dataUrl });
      onNotify('Official Batang Nutri-Care logo banner updated locally.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin1)) {
      setPinMsg('PIN must be exactly 4 numeric digits (0–9).');
      return;
    }
    if (pin1 !== pin2) {
      setPinMsg('PIN confirmation does not match.');
      return;
    }
    const { hash, salt } = await hashLocalPin(pin1);
    await onUpdateSettings({ pinEnabled: true, pinHash: hash, pinSalt: salt });
    setPin1('');
    setPin2('');
    setPinMsg(null);
    onNotify('4-digit local PIN enabled to protect beneficiary records.');
  };

  const handleDisablePin = async () => {
    await onUpdateSettings({ pinEnabled: false, pinHash: null, pinSalt: null });
    onNotify('Local PIN lock disabled.');
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Storage Engine & Persistence Guarantee */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-[#DCE9FF] dark:bg-[#1A335C] text-[#2962B2] dark:text-[#8FB8FF] flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              100% Offline Local Storage · {storageInfo.mode}
            </h2>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
              Location: <span className="font-mono-num">{storageInfo.location}</span> · Schema v{settings.schemaVersion} (Update-Safe Migrations)
            </p>
            <p className="text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC] mt-1">
              Currently stored: <strong className="text-[#141923] dark:text-[#EDF2FA]">{centers.length} centers</strong> ·{' '}
              <strong className="text-[#141923] dark:text-[#EDF2FA]">{childrenRecords.length} children</strong>
              {settings.lastBackupAt && ` · Last JSON backup: ${new Date(settings.lastBackupAt).toLocaleString()}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLoadSampleCenter}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3.5 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Users className="w-3.5 h-3.5 text-[#6B9E2E]" />
          Load Sample Region XII Center
        </button>
      </section>

      {/* JSON Backup & Restore */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-5 space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
              JSON Backup & Flash Drive Transfer
            </h3>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
              Export all centers and child records into a single portable file, or merge/restore backups from another laptop.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Full JSON Backup
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import / Restore JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>

        {importError && (
          <div className="rounded-lg bg-[#FFE0DF] dark:bg-[#441618] px-4 py-2.5 text-xs font-medium text-[#B71C1C] dark:text-[#FF9494]">
            {importError}
          </div>
        )}

        {pendingImport && (
          <div className="rounded-xl border border-[#2962B2]/50 bg-[#DCE9FF]/35 dark:bg-[#1A335C]/40 p-4 space-y-3">
            <div>
              <p className="text-sm font-bold text-[#0A2454] dark:text-[#DCE9FF]">
                Backup File Ready to Restore
              </p>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5 font-mono-num">
                Contains {pendingImport.centers.length} center(s) and {pendingImport.children.length} child record(s) · Exported{' '}
                {pendingImport.exportedAt ? new Date(pendingImport.exportedAt).toLocaleString() : 'Unknown date'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleConfirmImport('merge')}
                className="rounded-lg bg-[#6B9E2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5A8726] cursor-pointer"
              >
                Merge with Existing Data (Safe)
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleConfirmImport('replace')}
                className="rounded-lg bg-[#E05D3C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C64E30] cursor-pointer"
              >
                Replace All Local Data
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Rolling Local Snapshots */}
        <div className="pt-3 border-t border-[#CBD5E4]/70 dark:border-[#2D394D]">
          <div className="flex items-center justify-between mb-2.5">
            <h4 className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-[#4B5669]" />
              Automatic Local Recovery Snapshots ({snapshots.length})
            </h4>
            <button
              type="button"
              onClick={() => void onCreateSnapshot('Manual checkpoint')}
              className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
            >
              + Create Snapshot Now
            </button>
          </div>
          {snapshots.length === 0 ? (
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">
              Safety snapshots are created automatically before backups or restores.
            </p>
          ) : (
            <div className="divide-y divide-[#CBD5E4]/60 dark:divide-[#2D394D] border border-[#CBD5E4] dark:border-[#2D394D] rounded-lg overflow-hidden">
              {snapshots.slice(0, 5).map((snap) => (
                <div key={snap.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-[#141923] dark:text-[#EDF2FA]">{snap.reason}</span>
                    <span className="text-[#4B5669] dark:text-[#9AA7BC] ml-2 font-mono-num">
                      {new Date(snap.createdAt).toLocaleString()} · {snap.centerCount} centers, {snap.childCount} children
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onImportBackup(snap.payload, 'replace')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Two-Column: Official Logo Banner + Local 4-Digit PIN & Display Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Official Batang Nutri-Care Horizontal Logo Upload */}
        <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#6B9E2E]" />
              Official Batang Nutri-Care Logo Banner
            </h3>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
              Displayed cleanly on the Dashboard and centered on every printed DSWD Intake Sheet PDF letterhead.
            </p>
          </div>

          <div className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] p-4 flex items-center justify-center">
            <BatangNutriCareLogo customLogoDataUrl={settings.customLogoDataUrl} compact />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Official Logo (PNG/JPG)
            </button>
            {settings.customLogoDataUrl && (
              <button
                type="button"
                onClick={() => {
                  void onUpdateSettings({ customLogoDataUrl: null });
                  onNotify('Restored built-in Batang Nutri-Care vector logo.');
                }}
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
              >
                Reset to Built-In Logo
              </button>
            )}
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoUpload}
              className="hidden"
            />
          </div>

          {/* Theme & Default Paper Size */}
          <div className="pt-4 border-t border-[#CBD5E4]/70 dark:border-[#2D394D] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
                Appearance Theme
              </span>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F2F5FA] dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D]">
                <button
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: 'light' })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    settings.theme === 'light'
                      ? 'bg-[#2962B2] text-white'
                      : 'text-[#4B5669] dark:text-[#9AA7BC]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => void onUpdateSettings({ theme: 'dark' })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    settings.theme === 'dark'
                      ? 'bg-[#2962B2] text-white'
                      : 'text-[#4B5669] dark:text-[#9AA7BC]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Dark
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
                Default PDF Paper Size
              </span>
              <select
                value={settings.defaultPaperSize}
                onChange={(e) => void onUpdateSettings({ defaultPaperSize: e.target.value as PaperSize })}
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-2.5 py-1.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]"
              >
                <option value="legal">Legal Landscape (8.5 × 14 in)</option>
                <option value="folio">Philippine Folio / Long Bond (8.5 × 13 in)</option>
                <option value="a4">A4 Landscape (297 × 210 mm)</option>
              </select>
            </div>
          </div>
        </section>

        {/* Optional 4-Digit Local PIN Security */}
        <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
                4-Digit Local PIN Lock (Shared Barangay PCs)
              </h3>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                Stored salted & PBKDF2-hashed locally to protect child PhilSys and 4Ps records offline.
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                settings.pinEnabled ? 'text-[#6B9E2E] dark:text-[#A8D96B]' : 'text-[#4B5669] dark:text-[#9AA7BC]'
              }`}
            >
              {settings.pinEnabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>

          {settings.pinEnabled && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onLockNow}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock Screen Now
              </button>
              <button
                type="button"
                onClick={() => void handleDisablePin()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D32F2F]/40 text-[#D32F2F] dark:text-[#FF9494] px-3.5 py-2 text-xs font-semibold hover:bg-[#FFE0DF]/50 dark:hover:bg-[#441618] cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Remove PIN
              </button>
            </div>
          )}

          <form onSubmit={(e) => void handleSavePin(e)} className="space-y-3 pt-2 border-t border-[#CBD5E4]/70 dark:border-[#2D394D]">
            <p className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
              {settings.pinEnabled ? 'Change 4-Digit PIN' : 'Set a 4-Digit Local PIN'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin1}
                onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Enter 4 digits"
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3 py-2 text-sm font-mono-num"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin2}
                onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Confirm 4 digits"
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3 py-2 text-sm font-mono-num"
              />
            </div>
            {pinMsg && <p className="text-xs font-medium text-[#D32F2F] dark:text-[#FF9494]">{pinMsg}</p>}
            <button
              type="submit"
              className="rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
            >
              {settings.pinEnabled ? 'Update Local PIN' : 'Enable 4-Digit PIN'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
