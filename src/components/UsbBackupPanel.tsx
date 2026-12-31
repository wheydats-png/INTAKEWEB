import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  History,
  Lock,
  RefreshCw,
  ShieldAlert,
  Usb,
} from 'lucide-react';
import { AppSettings, AttendanceRecord, BackupPayload, Center, ChildRecord } from '../types/bnis';
import { encryptBackupPayload } from '../utils/cryptoVault';

interface UsbBackupPanelProps {
  centers: Center[];
  childrenRecords: ChildRecord[];
  attendanceRecords: AttendanceRecord[];
  settings: AppSettings;
  snapshotCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onCreateSnapshot: (reason: string) => Promise<void>;
  onRecordAuditBackup: (summary: string) => void;
  onNotify: (msg: string) => void;
}

export const UsbBackupPanel: React.FC<UsbBackupPanelProps> = ({
  centers,
  childrenRecords,
  attendanceRecords,
  settings,
  snapshotCount,
  onUpdateSettings,
  onCreateSnapshot,
  onRecordAuditBackup,
  onNotify,
}) => {
  const isElectronDesktop = Boolean(window.bnisDesktop?.isElectron);
  const [driveStatus, setDriveStatus] = useState<{
    checked: boolean;
    writable: boolean;
    message: string;
  }>({ checked: false, writable: false, message: '' });

  const [showPassPrompt, setShowPassPrompt] = useState(false);
  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [savingSnap, setSavingSnap] = useState(false);

  const checkDrive = async (dirPath: string | null | undefined) => {
    if (!isElectronDesktop || !window.bnisDesktop?.checkUsbBackupDirectory) return;
    if (!dirPath) {
      setDriveStatus({
        checked: true,
        writable: false,
        message: 'No USB flash drive or external folder selected yet.',
      });
      return;
    }
    const res = await window.bnisDesktop.checkUsbBackupDirectory(dirPath);
    setDriveStatus({
      checked: true,
      writable: res.writable,
      message: res.message || (res.writable ? 'USB drive connected and writable.' : 'USB drive disconnected.'),
    });
  };

  useEffect(() => {
    void checkDrive(settings.usbBackupDirPath);
  }, [settings.usbBackupDirPath]);

  const handleChooseUsbFolder = async () => {
    if (!window.bnisDesktop?.chooseUsbBackupDirectory) {
      onNotify('Native USB folder binding is available in the installed Windows Desktop (.exe) app.');
      return;
    }
    const res = await window.bnisDesktop.chooseUsbBackupDirectory();
    if (res.ok && res.dirPath) {
      await onUpdateSettings({ usbBackupDirPath: res.dirPath });
      await checkDrive(res.dirPath);
      onNotify(`USB / Offline Backup Folder set to ${res.dirPath}`);
    }
  };

  const handleSyncToUsb = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError(null);
    if (pass1.length < 8) {
      setSyncError('Encryption passphrase must be at least 8 characters long.');
      return;
    }
    if (pass1 !== pass2) {
      setSyncError('Passphrase confirmation does not match.');
      return;
    }

    setSyncing(true);
    try {
      const nowIso = new Date().toISOString();
      const payload: BackupPayload = {
        app: 'BNIS Intake DSWD XII',
        schemaVersion: settings.schemaVersion || 4,
        exportedAt: nowIso,
        centers,
        children: childrenRecords,
        attendance: attendanceRecords,
        settings: {
          customLogoDataUrl: settings.customLogoDataUrl,
          lguLogoDataUrl: settings.lguLogoDataUrl,
          bagongPilipinasLogoDataUrl: settings.bagongPilipinasLogoDataUrl,
        },
      };

      const encryptedEnvelope = await encryptBackupPayload(payload, pass1);
      const encryptedJson = JSON.stringify(encryptedEnvelope, null, 2);
      const stamp = nowIso.slice(0, 19).replace(/[:T]/g, '-');
      const filename = `BNIS_Intake_USB_Sync_${stamp}.bnis.json`;

      if (
        isElectronDesktop &&
        settings.usbBackupDirPath &&
        window.bnisDesktop?.writeUsbEncryptedBackup
      ) {
        const writeRes = await window.bnisDesktop.writeUsbEncryptedBackup(
          settings.usbBackupDirPath,
          filename,
          encryptedJson
        );
        if (!writeRes.ok) {
          setSyncError(writeRes.message);
          await checkDrive(settings.usbBackupDirPath);
          return;
        }
        await onUpdateSettings({
          lastUsbBackupAt: nowIso,
          lastBackupAt: nowIso,
          backupReminderDismissedAt: null,
        });
        onRecordAuditBackup(
          `One-click USB encrypted backup synced (${centers.length} centers, ${childrenRecords.length} children) -> ${writeRes.filePath || filename}`
        );
        onNotify(writeRes.message);
      } else {
        // Browser / Offline PWA fallback download
        const blob = new Blob([encryptedJson], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        await onUpdateSettings({
          lastUsbBackupAt: nowIso,
          lastBackupAt: nowIso,
          backupReminderDismissedAt: null,
        });
        onRecordAuditBackup(
          `Encrypted USB backup downloaded (${centers.length} centers, ${childrenRecords.length} children) -> ${filename}`
        );
        onNotify(`Encrypted USB backup saved (${filename}). Copy it directly to your flash drive.`);
      }

      setPass1('');
      setPass2('');
      setShowPassPrompt(false);
    } catch {
      setSyncError('Failed to encrypt and write backup. Please try again.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section className="java-panel overflow-hidden">
      <div className="px-4 py-2.5 java-panel-header flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Usb className="w-4 h-4 text-[#1E4D8C] dark:text-[#6DA3F5]" />
          <h3 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
            One-Click USB Flash Drive Sync &amp; Daily Auto-Snapshots
          </h3>
        </div>
        <span className="text-xs font-medium text-[#425066] dark:text-[#B0B8C5]">
          Atomic AES-256-GCM Encrypted Offline Backup
        </span>
      </div>

      <div className="p-4 sm:p-5 space-y-4 bg-[#F7F9FC] dark:bg-[#181F2B]">
        <div className="overflow-x-auto border border-[#9AA7BA] dark:border-[#35435A]">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th className="w-56">Field Safety Control</th>
                <th>Configuration &amp; Live Status</th>
                <th className="w-64 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold">USB / External Backup Folder</td>
                <td className="text-xs space-y-1">
                  <div className="font-mono-num text-[#1C1E21] dark:text-[#E4E6EB] break-all">
                    {settings.usbBackupDirPath ||
                      (isElectronDesktop
                        ? 'Not configured — choose a USB flash drive or backup folder'
                        : 'Web / PWA Mode — downloads encrypted .bnis.json directly')}
                  </div>
                  {isElectronDesktop && driveStatus.checked && (
                    <div
                      className={`inline-flex items-center gap-1 font-semibold ${
                        driveStatus.writable
                          ? 'text-[#126639] dark:text-[#7BE0A8]'
                          : 'text-[#9C5900] dark:text-[#FFCA6B]'
                      }`}
                    >
                      {driveStatus.writable ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                      <span>{driveStatus.message}</span>
                    </div>
                  )}
                  {settings.lastUsbBackupAt && (
                    <div className="text-[#556070] dark:text-[#B0B8C5] font-mono-num">
                      Last USB Sync: {new Date(settings.lastUsbBackupAt).toLocaleString()}
                    </div>
                  )}
                </td>
                <td className="text-right whitespace-nowrap">
                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                    {isElectronDesktop && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleChooseUsbFolder()}
                          className="inline-flex items-center gap-1 java-btn px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          Choose Folder
                        </button>
                        {settings.usbBackupDirPath && (
                          <button
                            type="button"
                            onClick={() => void checkDrive(settings.usbBackupDirPath)}
                            className="inline-flex items-center gap-1 java-btn px-2 py-1.5 text-xs font-semibold cursor-pointer"
                            title="Recheck USB drive connectivity"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSyncError(null);
                        setShowPassPrompt((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 java-btn-success px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <HardDrive className="w-3.5 h-3.5" />
                      Sync to USB Now
                    </button>
                  </div>
                </td>
              </tr>

              <tr>
                <td className="font-semibold">Automatic Daily Snapshots</td>
                <td className="text-xs text-[#425066] dark:text-[#B0B8C5] space-y-0.5">
                  <div>
                    Automatically creates one encrypted local recovery point per day whenever records are added or edited (keeps latest 8 rolling snapshots).
                  </div>
                  <div className="font-mono-num">
                    Saved snapshots: <strong>{snapshotCount}</strong> · Last auto-snapshot:{' '}
                    <strong>{settings.lastAutoSnapshotDate || 'Pending next edit'}</strong>
                  </div>
                </td>
                <td className="text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.autoDailySnapshotEnabled !== false}
                        onChange={(e) =>
                          void onUpdateSettings({ autoDailySnapshotEnabled: e.target.checked })
                        }
                        className="w-3.5 h-3.5 accent-[#1E4D8C]"
                      />
                      <span>Enabled</span>
                    </label>
                    <button
                      type="button"
                      disabled={savingSnap}
                      onClick={async () => {
                        setSavingSnap(true);
                        try {
                          await onCreateSnapshot('Manual field checkpoint');
                        } finally {
                          setSavingSnap(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 java-btn px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <History className="w-3.5 h-3.5" />
                      {savingSnap ? 'Saving...' : 'Save Snapshot'}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Inline Encrypted USB Sync Passphrase Prompt */}
        {showPassPrompt && (
          <form
            onSubmit={(e) => void handleSyncToUsb(e)}
            className="border border-[#1E4D8C] dark:border-[#3A6CB5] bg-white dark:bg-[#141A24] p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-[#1E4D8C] dark:text-[#6DA3F5]">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Encrypt &amp; Write Backup to USB ({centers.length} centers, {childrenRecords.length} children)</span>
            </div>
            <p className="text-xs text-[#556070] dark:text-[#B0B8C5]">
              Set a passphrase (minimum 8 characters) to protect this USB backup with AES-256-GCM encryption. Never leaves plaintext PII on removable drives.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="password"
                value={pass1}
                onChange={(e) => {
                  setPass1(e.target.value);
                  setSyncError(null);
                }}
                placeholder="Backup passphrase (min 8 chars)"
                className="border border-[#9AA7BA] dark:border-[#35435A] bg-[#F7F9FC] dark:bg-[#11161F] px-3 py-1.5 text-xs"
              />
              <input
                type="password"
                value={pass2}
                onChange={(e) => {
                  setPass2(e.target.value);
                  setSyncError(null);
                }}
                placeholder="Confirm backup passphrase"
                className="border border-[#9AA7BA] dark:border-[#35435A] bg-[#F7F9FC] dark:bg-[#11161F] px-3 py-1.5 text-xs"
              />
            </div>
            {syncError && (
              <p className="text-xs font-semibold text-[#B71C1C] dark:text-[#FF9494]">{syncError}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPassPrompt(false);
                  setPass1('');
                  setPass2('');
                  setSyncError(null);
                }}
                className="java-btn px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={syncing}
                className="inline-flex items-center gap-1.5 java-btn-success px-4 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Usb className="w-3.5 h-3.5" />
                {syncing ? 'Encrypting & Writing...' : 'Encrypt & Sync Now'}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
};
