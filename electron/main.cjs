const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, dialog, ipcMain, Menu, net, session, shell } = require('electron');
const db = require('./sqlite-db.cjs');

let mainWindow = null;
const GITHUB_REPO = 'wheydats-png/INTAKEWEB';
const DEFAULT_UPDATE_FEED_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=10`;
const FALLBACK_LATEST_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const FALLBACK_WEB_LATEST_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
const OFFICIAL_RELEASES_PREFIX = `https://github.com/${GITHUB_REPO}/releases`;

// Uses Electron's Chromium network stack (respects Windows system proxy, VPN & OS root certs)
function desktopFetch(url, options = {}) {
  if (net && typeof net.fetch === 'function') {
    return net.fetch(url, options);
  }
  return fetch(url, options);
}

function isSafeHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function compareSemver(current, candidate) {
  const parse = (v) =>
    String(v || '')
      .replace(/^v/i, '')
      .split('.')
      .map((p) => parseInt(p.replace(/\D.*$/, ''), 10) || 0);
  const a = parse(current);
  const b = parse(candidate);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (b[i] || 0) - (a[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function assertValidObject(val, label) {
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    throw new Error(`Invalid ${label} payload`);
  }
}

function assertValidId(val, label) {
  if (typeof val !== 'string' || !val.trim() || val.length > 100) {
    throw new Error(`Invalid ${label}`);
  }
}

function resolveAppIconPath() {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'icon.ico'),
        path.join(process.resourcesPath, 'icon.png'),
      ]
    : [
        path.resolve(__dirname, 'assets', 'icon.ico'),
        path.resolve(__dirname, 'assets', 'icon.png'),
        path.resolve(__dirname, '..', 'public', 'pwa-512x512.png'),
      ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'BNIS Intake — DSWD Region XII SFP CY 2026',
    icon: resolveAppIconPath(),
    backgroundColor: '#DCE2EC',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
      plugins: true,
    },
  });

  // Block untrusted external window popups and top-level navigations
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedDev = process.env.VITE_DEV_SERVER_URL || '';
    if (allowedDev && targetUrl.startsWith(allowedDev)) return;
    if (targetUrl.startsWith('file://')) return;
    event.preventDefault();
  });

  // Production protection: block raw DevTools / Inspect shortcuts in installed builds
  if (app.isPackaged) {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      const key = String(input.key || '').toLowerCase();
      if (
        key === 'f12' ||
        ((input.control || input.meta) && input.shift && (key === 'i' || key === 'j' || key === 'c'))
      ) {
        event.preventDefault();
      }
    });
  }

  // Native right-click context menu with File Path Finder, Resources, Licenses & Uninstaller access
  mainWindow.webContents.on('context-menu', (_event, params) => {
    const pkg = resolvePackageInfo();
    const menuTemplate = [];

    if (params.isEditable) {
      menuTemplate.push(
        { role: 'undo', enabled: params.editFlags.canUndo },
        { role: 'redo', enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { role: 'selectAll', enabled: params.editFlags.canSelectAll },
        { type: 'separator' }
      );
    } else if (params.selectionText && params.selectionText.trim()) {
      menuTemplate.push(
        { role: 'copy' },
        { type: 'separator' }
      );
    }

    menuTemplate.push({
      label: 'System & File Location',
      submenu: [
        {
          label: 'Open App Install Folder (File Path Finder)',
          click: () => void openAllowedSystemLocation('install-dir'),
        },
        {
          label: 'Open Resources Folder (app.asar & Licenses)',
          click: () => void openAllowedSystemLocation('resources-dir'),
        },
        {
          label: 'Open Software Licenses & Security Docs',
          click: () => void openAllowedSystemLocation('licenses-dir'),
        },
        {
          label: 'Open Encrypted Vault Folder (%APPDATA%)',
          click: () => void openAllowedSystemLocation('data-dir'),
        },
        { type: 'separator' },
        {
          label: pkg.uninstallerExists
            ? 'Launch Windows Uninstaller...'
            : 'Windows Uninstaller (Installed Setup Only)',
          enabled: pkg.uninstallerExists,
          click: () => {
            if (!mainWindow || mainWindow.isDestroyed()) return;
            void dialog
              .showMessageBox(mainWindow, {
                type: 'warning',
                buttons: ['Cancel', 'Launch Uninstaller'],
                defaultId: 0,
                cancelId: 0,
                title: 'Uninstall BNIS Intake',
                message: 'Launch the official BNIS Intake Windows Uninstaller?',
                detail:
                  'Your encrypted database inside %APPDATA%\\BNISIntake\\ will be preserved safely unless you remove it manually. BNIS Intake will close so Windows can uninstall cleanly.',
              })
              .then((res) => {
                if (res.response === 1) {
                  void launchApprovedUninstaller();
                }
              });
          },
        },
      ],
    });

    const contextMenu = Menu.buildFromTemplate(menuTemplate);
    contextMenu.popup({ window: mainWindow });
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function resolvePackageInfo() {
  const exePath = app.getPath('exe');
  const installDir = path.dirname(exePath);
  const resourcesDir = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
  const docsDir = app.isPackaged
    ? path.join(resourcesDir, 'licenses')
    : path.resolve(__dirname, 'assets', 'docs');
  const dbPath = db.getDbPath();
  const dataDir = path.dirname(dbPath);
  const asarPath = path.join(resourcesDir, 'app.asar');
  const asarProtected = app.isPackaged && fs.existsSync(asarPath);

  const uninstallerCandidates = [
    path.join(installDir, 'Uninstall BNIS Intake.exe'),
    path.join(installDir, 'uninstall.exe'),
  ];
  let uninstallerPath = uninstallerCandidates[0];
  let uninstallerExists = false;
  for (const candidate of uninstallerCandidates) {
    if (fs.existsSync(candidate)) {
      uninstallerPath = candidate;
      uninstallerExists = true;
      break;
    }
  }

  const docDefinitions = [
    { id: 'privacy', name: 'DATA-PRIVACY-AGREEMENT.txt', label: 'Data Privacy & Confidentiality Agreement (RA 10173)' },
    { id: 'license', name: 'LICENSE.txt', label: 'Official Software License (DSWD XII)' },
    { id: 'third-party', name: 'THIRD-PARTY-LICENSES.txt', label: 'Third-Party Open-Source Licenses' },
    { id: 'security', name: 'SECURITY-AND-ENCRYPTION.txt', label: 'Encryption & Data Privacy Specification' },
    { id: 'readme', name: 'README-INSTALLATION.txt', label: 'Installation, File Locations & Uninstall Guide' },
  ];

  const licenseFiles = docDefinitions.map((def) => {
    const candidates = [
      path.join(installDir, def.name),
      path.join(docsDir, def.name),
      path.resolve(__dirname, 'assets', 'docs', def.name),
    ];
    let foundPath = candidates[0];
    let exists = false;
    let sizeBytes = 0;
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        foundPath = c;
        exists = true;
        try {
          sizeBytes = fs.statSync(c).size;
        } catch {
          sizeBytes = 0;
        }
        break;
      }
    }
    return {
      id: def.id,
      name: def.name,
      label: def.label,
      path: foundPath,
      exists,
      sizeBytes,
    };
  });

  // Also detect Chromium / Electron runtime license files in installed directory
  const runtimeLicenses = ['LICENSE.electron.txt', 'LICENSES.chromium.html']
    .map((name) => {
      const full = path.join(installDir, name);
      if (!fs.existsSync(full)) return null;
      let sizeBytes = 0;
      try {
        sizeBytes = fs.statSync(full).size;
      } catch {
        sizeBytes = 0;
      }
      return { name, path: full, sizeBytes };
    })
    .filter(Boolean);

  return {
    isPackaged: app.isPackaged,
    appVersion: app.getVersion(),
    installDir,
    exePath,
    resourcesDir,
    docsDir,
    dbPath,
    dataDir,
    asarProtected,
    devToolsLocked: app.isPackaged,
    uninstallerPath,
    uninstallerExists,
    encryptionStatus: db.getEncryptionStatus(),
    licenseFiles,
    runtimeLicenses,
  };
}

async function openAllowedSystemLocation(target) {
  const pkg = resolvePackageInfo();
  switch (target) {
    case 'install-dir':
      shell.showItemInFolder(pkg.exePath);
      return { ok: true, path: pkg.installDir };
    case 'resources-dir': {
      const targetPath = fs.existsSync(pkg.resourcesDir) ? pkg.resourcesDir : pkg.installDir;
      const err = await shell.openPath(targetPath);
      return err ? { ok: false, message: err } : { ok: true, path: targetPath };
    }
    case 'licenses-dir': {
      const targetPath = fs.existsSync(pkg.docsDir) ? pkg.docsDir : pkg.installDir;
      const err = await shell.openPath(targetPath);
      return err ? { ok: false, message: err } : { ok: true, path: targetPath };
    }
    case 'data-dir':
      if (fs.existsSync(pkg.dbPath)) {
        shell.showItemInFolder(pkg.dbPath);
      } else {
        await shell.openPath(pkg.dataDir);
      }
      return { ok: true, path: pkg.dataDir };
    case 'license-file':
    case 'third-party-licenses':
    case 'security-doc':
    case 'readme-doc':
    case 'privacy-doc': {
      const idMap = {
        'license-file': 'license',
        'third-party-licenses': 'third-party',
        'security-doc': 'security',
        'readme-doc': 'readme',
        'privacy-doc': 'privacy',
      };
      const doc = pkg.licenseFiles.find((d) => d.id === idMap[target]);
      if (!doc || !doc.exists) {
        return { ok: false, message: 'Document file not found in installation folder.' };
      }
      shell.showItemInFolder(doc.path);
      return { ok: true, path: doc.path };
    }
    default:
      return { ok: false, message: 'Blocked unsupported system path target.' };
  }
}

async function launchApprovedUninstaller() {
  const pkg = resolvePackageInfo();
  if (!pkg.uninstallerExists) {
    return {
      ok: false,
      message:
        'Windows Uninstaller is only available in the installed Setup version (not Portable or development mode). You can also uninstall via Windows Settings -> Apps.',
    };
  }
  const resolvedInstall = path.resolve(pkg.installDir);
  const resolvedUninstaller = path.resolve(pkg.uninstallerPath);
  if (!resolvedUninstaller.startsWith(resolvedInstall + path.sep)) {
    return { ok: false, message: 'Blocked invalid uninstaller path outside installation directory.' };
  }
  const openErr = await shell.openPath(resolvedUninstaller);
  if (openErr) {
    shell.showItemInFolder(resolvedUninstaller);
    return {
      ok: false,
      message: `Windows blocked auto-launch (${openErr}). File Explorer opened to the uninstaller so you can double-click it directly.`,
    };
  }
  setTimeout(() => {
    app.exit(0);
  }, 800);
  return {
    ok: true,
    message:
      'Windows Uninstaller launched! Closing BNIS Intake cleanly (your encrypted %APPDATA%\\BNISIntake database remains preserved).',
  };
}

app.whenReady().then(() => {
  // Apply Content-Security-Policy strictly to our packaged app mainFrame (never override Chromium's
  // internal PDF viewer extension or blob: PDF frames, which otherwise render a blank grey box)
  if (!process.env.VITE_DEV_SERVER_URL) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      if (details.resourceType === 'mainFrame' && details.url.startsWith('file://')) {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': [
              "default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; frame-src 'self' blob: data:; child-src 'self' blob: data:; object-src 'self' blob: data:; connect-src 'self' https:;",
            ],
          },
        });
        return;
      }
      callback({ responseHeaders: details.responseHeaders });
    });
  }

  ipcMain.handle('bnis:getAppVersion', () => app.getVersion());
  ipcMain.handle('bnis:getDbPath', () => db.getDbPath());
  ipcMain.handle('bnis:getAllCenters', () => db.getAllCenters());
  ipcMain.handle('bnis:saveCenter', (_e, center) => {
    assertValidObject(center, 'center');
    assertValidId(center.id, 'center.id');
    return db.saveCenter(center);
  });
  ipcMain.handle('bnis:deleteCenter', (_e, centerId) => {
    assertValidId(centerId, 'centerId');
    return db.deleteCenter(centerId);
  });
  ipcMain.handle('bnis:getAllChildren', () => db.getAllChildren());
  ipcMain.handle('bnis:saveChild', (_e, child) => {
    assertValidObject(child, 'child');
    assertValidId(child.id, 'child.id');
    assertValidId(child.centerId, 'child.centerId');
    return db.saveChild(child);
  });
  ipcMain.handle('bnis:saveChildrenBulk', (_e, children) => {
    if (!Array.isArray(children) || children.length > 50000) {
      throw new Error('Invalid children batch');
    }
    return db.saveChildrenBulk(children);
  });
  ipcMain.handle('bnis:deleteChild', (_e, childId) => {
    assertValidId(childId, 'childId');
    return db.deleteChild(childId);
  });
  ipcMain.handle('bnis:getAllAttendance', () => db.getAllAttendance());
  ipcMain.handle('bnis:saveAttendance', (_e, record) => {
    assertValidObject(record, 'attendance');
    assertValidId(record.id, 'attendance.id');
    assertValidId(record.centerId, 'attendance.centerId');
    return db.saveAttendance(record);
  });
  ipcMain.handle('bnis:deleteAttendance', (_e, attendanceId) => {
    assertValidId(attendanceId, 'attendanceId');
    return db.deleteAttendance(attendanceId);
  });
  ipcMain.handle('bnis:getSettings', () => db.getSettings());
  ipcMain.handle('bnis:saveSettings', (_e, settings) => {
    assertValidObject(settings, 'settings');
    return db.saveSettings(settings);
  });
  ipcMain.handle('bnis:getSnapshots', () => db.getSnapshots());
  ipcMain.handle('bnis:saveSnapshot', (_e, snapshot) => {
    assertValidObject(snapshot, 'snapshot');
    assertValidId(snapshot.id, 'snapshot.id');
    return db.saveSnapshot(snapshot);
  });
  ipcMain.handle('bnis:replaceAllData', (_e, centers, children, attendance) => {
    if (!Array.isArray(centers) || !Array.isArray(children)) {
      throw new Error('Invalid backup data payload');
    }
    return db.replaceAllData(centers, children, Array.isArray(attendance) ? attendance : []);
  });
  ipcMain.handle('bnis:getEncryptionStatus', () => db.getEncryptionStatus());
  ipcMain.handle('bnis:getVaultMeta', () => db.getVaultMeta());
  ipcMain.handle('bnis:saveVaultMeta', (_e, meta) => {
    assertValidObject(meta, 'vaultMeta');
    return db.saveVaultMeta(meta);
  });

  // Strictly allowlisted Package Inspector, File Path Finder, Licenses & Uninstaller IPC
  ipcMain.handle('bnis:getPackageInfo', () => resolvePackageInfo());
  ipcMain.handle('bnis:openSystemLocation', (_e, target) => openAllowedSystemLocation(target));
  ipcMain.handle('bnis:readLicenseDocument', (_e, docId) => {
    const pkg = resolvePackageInfo();
    const doc = pkg.licenseFiles.find((d) => d.id === docId);
    if (!doc || !doc.exists) {
      return { ok: false, content: '', message: 'License or documentation file not found.' };
    }
    try {
      const content = fs.readFileSync(doc.path, 'utf8');
      return { ok: true, name: doc.name, label: doc.label, path: doc.path, content };
    } catch {
      return { ok: false, content: '', message: 'Could not read document file.' };
    }
  });
  ipcMain.handle('bnis:launchUninstaller', () => launchApprovedUninstaller());

  // Encrypted Offline Audit Log IPC
  ipcMain.handle('bnis:getAuditLogs', () => db.getAuditLogs());
  ipcMain.handle('bnis:saveAuditLog', (_e, entry) => {
    assertValidObject(entry, 'auditLog');
    assertValidId(entry.id, 'auditLog.id');
    return db.saveAuditLog(entry);
  });

  // Native USB / External Backup Folder Picker & Atomic Encrypted Writer
  ipcMain.handle('bnis:chooseUsbBackupDirectory', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, canceled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select USB Flash Drive or Offline Backup Folder',
      properties: ['openDirectory', 'createDirectory'],
      buttonLabel: 'Use This Backup Folder',
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    return { ok: true, dirPath: result.filePaths[0] };
  });

  ipcMain.handle('bnis:checkUsbBackupDirectory', (_e, dirPath) => {
    if (typeof dirPath !== 'string' || !dirPath.trim()) {
      return { ok: false, writable: false, message: 'No USB or backup folder configured.' };
    }
    try {
      const resolved = path.resolve(dirPath.trim());
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
        return {
          ok: false,
          writable: false,
          message: 'Configured USB drive or folder is currently disconnected or missing.',
        };
      }
      fs.accessSync(resolved, fs.constants.W_OK);
      return { ok: true, writable: true, message: 'Backup folder connected and writable.' };
    } catch {
      return {
        ok: false,
        writable: false,
        message: 'Backup folder is read-only or inaccessible. Check USB write protection.',
      };
    }
  });

  ipcMain.handle('bnis:writeUsbEncryptedBackup', (_e, dirPath, filename, encryptedJson) => {
    if (typeof dirPath !== 'string' || !dirPath.trim()) {
      return { ok: false, message: 'No USB backup folder selected.' };
    }
    if (typeof filename !== 'string' || !/^[A-Za-z0-9._-]+\.bnis\.json$/.test(filename.trim())) {
      return { ok: false, message: 'Invalid encrypted backup filename.' };
    }
    if (
      typeof encryptedJson !== 'string' ||
      encryptedJson.length < 40 ||
      encryptedJson.length > 80 * 1024 * 1024 ||
      !encryptedJson.includes('AES-256-GCM')
    ) {
      return {
        ok: false,
        message: 'Blocked write: USB sync only permits AES-256-GCM encrypted backup payloads.',
      };
    }
    try {
      const resolvedDir = path.resolve(dirPath.trim());
      if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
        return {
          ok: false,
          message: 'USB flash drive or backup folder is disconnected. Plug in your USB drive and try again.',
        };
      }
      const targetPath = path.resolve(resolvedDir, filename.trim());
      const dirPrefix = resolvedDir.endsWith(path.sep) ? resolvedDir : resolvedDir + path.sep;
      if (!targetPath.startsWith(dirPrefix)) {
        return { ok: false, message: 'Blocked unsafe backup file path outside selected folder.' };
      }
      const tmpPath = `${targetPath}.tmp`;
      fs.writeFileSync(tmpPath, encryptedJson, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, targetPath);
      const sizeBytes = fs.statSync(targetPath).size;
      return {
        ok: true,
        filePath: targetPath,
        sizeBytes,
        message: `Encrypted backup synced safely to ${targetPath}.`,
      };
    } catch (err) {
      const detail = err && err.message ? ` (${err.message})` : '';
      return {
        ok: false,
        message: `Failed to write encrypted backup to USB folder${detail}.`,
      };
    }
  });

  // Safe HTTPS-only System Update Checker (highest-SemVer scan + zero-rate-limit GitHub redirect fallback + no-cache)
  ipcMain.handle('bnis:checkForUpdates', async () => {
    const currentVersion = app.getVersion();
    const checkedAt = new Date().toISOString();

    const extractReleaseInfo = (rel) => {
      if (!rel || typeof rel !== 'object') return null;
      const rawTag = String(rel.version || rel.tag_name || '').trim();
      const version = rawTag.replace(/^v/i, '');
      if (!version) return null;
      const releaseNotes = String(rel.releaseNotes || rel.body || '').slice(0, 800);
      const publishedAt = rel.published_at || rel.publishedAt || undefined;

      let downloadUrl = undefined;
      if (typeof rel.downloadUrl === 'string' && isSafeHttpsUrl(rel.downloadUrl)) {
        downloadUrl = rel.downloadUrl;
      } else if (Array.isArray(rel.assets)) {
        const setupAsset =
          rel.assets.find((a) => typeof a.name === 'string' && /setup.*\.exe$/i.test(a.name)) ||
          rel.assets.find((a) => typeof a.name === 'string' && /\.exe$/i.test(a.name));
        if (
          setupAsset &&
          typeof setupAsset.browser_download_url === 'string' &&
          isSafeHttpsUrl(setupAsset.browser_download_url)
        ) {
          downloadUrl = setupAsset.browser_download_url;
        }
      }
      if (!downloadUrl) {
        const tag = rawTag.startsWith('v') ? rawTag : `v${version}`;
        downloadUrl = `https://github.com/${GITHUB_REPO}/releases/download/${tag}/BNIS-Intake-DSWD12-CY2026-Setup-${version}.exe`;
      }
      return { version, releaseNotes, downloadUrl, publishedAt };
    };

    const buildResultFromRelease = (info) => {
      if (info && info.version && compareSemver(currentVersion, info.version) > 0) {
        return {
          status: 'update-available',
          currentVersion,
          latestVersion: info.version,
          releaseNotes:
            info.releaseNotes || 'Includes latest DSWD XII form improvements and security updates.',
          downloadUrl: info.downloadUrl,
          publishedAt: info.publishedAt,
          message: `Version v${info.version} is available (installed: v${currentVersion})! Your %APPDATA%\\BNISIntake database will remain 100% intact during upgrade.`,
          checkedAt,
        };
      }
      return {
        status: 'up-to-date',
        currentVersion,
        latestVersion: info?.version || currentVersion,
        message: `BNIS Intake Desktop v${currentVersion} is already up to date (latest official release: v${info?.version || currentVersion}).`,
        checkedAt,
      };
    };

    // Zero-rate-limit GitHub web redirect fallback (works even when api.github.com returns HTTP 403/429 on shared office Wi-Fi)
    const tryWebRedirectFallback = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const resp = await desktopFetch(`${FALLBACK_WEB_LATEST_URL}?_t=${Date.now()}`, {
          method: 'GET',
          headers: {
            'User-Agent': `BNIS-Intake-DSWD12/${currentVersion}`,
            'Cache-Control': 'no-cache',
            Pragma: 'no-cache',
          },
          redirect: 'follow',
          cache: 'no-store',
          signal: controller.signal,
        });
        clearTimeout(timer);
        const finalUrl = String(resp.url || '');
        const tagMatch = finalUrl.match(/\/releases\/tag\/(v?\d+\.\d+\.\d+[^/?#]*)/i);
        if (!tagMatch) return null;
        const rawTag = tagMatch[1];
        const latestVersion = rawTag.replace(/^v/i, '');
        const downloadUrl = `https://github.com/${GITHUB_REPO}/releases/download/${rawTag}/BNIS-Intake-DSWD12-CY2026-Setup-${latestVersion}.exe`;
        return {
          version: latestVersion,
          releaseNotes: 'Official BNIS Intake Windows Installer release from DSWD XII release channel.',
          downloadUrl: isSafeHttpsUrl(downloadUrl) ? downloadUrl : undefined,
          publishedAt: undefined,
        };
      } catch {
        clearTimeout(timer);
        return null;
      }
    };

    const apiHeaders = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `BNIS-Intake-DSWD12/${currentVersion}`,
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    };

    let bestRelease = null;
    const considerRelease = (candidate) => {
      if (!candidate || !candidate.version) return;
      if (!bestRelease || compareSemver(bestRelease.version, candidate.version) > 0) {
        bestRelease = candidate;
      }
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const listResp = await desktopFetch(`${DEFAULT_UPDATE_FEED_URL}&_t=${Date.now()}`, {
        headers: apiHeaders,
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (listResp.ok) {
        const list = await listResp.json();
        if (Array.isArray(list)) {
          for (const rel of list) {
            if (!rel || rel.draft) continue;
            considerRelease(extractReleaseInfo(rel));
          }
        }
      } else {
        // Try /releases/latest API if list failed with 404, else jump to web redirect fallback
        if (listResp.status === 404) {
          const latestResp = await desktopFetch(`${FALLBACK_LATEST_API_URL}?_t=${Date.now()}`, {
            headers: apiHeaders,
            cache: 'no-store',
          });
          if (latestResp.ok) {
            considerRelease(extractReleaseInfo(await latestResp.json()));
          }
        }
      }

      // If API didn't find a newer version (or was rate-limited 403/429), cross-check via zero-rate-limit web redirect
      if (!bestRelease || compareSemver(currentVersion, bestRelease.version) <= 0) {
        const webCandidate = await tryWebRedirectFallback();
        considerRelease(webCandidate);
      }

      if (bestRelease) {
        return buildResultFromRelease(bestRelease);
      }

      return {
        status: 'up-to-date',
        currentVersion,
        latestVersion: currentVersion,
        message: `BNIS Intake v${currentVersion} is up to date. No newer release is published yet.`,
        checkedAt,
      };
    } catch {
      const webCandidate = await tryWebRedirectFallback();
      if (webCandidate) return buildResultFromRelease(webCandidate);
      return {
        status: 'error',
        currentVersion,
        message:
          'Could not connect to the official update server. Please check your internet connection and try again.',
        checkedAt,
      };
    }
  });

  // Allowlisted external release page opener (manual fallback if an agency firewall blocks in-app downloads)
  ipcMain.handle('bnis:openOfficialReleasePage', async (_e, targetUrl) => {
    const urlToOpen =
      typeof targetUrl === 'string' && targetUrl.startsWith(OFFICIAL_RELEASES_PREFIX) && isSafeHttpsUrl(targetUrl)
        ? targetUrl
        : FALLBACK_WEB_LATEST_URL;
    await shell.openExternal(urlToOpen);
    return true;
  });

  // Downloads the verified Setup .exe into an isolated temp folder via streaming with live progress events
  // and launches an in-place upgrade using shell.openPath (ShellExecuteExW) so Windows UAC works reliably.
  // Never touches %APPDATA%\BNISIntake\bnis-intake.db.
  ipcMain.handle('bnis:downloadAndInstallUpdate', async (_e, downloadUrl) => {
    if (!isSafeHttpsUrl(downloadUrl) || !/\.exe(\?.*)?$/i.test(downloadUrl)) {
      return { ok: false, message: 'Invalid or non-HTTPS Windows installer (.exe) download URL.' };
    }

    const emitProgress = (payload) => {
      try {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('bnis:updateDownloadProgress', payload);
        }
      } catch {
        // ignore if window already closed
      }
    };

    let targetFile = '';
    try {
      const updateDir = path.resolve(app.getPath('temp'), 'BNISIntakeUpdate');
      fs.mkdirSync(updateDir, { recursive: true });
      targetFile = path.resolve(updateDir, `BNIS-Intake-Setup-${Date.now()}.exe`);
      // Strict path confinement check
      const updateDirPrefix = updateDir.endsWith(path.sep) ? updateDir : updateDir + path.sep;
      if (!targetFile.startsWith(updateDirPrefix)) {
        return { ok: false, message: 'Blocked unsafe update file path.' };
      }

      emitProgress({ receivedBytes: 0, totalBytes: 0, percent: 0, phase: 'downloading' });

      const resp = await desktopFetch(downloadUrl, {
        redirect: 'follow',
        cache: 'no-store',
      });
      if (!resp.ok || !resp.body) {
        emitProgress({ receivedBytes: 0, totalBytes: 0, percent: 0, phase: 'error' });
        return {
          ok: false,
          message: `Failed to download update installer (HTTP ${resp.status}). You can also use "Open Release in Browser" below.`,
        };
      }

      const contentLengthHeader = resp.headers.get('content-length');
      const expectedTotalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) || 0 : 0;

      // Stream directly to disk to avoid loading 115+ MB into RAM
      const writer = fs.createWriteStream(targetFile);
      const reader = resp.body.getReader();
      let totalBytes = 0;
      let headerVerified = false;
      let headerPrefix = Buffer.alloc(0);
      let lastEmitTs = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          totalBytes += chunk.length;

          if (!headerVerified) {
            headerPrefix = Buffer.concat([headerPrefix, chunk]);
            if (headerPrefix.length >= 2) {
              // Verify Windows PE executable header ("MZ")
              if (headerPrefix[0] !== 0x4d || headerPrefix[1] !== 0x5a) {
                throw new Error('INVALID_PE_HEADER');
              }
              headerVerified = true;
            }
          }

          if (!writer.write(chunk)) {
            await new Promise((resolve) => writer.once('drain', resolve));
          }

          const now = Date.now();
          if (now - lastEmitTs >= 150) {
            lastEmitTs = now;
            const percent =
              expectedTotalBytes > 0
                ? Math.min(99, Math.round((totalBytes / expectedTotalBytes) * 100))
                : 0;
            emitProgress({
              receivedBytes: totalBytes,
              totalBytes: expectedTotalBytes,
              percent,
              phase: 'downloading',
            });
          }
        }
      } finally {
        await new Promise((resolve, reject) => {
          writer.on('error', reject);
          writer.end(resolve);
        });
      }

      emitProgress({
        receivedBytes: totalBytes,
        totalBytes: expectedTotalBytes || totalBytes,
        percent: 100,
        phase: 'verifying',
      });

      if (
        !headerVerified ||
        totalBytes < 1024 * 100 ||
        (expectedTotalBytes > 0 && totalBytes < expectedTotalBytes * 0.98)
      ) {
        try {
          fs.unlinkSync(targetFile);
        } catch {
          // ignore cleanup error
        }
        emitProgress({ receivedBytes: totalBytes, totalBytes: expectedTotalBytes, percent: 0, phase: 'error' });
        return {
          ok: false,
          message: 'Downloaded installer was incomplete or corrupted. Please try again on a stable connection.',
        };
      }

      emitProgress({
        receivedBytes: totalBytes,
        totalBytes: expectedTotalBytes || totalBytes,
        percent: 100,
        phase: 'launching',
      });

      // Launch installer via shell.openPath so Windows UAC elevation prompts properly
      const openErr = await shell.openPath(targetFile);
      if (openErr) {
        // Fallback: reveal downloaded .exe in File Explorer so user can double-click it directly
        try {
          shell.showItemInFolder(targetFile);
        } catch {
          // ignore
        }
        return {
          ok: false,
          filePath: targetFile,
          message: `Installer downloaded, but Windows blocked auto-launch (${openErr}). File Explorer was opened — double-click the highlighted Setup .exe to complete the upgrade.`,
        };
      }

      // Close cleanly so NSIS can overwrite BNIS Intake.exe without file-in-use conflicts
      setTimeout(() => {
        app.exit(0);
      }, 1000);

      return {
        ok: true,
        filePath: targetFile,
        message:
          'Update installer launched! Closing BNIS Intake now so the in-place upgrade can complete safely (your encrypted database is preserved).',
      };
    } catch (err) {
      if (targetFile && fs.existsSync(targetFile)) {
        try {
          fs.unlinkSync(targetFile);
        } catch {
          // ignore cleanup error
        }
      }
      emitProgress({ receivedBytes: 0, totalBytes: 0, percent: 0, phase: 'error' });
      if (err && err.message === 'INVALID_PE_HEADER') {
        return { ok: false, message: 'Downloaded file is not a valid Windows executable (.exe).' };
      }
      const errDetail = err && err.message ? ` (${err.message})` : '';
      return {
        ok: false,
        message: `Could not download or launch the update installer${errDetail}. Check your internet connection or click "Open Release in Browser".`,
      };
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
