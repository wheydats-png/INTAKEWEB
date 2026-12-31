/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  QrCode,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sun,
  User,
  X,
} from 'lucide-react';
import { AuditLogView } from './components/AuditLogView';
import { BackupSecurityView } from './components/BackupSecurityView';
import { BatchWeighingView } from './components/BatchWeighingView';
import { BnisTrackerView } from './components/BnisTrackerView';
import { CenterFormModal } from './components/CenterFormModal';
import { CenterRosterView } from './components/CenterRosterView';
import { ChildIntakeModal } from './components/ChildIntakeModal';
import { CompletenessAuditModal } from './components/CompletenessAuditModal';
import { DashboardView } from './components/DashboardView';
import {
  CURRENT_PRIVACY_AGREEMENT_VERSION,
  DataPrivacyAgreementModal,
} from './components/DataPrivacyAgreementModal';
import { DocumentStudioView } from './components/DocumentStudioView';
import { ExcelMergeModal } from './components/ExcelMergeModal';
import { FastBatchEncodingView } from './components/FastBatchEncodingView';
import { FeedingAttendanceView } from './components/FeedingAttendanceView';
import { HelpGuideModal } from './components/HelpGuideModal';
import { LguReportsView } from './components/LguReportsView';
import { NetworkSignalIndicator } from './components/NetworkSignalIndicator';
import { NutritionRecoveryView } from './components/NutritionRecoveryView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PinLockScreen } from './components/PinLockScreen';
import { QrScannerModal } from './components/QrScannerModal';
import { ReEnrollChildrenModal } from './components/ReEnrollChildrenModal';
import {
  FeedbackVariant,
  ToastNotification,
  detectFeedbackVariant,
} from './components/StatusFeedback';
import { RollForwardModal } from './components/RollForwardModal';
import { VaultUnlockScreen } from './components/VaultUnlockScreen';
import { WorkstationLoginScreen } from './components/WorkstationLoginScreen';
import { buildSampleRegion12Center } from './data/sampleCenter';
import { DEFAULT_SETTINGS, storageAdapter } from './storage/storageAdapter';
import {
  AppSettings,
  AttendanceRecord,
  AuditLogAction,
  AuditLogEntity,
  AuditLogEntry,
  BackupPayload,
  BeneficiaryType,
  Center,
  ChildRecord,
  HelpLanguage,
  LocalSnapshot,
  SystemUpdateCheckResult,
} from './types/bnis';
import { VaultStatusInfo, encryptBackupPayload } from './utils/cryptoVault';
import {
  beneficiaryTypeLabel,
  formatChildIntakeName,
  generateId,
  todayIsoDate,
} from './utils/formatters';
import { PdfDocumentType, generateOfficialPdf } from './utils/pdfStudio';
import { APP_VERSION, checkForSystemUpdates } from './utils/updater';

