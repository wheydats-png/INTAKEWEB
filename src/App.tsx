/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  FileText,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { BackupSecurityView } from './components/BackupSecurityView';
import { BatchWeighingView } from './components/BatchWeighingView';
import { BnisTrackerView } from './components/BnisTrackerView';
import { CenterFormModal } from './components/CenterFormModal';
import { CenterRosterView } from './components/CenterRosterView';
import { ChildIntakeModal } from './components/ChildIntakeModal';
import { CompletenessAuditModal } from './components/CompletenessAuditModal';
import { DashboardView } from './components/DashboardView';
import { DocumentStudioView } from './components/DocumentStudioView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PinLockScreen } from './components/PinLockScreen';
import { QrScannerModal } from './components/QrScannerModal';
import { buildSampleRegion12Center } from './data/sampleCenter';
import { DEFAULT_SETTINGS, storageAdapter } from './storage/storageAdapter';
import {
  AppSettings,
  BackupPayload,
  BeneficiaryType,
  Center,
  ChildRecord,
  LocalSnapshot,
  SystemUpdateCheckResult,
} from './types/bnis';
import { beneficiaryTypeLabel, formatChildIntakeName } from './utils/formatters';
import { PdfDocumentType, generateOfficialPdf } from './utils/pdfStudio';
import { APP_VERSION, checkForSystemUpdates } from './utils/updater';

