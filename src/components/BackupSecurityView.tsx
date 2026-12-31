import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  History,
  Image as ImageIcon,
  KeyRound,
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
  AttendanceRecord,
  BackupPayload,
  Center,
  ChildRecord,
  LocalSnapshot,
  PaperSize,
  SystemUpdateCheckResult,
} from '../types/bnis';
import {
  EncryptedBackupFile,
  VaultStatusInfo,
  decryptBackupPayload,
  detectEncryptedBackupFile,
} from '../utils/cryptoVault';
import { hashLocalPin, verifyLocalPin } from '../utils/formatters';
import {
  parseAndSanitizeBackupFile,
  sanitizeUploadedLogoImage,
} from '../utils/security';
import { APP_VERSION, OFFICIAL_RELEASES_PAGE_URL, applyPwaUpdateNow } from '../utils/updater';
import { BagongPilipinasLogo } from './BagongPilipinasLogo';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';
import { PackageResourcesPanel } from './PackageResourcesPanel';
import { InlineFeedbackBanner } from './StatusFeedback';
import { UsbBackupPanel } from './UsbBackupPanel';

interface BackupSecurityViewProps {
  centers: Center[];
  childrenRecords: ChildRecord[];
  attendanceRecords?: AttendanceRecord[];
  attendanceCount?: number;
  settings: AppSettings;
  snapshots: LocalSnapshot[];
  vaultStatus: VaultStatusInfo | null;
  appVersion: string;
  updateState: SystemUpdateCheckResult | null;
  checkingUpdate: boolean;
  onCheckForUpdates: (customUrl?: string) => Promise<void>;
  onExportBackup: () => void;
  onExportEncryptedBackup: (passphrase: string) => Promise<void>;
  onImportBackup: (payload: BackupPayload, mode: 'merge' | 'replace') => Promise<void>;
  onCreateSnapshot: (reason: string) => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onEnablePassphraseVault: (passphrase: string) => Promise<{ ok: boolean; error?: string }>;
  onChangePassphraseVault: (
    currentPassphrase: string,
    newPassphrase: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDisablePassphraseVault: (currentPassphrase: string) => Promise<{ ok: boolean; error?: string }>;
  onLockVaultNow: () => void;
  onLockNow: () => void;
  onLoadSampleCenter: () => void;
  onRecordAuditBackup?: (summary: string) => void;
  onOpenPrivacyAgreement?: () => void;
  onNotify: (msg: string) => void;
}

export const BackupSecurityView: React.FC<BackupSecurityViewProps> = ({
  centers,
  childrenRecords,
  attendanceRecords = [],
  attendanceCount = 0,
  settings,
  snapshots,
  vaultStatus,
  appVersion,
  updateState,
  checkingUpdate,
  onCheckForUpdates,
  onExportBackup,
  onExportEncryptedBackup,
  onImportBackup,
  onCreateSnapshot,
  onUpdateSettings,
  onEnablePassphraseVault,
  onChangePassphraseVault,
  onDisablePassphraseVault,
  onLockVaultNow,
  onLockNow,
  onLoadSampleCenter,
  onRecordAuditBackup,
  onOpenPrivacyAgreement,
  onNotify,
}) => {
  const [storageInfo, setStorageInfo] = useState<{ mode: string; location: string }>({
    mode: 'IndexedDB (Offline PWA)',
    location: 'Encrypted Local IndexedDB (AES-256-GCM · v3)',
  });

  // Backup Export (Encrypted Vault) & Import state
  const [showEncExportForm, setShowEncExportForm] = useState(false);
  const [backupPass1, setBackupPass1] = useState('');
  const [backupPass2, setBackupPass2] = useState('');
  const [backupExportErr, setBackupExportErr] = useState<string | null>(null);
  const [exportingEncrypted, setExportingEncrypted] = useState(false);

  const [pendingEncryptedImport, setPendingEncryptedImport] = useState<{
    envelope: EncryptedBackupFile;
    fileSize: number;
  } | null>(null);
  const [importDecryptPass, setImportDecryptPass] = useState('');
  const [decryptingImport, setDecryptingImport] = useState(false);
  const [pendingImport, setPendingImport] = useState<BackupPayload | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Master Vault Passphrase state
  const [vaultCurrentPass, setVaultCurrentPass] = useState('');
  const [vaultNewPass1, setVaultNewPass1] = useState('');
  const [vaultNewPass2, setVaultNewPass2] = useState('');
  const [showVaultPass, setShowVaultPass] = useState(false);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMsg, setVaultMsg] = useState<string | null>(null);

