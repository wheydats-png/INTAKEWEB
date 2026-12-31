import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FileText,
  FolderOpen,
  Lock,
  Package,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import licenseDocRaw from '../../electron/assets/docs/LICENSE.txt?raw';
import privacyDocRaw from '../../electron/assets/docs/DATA-PRIVACY-AGREEMENT.txt?raw';
import readmeDocRaw from '../../electron/assets/docs/README-INSTALLATION.txt?raw';
import securityDocRaw from '../../electron/assets/docs/SECURITY-AND-ENCRYPTION.txt?raw';
import thirdPartyDocRaw from '../../electron/assets/docs/THIRD-PARTY-LICENSES.txt?raw';
import { DesktopPackageInfo } from '../types/bnis';

interface PackageResourcesPanelProps {
  appVersion: string;
  onNotify: (msg: string) => void;
}

type DocId = 'privacy' | 'license' | 'third-party' | 'security' | 'readme';

const BUNDLED_DOCS: Record<DocId, { name: string; label: string; content: string }> = {
  privacy: {
    name: 'DATA-PRIVACY-AGREEMENT.txt',
    label: 'Data Privacy & Confidentiality Agreement (RA 10173)',
    content: privacyDocRaw,
  },
  license: {
    name: 'LICENSE.txt',
    label: 'Official Software License (DSWD XII)',
    content: licenseDocRaw,
  },
  'third-party': {
    name: 'THIRD-PARTY-LICENSES.txt',
    label: 'Third-Party Open-Source Licenses',
    content: thirdPartyDocRaw,
  },
  security: {
    name: 'SECURITY-AND-ENCRYPTION.txt',
    label: 'Encryption & Data Privacy Specification',
    content: securityDocRaw,
  },
  readme: {
    name: 'README-INSTALLATION.txt',
    label: 'Installation, File Locations & Uninstall Guide',
    content: readmeDocRaw,
  },
};

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PackageResourcesPanel: React.FC<PackageResourcesPanelProps> = ({
  appVersion,
  onNotify,
}) => {
  const [pkgInfo, setPkgInfo] = useState<DesktopPackageInfo | null>(null);
  const [viewerDoc, setViewerDoc] = useState<{
    name: string;
    label: string;
    path?: string;
    content: string;
  } | null>(null);
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [launchingUninstaller, setLaunchingUninstaller] = useState(false);

  const isElectronDesktop = Boolean(window.bnisDesktop?.isElectron);

  useEffect(() => {
    if (!window.bnisDesktop?.getPackageInfo) return;
    void window.bnisDesktop.getPackageInfo().then((info) => {
      setPkgInfo(info);
    });
  }, []);

  const handleOpenLocation = async (
    target:
      | 'install-dir'
      | 'resources-dir'
      | 'licenses-dir'
      | 'data-dir'
      | 'license-file'
      | 'third-party-licenses'
      | 'security-doc'
      | 'readme-doc'
      | 'privacy-doc'
  ) => {
    if (!window.bnisDesktop?.openSystemLocation) {
      onNotify(
        'File Explorer path finder is available in the installed Windows Desktop (.exe) version. You can view all software licenses and specs below.'
      );
      return;
    }
    const res = await window.bnisDesktop.openSystemLocation(target);
    if (!res.ok) {
      onNotify(`Could not open folder: ${res.message || 'Location unavailable.'}`);
    }
  };

  const handleCopyPath = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onNotify(`Copied ${label} path to clipboard.`);
    } catch {
      onNotify('Could not copy path automatically.');
    }
  };

  const handleOpenDocViewer = async (docId: DocId) => {
    if (window.bnisDesktop?.readLicenseDocument) {
      const res = await window.bnisDesktop.readLicenseDocument(docId);
      if (res.ok && res.content) {
        setViewerDoc({
          name: res.name || BUNDLED_DOCS[docId].name,
          label: res.label || BUNDLED_DOCS[docId].label,
          path: res.path,
          content: res.content,
        });
        return;
      }
    }
    setViewerDoc({
      name: BUNDLED_DOCS[docId].name,
      label: BUNDLED_DOCS[docId].label,
      content: BUNDLED_DOCS[docId].content,
    });
  };

  const handleLaunchUninstaller = async () => {
    if (!window.bnisDesktop?.launchUninstaller) {
      onNotify(
        'To uninstall the Windows app, run "Uninstall BNIS Intake.exe" from the installation folder or open Windows Settings -> Apps.'
      );
      setConfirmUninstall(false);
      return;
    }
    setLaunchingUninstaller(true);
    try {
      const res = await window.bnisDesktop.launchUninstaller();
      onNotify(res.message);
      if (!res.ok) {
        setConfirmUninstall(false);
      }
    } finally {
      setLaunchingUninstaller(false);
    }
  };

  const pathRows: {
    id: string;
    label: string;
    value: string;
    target: 'install-dir' | 'resources-dir' | 'licenses-dir' | 'data-dir';
    actionLabel: string;
  }[] = [
    {
      id: 'install',
      label: 'Application Install Folder',
      value: pkgInfo?.installDir || '%LOCALAPPDATA%\\Programs\\BNIS Intake\\ (Windows Setup)',
      target: 'install-dir',
      actionLabel: 'Open File Location',
    },
    {
      id: 'resources',
      label: 'Protected Resources (app.asar)',
      value: pkgInfo?.resourcesDir || '%LOCALAPPDATA%\\Programs\\BNIS Intake\\resources\\',
      target: 'resources-dir',
      actionLabel: 'Open Resources',
    },
    {
      id: 'licenses',
      label: 'Licenses & Security Docs',
      value: pkgInfo?.docsDir || '%LOCALAPPDATA%\\Programs\\BNIS Intake\\resources\\licenses\\',
      target: 'licenses-dir',
      actionLabel: 'Open Licenses',
    },
    {
      id: 'vault',
      label: 'Encrypted Data Vault (%APPDATA%)',
      value: pkgInfo?.dbPath || '%APPDATA%\\BNISIntake\\bnis-intake.db (AES-256-GCM)',
      target: 'data-dir',
      actionLabel: 'Open Vault Folder',
    },
  ];

  const docRows: {
    id: DocId;
    name: string;
    label: string;
    openTarget: 'privacy-doc' | 'license-file' | 'third-party-licenses' | 'security-doc' | 'readme-doc';
    sizeBytes: number;
  }[] = [
    {
      id: 'privacy',
      name: 'DATA-PRIVACY-AGREEMENT.txt',
      label: 'Data Privacy & Confidentiality Agreement (RA 10173)',
      openTarget: 'privacy-doc',
      sizeBytes:
        pkgInfo?.licenseFiles.find((d) => d.id === 'privacy')?.sizeBytes ||
        BUNDLED_DOCS.privacy.content.length,
    },
    {
      id: 'license',
      name: 'LICENSE.txt',
      label: 'Official Software License (DSWD Field Office XII)',
      openTarget: 'license-file',
      sizeBytes:
        pkgInfo?.licenseFiles.find((d) => d.id === 'license')?.sizeBytes ||
        BUNDLED_DOCS.license.content.length,
    },
    {
      id: 'third-party',
      name: 'THIRD-PARTY-LICENSES.txt',
      label: 'Third-Party Open-Source Software Attributions',
      openTarget: 'third-party-licenses',
      sizeBytes:
        pkgInfo?.licenseFiles.find((d) => d.id === 'third-party')?.sizeBytes ||
        BUNDLED_DOCS['third-party'].content.length,
    },
    {
      id: 'security',
      name: 'SECURITY-AND-ENCRYPTION.txt',
      label: 'AES-256-GCM Encryption & RA 10173 Protection Spec',
      openTarget: 'security-doc',
      sizeBytes:
        pkgInfo?.licenseFiles.find((d) => d.id === 'security')?.sizeBytes ||
        BUNDLED_DOCS.security.content.length,
    },
    {
      id: 'readme',
      name: 'README-INSTALLATION.txt',
      label: 'Installation Paths, File Location & Uninstall Guide',
      openTarget: 'readme-doc',
      sizeBytes:
        pkgInfo?.licenseFiles.find((d) => d.id === 'readme')?.sizeBytes ||
        BUNDLED_DOCS.readme.content.length,
    },
  ];

  return (
    <section className="java-panel overflow-hidden">
      <div className="px-4 py-2.5 java-panel-header flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-[#1E4D8C] dark:text-[#6DA3F5]" />
          <h3 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
            Installed Package, File Path Finder, Resources, Licenses &amp; Uninstaller
          </h3>
        </div>
        <span className="text-xs font-mono-num font-semibold text-[#425066] dark:text-[#B0B8C5]">
          Package v{pkgInfo?.appVersion || appVersion} ·{' '}
          {isElectronDesktop ? 'Windows Desktop' : 'Web / Offline PWA'}
        </span>
      </div>

      <div className="p-4 sm:p-5 space-y-5 bg-[#F7F9FC] dark:bg-[#181F2B]">
        {/* Quick Desktop Tip Strip */}
        <div className="border border-[#9AA7BA] dark:border-[#35435A] bg-[#EDF1F7] dark:bg-[#151B26] px-3.5 py-2.5 text-xs text-[#1C1E21] dark:text-[#E4E6EB] flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Windows Right-Click File Finder:</strong> Right-click the{' '}
            <strong>BNIS Intake (DSWD XII)</strong> Desktop or Start Menu shortcut and choose{' '}
            <strong>&ldquo;Open file location&rdquo;</strong> — or right-click anywhere inside the desktop app and select{' '}
            <strong>System &amp; File Location</strong> — to inspect{' '}
            <span className="font-mono-num">resources\app.asar</span>, licenses, and{' '}
            <span className="font-mono-num">Uninstall BNIS Intake.exe</span>.
          </span>
        </div>

        {/* 1. File Path Finder Table */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#425066] dark:text-[#B0B8C5]">
            1. System File Path Finder &amp; Installed Directories
          </h4>
          <div className="overflow-x-auto border border-[#9AA7BA] dark:border-[#35435A]">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th className="w-56">Directory / Component</th>
                  <th>Resolved System Path</th>
                  <th className="w-56 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pathRows.map((row) => (
                  <tr key={row.id}>
                    <td className="font-semibold text-[#1C1E21] dark:text-[#E4E6EB] whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="font-mono-num text-xs text-[#425066] dark:text-[#B0B8C5] break-all">
                      {row.value}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleOpenLocation(row.target)}
                          className="inline-flex items-center gap-1 java-btn px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-[#1E4D8C] dark:text-[#6DA3F5]" />
                          {row.actionLabel}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyPath(row.value, row.label)}
                          className="inline-flex items-center gap-1 java-btn px-2 py-1 text-xs font-semibold cursor-pointer"
                          title="Copy Path"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 2. Encryption & Package Hardening Verification Matrix */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#425066] dark:text-[#B0B8C5]">
            2. Encryption &amp; Package Protection Verification
          </h4>
          <div className="overflow-x-auto border border-[#9AA7BA] dark:border-[#35435A]">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th className="w-60">Protection Layer</th>
                  <th>Technical Specification</th>
                  <th className="w-36 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-semibold">Database Encryption At Rest</td>
                  <td className="text-[#425066] dark:text-[#B0B8C5]">
                    AES-256-GCM per-record encryption with fresh 96-bit random IV, 128-bit GCM auth tag &amp; AAD binding
                  </td>
                  <td className="text-center">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold bg-[#D8F3E4] text-[#126639] dark:bg-[#123624] dark:text-[#7BE0A8]">
                      <ShieldCheck className="w-3.5 h-3.5" /> Active
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold">Key Sealing &amp; Blinded Indexes</td>
                  <td className="text-[#425066] dark:text-[#B0B8C5]">
                    {pkgInfo?.encryptionStatus?.keyProtection || 'Windows DPAPI (safeStorage) + AES-256-GCM'} · HKDF HMAC-SHA256 blinded SQLite indexes
                  </td>
                  <td className="text-center">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold bg-[#D8F3E4] text-[#126639] dark:bg-[#123624] dark:text-[#7BE0A8]">
                      <Lock className="w-3.5 h-3.5" /> Sealed
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="font-semibold">Application Archive (ASAR)</td>
                  <td className="text-[#425066] dark:text-[#B0B8C5]">
                    Compiled application code sealed inside <span className="font-mono-num">resources\app.asar</span> with Context Isolation, Chromium Sandbox, strict CSP, and production DevTools lockout
                  </td>
                  <td className="text-center">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold bg-[#D8F3E4] text-[#126639] dark:bg-[#123624] dark:text-[#7BE0A8]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {pkgInfo?.asarProtected ? 'ASAR Sealed' : 'Configured'}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Software Licenses & Bundled Resources */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#425066] dark:text-[#B0B8C5]">
            3. Software Licenses, Legal Notices &amp; Documentation Resources
          </h4>
          <div className="overflow-x-auto border border-[#9AA7BA] dark:border-[#35435A]">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th className="w-60">File Name</th>
                  <th>Description</th>
                  <th className="w-24 text-right">Size</th>
                  <th className="w-52 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {docRows.map((doc) => (
                  <tr key={doc.id}>
                    <td className="font-mono-num font-semibold text-[#1C1E21] dark:text-[#E4E6EB] whitespace-nowrap">
                      {doc.name}
                    </td>
                    <td className="text-[#425066] dark:text-[#B0B8C5]">{doc.label}</td>
                    <td className="text-right font-mono-num text-xs text-[#425066] dark:text-[#B0B8C5] whitespace-nowrap">
                      {formatFileSize(doc.sizeBytes)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleOpenDocViewer(doc.id)}
                          className="inline-flex items-center gap-1 java-btn-primary px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          View
                        </button>
                        {isElectronDesktop && (
                          <button
                            type="button"
                            onClick={() => void handleOpenLocation(doc.openTarget)}
                            className="inline-flex items-center gap-1 java-btn px-2 py-1 text-xs font-semibold cursor-pointer"
                            title="Reveal file in Windows File Explorer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            Locate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {pkgInfo?.runtimeLicenses?.map((rt) => (
                  <tr key={rt.name}>
                    <td className="font-mono-num font-semibold text-[#1C1E21] dark:text-[#E4E6EB] whitespace-nowrap">
                      {rt.name}
                    </td>
                    <td className="text-[#425066] dark:text-[#B0B8C5]">
                      Bundled Electron / Chromium Runtime Open-Source License
                    </td>
                    <td className="text-right font-mono-num text-xs text-[#425066] dark:text-[#B0B8C5] whitespace-nowrap">
                      {formatFileSize(rt.sizeBytes)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleOpenLocation('install-dir')}
                        className="inline-flex items-center gap-1 java-btn px-2.5 py-1 text-xs font-semibold cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Open Folder
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4. Official Windows Uninstaller Control */}
        <div className="border border-[#C98F8F] dark:border-[#6E2D2D] bg-[#FFF5F5] dark:bg-[#2B1517] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 max-w-2xl">
            <p className="text-xs font-bold text-[#991B1B] dark:text-[#FF9494] flex items-center gap-1.5">
              <Trash2 className="w-3.5 h-3.5" />
              Official Windows Uninstaller (Uninstall BNIS Intake.exe)
            </p>
            <p className="text-xs text-[#556070] dark:text-[#D5DCE6]">
              Installed via Windows Setup registers in <strong>Settings &rarr; Apps</strong>, creates{' '}
              <strong>Start Menu &rarr; DSWD Region XII &rarr; Uninstall BNIS Intake</strong>, and places{' '}
              <span className="font-mono-num">Uninstall BNIS Intake.exe</span> in the app folder. Uninstalling safely preserves your encrypted{' '}
              <span className="font-mono-num">%APPDATA%\BNISIntake\</span> database.
            </p>
          </div>

          {!confirmUninstall ? (
            <button
              type="button"
              onClick={() => setConfirmUninstall(true)}
              className="inline-flex items-center gap-1.5 java-btn px-3 py-1.5 text-xs font-semibold text-[#B71C1C] dark:text-[#FF9494] cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Launch Windows Uninstaller
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={launchingUninstaller}
                onClick={() => void handleLaunchUninstaller()}
                className="inline-flex items-center gap-1.5 border border-[#8E1515] bg-[#C62828] hover:bg-[#A61C1C] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {launchingUninstaller ? 'Launching...' : 'Confirm Launch Uninstaller'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmUninstall(false)}
                className="java-btn px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Classic Java Swing Document / License Viewer Modal */}
      {viewerDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setViewerDoc(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] java-panel shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 java-dialog-titlebar flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 shrink-0" />
                <span className="text-sm font-semibold truncate">
                  {viewerDoc.name} — {viewerDoc.label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setViewerDoc(null)}
                className="p-1 text-white/85 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close license viewer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {viewerDoc.path && (
              <div className="px-4 py-1.5 bg-[#EDF1F7] dark:bg-[#151B26] border-b border-[#BCC6D6] dark:border-[#2B364A] text-xs font-mono-num text-[#425066] dark:text-[#B0B8C5] truncate">
                Path: {viewerDoc.path}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-white dark:bg-[#11161F]">
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[#1C1E21] dark:text-[#E4E6EB]">
                {viewerDoc.content}
              </pre>
            </div>

            <div className="px-4 py-2.5 bg-[#EDF1F7] dark:bg-[#151B26] border-t border-[#BCC6D6] dark:border-[#2B364A] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyPath(viewerDoc.content, viewerDoc.name)}
                className="inline-flex items-center gap-1.5 java-btn px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Text
              </button>
              <button
                type="button"
                onClick={() => setViewerDoc(null)}
                className="java-btn-primary px-4 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
