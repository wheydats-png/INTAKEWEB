import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  History,
  Image as ImageIcon,
  Landmark,
  Lock,
  Moon,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Unlock,
  Upload,
  Users,
} from 'lucide-react';
import { storageAdapter } from '../storage/storageAdapter';
import {
  AppSettings,
  BackupPayload,
  Center,
  ChildRecord,
  LocalSnapshot,
  PaperSize,
  SystemUpdateCheckResult,
} from '../types/bnis';
import { hashLocalPin, verifyLocalPin } from '../utils/formatters';
import {
  parseAndSanitizeBackupFile,
  sanitizeUploadedLogoImage,
  validateSafeHttpsUpdateUrl,
} from '../utils/security';
import { APP_VERSION, DEFAULT_UPDATE_FEED_URL, applyPwaUpdateNow } from '../utils/updater';
import { BagongPilipinasLogo } from './BagongPilipinasLogo';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';

interface BackupSecurityViewProps {
  centers: Center[];
  childrenRecords: ChildRecord[];
  attendanceCount?: number;
  settings: AppSettings;
  snapshots: LocalSnapshot[];
  appVersion: string;
  updateState: SystemUpdateCheckResult | null;
  checkingUpdate: boolean;
  onCheckForUpdates: (customUrl?: string) => Promise<void>;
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
  attendanceCount = 0,
  settings,
  snapshots,
  appVersion,
  updateState,
  checkingUpdate,
  onCheckForUpdates,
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

  const [logoError, setLogoError] = useState<string | null>(null);