  const [logoError, setLogoError] = useState<string | null>(null);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    receivedBytes: number;
    totalBytes: number;
    percent: number;
    phase: 'downloading' | 'verifying' | 'launching' | 'error';
  } | null>(null);
  const [installFeedback, setInstallFeedback] = useState<{
    variant: 'success' | 'error';
    message: string;
  } | null>(null);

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
    if (!window.bnisDesktop?.onUpdateDownloadProgress) return;
    return window.bnisDesktop.onUpdateDownloadProgress((progress) => {
      setDownloadProgress(progress);
    });
  }, []);

  const handleEncryptedExportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackupExportErr(null);
    if (backupPass1.length < 8) {
      setBackupExportErr('Backup passphrase must be at least 8 characters long.');
      return;
    }
    if (backupPass1 !== backupPass2) {
      setBackupExportErr('Passphrase confirmation does not match.');
      return;
    }
    setExportingEncrypted(true);
    try {
      await onExportEncryptedBackup(backupPass1);
      setBackupPass1('');
      setBackupPass2('');
      setShowEncExportForm(false);
    } finally {
      setExportingEncrypted(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setPendingImport(null);
    setPendingEncryptedImport(null);
    setImportDecryptPass('');

    const reader = new FileReader();
    reader.onload = () => {
      const rawText = String(reader.result || '');
      const detected = detectEncryptedBackupFile(rawText);
      if (detected.isEncrypted) {
        setPendingEncryptedImport({ envelope: detected.envelope, fileSize: file.size });
        return;
      }
      const result = parseAndSanitizeBackupFile(rawText, file.size);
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

  const handleDecryptPendingImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncryptedImport) return;
    setImportError(null);
    setDecryptingImport(true);
    try {
      const decrypted = await decryptBackupPayload(
        pendingEncryptedImport.envelope,
        importDecryptPass
      );
      if ('error' in decrypted) {
        setImportError(decrypted.error);
        return;
      }
      const sanitized = parseAndSanitizeBackupFile(decrypted.rawJson, decrypted.rawJson.length);
      if ('error' in sanitized) {
        setImportError(sanitized.error);
        return;
      }
      setPendingImport(sanitized.payload);
      setPendingEncryptedImport(null);
      setImportDecryptPass('');
    } finally {
      setDecryptingImport(false);
    }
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

  const handleVaultPassphraseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultMsg(null);
    if (vaultNewPass1.length < 8) {
      setVaultMsg('Master Vault Passphrase must be at least 8 characters long.');
      return;
    }
    if (vaultNewPass1 !== vaultNewPass2) {
      setVaultMsg('Passphrase confirmation does not match.');
      return;
    }
    setVaultBusy(true);
    try {
      const res = vaultStatus?.passphraseEnabled
        ? await onChangePassphraseVault(vaultCurrentPass, vaultNewPass1)
        : await onEnablePassphraseVault(vaultNewPass1);
      if (!res.ok) {
        setVaultMsg(res.error || 'Could not update Master Vault Passphrase.');
        return;
      }
      setVaultCurrentPass('');
      setVaultNewPass1('');
      setVaultNewPass2('');
      setVaultMsg(null);
    } finally {
      setVaultBusy(false);
    }
  };

  const handleDisableVaultPassphrase = async () => {
    setVaultMsg(null);
    if (!vaultCurrentPass) {
      setVaultMsg('Enter your current Master Vault Passphrase below to switch back to automatic device-key encryption.');
      return;
    }
    setVaultBusy(true);
    try {
      const res = await onDisablePassphraseVault(vaultCurrentPass);
      if (!res.ok) {
        setVaultMsg(res.error || 'Incorrect current Master Vault Passphrase.');
        return;
      }
      setVaultCurrentPass('');
      setVaultNewPass1('');
      setVaultNewPass2('');
      setVaultMsg(null);
    } finally {
      setVaultBusy(false);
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

  const handleInstallDesktopUpdate = async () => {
    const fallbackUrl =
      updateState?.downloadUrl ||
      (updateState?.latestVersion
        ? `https://github.com/wheydats-png/INTAKEWEB/releases/download/v${updateState.latestVersion}/BNIS-Intake-DSWD12-CY2026-Setup-${updateState.latestVersion}.exe`
        : OFFICIAL_RELEASES_PAGE_URL);
    setInstallFeedback(null);

    if (window.bnisDesktop?.downloadAndInstallUpdate) {
      setInstallingUpdate(true);
      setDownloadProgress({ receivedBytes: 0, totalBytes: 0, percent: 0, phase: 'downloading' });
      try {
        const res = await window.bnisDesktop.downloadAndInstallUpdate(fallbackUrl);
        setInstallFeedback({
          variant: res.ok ? 'success' : 'error',
          message: res.message,
        });
        onNotify(res.message);
      } catch {
        const msg = 'Update download failed unexpectedly. You can use "Open Release in Browser" below.';
        setInstallFeedback({ variant: 'error', message: msg });
        onNotify(msg);
      } finally {
        setInstallingUpdate(false);
      }
      return;
    }

    const a = document.createElement('a');
    a.href = fallbackUrl;
    a.rel = 'noopener noreferrer';
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    const msg = 'Downloading latest Windows Setup (.exe)... Your encrypted data stays untouched during upgrade.';
    setInstallFeedback({ variant: 'success', message: msg });
    onNotify(msg);
  };

  const handleOpenOfficialReleaseFallback = async () => {
    const releaseUrl = updateState?.latestVersion
      ? `https://github.com/wheydats-png/INTAKEWEB/releases/tag/v${updateState.latestVersion}`
      : OFFICIAL_RELEASES_PAGE_URL;
    if (window.bnisDesktop?.openOfficialReleasePage) {
      await window.bnisDesktop.openOfficialReleasePage(releaseUrl);
      onNotify('Opened official release page in your browser.');
      return;
    }
    const a = document.createElement('a');
    a.href = releaseUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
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
  const totalEncryptedRecords = centers.length + childrenRecords.length + attendanceCount + snapshots.length + 1;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* 1. Deep AES-256-GCM Data Encryption Vault */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] overflow-hidden">
        <div className="p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-[#E1F3C6] dark:bg-[#243812] text-[#1F3806] dark:text-[#A8D96B] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
                  Deep Data Encryption Vault
                </h2>
                <span className="rounded-md bg-[#E1F3C6] dark:bg-[#243812] px-2.5 py-0.5 text-xs font-mono-num font-bold text-[#1F3806] dark:text-[#A8D96B]">
                  AES-256-GCM Active
                </span>
                {vaultStatus?.passphraseEnabled && (
                  <span className="rounded-md bg-[#DCE9FF] dark:bg-[#1A335C] px-2.5 py-0.5 text-xs font-semibold text-[#0A2454] dark:text-[#DCE9FF]">
                    Zero-Knowledge Passphrase Locked
                  </span>
                )}
              </div>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] leading-relaxed max-w-3xl">
                Every center, child profile, PhilSys PSN, 4Ps household number, health condition, feeding log, and recovery snapshot is individually encrypted at rest with a unique random 96-bit IV, 128-bit GCM authentication tag, and blinded index tokens.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                <span>
                  Key Protection:{' '}
                  <strong className="text-[#141923] dark:text-[#EDF2FA]">
                    {vaultStatus?.keyProtection || 'Non-Extractable AES-256-GCM Key'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  <strong className="text-[#141923] dark:text-[#EDF2FA]">{totalEncryptedRecords}</strong> encrypted record(s)
                </span>
              </div>
            </div>
          </div>

          {vaultStatus?.passphraseEnabled && (
            <button
              type="button"
              onClick={onLockVaultNow}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#215195] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Vault Now
            </button>
          )}
        </div>

        {/* Optional Zero-Knowledge Master Passphrase Layer */}
        <form
          onSubmit={(e) => void handleVaultPassphraseSubmit(e)}
          className="px-6 py-5 border-t border-[#CBD5E4]/80 dark:border-[#2D394D] bg-[#F8FAFD]/70 dark:bg-[#11161F]/60 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#2962B2] dark:text-[#8FB8FF]" />
                {vaultStatus?.passphraseEnabled
                  ? 'Master Vault Passphrase Active (PBKDF2-SHA256 · 310,000 Rounds)'
                  : 'Optional: Add Zero-Knowledge Master Vault Passphrase'}
              </h3>
              <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-0.5 leading-relaxed">
                {vaultStatus?.passphraseEnabled
                  ? 'All records are encrypted under a passphrase-wrapped 256-bit key held only in RAM while unlocked. Changing your passphrase re-encrypts every record with a fresh key.'
                  : 'Your database is already encrypted automatically with a device-bound AES-256-GCM key. Add a Master Passphrase if multiple people share this Windows account and you want passphrase unlock on every boot.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowVaultPass((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#141923] dark:hover:text-white self-start sm:self-center cursor-pointer"
            >
              {showVaultPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showVaultPass ? 'Hide' : 'Show'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {vaultStatus?.passphraseEnabled && (
              <input
                type={showVaultPass ? 'text' : 'password'}
                value={vaultCurrentPass}
                onChange={(e) => {
                  setVaultCurrentPass(e.target.value);
                  setVaultMsg(null);
                }}
                placeholder="Current master passphrase"
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3.5 py-2 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
              />
            )}
            <input
              type={showVaultPass ? 'text' : 'password'}
              value={vaultNewPass1}
              onChange={(e) => {
                setVaultNewPass1(e.target.value);
                setVaultMsg(null);
              }}
              placeholder="New master passphrase (min 8 chars)"
              className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3.5 py-2 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
            />
            <input
              type={showVaultPass ? 'text' : 'password'}
              value={vaultNewPass2}
              onChange={(e) => {
                setVaultNewPass2(e.target.value);
                setVaultMsg(null);
              }}
              placeholder="Confirm master passphrase"
              className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3.5 py-2 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
            />
          </div>

          {vaultMsg && (
            <p className="text-xs font-medium text-[#D32F2F] dark:text-[#FF9494]">{vaultMsg}</p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={vaultBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] disabled:opacity-50 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              {vaultBusy
                ? 'Re-encrypting All Data...'
                : vaultStatus?.passphraseEnabled
                ? 'Rotate Passphrase & Re-encrypt'
                : 'Enable Master Passphrase & Re-encrypt All Data'}
            </button>
            {vaultStatus?.passphraseEnabled && (
              <button
                type="button"
                disabled={vaultBusy}
                onClick={() => void handleDisableVaultPassphrase()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3.5 py-2 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#141923] dark:hover:text-white disabled:opacity-50 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Switch to Automatic Device-Key Only
              </button>
            )}
          </div>
        </form>
      </section>

      {/* 2. System Version & In-Place Software Updates */}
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
                Check for new releases and upgrade in-place without uninstalling. Your encrypted database in{' '}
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
              <div className="flex items-center gap-2 flex-wrap">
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
                    ? 'Update Service Unavailable'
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

            <div className="flex flex-wrap items-center gap-2 shrink-0">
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
              {updateState.status === 'update-available' && (
                <>
                  <button
                    type="button"
                    disabled={installingUpdate}
                    onClick={() => void handleInstallDesktopUpdate()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B9E2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5A8726] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {installingUpdate
                      ? downloadProgress?.phase === 'verifying'
                        ? 'Verifying Installer...'
                        : downloadProgress?.phase === 'launching'
                        ? 'Launching Upgrade...'
                        : downloadProgress && downloadProgress.percent > 0
                        ? `Downloading (${downloadProgress.percent}%)...`
                        : 'Downloading Installer...'
                      : isElectron
                      ? 'Download & Upgrade In-Place'
                      : 'Download Latest Setup (.exe)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenOfficialReleaseFallback()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] whitespace-nowrap cursor-pointer"
                    title="Open the official installer download in your default browser if in-app download is blocked by a firewall"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Browser Fallback
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Live Installer Download Progress Bar (Desktop In-Place Upgrade) */}
        {installingUpdate && downloadProgress && (
          <div className="rounded-xl border border-[#2962B2]/35 bg-[#F2F7FF] dark:bg-[#152238] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#0A2454] dark:text-[#DCE9FF]">
              <span>
                {downloadProgress.phase === 'verifying'
                  ? 'Verifying Windows Setup (.exe) integrity...'
                  : downloadProgress.phase === 'launching'
                  ? 'Launching Windows Installer — BNIS Intake will close automatically...'
                  : `Downloading v${updateState?.latestVersion || 'latest'} Windows Installer...`}
              </span>
              <span className="font-mono-num">
                {downloadProgress.totalBytes > 0
                  ? `${(downloadProgress.receivedBytes / (1024 * 1024)).toFixed(1)} MB / ${(
                      downloadProgress.totalBytes /
                      (1024 * 1024)
                    ).toFixed(1)} MB (${downloadProgress.percent}%)`
                  : downloadProgress.receivedBytes > 0
                  ? `${(downloadProgress.receivedBytes / (1024 * 1024)).toFixed(1)} MB downloaded`
                  : 'Connecting...'}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#CBD5E4] dark:bg-[#263652] overflow-hidden">
              <div
                className="h-full bg-[#6B9E2E] transition-all duration-150"
                style={{
                  width: `${
                    downloadProgress.percent > 0
                      ? downloadProgress.percent
                      : downloadProgress.phase === 'downloading'
                      ? 12
                      : 100
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {installFeedback && (
          <InlineFeedbackBanner
            variant={installFeedback.variant}
            title={installFeedback.variant === 'success' ? 'Update Ready' : 'Update Download Notice'}
            message={installFeedback.message}
            onDismiss={() => setInstallFeedback(null)}
          />
        )}

        <div className="pt-3 border-t border-[#CBD5E4]/70 dark:border-[#2D394D] text-[11px] text-[#4B5669] dark:text-[#9AA7BC]">
          The official update channel is built in automatically. Click <strong>Check for System Updates</strong> whenever you have an internet connection to upgrade in-place safely.
        </div>
      </section>

      {/* 3. Official Government PDF Letterhead & Display Preferences (Clean Hairline Dividers, Zero Nested Cards) */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] overflow-hidden">
        <div className="p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-2">
              <Landmark className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
              Official Government PDF Letterhead &amp; Preferences
            </h3>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1">
              Standard Philippine Government header layout: Batang Nutri-Care on the left, Republic of the Philippines / DSWD Field Office XII in the center, and your uploaded <strong>LGU Official Logo</strong> right before <strong>Bagong Pilipinas</strong> on the right.
            </p>
          </div>

          {/* Live Official Government Letterhead Preview */}
          <div className="rounded-lg border border-[#CBD5E4] bg-white p-5 text-[#141923]">
            <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr_1fr] items-center gap-4">
              <div className="flex justify-center md:justify-start">
                <BatangNutriCareLogo customLogoDataUrl={settings.customLogoDataUrl} compact />
              </div>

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
        </div>

        {/* 3 Hairline-Divided Logo Controls (Zero Nested Card Clutter) */}
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#CBD5E4]/80 dark:divide-[#2D394D] border-t border-[#CBD5E4]/80 dark:border-[#2D394D]">
          <div className="p-5 flex flex-col justify-between gap-3.5">
            <div>
              <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#2962B2]" />
                1. LGU Official Seal / Logo
              </p>
              <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Printed immediately <strong>before</strong> Bagong Pilipinas on every PDF header and Student QR ID Card.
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
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-2.5 py-1.5 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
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

          <div className="p-5 flex flex-col justify-between gap-3.5">
            <div>
              <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#6B9E2E]" />
                2. Batang Nutri-Care Logo (Left)
              </p>
              <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Uses the official Batang Nutri-Care lockup by default. Upload PNG/JPG to override.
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

          <div className="p-5 flex flex-col justify-between gap-3.5">
            <div>
              <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#E05D3C]" />
                3. Bagong Pilipinas (Far Right)
              </p>
              <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Built-in print-ready Bagong Pilipinas emblem included offline. Upload official PCO PNG if desired.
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
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#CBD5E4]/80 dark:divide-[#2D394D] border-t border-[#CBD5E4]/80 dark:border-[#2D394D]">
          <div className="px-6 py-4 flex items-center justify-between gap-4">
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

          <div className="px-6 py-4 flex items-center justify-between gap-4">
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

      {/* 4. Storage Engine & Persistence Guarantee */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#DCE9FF] dark:bg-[#1A335C] text-[#2962B2] dark:text-[#8FB8FF] flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              100% Offline Encrypted Local Storage · {storageInfo.mode}
            </h2>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1">
              Location: <span className="font-mono-num">{storageInfo.location}</span> · Schema v{settings.schemaVersion} (Update-Safe Migrations)
            </p>
            <p className="text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC] mt-1.5">
              Currently encrypted: <strong className="text-[#141923] dark:text-[#EDF2FA]">{centers.length} centers</strong> ·{' '}
              <strong className="text-[#141923] dark:text-[#EDF2FA]">{childrenRecords.length} children</strong> ·{' '}
              <strong className="text-[#141923] dark:text-[#EDF2FA]">{attendanceCount} feeding logs</strong>
              {settings.lastBackupAt && ` · Last backup: ${new Date(settings.lastBackupAt).toLocaleString()}`}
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

      {/* 5. Two-Column: Encrypted Backups & Snapshots + Hardened Local PIN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Encrypted Backup & Flash Drive Transfer */}
        <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 space-y-5">
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
                Encrypted Backup &amp; Flash Drive Transfer
              </h3>
              <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
                Export all centers, child records, and feeding logs into a passphrase-encrypted AES-256-GCM vault file for USB transfer, or restore encrypted &amp; legacy JSON backups.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowEncExportForm((v) => !v);
                  setBackupExportErr(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                Export Encrypted Backup
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Import / Restore
              </button>
              <button
                type="button"
                onClick={onExportBackup}
                className="text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#2962B2] dark:hover:text-[#8FB8FF] hover:underline px-1 cursor-pointer"
                title="Legacy unencrypted JSON format"
              >
                Plain JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json,.bnis"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          {/* Inline Passphrase Form for Encrypted USB Export */}
          {showEncExportForm && (
            <form
              onSubmit={(e) => void handleEncryptedExportSubmit(e)}
              className="rounded-lg border border-[#2962B2]/40 bg-[#F8FAFD] dark:bg-[#11161F] p-4 space-y-3"
            >
              <div>
                <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA]">
                  Protect USB Backup File with Passphrase (AES-256-GCM)
                </p>
                <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                  Anyone opening this file without the passphrase will only see unreadable ciphertext.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  value={backupPass1}
                  onChange={(e) => {
                    setBackupPass1(e.target.value);
                    setBackupExportErr(null);
                  }}
                  placeholder="Backup passphrase (min 8 chars)"
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3 py-2 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                />
                <input
                  type="password"
                  value={backupPass2}
                  onChange={(e) => {
                    setBackupPass2(e.target.value);
                    setBackupExportErr(null);
                  }}
                  placeholder="Confirm passphrase"
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3 py-2 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                />
              </div>
              {backupExportErr && (
                <p className="text-xs font-medium text-[#D32F2F] dark:text-[#FF9494]">{backupExportErr}</p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={exportingEncrypted}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B9E2E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5A8726] disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {exportingEncrypted ? 'Encrypting Vault File...' : 'Download Encrypted Vault'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowEncExportForm(false);
                    setBackupPass1('');
                    setBackupPass2('');
                    setBackupExportErr(null);
                  }}
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {importError && (
            <div className="rounded-lg bg-[#FFE0DF] dark:bg-[#441618] px-4 py-2.5 text-xs font-medium text-[#B71C1C] dark:text-[#FF9494]">
              {importError}
            </div>
          )}

          {/* Encrypted Backup Passphrase Unlock Prompt */}
          {pendingEncryptedImport && (
            <form
              onSubmit={(e) => void handleDecryptPendingImport(e)}
              className="rounded-lg border border-[#2962B2]/50 bg-[#DCE9FF]/30 dark:bg-[#1A335C]/40 p-4 space-y-3"
            >
              <div>
                <p className="text-xs font-bold text-[#0A2454] dark:text-[#DCE9FF] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Encrypted BNIS Vault Backup Detected
                </p>
                <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                  Enter the passphrase used when this encrypted backup was exported.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  value={importDecryptPass}
                  onChange={(e) => {
                    setImportDecryptPass(e.target.value);
                    setImportError(null);
                  }}
                  placeholder="Enter backup passphrase"
                  autoFocus
                  className="flex-1 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3 py-2 text-xs text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={decryptingImport || !importDecryptPass}
                  className="rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {decryptingImport ? 'Decrypting...' : 'Decrypt Backup'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingEncryptedImport(null);
                    setImportDecryptPass('');
                    setImportError(null);
                  }}
                  className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-2 text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {pendingImport && (
            <div className="rounded-lg border border-[#2962B2]/50 bg-[#DCE9FF]/35 dark:bg-[#1A335C]/40 p-4 space-y-3">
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

          {/* Rolling Encrypted Local Snapshots */}
          <div className="pt-4 border-t border-[#CBD5E4]/70 dark:border-[#2D394D]">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-[#4B5669]" />
                Encrypted Recovery Snapshots ({snapshots.length})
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
                Safety snapshots are encrypted and created automatically before restores or merges.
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
                4-Digit Quick Screen PIN (Shared Barangay PCs)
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

      {/* One-Click USB Flash Drive Sync & Automatic Daily Snapshots */}
      <UsbBackupPanel
        centers={centers}
        childrenRecords={childrenRecords}
        attendanceRecords={attendanceRecords}
        settings={settings}
        snapshotCount={snapshots.length}
        onUpdateSettings={onUpdateSettings}
        onCreateSnapshot={onCreateSnapshot}
        onRecordAuditBackup={(summary) => onRecordAuditBackup?.(summary)}
        onNotify={onNotify}
      />

      {/* RA 10173 Data Privacy Agreement Compliance Strip */}
      <section className="java-panel overflow-hidden">
        <div className="px-4 py-2.5 java-panel-header flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1E4D8C] dark:text-[#6DA3F5]" />
            <h3 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
              Data Privacy &amp; Confidentiality Agreement (Republic Act No. 10173)
            </h3>
          </div>
          <span className="text-xs font-semibold text-[#3B7A23] dark:text-[#8CD172]">
            {settings.privacyAgreementAccepted ? 'Accepted & Logged' : 'Pending Acceptance'}
          </span>
        </div>
        <div className="p-4 bg-[#F7F9FC] dark:bg-[#181F2B] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#425066] dark:text-[#B0B8C5] space-y-1">
            <p className="text-[#1C1E21] dark:text-[#E4E6EB] font-semibold">
              {settings.privacyAgreementAccepted
                ? `Accepted by ${settings.privacyAcceptedBy || 'Workstation Operator'} on ${
                    settings.privacyAcceptedAt
                      ? new Date(settings.privacyAcceptedAt).toLocaleString()
                      : 'this workstation'
                  } (${settings.privacyAgreementVersion || 'RA-10173-v1.0'})`
                : 'Operator acceptance of the RA 10173 Data Privacy Agreement has not yet been recorded.'}
            </p>
            <p>
              Covers offline handling of minor beneficiary profiles, PhilSys PSNs, WHO nutritional status, and parent/guardian informed consent under the Philippine Data Privacy Act of 2012.
            </p>
          </div>
          {onOpenPrivacyAgreement && (
            <button
              type="button"
              onClick={onOpenPrivacyAgreement}
              className="inline-flex items-center gap-1.5 java-btn-primary px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              View / Save Privacy Agreement
            </button>
          )}
        </div>
      </section>

      {/* Installed Package, File Path Finder, Resources, Software Licenses & Windows Uninstaller */}
      <PackageResourcesPanel appVersion={appVersion} onNotify={onNotify} />
    </div>
  );
};