type WorkspaceView =
  | 'DASHBOARD'
  | 'ROSTER'
  | 'BATCH_WEIGHING'
  | 'FAST_BATCH'
  | 'FEEDING_ATTENDANCE'
  | 'NUTRITION_RECOVERY'
  | 'BNIS_TRACKER'
  | 'LGU_REPORTS'
  | 'DOCUMENT_STUDIO'
  | 'AUDIT_LOG'
  | 'BACKUP';

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface UndoToastState {
  message: string;
  onUndo: () => Promise<void> | void;
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [centers, setCenters] = useState<Center[]>([]);
  const [childrenRecords, setChildrenRecords] = useState<ChildRecord[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [snapshots, setSnapshots] = useState<LocalSnapshot[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [vaultStatus, setVaultStatus] = useState<VaultStatusInfo | null>(null);
  const [vaultLocked, setVaultLocked] = useState(false);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [sessionLoggedOut, setSessionLoggedOut] = useState(false);
  const [operatorName, setOperatorName] = useState<string>(() => {
    try {
      return localStorage.getItem('bnis_active_operator') || '';
    } catch {
      return '';
    }
  });

  const [appVersion, setAppVersion] = useState<string>(APP_VERSION);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateState, setUpdateState] = useState<SystemUpdateCheckResult | null>(null);
  const startupUpdateCheckedRef = useRef(false);

  const [view, setView] = useState<WorkspaceView>('DASHBOARD');
  const [activeCenterId, setActiveCenterId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals
  const [centerModalState, setCenterModalState] = useState<{ open: boolean; editing: Center | null }>({
    open: false,
    editing: null,
  });
  const [childModalState, setChildModalState] = useState<{
    open: boolean;
    editing: ChildRecord | null;
    siblingTemplate: ChildRecord | null;
    defaultType: BeneficiaryType;
    initialStep: 1 | 2 | 3 | 4;
  }>({
    open: false,
    editing: null,
    siblingTemplate: null,
    defaultType: 'ORIGINAL',
    initialStep: 1,
  });
  const [rollForwardCenter, setRollForwardCenter] = useState<Center | null>(null);
  const [reEnrollOpen, setReEnrollOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [excelMergeOpen, setExcelMergeOpen] = useState(false);
  const [privacyReviewOpen, setPrivacyReviewOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [toast, setToast] = useState<{ message: string; variant: FeedbackVariant } | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);

  const notify = useCallback((msg: string, variant?: FeedbackVariant) => {
    setUndoToast(null);
    setToast({ message: msg, variant: variant ?? detectFeedbackVariant(msg) });
  }, []);

  const notifyWithUndo = useCallback((message: string, onUndo: () => Promise<void> | void) => {
    setToast(null);
    setUndoToast({ message, onUndo });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const ms = toast.variant === 'error' ? 5500 : toast.variant === 'warning' ? 4500 : 3800;
    const t = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!undoToast) return;
    const t = setTimeout(() => setUndoToast(null), 8000);
    return () => clearTimeout(t);
  }, [undoToast]);

  // Initial Encrypted Offline Vault Boot & Desktop Version Read
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const status = await storageAdapter.initVault();
      if (!mounted) return;
      setVaultStatus(status);
      if (status.locked) {
        setVaultLocked(true);
        setLoading(false);
        return;
      }
      const data = await storageAdapter.loadAll();
      if (!mounted) return;
      setCenters(data.centers);
      setChildrenRecords(data.children);
      setAttendanceRecords(data.attendance || []);
      setSettings(data.settings);
      setSnapshots(data.snapshots);
      setAuditLogs(data.auditLogs || []);
      if (!data.settings.pinEnabled) {
        setPinUnlocked(true);
      }
      setLoading(false);
    })();
    if (window.bnisDesktop?.getAppVersion) {
      void window.bnisDesktop.getAppVersion().then((v) => {
        if (mounted && v) setAppVersion(v);
      });
    }
    return () => {
      mounted = false;
    };
  }, []);

  // Reliable Silent Auto-Check for Official Updates on Startup + When Reconnecting Online
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    if (loading || vaultLocked) return;

    const runSilentCheck = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void checkForSystemUpdates().then((result) => {
        setUpdateState(result);
        const nextSettings: AppSettings = { ...settingsRef.current, lastUpdateCheckAt: result.checkedAt };
        settingsRef.current = nextSettings;
        setSettings(nextSettings);
        void storageAdapter.saveSettings(nextSettings);
      });
    };

    let timer: ReturnType<typeof setTimeout> | null = null;
    if (!startupUpdateCheckedRef.current) {
      timer = setTimeout(() => {
        startupUpdateCheckedRef.current = true;
        runSilentCheck();
      }, 1500);
    }

    const handleOnline = () => {
      runSilentCheck();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('online', handleOnline);
    };
  }, [loading, vaultLocked]);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  const activeCenter = useMemo(
    () => centers.find((c) => c.id === activeCenterId) || null,
    [centers, activeCenterId]
  );

  const activeCenterChildren = useMemo(
    () => (activeCenter ? childrenRecords.filter((c) => c.centerId === activeCenter.id) : []),
    [activeCenter, childrenRecords]
  );

  const activeCenterAttendance = useMemo(
    () => (activeCenter ? attendanceRecords.filter((a) => a.centerId === activeCenter.id) : []),
    [activeCenter, attendanceRecords]
  );

  const isCenterSubView =
    view === 'ROSTER' ||
    view === 'BATCH_WEIGHING' ||
    view === 'FAST_BATCH' ||
    view === 'FEEDING_ATTENDANCE' ||
    view === 'NUTRITION_RECOVERY' ||
    view === 'BNIS_TRACKER';

  // Automatic 7-Day Backup Reminder Strip
  const showBackupReminder = useMemo(() => {
    if (centers.length === 0 && childrenRecords.length === 0) return false;
    const SEVEN_DAYS_MS = 7 * 24 * 3600 * 1000;
    const now = Date.now();
    const lastBackup = settings.lastBackupAt ? Date.parse(settings.lastBackupAt) : 0;
    const needsBackup = !lastBackup || Number.isNaN(lastBackup) || now - lastBackup >= SEVEN_DAYS_MS;
    if (!needsBackup) return false;
    const dismissedAt = settings.backupReminderDismissedAt
      ? Date.parse(settings.backupReminderDismissedAt)
      : 0;
    if (dismissedAt && !Number.isNaN(dismissedAt) && now - dismissedAt < SEVEN_DAYS_MS) {
      return false;
    }
    return true;
  }, [centers.length, childrenRecords.length, settings.lastBackupAt, settings.backupReminderDismissedAt]);

  // Desktop Keyboard Shortcuts (Ctrl+N New Child/Center) — disabled while any auth/privacy gate is active
  const isGateActive =
    loading ||
    vaultLocked ||
    sessionLoggedOut ||
    Boolean(settings.pinEnabled && !pinUnlocked && settings.pinHash && settings.pinSalt) ||
    !settings.privacyAgreementAccepted ||
    settings.privacyAgreementVersion !== CURRENT_PRIVACY_AGREEMENT_VERSION;

  useEffect(() => {
    if (isGateActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        if (activeCenter && isCenterSubView) {
          setChildModalState({
            open: true,
            editing: null,
            siblingTemplate: null,
            defaultType: 'ORIGINAL',
            initialStep: 1,
          });
        } else {
          setCenterModalState({ open: true, editing: null });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCenter, isCenterSubView, isGateActive]);

  const autoSnapshotRunningRef = useRef(false);

  const recordAuditLog = useCallback(
    async (params: {
      action: AuditLogAction;
      entityType: AuditLogEntity;
      entityId: string;
      entityLabel: string;
      centerId?: string | null;
      centerName?: string;
      operatorNameOverride?: string;
      summary: string;
    }) => {
      try {
        const resolvedCenterId = params.centerId || undefined;
        const resolvedCenterName =
          params.centerName ||
          (resolvedCenterId ? centers.find((c) => c.id === resolvedCenterId)?.facilityName : undefined);
        const entry: AuditLogEntry = {
          id: generateId(),
          timestamp: new Date().toISOString(),
          operatorName: (params.operatorNameOverride || operatorName).trim() || 'Workstation Operator',
          action: params.action,
          entityType: params.entityType,
          entityId: params.entityId,
          centerId: resolvedCenterId,
          centerName: resolvedCenterName,
          recordLabel: params.entityLabel,
          summary: params.summary,
        };
        await storageAdapter.appendAuditLog(entry);
        setAuditLogs((prev) => [entry, ...prev].slice(0, 2000));
      } catch {
        // Non-blocking audit persistence failure
      }
    },
    [operatorName, centers]
  );

  const maybeRunDailyAutoSnapshot = useCallback(
    async (
      nextCenters: Center[],
      nextChildren: ChildRecord[],
      nextAttendance: AttendanceRecord[]
    ) => {
      const latestSettings = settingsRef.current;
      if (latestSettings.autoDailySnapshotEnabled === false) return;
      const today = todayIsoDate();
      if (latestSettings.lastAutoSnapshotDate === today) return;
      if (autoSnapshotRunningRef.current) return;
      if (nextCenters.length === 0 && nextChildren.length === 0) return;

      autoSnapshotRunningRef.current = true;
      try {
        await storageAdapter.createSnapshot(
          `Daily auto-snapshot (${today})`,
          nextCenters,
          nextChildren,
          nextAttendance
        );
        const nextSettings: AppSettings = {
          ...settingsRef.current,
          lastAutoSnapshotDate: today,
        };
        settingsRef.current = nextSettings;
        setSettings(nextSettings);
        await storageAdapter.saveSettings(nextSettings);
        const reloaded = await storageAdapter.loadAll();
        setSnapshots(reloaded.snapshots);
      } catch {
        // Non-fatal background snapshot
      } finally {
        autoSnapshotRunningRef.current = false;
      }
    },
    []
  );

  // Persistence Handlers
  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const next: AppSettings = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    await storageAdapter.saveSettings(next);
  };

  const handleCheckForUpdates = async () => {
    setCheckingUpdate(true);
    try {
      const result = await checkForSystemUpdates('');
      setUpdateState(result);
      await handleUpdateSettings({ lastUpdateCheckAt: result.checkedAt });
      if (result.status === 'update-available') {
        notify(`Update available: v${result.latestVersion}! Open Settings to upgrade in-place.`, 'info');
      } else if (result.status === 'pwa-ready') {
        notify('A new build is ready. Open Settings to apply without losing data.', 'info');
      } else if (result.status === 'up-to-date') {
        notify(`BNIS Intake v${result.currentVersion} is up to date.`, 'success');
      } else if (result.status === 'offline') {
        notify('Offline: connect briefly to check for system updates.', 'warning');
      } else if (result.status === 'error') {
        notify(result.message, 'error');
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleSaveCenter = async (center: Center) => {
    try {
      const isEdit = centers.some((c) => c.id === center.id);
      await storageAdapter.saveCenter(center);
      const nextCenters = isEdit
        ? centers.map((c) => (c.id === center.id ? center : c))
        : [center, ...centers];
      setCenters(nextCenters);
      setActiveCenterId(center.id);
      void recordAuditLog({
        action: isEdit ? 'UPDATE' : 'CREATE',
        entityType: 'CENTER',
        entityId: center.id,
        entityLabel: center.facilityName,
        centerId: center.id,
        summary: isEdit
          ? `Updated facility details (${center.cityMunicipality}, ${center.province} · ${center.cycleYear})`
          : `Created new ${center.category} facility in Brgy. ${center.locationBarangay}, ${center.cityMunicipality}`,
      });
      void maybeRunDailyAutoSnapshot(nextCenters, childrenRecords, attendanceRecords);
      notify(`Saved facility: ${center.facilityName}`, 'success');
    } catch {
      notify(`Failed to save facility "${center.facilityName}". Please try again.`, 'error');
      throw new Error('Failed to save facility record.');
    }
  };

  const handleDeleteCenter = (center: Center) => {
    const childCount = childrenRecords.filter((c) => c.centerId === center.id).length;
    setConfirmDialog({
      title: `Delete ${center.facilityName}?`,
      message: `This permanently removes this center, all ${childCount} encoded beneficiary record(s), and its feeding logs. You can export a JSON backup first if needed.`,
      confirmLabel: 'Delete Center',
      danger: true,
      onConfirm: async () => {
        try {
          const childIds = childrenRecords.filter((c) => c.centerId === center.id).map((c) => c.id);
          const attendanceIds = attendanceRecords
            .filter((a) => a.centerId === center.id)
            .map((a) => a.id);
          await storageAdapter.deleteCenter(center.id, childIds, attendanceIds);
          setCenters((prev) => prev.filter((c) => c.id !== center.id));
          setChildrenRecords((prev) => prev.filter((c) => c.centerId !== center.id));
          setAttendanceRecords((prev) => prev.filter((a) => a.centerId !== center.id));
          if (activeCenterId === center.id) {
            setActiveCenterId(null);
            setView('DASHBOARD');
          }
          setConfirmDialog(null);
          void recordAuditLog({
            action: 'DELETE',
            entityType: 'CENTER',
            entityId: center.id,
            entityLabel: center.facilityName,
            centerId: center.id,
            summary: `Deleted facility along with ${childIds.length} child record(s) and ${attendanceIds.length} feeding log(s)`,
          });
          notify(`Deleted center: ${center.facilityName}`, 'warning');
        } catch {
          setConfirmDialog(null);
          notify(`Failed to delete center "${center.facilityName}". Please try again.`, 'error');
        }
      },
    });
  };

  const handleSaveChild = async (child: ChildRecord) => {
    try {
      const isEdit = childrenRecords.some((c) => c.id === child.id);
      await storageAdapter.saveChild(child);
      const nextChildren = isEdit
        ? childrenRecords.map((c) => (c.id === child.id ? child : c))
        : [...childrenRecords, child];
      setChildrenRecords(nextChildren);
      void recordAuditLog({
        action: isEdit ? 'UPDATE' : 'CREATE',
        entityType: 'CHILD',
        entityId: child.id,
        entityLabel: `${formatChildIntakeName(child)} (${child.childCode})`,
        centerId: child.centerId,
        summary: isEdit
          ? `Updated beneficiary profile / NS measurements (${beneficiaryTypeLabel(child.beneficiaryType)})`
          : `Encoded new ${beneficiaryTypeLabel(child.beneficiaryType)} beneficiary`,
      });
      void maybeRunDailyAutoSnapshot(centers, nextChildren, attendanceRecords);
      notify(
        `Saved ${formatChildIntakeName(child)} (${beneficiaryTypeLabel(child.beneficiaryType)})`,
        'success'
      );
    } catch {
      notify(`Failed to save child record for ${formatChildIntakeName(child)}.`, 'error');
      throw new Error('Failed to save child record.');
    }
  };

  const handleSaveChildrenBulk = async (records: ChildRecord[]) => {
    try {
      await storageAdapter.saveChildrenBulk(records);
      const map = new Map(records.map((u) => [u.id, u]));
      const existingIds = new Set(childrenRecords.map((c) => c.id));
      const added = records.filter((u) => !existingIds.has(u.id));
      const updatedCount = records.length - added.length;
      const nextChildren = [...childrenRecords.map((c) => map.get(c.id) || c), ...added];
      setChildrenRecords(nextChildren);
      const targetCenterId = records[0]?.centerId || activeCenterId || null;
      void recordAuditLog({
        action: added.length > 0 && updatedCount === 0 ? 'CREATE' : 'UPDATE',
        entityType: 'CHILD',
        entityId: targetCenterId || 'bulk-batch',
        entityLabel: `Batch Operation (${records.length} children)`,
        centerId: targetCenterId,
        summary: `Saved ${records.length} child record(s) in batch (${added.length} new, ${updatedCount} updated)`,
      });
      void maybeRunDailyAutoSnapshot(centers, nextChildren, attendanceRecords);
      notify(`Saved ${records.length} child record(s).`, 'success');
    } catch {
      notify('Failed to save batch child records. Please check local storage and try again.', 'error');
      throw new Error('Failed to save child records.');
    }
  };

  const handleCommitExcelMerge = async (params: {
    targetCenter: Center;
    recordsToSave: ChildRecord[];
    newCount: number;
    updatedCount: number;
    skippedCount: number;
    fileName: string;
  }) => {
    // 1. Always create an automatic Pre-Merge Local Recovery Snapshot before writing
    await storageAdapter.createSnapshot(
      `Pre-merge snapshot: ${params.fileName}`,
      centers,
      childrenRecords,
      attendanceRecords
    );

    // 2. Persist approved new & merged records
    if (params.recordsToSave.length > 0) {
      await storageAdapter.saveChildrenBulk(params.recordsToSave);
    }

    const map = new Map(params.recordsToSave.map((u) => [u.id, u]));
    const existingIds = new Set(childrenRecords.map((c) => c.id));
    const added = params.recordsToSave.filter((u) => !existingIds.has(u.id));
    const nextChildren = [...childrenRecords.map((c) => map.get(c.id) || c), ...added];
    setChildrenRecords(nextChildren);

    const reloaded = await storageAdapter.loadAll();
    setSnapshots(reloaded.snapshots);

    const mergedCenters = centers.some((c) => c.id === params.targetCenter.id)
      ? centers
      : [params.targetCenter, ...centers];

    await recordAuditLog({
      action: 'MERGE',
      entityType: 'SYSTEM',
      entityId: params.targetCenter.id,
      entityLabel: params.targetCenter.facilityName,
      centerId: params.targetCenter.id,
      centerName: params.targetCenter.facilityName,
      summary: `Merged "${params.fileName}": +${params.newCount} new, ${params.updatedCount} updated, ${params.skippedCount} skipped (Pre-merge recovery snapshot saved)`,
    });

    void maybeRunDailyAutoSnapshot(mergedCenters, nextChildren, attendanceRecords);
    setExcelMergeOpen(false);
    setActiveCenterId(params.targetCenter.id);
    setView('ROSTER');
    notify(
      `Merged Excel into ${params.targetCenter.facilityName}: +${params.newCount} new, ${params.updatedCount} updated (Pre-merge snapshot saved).`,
      'success'
    );
  };

  const handleChangeChildStatus = async (child: ChildRecord, nextType: BeneficiaryType) => {
    try {
      const previousChild = child;
      const updated: ChildRecord = {
        ...child,
        beneficiaryType: nextType,
        updatedAt: new Date().toISOString(),
      };
      await storageAdapter.saveChild(updated);
      setChildrenRecords((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      void recordAuditLog({
        action: 'UPDATE',
        entityType: 'CHILD',
        entityId: child.id,
        entityLabel: `${formatChildIntakeName(child)} (${child.childCode})`,
        centerId: child.centerId,
        summary: `Changed list status from ${beneficiaryTypeLabel(previousChild.beneficiaryType)} to ${beneficiaryTypeLabel(nextType)}`,
      });
      notifyWithUndo(
        `Moved ${formatChildIntakeName(child)} to ${beneficiaryTypeLabel(nextType)} list.`,
        async () => {
          await storageAdapter.saveChild(previousChild);
          setChildrenRecords((prev) =>
            prev.map((c) => (c.id === previousChild.id ? previousChild : c))
          );
          void recordAuditLog({
            action: 'RESTORE',
            entityType: 'CHILD',
            entityId: previousChild.id,
            entityLabel: `${formatChildIntakeName(previousChild)} (${previousChild.childCode})`,
            centerId: previousChild.centerId,
            summary: `Reverted status back to ${beneficiaryTypeLabel(previousChild.beneficiaryType)}`,
          });
          notify(
            `Restored ${formatChildIntakeName(previousChild)} to ${beneficiaryTypeLabel(
              previousChild.beneficiaryType
            )} list.`,
            'success'
          );
        }
      );
    } catch {
      notify(`Failed to update status for ${formatChildIntakeName(child)}.`, 'error');
    }
  };

  const handleToggleBnisEncoded = async (child: ChildRecord) => {
    try {
      const updated: ChildRecord = {
        ...child,
        bnisEncoded: !child.bnisEncoded,
        updatedAt: new Date().toISOString(),
      };
      await storageAdapter.saveChild(updated);
      setChildrenRecords((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      notify(
        updated.bnisEncoded
          ? `Marked ${formatChildIntakeName(child)} as encoded in BNIS Portal.`
          : `Unmarked ${formatChildIntakeName(child)} as pending in BNIS Portal.`,
        updated.bnisEncoded ? 'success' : 'info'
      );
    } catch {
      notify(`Failed to update BNIS status for ${formatChildIntakeName(child)}.`, 'error');
    }
  };

  const handleDeleteChild = (child: ChildRecord) => {
    const deletedChild = child;
    setConfirmDialog({
      title: 'Delete Beneficiary Record?',
      message: `Remove ${formatChildIntakeName(child)} (${child.childCode}) from this center masterlist?`,
      confirmLabel: 'Delete Record',
      danger: true,
      onConfirm: async () => {
        try {
          await storageAdapter.deleteChild(deletedChild.id);
          setChildrenRecords((prev) => prev.filter((c) => c.id !== deletedChild.id));
          setConfirmDialog(null);
          void recordAuditLog({
            action: 'DELETE',
            entityType: 'CHILD',
            entityId: deletedChild.id,
            entityLabel: `${formatChildIntakeName(deletedChild)} (${deletedChild.childCode})`,
            centerId: deletedChild.centerId,
            summary: `Deleted beneficiary record from ${beneficiaryTypeLabel(deletedChild.beneficiaryType)} list`,
          });
          notifyWithUndo(`Deleted ${formatChildIntakeName(deletedChild)}.`, async () => {
            await storageAdapter.saveChild(deletedChild);
            setChildrenRecords((prev) =>
              prev.some((c) => c.id === deletedChild.id) ? prev : [...prev, deletedChild]
            );
            void recordAuditLog({
              action: 'RESTORE',
              entityType: 'CHILD',
              entityId: deletedChild.id,
              entityLabel: `${formatChildIntakeName(deletedChild)} (${deletedChild.childCode})`,
              centerId: deletedChild.centerId,
              summary: 'Restored deleted beneficiary via Undo',
            });
            notify(`Restored ${formatChildIntakeName(deletedChild)}.`, 'success');
          });
        } catch {
          setConfirmDialog(null);
          notify(`Failed to delete ${formatChildIntakeName(deletedChild)}.`, 'error');
        }
      },
    });
  };

  const handleSaveAttendance = async (record: AttendanceRecord) => {
    try {
      const isEdit = attendanceRecords.some((a) => a.id === record.id);
      await storageAdapter.saveAttendance(record);
      const nextAttendance = isEdit
        ? attendanceRecords.map((a) => (a.id === record.id ? record : a))
        : [...attendanceRecords, record];
      setAttendanceRecords(nextAttendance);
      void recordAuditLog({
        action: isEdit ? 'UPDATE' : 'CREATE',
        entityType: 'ATTENDANCE',
        entityId: record.id,
        entityLabel: `Feeding Sheet (${record.date})`,
        centerId: record.centerId,
        summary: `Logged ${record.presentChildIds.length} present child(ren) for feeding date ${record.date}`,
      });
      void maybeRunDailyAutoSnapshot(centers, childrenRecords, nextAttendance);
    } catch {
      notify('Failed to save feeding attendance record. Please try again.', 'error');
      throw new Error('Failed to save attendance.');
    }
  };

  const handleDeleteAttendance = async (attendanceId: string) => {
    try {
      const existing = attendanceRecords.find((a) => a.id === attendanceId);
      await storageAdapter.deleteAttendance(attendanceId);
      setAttendanceRecords((prev) => prev.filter((a) => a.id !== attendanceId));
      void recordAuditLog({
        action: 'DELETE',
        entityType: 'ATTENDANCE',
        entityId: attendanceId,
        entityLabel: existing ? `Feeding Sheet (${existing.date})` : 'Feeding Sheet',
        centerId: existing?.centerId || null,
        summary: existing
          ? `Cleared feeding attendance sheet for ${existing.date}`
          : 'Cleared feeding attendance sheet',
      });
    } catch {
      notify('Failed to clear feeding attendance record.', 'error');
      throw new Error('Failed to delete attendance.');
    }
  };

  const handleRollForwardConfirm = async (newCenter: Center, clonedChildren: ChildRecord[]) => {
    try {
      await storageAdapter.saveCenter(newCenter);
      if (clonedChildren.length > 0) {
        await storageAdapter.saveChildrenBulk(clonedChildren);
      }
      setCenters((prev) => [newCenter, ...prev]);
      if (clonedChildren.length > 0) {
        setChildrenRecords((prev) => [...prev, ...clonedChildren]);
      }
      setRollForwardCenter(null);
      setActiveCenterId(newCenter.id);
      setView('ROSTER');
      notify(
        `Rolled forward ${newCenter.facilityName} to ${newCenter.cycleYear} with ${clonedChildren.length} eligible child record(s).`,
        'success'
      );
    } catch {
      notify('Failed to roll forward center. Please try again.', 'error');
      throw new Error('Failed to roll forward center.');
    }
  };

  const handleReEnrollConfirm = async (clonedChildren: ChildRecord[]) => {
    if (!activeCenter || clonedChildren.length === 0) return;
    try {
      await handleSaveChildrenBulk(clonedChildren);
      setReEnrollOpen(false);
      notify(
        `Re-enrolled ${clonedChildren.length} eligible child record(s) into ${activeCenter.facilityName} (${activeCenter.cycleYear}).`,
        'success'
      );
    } catch {
      notify('Failed to re-enroll selected children. Please try again.', 'error');
      throw new Error('Failed to re-enroll children.');
    }
  };

  const handleLoadSampleCenter = async () => {
    try {
      const { center, children } = buildSampleRegion12Center();
      await storageAdapter.saveCenter(center);
      await storageAdapter.saveChildrenBulk(children);
      setCenters((prev) => [center, ...prev]);
      setChildrenRecords((prev) => [...prev, ...children]);
      setActiveCenterId(center.id);
      setView('ROSTER');
      notify('Loaded Sample Region XII Center (Koronadal City · 24 children).', 'success');
    } catch {
      notify('Failed to load sample center.', 'error');
    }
  };

  const handleQuickPrintList = async (listType: BeneficiaryType) => {
    if (!activeCenter) return;
    try {
      const map: Record<BeneficiaryType, PdfDocumentType> = {
        ORIGINAL: 'ORIGINAL_MASTERLIST',
        ADDITIONAL: 'ADDITIONAL_LIST',
        REPLACEMENT: 'REPLACEMENT_LIST',
        TRANSFEREE: 'TRANSFEREE_LIST',
        DROP_OUT: 'DROPOUT_LIST',
      };
      const res = await generateOfficialPdf(
        map[listType],
        activeCenter,
        activeCenterChildren,
        settings.defaultPaperSize,
        settings.customLogoDataUrl,
        settings.lguLogoDataUrl,
        settings.bagongPilipinasLogoDataUrl
      );
      res.doc.save(res.filename);
      URL.revokeObjectURL(res.blobUrl);
      notify(`Downloaded ${res.filename}`, 'success');
    } catch {
      notify('Failed to generate printable PDF list. Please try again.', 'error');
    }
  };

  const buildBackupPayload = (): BackupPayload => ({
    app: 'BNIS Intake DSWD XII',
    schemaVersion: settings.schemaVersion,
    exportedAt: new Date().toISOString(),
    centers,
    children: childrenRecords,
    attendance: attendanceRecords,
    settings: {
      defaultPaperSize: settings.defaultPaperSize,
      customLogoDataUrl: settings.customLogoDataUrl,
      lguLogoDataUrl: settings.lguLogoDataUrl,
      bagongPilipinasLogoDataUrl: settings.bagongPilipinasLogoDataUrl,
    },
  });

  const handleExportBackup = () => {
    const payload = buildBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = todayIsoDate();
    const a = document.createElement('a');
    a.href = url;
    a.download = `BNIS_Intake_DSWD12_Backup_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    void handleUpdateSettings({ lastBackupAt: payload.exportedAt, backupReminderDismissedAt: null });
    void recordAuditLog({
      action: 'BACKUP',
      entityType: 'SYSTEM',
      entityId: `json-${stamp}`,
      entityLabel: `BNIS_Intake_DSWD12_Backup_${stamp}.json`,
      summary: `Exported standard JSON backup (${centers.length} centers, ${childrenRecords.length} children)`,
    });
    notify('Exported full JSON backup (including feeding logs).');
  };

  const handleExportEncryptedBackup = async (passphrase: string) => {
    const payload = buildBackupPayload();
    const encryptedEnvelope = await encryptBackupPayload(payload, passphrase);
    const blob = new Blob([JSON.stringify(encryptedEnvelope, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const stamp = todayIsoDate();
    const a = document.createElement('a');
    a.href = url;
    a.download = `BNIS_Intake_DSWD12_Encrypted_Vault_${stamp}.bnis.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    await handleUpdateSettings({ lastBackupAt: payload.exportedAt, backupReminderDismissedAt: null });
    void recordAuditLog({
      action: 'BACKUP',
      entityType: 'SYSTEM',
      entityId: `vault-${stamp}`,
      entityLabel: `BNIS_Intake_DSWD12_Encrypted_Vault_${stamp}.bnis.json`,
      summary: `Exported AES-256-GCM encrypted vault backup (${centers.length} centers, ${childrenRecords.length} children)`,
    });
    notify('Exported AES-256-GCM encrypted vault backup (.bnis.json).');
  };

  const handleUnlockVault = async (passphrase: string): Promise<boolean> => {
    const ok = await storageAdapter.unlockVault(passphrase);
    if (!ok) return false;
    const [status, data] = await Promise.all([
      storageAdapter.getVaultStatus(),
      storageAdapter.loadAll(),
    ]);
    setVaultStatus(status);
    setCenters(data.centers);
    setChildrenRecords(data.children);
    setAttendanceRecords(data.attendance || []);
    setSettings(data.settings);
    setSnapshots(data.snapshots);
    setAuditLogs(data.auditLogs || []);
    setPinUnlocked(!data.settings.pinEnabled);
    setVaultLocked(false);
    return true;
  };

  const handleLockVaultNow = () => {
    storageAdapter.lockVault();
    setCenters([]);
    setChildrenRecords([]);
    setAttendanceRecords([]);
    setSnapshots([]);
    setAuditLogs([]);
    setVaultLocked(true);
  };

  const executeLogout = async () => {
    setConfirmDialog(null);
    setPrivacyReviewOpen(false);
    // Await audit log write BEFORE locking the vault key so the entry encrypts and persists reliably
    await recordAuditLog({
      action: 'SESSION',
      entityType: 'SYSTEM',
      entityId: 'session-logout',
      entityLabel: operatorName.trim() || 'Workstation Operator',
      summary: vaultStatus?.passphraseEnabled
        ? 'Logged out and locked AES-256 encrypted vault'
        : settings.pinEnabled
          ? 'Logged out and locked workstation with PIN'
          : 'Signed out of workstation session',
    });
    setCenterModalState({ open: false, editing: null });
    setChildModalState({
      open: false,
      editing: null,
      siblingTemplate: null,
      defaultType: 'ORIGINAL',
      initialStep: 1,
    });
    setRollForwardCenter(null);
    setReEnrollOpen(false);
    setHelpOpen(false);
    setAuditOpen(false);
    setQrOpen(false);
    setExcelMergeOpen(false);
    setMobileMenuOpen(false);
    setActiveCenterId(null);
    setView('DASHBOARD');

    if (vaultStatus?.passphraseEnabled) {
      handleLockVaultNow();
    } else if (settings.pinEnabled && settings.pinHash && settings.pinSalt) {
      setPinUnlocked(false);
    } else {
      setSessionLoggedOut(true);
    }
  };

  const handleRequestLogout = () => {
    const logoutMsg = vaultStatus?.passphraseEnabled
      ? 'This will lock your AES-256 encrypted vault, clear active data from memory, and return to the Vault Unlock screen.'
      : settings.pinEnabled && settings.pinHash && settings.pinSalt
        ? 'This will end your active session and lock the workstation with your 4-Digit PIN.'
        : 'This will end your current session and return to the Workstation Sign-In screen. All saved records stay safely encrypted on this device.';

    setConfirmDialog({
      title: 'Logout from BNIS Intake?',
      message: logoutMsg,
      confirmLabel: 'Logout Now',
      danger: true,
      onConfirm: async () => {
        await executeLogout();
      },
    });
  };

  const handleSignInFromLogout = (name: string, openSecuritySettings = false) => {
    setOperatorName(name);
    try {
      if (name) {
        localStorage.setItem('bnis_active_operator', name);
      } else {
        localStorage.removeItem('bnis_active_operator');
      }
    } catch {
      // Ignore storage errors
    }
    setSessionLoggedOut(false);
    void (async () => {
      try {
        const entry: AuditLogEntry = {
          id: generateId(),
          timestamp: new Date().toISOString(),
          operatorName: name.trim() || 'Workstation Operator',
          action: 'SESSION',
          entityType: 'SYSTEM',
          entityId: 'session-signin',
          recordLabel: name.trim() || 'Workstation Operator',
          summary: 'Signed into offline workstation session',
        };
        await storageAdapter.appendAuditLog(entry);
        setAuditLogs((prev) => [entry, ...prev].slice(0, 2000));
      } catch {
        // Non-blocking
      }
    })();
    if (openSecuritySettings) {
      setView('BACKUP');
      notify('Signed in. You can enable a 4-Digit PIN or Master Vault Passphrase below.', 'info');
    } else {
      notify(name ? `Signed in as ${name}.` : 'Signed in to BNIS Intake.', 'success');
    }
  };

  const handleEnablePassphraseVault = async (passphrase: string) => {
    const res = await storageAdapter.enablePassphraseVault(passphrase);
    if (res.ok) {
      const nextStatus = await storageAdapter.getVaultStatus();
      setVaultStatus(nextStatus);
      notify('Master Vault Passphrase enabled — all local records re-encrypted with AES-256-GCM.');
    }
    return res;
  };

  const handleChangePassphraseVault = async (currentPassphrase: string, newPassphrase: string) => {
    const res = await storageAdapter.changePassphraseVault(currentPassphrase, newPassphrase);
    if (res.ok) {
      const nextStatus = await storageAdapter.getVaultStatus();
      setVaultStatus(nextStatus);
      notify('Master Vault Passphrase rotated — all records re-encrypted with a new 256-bit key.');
    }
    return res;
  };

  const handleDisablePassphraseVault = async (currentPassphrase: string) => {
    const res = await storageAdapter.disablePassphraseVault(currentPassphrase);
    if (res.ok) {
      const nextStatus = await storageAdapter.getVaultStatus();
      setVaultStatus(nextStatus);
      notify('Switched to automatic device-key AES-256-GCM encryption (all records stay encrypted).');
    }
    return res;
  };

  const handleImportBackup = async (payload: BackupPayload, mode: 'merge' | 'replace') => {
    const res = await storageAdapter.importBackup(
      payload,
      mode,
      centers,
      childrenRecords,
      attendanceRecords
    );
    setCenters(res.centers);
    setChildrenRecords(res.children);
    setAttendanceRecords(res.attendance);
    const reloaded = await storageAdapter.loadAll();
    setSnapshots(reloaded.snapshots);
    const settingsPatch: Partial<AppSettings> = {};
    if (payload.settings?.customLogoDataUrl !== undefined) {
      settingsPatch.customLogoDataUrl = payload.settings.customLogoDataUrl;
    }
    if (payload.settings?.lguLogoDataUrl !== undefined) {
      settingsPatch.lguLogoDataUrl = payload.settings.lguLogoDataUrl;
    }
    if (payload.settings?.bagongPilipinasLogoDataUrl !== undefined) {
      settingsPatch.bagongPilipinasLogoDataUrl = payload.settings.bagongPilipinasLogoDataUrl;
    }
    if (Object.keys(settingsPatch).length > 0) {
      await handleUpdateSettings(settingsPatch);
    }
    void recordAuditLog({
      action: 'RESTORE',
      entityType: 'SYSTEM',
      entityId: payload.exportedAt || 'backup-restore',
      entityLabel: mode === 'merge' ? 'Backup Merge' : 'Full Vault Restore',
      summary:
        mode === 'merge'
          ? `Merged backup file (${res.centers.length} centers, ${res.children.length} children total)`
          : `Restored backup replacing local database (${res.centers.length} centers, ${res.children.length} children)`,
    });
    notify(
      mode === 'merge'
        ? `Merged backup (${res.centers.length} centers, ${res.children.length} children total).`
        : `Restored backup (${res.centers.length} centers, ${res.children.length} children).`
    );
  };

  const handleCreateSnapshot = async (reason: string) => {
    await storageAdapter.createSnapshot(reason, centers, childrenRecords, attendanceRecords);
    const reloaded = await storageAdapter.loadAll();
    setSnapshots(reloaded.snapshots);
    notify('Local recovery snapshot created.');
  };

  const handleAcceptPrivacyAgreement = async (enteredOperatorName: string) => {
    const resolvedName = enteredOperatorName.trim() || operatorName.trim() || 'Workstation Operator';
    const acceptedAt = new Date().toISOString();
    if (enteredOperatorName.trim()) {
      setOperatorName(enteredOperatorName.trim());
      try {
        localStorage.setItem('bnis_active_operator', enteredOperatorName.trim());
      } catch {
        // Ignore storage errors
      }
    }
    await handleUpdateSettings({
      privacyAgreementAccepted: true,
      privacyAgreementVersion: CURRENT_PRIVACY_AGREEMENT_VERSION,
      privacyAcceptedAt: acceptedAt,
      privacyAcceptedBy: resolvedName,
    });
    await recordAuditLog({
      action: 'SESSION',
      entityType: 'SYSTEM',
      entityId: `dpa-${CURRENT_PRIVACY_AGREEMENT_VERSION}`,
      entityLabel: 'Data Privacy Agreement (RA 10173)',
      operatorNameOverride: resolvedName,
      summary: `Accepted RA 10173 Data Privacy & Confidentiality Agreement (${CURRENT_PRIVACY_AGREEMENT_VERSION}) as ${resolvedName}`,
    });
    notify('Data Privacy Agreement (RA 10173) accepted and recorded in the offline Audit Log.', 'success');
  };

  // Loading Splash
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F5FA] dark:bg-[#11161F]">
        <div className="text-center space-y-2">
          <p className="text-base font-bold text-[#2962B2] dark:text-[#8FB8FF]">
            BNIS Intake <span className="font-mono-num text-xs opacity-75">v{appVersion}</span>
          </p>
          <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">Opening encrypted offline vault...</p>
        </div>
      </div>
    );
  }

  // Zero-Knowledge Master Vault Passphrase Gate (if enabled)
  if (vaultLocked) {
    return <VaultUnlockScreen onUnlock={handleUnlockVault} />;
  }

  // Optional 4-Digit PIN Lock Gate
  if (settings.pinEnabled && !pinUnlocked && settings.pinHash && settings.pinSalt) {
    return (
      <PinLockScreen
        pinHash={settings.pinHash}
        pinSalt={settings.pinSalt}
        customLogoDataUrl={settings.customLogoDataUrl}
        onUnlock={() => setPinUnlocked(true)}
      />
    );
  }

  // Workstation Signed-Out Gate (when user logs out without Passphrase/PIN enabled)
  if (sessionLoggedOut) {
    return (
      <>
        <WorkstationLoginScreen
          appVersion={appVersion}
          customLogoDataUrl={settings.customLogoDataUrl}
          initialOperatorName={operatorName}
          onSignIn={handleSignInFromLogout}
          onViewPrivacyAgreement={() => setPrivacyReviewOpen(true)}
        />
        {privacyReviewOpen && (
          <DataPrivacyAgreementModal
            mode="review"
            appVersion={appVersion}
            acceptedAt={settings.privacyAcceptedAt}
            acceptedBy={settings.privacyAcceptedBy}
            acceptedVersion={settings.privacyAgreementVersion}
            onClose={() => setPrivacyReviewOpen(false)}
          />
        )}
      </>
    );
  }

  // First-Time RA 10173 Data Privacy & Confidentiality Agreement Gate
  const needsPrivacyAcceptance =
    !settings.privacyAgreementAccepted ||
    settings.privacyAgreementVersion !== CURRENT_PRIVACY_AGREEMENT_VERSION;

  if (needsPrivacyAcceptance) {
    return (
      <div className="min-h-screen bg-[#DCE2EC] dark:bg-[#11161F]">
        <DataPrivacyAgreementModal
          mode="gate"
          appVersion={appVersion}
          initialOperatorName={operatorName}
          onAccept={handleAcceptPrivacyAgreement}
        />
      </div>
    );
  }

  const hasPendingUpdate =
    updateState?.status === 'update-available' || updateState?.status === 'pwa-ready';

  // Breadcrumb Trail
  const breadcrumb = (() => {
    switch (view) {
      case 'DASHBOARD':
        return 'Centers Dashboard';
      case 'LGU_REPORTS':
        return 'LGU Consolidated Reports';
      case 'ROSTER':
        return `Centers / ${activeCenter?.facilityName || 'Roster'}`;
      case 'BATCH_WEIGHING':
        return `${activeCenter?.facilityName || 'Center'} / Batch Weighing`;
      case 'FAST_BATCH':
        return `${activeCenter?.facilityName || 'Center'} / Fast Batch Entry`;
      case 'FEEDING_ATTENDANCE':
        return `${activeCenter?.facilityName || 'Center'} / ${activeCenter?.feedingTargetDays || 120}-Day Feeding Tracker`;
      case 'NUTRITION_RECOVERY':
        return `${activeCenter?.facilityName || 'Center'} / Nutrition Recovery & Referrals`;
      case 'BNIS_TRACKER':
        return `${activeCenter?.facilityName || 'Center'} / BNIS Portal Tracker`;
      case 'DOCUMENT_STUDIO':
        return 'Document Studio (PDF & Excel)';
      case 'AUDIT_LOG':
        return 'Encrypted Offline Audit Log';
      case 'BACKUP':
        return 'Settings, Updates & Security';
    }
  })();

  const renderSidebarNav = (mobile = false) => (
    <div className="flex flex-col h-full bg-[#EDF1F7] dark:bg-[#181F2B] select-none">
      {/* Classic Explorer Panel Header */}
      <div className="h-11 px-3 java-dialog-titlebar flex items-center justify-between gap-2 shrink-0">
        {(!sidebarCollapsed || mobile) && (
          <button
            type="button"
            onClick={() => {
              setView('DASHBOARD');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2 text-xs font-bold tracking-tight text-white whitespace-nowrap cursor-pointer"
          >
            <img
              src="./assets/aistudio/child-safe-zone_3c445952.jpg"
              alt="BNIS Intake Icon"
              className="w-6 h-6 bg-white p-0.5 border border-white/40 object-contain shrink-0"
            />
            <span>BNIS Intake</span>
            <span className="text-[10px] font-mono-num font-semibold text-white/80">
              v{appVersion}
            </span>
          </button>
        )}
        {mobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1 text-white/85 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1 text-white/85 hover:text-white hover:bg-white/10 cursor-pointer"
            title={sidebarCollapsed ? 'Expand Explorer Panel' : 'Collapse Explorer Panel'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Classic JTree Navigation Menu */}
      <nav className="p-2 space-y-0.5 flex-1 overflow-y-auto">
        {(!sidebarCollapsed || mobile) && (
          <div className="px-2 py-1 text-[10px] font-bold text-[#425066] dark:text-[#9AA8BE] border-b border-[#BCC6D6] dark:border-[#2B364A] mb-1">
            System Modules
          </div>
        )}
        {(
          [
            { id: 'DASHBOARD', label: 'Centers Table', icon: LayoutDashboard },
            { id: 'LGU_REPORTS', label: 'LGU Reports', icon: BarChart3 },
            { id: 'DOCUMENT_STUDIO', label: 'Document Studio', icon: FileText },
            { id: 'AUDIT_LOG', label: 'Audit Log', icon: History },
            { id: 'BACKUP', label: 'Settings & Security', icon: Settings },
          ] as { id: WorkspaceView; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                setMobileMenuOpen(false);
              }}
              title={item.label}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#1E4D8C] text-white border-[#133463] dark:bg-[#234C8A] dark:border-[#3A6CB5]'
                  : 'border-transparent text-[#111824] dark:text-[#ECF2FA] hover:bg-[#DDEAFD] dark:hover:bg-[#243652] hover:border-[#9AA7BA] dark:hover:border-[#35435A]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {(!sidebarCollapsed || mobile) && <span className="truncate">{item.label}</span>}
              </span>
              {item.id === 'BACKUP' && hasPendingUpdate && (!sidebarCollapsed || mobile) && (
                <span className="text-[10px] font-bold text-[#E1F2CC] bg-[#4D7C1F] px-1.5 py-0.5 shrink-0">
                  Update
                </span>
              )}
              {item.id === 'AUDIT_LOG' && auditLogs.length > 0 && (!sidebarCollapsed || mobile) && (
                <span className="font-mono-num text-[10px] opacity-80 shrink-0">
                  {auditLogs.length}
                </span>
              )}
            </button>
          );
        })}

        <div className="my-1.5 border-t border-[#BCC6D6] dark:border-[#2B364A]" />

        {/* Quick Multi-CDW Excel Merge */}
        <button
          type="button"
          onClick={() => {
            setExcelMergeOpen(true);
            setMobileMenuOpen(false);
          }}
          title="Import & Merge CDW Excel Masterlist (.xlsx / .csv)"
          className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold border border-transparent text-[#111824] dark:text-[#ECF2FA] hover:bg-[#DDEAFD] dark:hover:bg-[#243652] hover:border-[#9AA7BA] dark:hover:border-[#35435A] whitespace-nowrap cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-[#4D7C1F] dark:text-[#98CE5B]" />
          {(!sidebarCollapsed || mobile) && <span className="truncate">Merge CDW Excel</span>}
        </button>

        {/* Quick Global QR Scanner */}
        <button
          type="button"
          onClick={() => {
            setQrOpen(true);
            setMobileMenuOpen(false);
          }}
          title="Scan Student QR / Barcode"
          className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold border border-transparent text-[#111824] dark:text-[#ECF2FA] hover:bg-[#DDEAFD] dark:hover:bg-[#243652] hover:border-[#9AA7BA] dark:hover:border-[#35435A] whitespace-nowrap cursor-pointer"
        >
          <QrCode className="w-3.5 h-3.5 shrink-0 text-[#4D7C1F] dark:text-[#98CE5B]" />
          {(!sidebarCollapsed || mobile) && <span className="truncate">QR Weighing Scanner</span>}
        </button>

        {/* Bilingual CDW Quick-Start Help Guide */}
        <button
          type="button"
          onClick={() => {
            setHelpOpen(true);
            setMobileMenuOpen(false);
          }}
          title="CDW Quick-Start Help Guide (English / Tagalog)"
          className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold border border-transparent text-[#111824] dark:text-[#ECF2FA] hover:bg-[#DDEAFD] dark:hover:bg-[#243652] hover:border-[#9AA7BA] dark:hover:border-[#35435A] whitespace-nowrap cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0 text-[#1E4D8C] dark:text-[#6DA3F5]" />
          {(!sidebarCollapsed || mobile) && <span className="truncate">Help Guide (EN / TL)</span>}
        </button>

        {/* RA 10173 Data Privacy Agreement Viewer */}
        <button
          type="button"
          onClick={() => {
            setPrivacyReviewOpen(true);
            setMobileMenuOpen(false);
          }}
          title="Data Privacy & Confidentiality Agreement (RA 10173)"
          className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold border border-transparent text-[#111824] dark:text-[#ECF2FA] hover:bg-[#DDEAFD] dark:hover:bg-[#243652] hover:border-[#9AA7BA] dark:hover:border-[#35435A] whitespace-nowrap cursor-pointer"
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#3B7A23] dark:text-[#8CD172]" />
          {(!sidebarCollapsed || mobile) && <span className="truncate">Data Privacy (RA 10173)</span>}
        </button>

        {/* Classic JTree Centers Directory */}
        {(!sidebarCollapsed || mobile) && centers.length > 0 && (
          <div className="pt-2.5 mt-2 border-t border-[#BCC6D6] dark:border-[#2B364A]">
            <div className="px-2 py-1 mb-1 text-[10px] font-bold text-[#425066] dark:text-[#9AA8BE] bg-[#E2E8F2] dark:bg-[#1F2735] border border-[#BCC6D6] dark:border-[#2B364A] flex items-center justify-between">
              <span>Centers Directory</span>
              <span className="font-mono-num">{centers.length}</span>
            </div>
            <div className="bg-white dark:bg-[#141A24] border border-[#9AA7BA] dark:border-[#2B364A] divide-y divide-[#E2E8F0] dark:divide-[#242F42] max-h-[340px] overflow-y-auto">
              {centers.map((ct) => {
                const isSelected = activeCenterId === ct.id && isCenterSubView;
                const cnt = childrenRecords.filter((c) => c.centerId === ct.id).length;
                return (
                  <button
                    key={ct.id}
                    type="button"
                    onClick={() => {
                      setActiveCenterId(ct.id);
                      setView('ROSTER');
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1E4D8C] text-white font-bold'
                        : 'text-[#111824] dark:text-[#ECF2FA] hover:bg-[#DDEAFD] dark:hover:bg-[#243652]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Building2 className="w-3 h-3 shrink-0 opacity-75" />
                      <span className="truncate">{ct.facilityName}</span>
                    </span>
                    <span className="font-mono-num text-[10px] opacity-85 shrink-0">{cnt}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Bottom Desktop Utility Bar: Operator Tag, PWA Install, Theme & Logout */}
      <div className="p-2 border-t border-[#9AA7BA] dark:border-[#2B364A] bg-[#E3E8F1] dark:bg-[#151B26] space-y-1.5 shrink-0">
        {(!sidebarCollapsed || mobile) && operatorName && (
          <div className="px-2 py-1 border border-[#BCC6D6] dark:border-[#2B364A] bg-white/80 dark:bg-[#181F2B] flex items-center gap-1.5 text-xs text-[#1C1E21] dark:text-[#E4E6EB]">
            <User className="w-3.5 h-3.5 shrink-0 text-[#1E4D8C] dark:text-[#6DA3F5]" />
            <span className="truncate font-medium">{operatorName}</span>
          </div>
        )}

        {(!sidebarCollapsed || mobile) && <PWAInstallButton compact />}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
            className="flex-1 flex items-center justify-center gap-1.5 java-btn py-1.5 px-2 text-xs font-semibold cursor-pointer"
            title="Toggle Light / Dark Theme"
          >
            {settings.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {(!sidebarCollapsed || mobile) && <span>{settings.theme === 'dark' ? 'Light' : 'Dark'}</span>}
          </button>

          <button
            type="button"
            onClick={handleRequestLogout}
            className="flex-1 flex items-center justify-center gap-1.5 java-btn py-1.5 px-2 text-xs font-semibold text-[#B71C1C] dark:text-[#FF9494] cursor-pointer"
            title={
              vaultStatus?.passphraseEnabled
                ? 'Logout & Lock Encrypted Vault'
                : settings.pinEnabled
                  ? 'Logout & Lock with PIN'
                  : 'Logout from Workstation'
            }
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {(!sidebarCollapsed || mobile) && <span>Logout</span>}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#DCE2EC] dark:bg-[#11161F] text-[#111824] dark:text-[#ECF2FA]">
      {/* Desktop Left Explorer Panel (Classic Java JTree Frame) */}
      <aside
        className={`no-print hidden lg:flex flex-col border-r border-[#8E9BAE] dark:border-[#2B364A] bg-[#EDF1F7] dark:bg-[#181F2B] shrink-0 transition-all duration-150 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-14' : 'w-60'
        }`}
      >
        {renderSidebarNav(false)}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden bg-black/50 flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-64 bg-white dark:bg-[#19202C] h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarNav(true)}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Classic Java Desktop Title / Menu Bar */}
        <header className="no-print h-11 px-3 sm:px-4 java-dialog-titlebar flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1 border border-white/25 text-white hover:bg-white/10 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-xs sm:text-sm font-bold text-white truncate tracking-tight">
              {breadcrumb}
            </h1>
            <button
              type="button"
              onClick={() => {
                setView('BACKUP');
                void handleCheckForUpdates();
              }}
              title={`BNIS Intake Version ${appVersion} — Click to check for system updates now`}
              className={`hidden sm:inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-mono-num font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                hasPendingUpdate
                  ? 'border-[#A8D96B] bg-[#4D7C1F] text-white'
                  : 'border-white/30 bg-white/10 text-white/95 hover:bg-white/20'
              }`}
            >
              <span>v{appVersion}</span>
              {checkingUpdate ? (
                <span className="font-sans text-[10px]">· Checking…</span>
              ) : hasPendingUpdate ? (
                <span className="font-sans text-[10px]">· Update Ready</span>
              ) : null}
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="bg-white/95 dark:bg-[#181F2B] px-2 py-0.5 border border-[#112A52]">
              <NetworkSignalIndicator />
            </div>
            {activeCenter && isCenterSubView ? (
              <button
                type="button"
                onClick={() =>
                  setChildModalState({
                    open: true,
                    editing: null,
                    siblingTemplate: null,
                    defaultType: 'ORIGINAL',
                    initialStep: 1,
                  })
                }
                className="inline-flex items-center gap-1.5 java-btn-success px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Encode Child (Ctrl+N)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCenterModalState({ open: true, editing: null })}
                className="inline-flex items-center gap-1.5 java-btn-success px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Center
              </button>
            )}
            <button
              type="button"
              onClick={handleRequestLogout}
              title="Logout from BNIS Intake"
              className="inline-flex items-center gap-1.5 border border-white/30 bg-white/10 hover:bg-[#B71C1C] hover:border-[#FF9494]/60 text-white px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        {/* Live Software Update Available Strip */}
        {hasPendingUpdate && view !== 'BACKUP' && (
          <div className="no-print px-3 sm:px-4 py-1.5 border-b border-[#6B9E2E] bg-[#E1F2CC] dark:bg-[#223511] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#1D3507] dark:text-[#E1F2CC]">
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>
                <strong>
                  {updateState?.status === 'pwa-ready'
                    ? 'New BNIS Intake Build Ready:'
                    : `Update Available (v${updateState?.latestVersion}):`}
                </strong>{' '}
                Upgrade in-place safely — all encrypted centers, children, and feeding records stay intact.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setView('BACKUP')}
              className="inline-flex items-center gap-1.5 java-btn-success px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Open &amp; Update Now
            </button>
          </div>
        )}

        {/* Automatic 7-Day Backup Reminder Strip */}
        {showBackupReminder && (
          <div className="no-print px-3 sm:px-4 py-1.5 border-b border-[#C8A24A] dark:border-[#6B5421] bg-[#FFF6DC] dark:bg-[#2A2112] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#6E4400] dark:text-[#FFCA6B]">
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              <span>
                <strong>Backup Reminder:</strong>{' '}
                {settings.lastBackupAt
                  ? `Last backup saved ${new Date(settings.lastBackupAt).toLocaleDateString()}.`
                  : 'No encrypted backup exported yet.'}{' '}
                Save an encrypted copy to your USB flash drive.
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setView('BACKUP')}
                className="inline-flex items-center gap-1 java-btn-primary px-2.5 py-1 text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Export Backup
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleUpdateSettings({ backupReminderDismissedAt: new Date().toISOString() })
                }
                className="java-btn px-2.5 py-1 text-xs font-semibold cursor-pointer"
              >
                Remind in 7 Days
              </button>
            </div>
          </div>
        )}

        {/* Active View Viewport (High-Density Full-Width Desktop Canvas) */}
        <main className="flex-1 p-3 sm:p-4 w-full">
          {view === 'DASHBOARD' && (
            <DashboardView
              centers={centers}
              childrenRecords={childrenRecords}
              customLogoDataUrl={settings.customLogoDataUrl}
              onOpenCenter={(id) => {
                setActiveCenterId(id);
                setView('ROSTER');
              }}
              onNewCenter={() => setCenterModalState({ open: true, editing: null })}
              onEditCenter={(ct) => setCenterModalState({ open: true, editing: ct })}
              onDeleteCenter={handleDeleteCenter}
              onLoadSampleCenter={() => void handleLoadSampleCenter()}
              onRollForwardCenter={(ct) => setRollForwardCenter(ct)}
              onOpenExcelMerge={() => setExcelMergeOpen(true)}
              onOpenUsbBackup={() => setView('BACKUP')}
            />
          )}

          {view === 'LGU_REPORTS' && (
            <LguReportsView
              centers={centers}
              childrenRecords={childrenRecords}
              attendanceRecords={attendanceRecords}
              settings={settings}
              onOpenCenter={(id) => {
                setActiveCenterId(id);
                setView('ROSTER');
              }}
              onOpenExcelMerge={() => setExcelMergeOpen(true)}
              onNotify={notify}
            />
          )}

          {view === 'ROSTER' && activeCenter && (
            <CenterRosterView
              center={activeCenter}
              childrenRecords={activeCenterChildren}
              allCenters={centers}
              allChildren={childrenRecords}
              attendanceRecords={activeCenterAttendance}
              attendanceDaysCount={activeCenterAttendance.length}
              onBack={() => setView('DASHBOARD')}
              onEditCenter={() => setCenterModalState({ open: true, editing: activeCenter })}
              onNewChild={(defaultType) =>
                setChildModalState({
                  open: true,
                  editing: null,
                  siblingTemplate: null,
                  defaultType,
                  initialStep: 1,
                })
              }
              onEditChild={(child, step = 1) =>
                setChildModalState({
                  open: true,
                  editing: child,
                  siblingTemplate: null,
                  defaultType: child.beneficiaryType,
                  initialStep: step,
                })
              }
              onAddSibling={(templateChild) =>
                setChildModalState({
                  open: true,
                  editing: null,
                  siblingTemplate: templateChild,
                  defaultType:
                    templateChild.beneficiaryType === 'DROP_OUT'
                      ? 'ORIGINAL'
                      : templateChild.beneficiaryType,
                  initialStep: 1,
                })
              }
              onChangeStatus={handleChangeChildStatus}
              onDeleteChild={handleDeleteChild}
              onOpenFastBatch={() => setView('FAST_BATCH')}
              onOpenFeedingAttendance={() => setView('FEEDING_ATTENDANCE')}
              onOpenRecovery={() => setView('NUTRITION_RECOVERY')}
              onOpenBatchWeighing={() => setView('BATCH_WEIGHING')}
              onOpenBnisTracker={() => setView('BNIS_TRACKER')}
              onOpenAudit={() => setAuditOpen(true)}
              onOpenReEnroll={() => setReEnrollOpen(true)}
              onQuickPrintList={(t) => void handleQuickPrintList(t)}
            />
          )}

          {view === 'FAST_BATCH' && activeCenter && (
            <FastBatchEncodingView
              center={activeCenter}
              allCenters={centers}
              allChildren={childrenRecords}
              onSaveBulk={handleSaveChildrenBulk}
              onBack={() => setView('ROSTER')}
              onNotify={notify}
            />
          )}

          {view === 'FEEDING_ATTENDANCE' && activeCenter && (
            <FeedingAttendanceView
              center={activeCenter}
              childrenRecords={activeCenterChildren}
              attendanceRecords={activeCenterAttendance}
              allCenters={centers}
              allChildren={childrenRecords}
              allAttendance={attendanceRecords}
              settings={settings}
              onSaveAttendance={handleSaveAttendance}
              onDeleteAttendance={handleDeleteAttendance}
              onUpdateCenter={handleSaveCenter}
              onUpdateChild={handleSaveChild}
              onBack={() => setView('ROSTER')}
              onNotify={notify}
            />
          )}

          {view === 'NUTRITION_RECOVERY' && activeCenter && (
            <NutritionRecoveryView
              center={activeCenter}
              childrenRecords={activeCenterChildren}
              settings={settings}
              onSaveChild={handleSaveChild}
              onEditChildNs={(child) =>
                setChildModalState({
                  open: true,
                  editing: child,
                  siblingTemplate: null,
                  defaultType: child.beneficiaryType,
                  initialStep: 4,
                })
              }
              onBack={() => setView('ROSTER')}
              onNotify={notify}
            />
          )}

          {view === 'BATCH_WEIGHING' && activeCenter && (
            <BatchWeighingView
              center={activeCenter}
              childrenRecords={activeCenterChildren}
              onSaveBulk={handleSaveChildrenBulk}
              onBack={() => setView('ROSTER')}
            />
          )}

          {view === 'BNIS_TRACKER' && activeCenter && (
            <BnisTrackerView
              center={activeCenter}
              childrenRecords={activeCenterChildren}
              onToggleEncoded={handleToggleBnisEncoded}
              onBack={() => setView('ROSTER')}
            />
          )}

          {view === 'DOCUMENT_STUDIO' && (
            <DocumentStudioView
              centers={centers}
              childrenRecords={childrenRecords}
              selectedCenterId={activeCenterId}
              paperSize={settings.defaultPaperSize}
              customLogoDataUrl={settings.customLogoDataUrl}
              lguLogoDataUrl={settings.lguLogoDataUrl}
              bagongPilipinasLogoDataUrl={settings.bagongPilipinasLogoDataUrl}
              onChangeCenter={setActiveCenterId}
              onChangePaperSize={(size) => void handleUpdateSettings({ defaultPaperSize: size })}
              onOpenSettings={() => setView('BACKUP')}
              onOpenLguReports={() => setView('LGU_REPORTS')}
              onNotify={notify}
            />
          )}

          {view === 'AUDIT_LOG' && (
            <AuditLogView
              auditLogs={auditLogs}
              centers={centers}
              onNotify={notify}
            />
          )}

          {view === 'BACKUP' && (
            <BackupSecurityView
              centers={centers}
              childrenRecords={childrenRecords}
              attendanceRecords={attendanceRecords}
              attendanceCount={attendanceRecords.length}
              settings={settings}
              snapshots={snapshots}
              vaultStatus={vaultStatus}
              appVersion={appVersion}
              updateState={updateState}
              checkingUpdate={checkingUpdate}
              onCheckForUpdates={handleCheckForUpdates}
              onExportBackup={handleExportBackup}
              onExportEncryptedBackup={handleExportEncryptedBackup}
              onImportBackup={handleImportBackup}
              onCreateSnapshot={handleCreateSnapshot}
              onUpdateSettings={handleUpdateSettings}
              onEnablePassphraseVault={handleEnablePassphraseVault}
              onChangePassphraseVault={handleChangePassphraseVault}
              onDisablePassphraseVault={handleDisablePassphraseVault}
              onLockVaultNow={handleLockVaultNow}
              onLockNow={() => setPinUnlocked(false)}
              onLoadSampleCenter={() => void handleLoadSampleCenter()}
              onRecordAuditBackup={(summary) =>
                void recordAuditLog({
                  action: 'BACKUP',
                  entityType: 'SYSTEM',
                  entityId: 'usb-sync',
                  entityLabel: 'USB Flash Drive Backup',
                  summary,
                })
              }
              onOpenPrivacyAgreement={() => setPrivacyReviewOpen(true)}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {centerModalState.open && (
        <CenterFormModal
          initialCenter={centerModalState.editing}
          onSave={handleSaveCenter}
          onClose={() => setCenterModalState({ open: false, editing: null })}
        />
      )}

      {childModalState.open && activeCenter && (
        <ChildIntakeModal
          center={activeCenter}
          allCenters={centers}
          allChildren={childrenRecords}
          allAttendance={attendanceRecords}
          initialChild={childModalState.editing}
          siblingTemplate={childModalState.siblingTemplate}
          defaultBeneficiaryType={childModalState.defaultType}
          initialStep={childModalState.initialStep}
          onSave={handleSaveChild}
          onClose={() =>
            setChildModalState({
              open: false,
              editing: null,
              siblingTemplate: null,
              defaultType: 'ORIGINAL',
              initialStep: 1,
            })
          }
        />
      )}

      {rollForwardCenter && (
        <RollForwardModal
          center={rollForwardCenter}
          centerChildren={childrenRecords.filter((c) => c.centerId === rollForwardCenter.id)}
          allChildren={childrenRecords}
          allAttendance={attendanceRecords}
          onClose={() => setRollForwardCenter(null)}
          onConfirmRollForward={handleRollForwardConfirm}
        />
      )}

      {reEnrollOpen && activeCenter && (
        <ReEnrollChildrenModal
          targetCenter={activeCenter}
          targetCenterChildren={activeCenterChildren}
          allCenters={centers}
          allChildren={childrenRecords}
          allAttendance={attendanceRecords}
          onClose={() => setReEnrollOpen(false)}
          onConfirmReEnroll={handleReEnrollConfirm}
        />
      )}

      {helpOpen && (
        <HelpGuideModal
          language={(settings.helpLanguage || 'en') as HelpLanguage}
          onChangeLanguage={(lang) => void handleUpdateSettings({ helpLanguage: lang })}
          onClose={() => setHelpOpen(false)}
        />
      )}

      {auditOpen && activeCenter && (
        <CompletenessAuditModal
          centerName={activeCenter.facilityName}
          childrenRecords={activeCenterChildren}
          allCenters={centers}
          allChildren={childrenRecords}
          activeCenterId={activeCenter.id}
          onFixChild={(childId, step) => {
            const target = activeCenterChildren.find((c) => c.id === childId);
            setAuditOpen(false);
            if (target) {
              setChildModalState({
                open: true,
                editing: target,
                siblingTemplate: null,
                defaultType: target.beneficiaryType,
                initialStep: step,
              });
            }
          }}
          onClose={() => setAuditOpen(false)}
        />
      )}

      {qrOpen && (
        <QrScannerModal
          allChildren={childrenRecords}
          onFoundChild={(child) => {
            setQrOpen(false);
            setActiveCenterId(child.centerId);
            setView('ROSTER');
            setChildModalState({
              open: true,
              editing: child,
              siblingTemplate: null,
              defaultType: child.beneficiaryType,
              initialStep: 4,
            });
          }}
          onClose={() => setQrOpen(false)}
        />
      )}

      {excelMergeOpen && (
        <ExcelMergeModal
          centers={centers}
          childrenRecords={childrenRecords}
          defaultCenterId={activeCenterId}
          onClose={() => setExcelMergeOpen(false)}
          onCreateQuickCenter={handleSaveCenter}
          onCommitMerge={handleCommitExcelMerge}
        />
      )}

      {privacyReviewOpen && (
        <DataPrivacyAgreementModal
          mode="review"
          appVersion={appVersion}
          acceptedAt={settings.privacyAcceptedAt}
          acceptedBy={settings.privacyAcceptedBy}
          acceptedVersion={settings.privacyAgreementVersion}
          onClose={() => setPrivacyReviewOpen(false)}
        />
      )}

      {/* Custom In-App Confirmation Dialog (Zero window.confirm) */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
              {confirmDialog.title}
            </h3>
            <p className="mt-2 text-sm text-[#4B5669] dark:text-[#9AA7BC] leading-relaxed">
              {confirmDialog.message}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDialog.onConfirm()}
                className={`rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer ${
                  confirmDialog.danger
                    ? 'bg-[#D32F2F] hover:bg-[#B71C1C]'
                    : 'bg-[#2962B2] hover:bg-[#215195]'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Actionable 8-Second Undo Toast */}
      {undoToast && (
        <div
          role="status"
          className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] sm:max-w-lg flex items-center gap-3 rounded-xl border border-[#6B9E2E] bg-[#163011] dark:bg-[#1B3A15] text-[#F1FCE6] px-4 py-3 text-xs font-semibold shadow-xl"
        >
          <CheckCircle2 className="w-4 h-4 text-[#A8D96B] shrink-0" />
          <span className="leading-snug">{undoToast.message}</span>
          <button
            type="button"
            onClick={() => {
              const fn = undoToast.onUndo;
              setUndoToast(null);
              void fn();
            }}
            className="inline-flex items-center gap-1 rounded-md bg-[#6B9E2E] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#5A8726] shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Undo
          </button>
          <button
            type="button"
            onClick={() => setUndoToast(null)}
            className="p-1 rounded-md hover:bg-white/15 shrink-0 cursor-pointer"
            aria-label="Dismiss undo notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Color-Coded Global Success / Error / Warning / Info Toast */}
      {toast && !undoToast && (
        <ToastNotification
          variant={toast.variant}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