  const [feedUrlDraft, setFeedUrlDraft] = useState(settings.updateFeedUrl || DEFAULT_UPDATE_FEED_URL);
  const [feedUrlError, setFeedUrlError] = useState<string | null>(null);
  const [installingUpdate, setInstallingUpdate] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const lguLogoInputRef = useRef<HTMLInputElement | null>(null);
  const bpLogoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void storageAdapter.getStorageInfo().then(setStorageInfo);
  }, []);

  useEffect(() => {
    setFeedUrlDraft(settings.updateFeedUrl || DEFAULT_UPDATE_FEED_URL);
  }, [settings.updateFeedUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const result = parseAndSanitizeBackupFile(String(reader.result || ''), file.size);
      if ('error' in result) {
        setImportError(result.error);
        setPendingImport(null);
        return;
      }
      setPendingImport(result.payload);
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

  const handleSafeImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'sfp' | 'lgu' | 'bp'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);

    const sanitized = await sanitizeUploadedLogoImage(file, target === 'sfp' ? 900 : 520);
    if ('error' in sanitized) {
      setLogoError(sanitized.error);
      return;
    }

    if (target === 'sfp') {
      await onUpdateSettings({ customLogoDataUrl: sanitized.dataUrl });
      onNotify('Official Batang Nutri-Care logo banner updated safely.');
    } else if (target === 'lgu') {
      await onUpdateSettings({ lguLogoDataUrl: sanitized.dataUrl });
      onNotify('Official LGU logo uploaded and placed before Bagong Pilipinas on PDF headers.');
    } else {
      await onUpdateSettings({ bagongPilipinasLogoDataUrl: sanitized.dataUrl });
      onNotify('Custom Bagong Pilipinas emblem uploaded for PDF headers.');
    }
  };

  const handleSaveFeedAndCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedUrlError(null);
    const candidate = feedUrlDraft.trim() || DEFAULT_UPDATE_FEED_URL;
    const check = validateSafeHttpsUpdateUrl(candidate);
    if (!check.valid) {
      setFeedUrlError(check.error || 'Invalid HTTPS URL.');
      return;
    }
    const cleanUrl = check.normalized || DEFAULT_UPDATE_FEED_URL;
    setFeedUrlDraft(cleanUrl);
    await onUpdateSettings({ updateFeedUrl: cleanUrl });
    await onCheckForUpdates(cleanUrl);
  };

  const handleInstallDesktopUpdate = async () => {
    if (!updateState?.downloadUrl) return;
    if (window.bnisDesktop?.downloadAndInstallUpdate) {
      setInstallingUpdate(true);
      try {
        const res = await window.bnisDesktop.downloadAndInstallUpdate(updateState.downloadUrl);
        onNotify(res.message);
      } finally {
        setInstallingUpdate(false);
      }
      return;
    }
    // In web browser mode, trigger direct safe download of the latest Windows installer
    const a = document.createElement('a');
    a.href = updateState.downloadUrl;
    a.rel = 'noopener noreferrer';
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onNotify('Downloading latest Windows Setup (.exe)... Your data stays untouched during upgrade.');
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);

    if (settings.pinEnabled && settings.pinHash && settings.pinSalt) {
      if (!/^\d{4}$/.test(currentPin)) {
        setPinMsg('Enter your current 4-digit PIN first to authorize this change.');
        return;
      }
      const validCurrent = await verifyLocalPin(currentPin, settings.pinHash, settings.pinSalt);
      if (!validCurrent) {
        setPinMsg('Current 4-digit PIN is incorrect.');
        return;
      }
    }

    if (!/^\d{4}$/.test(pin1)) {
      setPinMsg('New PIN must be exactly 4 numeric digits (0–9).');
      return;
    }
    if (pin1 !== pin2) {
      setPinMsg('PIN confirmation does not match.');
      return;
    }
    const { hash, salt } = await hashLocalPin(pin1);
    await onUpdateSettings({ pinEnabled: true, pinHash: hash, pinSalt: salt });
    setCurrentPin('');
    setPin1('');
    setPin2('');
    setPinMsg(null);
    onNotify('4-digit local PIN saved to protect beneficiary records.');
  };

  const handleDisablePin = async () => {
    setPinMsg(null);
    if (settings.pinEnabled && settings.pinHash && settings.pinSalt) {
      if (!/^\d{4}$/.test(currentPin)) {
        setPinMsg('Enter your current 4-digit PIN in the box below before removing PIN protection.');
        return;
      }
      const validCurrent = await verifyLocalPin(currentPin, settings.pinHash, settings.pinSalt);
      if (!validCurrent) {
        setPinMsg('Current 4-digit PIN is incorrect.');
        return;
      }
    }
    await onUpdateSettings({ pinEnabled: false, pinHash: null, pinSalt: null });
    setCurrentPin('');
    setPinMsg(null);
    onNotify('Local PIN lock disabled.');
  };

  const isElectron = storageAdapter.isElectronDesktop();

  return (
    <div className="space-y-6 max-w-6xl">
      {/* 1. System Version & In-Place Software Updates (Zero Uninstall Needed) */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-[#DCE9FF] dark:bg-[#1A335C] text-[#2962B2] dark:text-[#8FB8FF] flex items-center justify-center shrink-0">
              <RefreshCw className={`w-5 h-5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
                  System Updates &amp; Version Management
                </h2>
                <span className="rounded-md bg-[#DCE9FF] dark:bg-[#1A335C] px-2.5 py-0.5 text-xs font-mono-num font-bold text-[#0A2454] dark:text-[#DCE9FF]">
                  v{appVersion || APP_VERSION}
                </span>
                <span className="text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC]">
                  {isElectron ? 'Windows Desktop (.exe)' : 'Installable Offline PWA'}
                </span>
              </div>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Check for new releases and upgrade in-place without uninstalling. Your encoded database in{' '}
                <span className="font-mono-num">{isElectron ? '%APPDATA%\\BNISIntake\\' : 'Local IndexedDB'}</span>{' '}
                is preserved automatically across every update.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={checkingUpdate}
            onClick={() => void onCheckForUpdates()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2962B2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#215195] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'Checking for Updates...' : 'Check for System Updates'}
          </button>
        </div>

        {/* Update Status Result Banner */}
        {updateState && (
          <div
            className={`rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
              updateState.status === 'update-available' || updateState.status === 'pwa-ready'
                ? 'border-[#6B9E2E]/50 bg-[#E1F3C6]/45 dark:bg-[#243812]/60'
                : updateState.status === 'error'
                ? 'border-[#D32F2F]/40 bg-[#FFE0DF]/60 dark:bg-[#441618]/70'
                : 'border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F]'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {updateState.status === 'update-available' || updateState.status === 'pwa-ready' ? (
                  <Sparkles className="w-4 h-4 text-[#6B9E2E] dark:text-[#A8D96B]" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
                )}
                <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA]">
                  {updateState.status === 'update-available'
                    ? `New Version Available: v${updateState.latestVersion}`
                    : updateState.status === 'pwa-ready'
                    ? 'New App Build Ready to Apply'
                    : updateState.status === 'up-to-date'
                    ? 'System is Up to Date'
                    : updateState.status === 'offline'
                    ? 'Offline Mode Active'
                    : updateState.status === 'unconfigured'
                    ? 'Release Feed URL Not Configured Yet'
                    : 'Update Check Notice'}
                </p>
                <span className="text-[11px] font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
                  · Checked {new Date(updateState.checkedAt).toLocaleTimeString()}
                </span>
              </div>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] leading-relaxed">
                {updateState.message}
              </p>
              {updateState.releaseNotes && (
                <p className="text-xs text-[#141923] dark:text-[#EDF2FA] mt-1 whitespace-pre-line">
                  {updateState.releaseNotes}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {updateState.status === 'pwa-ready' && (
                <button
                  type="button"
                  onClick={() => void applyPwaUpdateNow()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B9E2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5A8726] whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Apply Update Now
                </button>
              )}
              {updateState.status === 'update-available' && updateState.downloadUrl && (
                <button
                  type="button"
                  disabled={installingUpdate}
                  onClick={() => void handleInstallDesktopUpdate()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B9E2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5A8726] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {installingUpdate
                    ? 'Downloading Installer...'
                    : isElectron
                    ? 'Download & Upgrade In-Place'
                    : 'Download Latest Setup (.exe)'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Release Feed URL Configuration */}
        <form
          onSubmit={(e) => void handleSaveFeedAndCheck(e)}
          className="pt-4 border-t border-[#CBD5E4]/70 dark:border-[#2D394D] space-y-2.5"
        >
          <label className="block text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
            Official Release Feed URL (GitHub Releases API or DSWD XII HTTPS Update Manifest)
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={feedUrlDraft}
              onChange={(e) => {
                setFeedUrlDraft(e.target.value);
                setFeedUrlError(null);
              }}
              placeholder={DEFAULT_UPDATE_FEED_URL}
              className="flex-1 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3.5 py-2 text-xs font-mono-num text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
            />
            <button
              type="submit"
              disabled={checkingUpdate}
              className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#1F2735] px-4 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] whitespace-nowrap cursor-pointer"
            >
              Save URL &amp; Check Now
            </button>
          </div>
          {feedUrlError && (
            <p className="text-xs font-medium text-[#D32F2F] dark:text-[#FF9494]">{feedUrlError}</p>
          )}
          <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC]">
            Pre-configured to your official GitHub Releases feed (<span className="font-mono-num">wheydats-png/INTAKEWEB</span>). Whenever you publish a new Release with the updated Setup <span className="font-mono-num">.exe</span>, staff simply click <strong>Check for System Updates</strong> to upgrade in-place without uninstalling.
          </p>
        </form>
      </section>

      {/* 2. Official Government PDF Letterhead & LGU Logo Settings */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 space-y-5">
        <div>
          <h3 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
            Official Government PDF Letterhead &amp; LGU Logo
          </h3>
          <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1">
            Standard Philippine Government header layout: Batang Nutri-Care on the left, Republic of the Philippines / DSWD Field Office XII in the center, and your uploaded <strong>LGU Official Logo</strong> right before <strong>Bagong Pilipinas</strong> on the right.
          </p>
        </div>

        {/* Live Official Government Letterhead Preview */}
        <div className="rounded-xl border border-[#CBD5E4] bg-white p-5 text-[#141923] shadow-xs">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr_1fr] items-center gap-4">
            {/* Left: Batang Nutri-Care */}
            <div className="flex justify-center md:justify-start">
              <BatangNutriCareLogo customLogoDataUrl={settings.customLogoDataUrl} compact />
            </div>

            {/* Center: Republic of the Philippines / DSWD XII */}
            <div className="text-center leading-tight space-y-0.5">
              <p className="text-[11px] text-[#4B5669]">Republic of the Philippines</p>
              <p className="text-xs sm:text-sm font-extrabold tracking-tight text-[#0A2454]">
                DEPARTMENT OF SOCIAL WELFARE AND DEVELOPMENT
              </p>
              <p className="text-[11px] font-bold text-[#2962B2]">
                Field Office XII — SOCCSKSARGEN
              </p>
              <p className="text-[11px] font-semibold text-[#141923]">
                Supplementary Feeding Program (SFP) · CY 2026
              </p>
              <p className="text-[10px] italic text-[#4B5669]">
                Local Government Unit of {centers[0]?.cityMunicipality || 'Koronadal City'}, {centers[0]?.province || 'South Cotabato'}
              </p>
            </div>

            {/* Right: LGU Logo (BEFORE) + Bagong Pilipinas */}
            <div className="flex items-center justify-center md:justify-end gap-3.5">
              {settings.lguLogoDataUrl ? (
                <img
                  src={settings.lguLogoDataUrl}
                  alt="Uploaded LGU Official Seal"
                  className="h-14 w-14 object-contain"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => lguLogoInputRef.current?.click()}
                  className="h-14 w-14 rounded-full border border-dashed border-[#94A3B8] bg-[#F8FAFD] flex flex-col items-center justify-center text-[9px] font-semibold text-[#4B5669] hover:border-[#2962B2] hover:text-[#2962B2] cursor-pointer text-center px-1"
                  title="Upload your LGU Official Seal"
                >
                  <Upload className="w-3 h-3 mb-0.5" />
                  <span>LGU Logo</span>
                </button>
              )}
              <BagongPilipinasLogo
                customOverrideDataUrl={settings.bagongPilipinasLogoDataUrl}
                className="h-14 w-auto"
              />
            </div>
          </div>

          <div className="mt-3.5 border-t-2 border-[#0A2454] pt-0.5">
            <div className="border-t border-[#6B9E2E]" />
          </div>
        </div>

        {logoError && (
          <div className="rounded-lg bg-[#FFE0DF] dark:bg-[#441618] px-4 py-2.5 text-xs font-medium text-[#B71C1C] dark:text-[#FF9494]">
            {logoError}
          </div>
        )}

        {/* 3 Clean Logo Upload Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card A: LGU Official Logo (Before Bagong Pilipinas) */}
          <div className="rounded-xl border border-[#2962B2]/40 bg-[#F8FAFD] dark:bg-[#11161F] p-4 flex flex-col justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#2962B2]" />
                1. LGU Official Seal / Logo
              </p>
              <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Printed immediately <strong>before</strong> the Bagong Pilipinas logo on every PDF header and Student QR ID Card.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => lguLogoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {settings.lguLogoDataUrl ? 'Replace LGU Logo' : 'Upload LGU Logo'}
              </button>
              {settings.lguLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateSettings({ lguLogoDataUrl: null });
                    onNotify('LGU logo removed from PDF header.');
                  }}
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-2.5 py-1.5 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:bg-white dark:hover:bg-[#1F2735] cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
            <input
              ref={lguLogoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleSafeImageUpload(e, 'lgu')}
              className="hidden"
            />
          </div>

          {/* Card B: Left Batang Nutri-Care Banner */}
          <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] p-4 flex flex-col justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#6B9E2E]" />
                2. Batang Nutri-Care Logo (Left)
              </p>
              <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Uses the official cropped Batang Nutri-Care lockup by default. Upload PNG/JPG to override.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3 py-1.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Replace SFP Logo
              </button>
              {settings.customLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateSettings({ customLogoDataUrl: null });
                    onNotify('Restored built-in official Batang Nutri-Care logo.');
                  }}
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-2.5 py-1.5 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleSafeImageUpload(e, 'sfp')}
              className="hidden"
            />
          </div>

          {/* Card C: Right Bagong Pilipinas Emblem */}
          <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] p-4 flex flex-col justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#E05D3C]" />
                3. Bagong Pilipinas (Far Right)
              </p>
              <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Built-in print-ready Bagong Pilipinas emblem is included offline. Upload official PCO PNG if desired.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => bpLogoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3 py-1.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Custom PCO PNG
              </button>
              {settings.bagongPilipinasLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateSettings({ bagongPilipinasLogoDataUrl: null });
                    onNotify('Restored built-in Bagong Pilipinas emblem.');
                  }}
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-2.5 py-1.5 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <input
              ref={bpLogoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleSafeImageUpload(e, 'bp')}
              className="hidden"
            />
          </div>
        </div>

        {/* Display & Default Paper Preferences */}
        <div className="pt-4 border-t border-[#CBD5E4]/70 dark:border-[#2D394D] grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-[#CBD5E4]/70 dark:border-[#2D394D] px-4 py-3">
            <span className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
              Appearance Theme
            </span>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F2F5FA] dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D]">
              <button
                type="button"
                onClick={() => void onUpdateSettings({ theme: 'light' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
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
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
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

          <div className="flex items-center justify-between gap-4 rounded-lg border border-[#CBD5E4]/70 dark:border-[#2D394D] px-4 py-3">
            <span className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
              Default PDF Paper Size
            </span>
            <select
              value={settings.defaultPaperSize}
              onChange={(e) => void onUpdateSettings({ defaultPaperSize: e.target.value as PaperSize })}
              className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3 py-1.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]"
            >
              <option value="legal">Legal Landscape (8.5 × 14 in)</option>
              <option value="folio">Philippine Folio / Long Bond (8.5 × 13 in)</option>
              <option value="a4">A4 Landscape (297 × 210 mm)</option>
            </select>
          </div>
        </div>
      </section>

      {/* 3. Storage Engine & Persistence Guarantee */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#E1F3C6] dark:bg-[#243812] text-[#1F3806] dark:text-[#A8D96B] flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              100% Offline Local Storage · {storageInfo.mode}
            </h2>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1">
              Location: <span className="font-mono-num">{storageInfo.location}</span> · Schema v{settings.schemaVersion} (Update-Safe Migrations)
            </p>
            <p className="text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC] mt-1.5">
              Currently stored: <strong className="text-[#141923] dark:text-[#EDF2FA]">{centers.length} centers</strong> ·{' '}
              <strong className="text-[#141923] dark:text-[#EDF2FA]">{childrenRecords.length} children</strong> ·{' '}
              <strong className="text-[#141923] dark:text-[#EDF2FA]">{attendanceCount} feeding logs</strong>
              {settings.lastBackupAt && ` · Last JSON backup: ${new Date(settings.lastBackupAt).toLocaleString()}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLoadSampleCenter}
          className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Users className="w-4 h-4 text-[#6B9E2E]" />
          Load Sample Region XII Center
        </button>
      </section>

      {/* 4. Two-Column: JSON Backup & Snapshots + Hardened Local PIN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* JSON Backup & Restore */}
        <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 space-y-5">
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
                JSON Backup &amp; Flash Drive Transfer
              </h3>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Export all centers and child records into a single portable file, or merge/restore validated backups from another laptop.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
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
                  Validated Backup Ready to Restore
                </p>
                <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-0.5 font-mono-num">
                  Contains {pendingImport.centers.length} center(s), {pendingImport.children.length} child record(s)
                  {pendingImport.attendance && pendingImport.attendance.length > 0
                    ? `, and ${pendingImport.attendance.length} feeding log(s)`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => void handleConfirmImport('merge')}
                  className="rounded-lg bg-[#6B9E2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5A8726] cursor-pointer"
                >
                  Merge (Safe)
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
          <div className="pt-4 border-t border-[#CBD5E4]/70 dark:border-[#2D394D]">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-[#4B5669]" />
                Automatic Recovery Snapshots ({snapshots.length})
              </h4>
              <button
                type="button"
                onClick={() => void onCreateSnapshot('Manual checkpoint')}
                className="text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
              >
                + Create Snapshot
              </button>
            </div>
            {snapshots.length === 0 ? (
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                Safety snapshots are created automatically before backups or restores.
              </p>
            ) : (
              <div className="divide-y divide-[#CBD5E4]/60 dark:divide-[#2D394D] border border-[#CBD5E4] dark:border-[#2D394D] rounded-lg overflow-hidden">
                {snapshots.slice(0, 5).map((snap) => (
                  <div key={snap.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#141923] dark:text-[#EDF2FA] truncate">{snap.reason}</p>
                      <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] font-mono-num mt-0.5">
                        {new Date(snap.createdAt).toLocaleString()} · {snap.centerCount} centers, {snap.childCount} children
                      </p>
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

        {/* Optional 4-Digit Local PIN Security (Hardened) */}
        <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
                4-Digit Local PIN Lock (Shared Barangay PCs)
              </h3>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Protected with salted PBKDF2-SHA256 hashing (100,000 iterations), constant-time verification, and automatic 30-second cooldown after 5 failed attempts.
              </p>
            </div>
            <span
              className={`rounded-md px-2.5 py-1 text-xs font-semibold shrink-0 ${
                settings.pinEnabled
                  ? 'bg-[#E1F3C6] text-[#1F3806] dark:bg-[#243812] dark:text-[#A8D96B]'
                  : 'bg-[#F2F5FA] text-[#4B5669] dark:bg-[#11161F] dark:text-[#9AA7BC]'
              }`}
            >
              {settings.pinEnabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>

          {settings.pinEnabled && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onLockNow}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock Screen Now
              </button>
              <button
                type="button"
                onClick={() => void handleDisablePin()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D32F2F]/40 text-[#D32F2F] dark:text-[#FF9494] px-4 py-2 text-xs font-semibold hover:bg-[#FFE0DF]/50 dark:hover:bg-[#441618] cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Remove PIN
              </button>
            </div>
          )}

          <form onSubmit={(e) => void handleSavePin(e)} className="space-y-3.5 pt-4 border-t border-[#CBD5E4]/70 dark:border-[#2D394D]">
            <p className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
              {settings.pinEnabled ? 'Verify Current PIN to Change or Remove' : 'Set a 4-Digit Local PIN'}
            </p>
            {settings.pinEnabled && (
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Enter current 4-digit PIN"
                className="w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3.5 py-2.5 text-sm font-mono-num"
              />
            )}
            <div className="grid grid-cols-2 gap-3.5">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin1}
                onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="New 4 digits"
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3.5 py-2.5 text-sm font-mono-num"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin2}
                onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Confirm 4 digits"
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3.5 py-2.5 text-sm font-mono-num"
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