type WorkspaceView = 'DASHBOARD' | 'ROSTER' | 'BATCH_WEIGHING' | 'BNIS_TRACKER' | 'DOCUMENT_STUDIO' | 'BACKUP';

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [centers, setCenters] = useState<Center[]>([]);
  const [childrenRecords, setChildrenRecords] = useState<ChildRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [snapshots, setSnapshots] = useState<LocalSnapshot[]>([]);
  const [pinUnlocked, setPinUnlocked] = useState(false);

  const [appVersion, setAppVersion] = useState<string>(APP_VERSION);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateState, setUpdateState] = useState<SystemUpdateCheckResult | null>(null);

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
  const [auditOpen, setAuditOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Initial Offline DB Boot & Desktop Version Read
  useEffect(() => {
    let mounted = true;
    void storageAdapter.loadAll().then((data) => {
      if (!mounted) return;
      setCenters(data.centers);
      setChildrenRecords(data.children);
      setSettings(data.settings);
      setSnapshots(data.snapshots);
      if (!data.settings.pinEnabled) {
        setPinUnlocked(true);
      }
      setLoading(false);
    });
    if (window.bnisDesktop?.getAppVersion) {
      void window.bnisDesktop.getAppVersion().then((v) => {
        if (mounted && v) setAppVersion(v);
      });
    }
    return () => {
      mounted = false;
    };
  }, []);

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

  // Desktop Keyboard Shortcuts (Ctrl+N New Child/Center)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        if (activeCenter && (view === 'ROSTER' || view === 'BATCH_WEIGHING' || view === 'BNIS_TRACKER')) {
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
  }, [activeCenter, view]);

  // Persistence Handlers
  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const next: AppSettings = { ...settings, ...patch };
    setSettings(next);
    await storageAdapter.saveSettings(next);
  };

  const handleCheckForUpdates = async (customUrl?: string) => {
    setCheckingUpdate(true);
    try {
      const feedUrl = customUrl !== undefined ? customUrl : settings.updateFeedUrl;
      const result = await checkForSystemUpdates(feedUrl);
      setUpdateState(result);
      await handleUpdateSettings({ lastUpdateCheckAt: result.checkedAt });
      if (result.status === 'update-available') {
        notify(`Update available: v${result.latestVersion}! Open Settings to upgrade in-place.`);
      } else if (result.status === 'pwa-ready') {
        notify('A new build is ready. Open Settings to apply without losing data.');
      } else if (result.status === 'up-to-date') {
        notify(`BNIS Intake v${result.currentVersion} is up to date.`);
      } else if (result.status === 'offline') {
        notify('Offline: connect briefly to check for system updates.');
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleSaveCenter = async (center: Center) => {
    await storageAdapter.saveCenter(center);
    setCenters((prev) => {
      const exists = prev.some((c) => c.id === center.id);
      return exists ? prev.map((c) => (c.id === center.id ? center : c)) : [center, ...prev];
    });
    setActiveCenterId(center.id);
    notify(`Saved facility: ${center.facilityName}`);
  };

  const handleDeleteCenter = (center: Center) => {
    const childCount = childrenRecords.filter((c) => c.centerId === center.id).length;
    setConfirmDialog({
      title: `Delete ${center.facilityName}?`,
      message: `This permanently removes this center and all ${childCount} encoded beneficiary record(s) inside it. You can export a JSON backup first if needed.`,
      confirmLabel: 'Delete Center',
      danger: true,
      onConfirm: async () => {
        const childIds = childrenRecords.filter((c) => c.centerId === center.id).map((c) => c.id);
        await storageAdapter.deleteCenter(center.id, childIds);
        setCenters((prev) => prev.filter((c) => c.id !== center.id));
        setChildrenRecords((prev) => prev.filter((c) => c.centerId !== center.id));
        if (activeCenterId === center.id) {
          setActiveCenterId(null);
          setView('DASHBOARD');
        }
        setConfirmDialog(null);
        notify(`Deleted center: ${center.facilityName}`);
      },
    });
  };

  const handleSaveChild = async (child: ChildRecord) => {
    await storageAdapter.saveChild(child);
    setChildrenRecords((prev) => {
      const exists = prev.some((c) => c.id === child.id);
      return exists ? prev.map((c) => (c.id === child.id ? child : c)) : [...prev, child];
    });
    notify(`Saved ${formatChildIntakeName(child)} (${beneficiaryTypeLabel(child.beneficiaryType)})`);
  };

  const handleSaveChildrenBulk = async (updated: ChildRecord[]) => {
    await storageAdapter.saveChildrenBulk(updated);
    const map = new Map(updated.map((u) => [u.id, u]));
    setChildrenRecords((prev) => prev.map((c) => map.get(c.id) || c));
    notify(`Saved measurements for ${updated.length} child record(s).`);
  };

  const handleChangeChildStatus = async (child: ChildRecord, nextType: BeneficiaryType) => {
    const updated: ChildRecord = {
      ...child,
      beneficiaryType: nextType,
      updatedAt: new Date().toISOString(),
    };
    await storageAdapter.saveChild(updated);
    setChildrenRecords((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    notify(`Moved ${formatChildIntakeName(child)} to ${beneficiaryTypeLabel(nextType)} list.`);
  };

  const handleToggleBnisEncoded = async (child: ChildRecord) => {
    const updated: ChildRecord = {
      ...child,
      bnisEncoded: !child.bnisEncoded,
      updatedAt: new Date().toISOString(),
    };
    await storageAdapter.saveChild(updated);
    setChildrenRecords((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleDeleteChild = (child: ChildRecord) => {
    setConfirmDialog({
      title: 'Delete Beneficiary Record?',
      message: `Remove ${formatChildIntakeName(child)} (${child.childCode}) from this center masterlist?`,
      confirmLabel: 'Delete Record',
      danger: true,
      onConfirm: async () => {
        await storageAdapter.deleteChild(child.id);
        setChildrenRecords((prev) => prev.filter((c) => c.id !== child.id));
        setConfirmDialog(null);
        notify(`Deleted ${formatChildIntakeName(child)}.`);
      },
    });
  };

  const handleLoadSampleCenter = async () => {
    const { center, children } = buildSampleRegion12Center();
    await storageAdapter.saveCenter(center);
    await storageAdapter.saveChildrenBulk(children);
    setCenters((prev) => [center, ...prev]);
    setChildrenRecords((prev) => [...prev, ...children]);
    setActiveCenterId(center.id);
    setView('ROSTER');
    notify('Loaded Sample Region XII Center (Koronadal City · 24 children).');
  };

  const handleQuickPrintList = async (listType: BeneficiaryType) => {
    if (!activeCenter) return;
    const map: Record<BeneficiaryType, PdfDocumentType> = {
      ORIGINAL: 'ORIGINAL_MASTERLIST',
      ADDITIONAL: 'ADDITIONAL_LIST',
      REPLACEMENT: 'REPLACEMENT_LIST',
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
    notify(`Downloaded ${res.filename}`);
  };

  const handleExportBackup = () => {
    const payload: BackupPayload = {
      app: 'BNIS Intake DSWD XII',
      schemaVersion: settings.schemaVersion,
      exportedAt: new Date().toISOString(),
      centers,
      children: childrenRecords,
      settings: {
        defaultPaperSize: settings.defaultPaperSize,
        customLogoDataUrl: settings.customLogoDataUrl,
        lguLogoDataUrl: settings.lguLogoDataUrl,
        bagongPilipinasLogoDataUrl: settings.bagongPilipinasLogoDataUrl,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BNIS_Intake_DSWD12_Backup_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    void handleUpdateSettings({ lastBackupAt: payload.exportedAt });
    notify('Exported full JSON backup.');
  };

  const handleImportBackup = async (payload: BackupPayload, mode: 'merge' | 'replace') => {
    const res = await storageAdapter.importBackup(payload, mode, centers, childrenRecords);
    setCenters(res.centers);
    setChildrenRecords(res.children);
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
    notify(
      mode === 'merge'
        ? `Merged backup (${res.centers.length} centers, ${res.children.length} children total).`
        : `Restored backup (${res.centers.length} centers, ${res.children.length} children).`
    );
  };

  const handleCreateSnapshot = async (reason: string) => {
    await storageAdapter.createSnapshot(reason, centers, childrenRecords);
    const reloaded = await storageAdapter.loadAll();
    setSnapshots(reloaded.snapshots);
    notify('Local recovery snapshot created.');
  };

  // Loading Splash
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F5FA] dark:bg-[#11161F]">
        <div className="text-center space-y-2">
          <p className="text-base font-bold text-[#2962B2] dark:text-[#8FB8FF]">
            BNIS Intake <span className="font-mono-num text-xs opacity-75">v{appVersion}</span>
          </p>
          <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">Opening offline database...</p>
        </div>
      </div>
    );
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

  const hasPendingUpdate =
    updateState?.status === 'update-available' || updateState?.status === 'pwa-ready';

  // Breadcrumb Trail
  const breadcrumb = (() => {
    switch (view) {
      case 'DASHBOARD':
        return 'Centers Dashboard';
      case 'ROSTER':
        return `Centers / ${activeCenter?.facilityName || 'Roster'}`;
      case 'BATCH_WEIGHING':
        return `${activeCenter?.facilityName || 'Center'} / Batch Weighing`;
      case 'BNIS_TRACKER':
        return `${activeCenter?.facilityName || 'Center'} / BNIS Portal Tracker`;
      case 'DOCUMENT_STUDIO':
        return 'Document Studio (PDF & Excel)';
      case 'BACKUP':
        return 'Settings, Updates & Security';
    }
  })();

  const renderSidebarNav = (mobile = false) => (
    <div className="flex flex-col h-full">
      {/* Brand Wordmark */}
      <div className="h-14 px-4 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between gap-2 shrink-0">
        {(!sidebarCollapsed || mobile) && (
          <button
            type="button"
            onClick={() => {
              setView('DASHBOARD');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2 text-base font-bold tracking-tight text-[#2962B2] dark:text-[#8FB8FF] whitespace-nowrap cursor-pointer"
          >
            <span>BNIS Intake</span>
            <span className="text-[10px] font-mono-num font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
              v{appVersion}
            </span>
          </button>
        )}
        {mobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Main Navigation Links */}
      <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
        {(
          [
            { id: 'DASHBOARD', label: 'Centers Dashboard', icon: LayoutDashboard },
            { id: 'DOCUMENT_STUDIO', label: 'Document Studio', icon: FileText },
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
              className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#DCE9FF] text-[#0A2454] dark:bg-[#1A335C] dark:text-[#DCE9FF]'
                  : 'text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] hover:text-[#141923] dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                {(!sidebarCollapsed || mobile) && <span className="truncate">{item.label}</span>}
              </span>
              {item.id === 'BACKUP' && hasPendingUpdate && (!sidebarCollapsed || mobile) && (
                <span className="w-2 h-2 rounded-full bg-[#6B9E2E] shrink-0" title="Update available" />
              )}
            </button>
          );
        })}

        {/* Quick Global QR Scanner */}
        <button
          type="button"
          onClick={() => {
            setQrOpen(true);
            setMobileMenuOpen(false);
          }}
          title="Scan Student QR / Barcode"
          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] hover:text-[#141923] dark:hover:text-white whitespace-nowrap cursor-pointer"
        >
          <QrCode className="w-4 h-4 shrink-0 text-[#6B9E2E] dark:text-[#A8D96B]" />
          {(!sidebarCollapsed || mobile) && <span className="truncate">QR Weighing Scanner</span>}
        </button>

        {/* Encoded Centers Quick Switcher */}
        {(!sidebarCollapsed || mobile) && centers.length > 0 && (
          <div className="pt-4 mt-3 border-t border-[#CBD5E4]/70 dark:border-[#2D394D]">
            <p className="px-3 mb-2 text-[11px] font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
              Centers ({centers.length})
            </p>
            <div className="space-y-1">
              {centers.map((ct) => {
                const isSelected = activeCenterId === ct.id && (view === 'ROSTER' || view === 'BATCH_WEIGHING' || view === 'BNIS_TRACKER');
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
                    className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#2962B2] text-white font-semibold'
                        : 'text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Building2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      <span className="truncate">{ct.facilityName}</span>
                    </span>
                    <span className="font-mono-num text-[11px] opacity-80 shrink-0">{cnt}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Bottom Controls: Check for Updates, PWA Install, Theme & PIN Lock */}
      <div className="p-3 border-t border-[#CBD5E4] dark:border-[#2D394D] space-y-2 shrink-0">
        {(!sidebarCollapsed || mobile) && <PWAInstallButton compact />}

        <button
          type="button"
          disabled={checkingUpdate}
          onClick={() => {
            setView('BACKUP');
            setMobileMenuOpen(false);
            void handleCheckForUpdates();
          }}
          title="Check for System Updates"
          className={`w-full flex items-center justify-center gap-2 rounded-lg border py-2 px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
            hasPendingUpdate
              ? 'border-[#6B9E2E] bg-[#E1F3C6]/60 dark:bg-[#243812] text-[#1F3806] dark:text-[#E1F3C6]'
              : 'border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735]'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${checkingUpdate ? 'animate-spin' : ''}`} />
          {(!sidebarCollapsed || mobile) && (
            <span className="truncate">
              {checkingUpdate
                ? 'Checking...'
                : hasPendingUpdate
                ? 'Update Available!'
                : 'Check for Updates'}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] py-1.5 px-2 text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
            title="Toggle Light / Dark Theme"
          >
            {settings.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {(!sidebarCollapsed || mobile) && <span>{settings.theme === 'dark' ? 'Light' : 'Dark'}</span>}
          </button>

          {settings.pinEnabled && (
            <button
              type="button"
              onClick={() => setPinUnlocked(false)}
              className="p-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#2962B2] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
              title="Lock Screen with PIN"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F2F5FA] dark:bg-[#11161F] text-[#141923] dark:text-[#EDF2FA]">
      {/* Desktop Left Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col border-r border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shrink-0 transition-all duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-16' : 'w-64'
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
        {/* Clean Single-Row Top Bar (Breadcrumb + Software Version Awareness + Primary CTA) */}
        <header className="no-print h-14 px-4 sm:px-6 border-b border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-sm font-semibold text-[#141923] dark:text-[#EDF2FA] truncate">
              {breadcrumb}
            </h1>
            <button
              type="button"
              onClick={() => setView('BACKUP')}
              title={`BNIS Intake Version ${appVersion} — Click to check for system updates`}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-mono-num font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                hasPendingUpdate
                  ? 'border-[#6B9E2E] bg-[#E1F3C6] text-[#1F3806] dark:bg-[#243812] dark:text-[#E1F3C6]'
                  : 'border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-[#4B5669] dark:text-[#9AA7BC] hover:border-[#2962B2] hover:text-[#2962B2]'
              }`}
            >
              <span>v{appVersion}</span>
              {hasPendingUpdate && <span className="font-sans text-[10px]">· Update</span>}
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeCenter && (view === 'ROSTER' || view === 'BATCH_WEIGHING' || view === 'BNIS_TRACKER') ? (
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#215195] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Encode Child (Ctrl+N)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCenterModalState({ open: true, editing: null })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#215195] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Center
              </button>
            )}
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 p-5 sm:p-6 max-w-[1600px] w-full mx-auto">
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
              onOpenBackup={() => setView('BACKUP')}
              onOpenDocumentStudio={(id) => {
                if (id) setActiveCenterId(id);
                setView('DOCUMENT_STUDIO');
              }}
            />
          )}

          {view === 'ROSTER' && activeCenter && (
            <CenterRosterView
              center={activeCenter}
              childrenRecords={activeCenterChildren}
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
                  defaultType: templateChild.beneficiaryType === 'DROP_OUT' ? 'ORIGINAL' : templateChild.beneficiaryType,
                  initialStep: 1,
                })
              }
              onChangeStatus={handleChangeChildStatus}
              onDeleteChild={handleDeleteChild}
              onOpenBatchWeighing={() => setView('BATCH_WEIGHING')}
              onOpenBnisTracker={() => setView('BNIS_TRACKER')}
              onOpenAudit={() => setAuditOpen(true)}
              onOpenQrScanner={() => setQrOpen(true)}
              onQuickPrintList={(t) => void handleQuickPrintList(t)}
              onOpenDocumentStudio={() => setView('DOCUMENT_STUDIO')}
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
              onNotify={notify}
            />
          )}

          {view === 'BACKUP' && (
            <BackupSecurityView
              centers={centers}
              childrenRecords={childrenRecords}
              settings={settings}
              snapshots={snapshots}
              appVersion={appVersion}
              updateState={updateState}
              checkingUpdate={checkingUpdate}
              onCheckForUpdates={handleCheckForUpdates}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onCreateSnapshot={handleCreateSnapshot}
              onUpdateSettings={handleUpdateSettings}
              onLockNow={() => setPinUnlocked(false)}
              onLoadSampleCenter={() => void handleLoadSampleCenter()}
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

      {auditOpen && activeCenter && (
        <CompletenessAuditModal
          centerName={activeCenter.facilityName}
          childrenRecords={activeCenterChildren}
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

      {/* Toast Feedback */}
      {toast && (
        <div className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-[#141923] dark:bg-[#EDF2FA] text-white dark:text-[#141923] px-4 py-2.5 text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
