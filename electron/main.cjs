const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app, BrowserWindow, ipcMain, session } = require('electron');
const db = require('./sqlite-db.cjs');

let mainWindow = null;
const DEFAULT_UPDATE_FEED_URL = 'https://api.github.com/repos/wheydats-png/INTAKEWEB/releases/latest';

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

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'BNIS Intake — DSWD Region XII SFP CY 2026',
    backgroundColor: '#F2F5FA',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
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

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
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
              "default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; frame-src 'self' blob: data:; child-src 'self' blob: data:; object-src 'self' blob: data:; connect-src 'self' https:;",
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

  // Safe HTTPS-only System Update Checker (defaults to built-in GitHub Releases feed)
  ipcMain.handle('bnis:checkForUpdates', async (_e, feedUrl) => {
    const currentVersion = app.getVersion();
    const checkedAt = new Date().toISOString();
    const effectiveUrl =
      typeof feedUrl === 'string' && feedUrl.trim() ? feedUrl.trim() : DEFAULT_UPDATE_FEED_URL;

    if (!isSafeHttpsUrl(effectiveUrl)) {
      return {
        status: 'error',
        currentVersion,
        message: 'Update Feed URL must be a public HTTPS URL.',
        checkedAt,
      };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const response = await fetch(effectiveUrl, {
        headers: {
          Accept: 'application/json',
          'User-Agent': `BNIS-Intake-DSWD12/${currentVersion}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) {
        if (response.status === 404 && effectiveUrl.includes('api.github.com/repos/')) {
          return {
            status: 'up-to-date',
            currentVersion,
            latestVersion: currentVersion,
            message: `Connected to GitHub updates (v${currentVersion}), but no published Release tag was found yet. Publish a Release on GitHub with the Setup .exe attached and check again.`,
            checkedAt,
          };
        }
        return {
          status: 'error',
          currentVersion,
          message: `Update server responded with HTTP ${response.status}. Verify that the GitHub repository is Public.`,
          checkedAt,
        };
      }

      const data = await response.json();
      const rawVersion = String(data.version || data.tag_name || '').trim();
      const latestVersion = rawVersion.replace(/^v/i, '');
      const releaseNotes = String(data.releaseNotes || data.body || '').slice(0, 800);
      const publishedAt = data.published_at || data.publishedAt || undefined;

      let downloadUrl = undefined;
      if (typeof data.downloadUrl === 'string' && isSafeHttpsUrl(data.downloadUrl)) {
        downloadUrl = data.downloadUrl;
      } else if (Array.isArray(data.assets)) {
        const setupAsset =
          data.assets.find((a) => typeof a.name === 'string' && /setup.*\.exe$/i.test(a.name)) ||
          data.assets.find((a) => typeof a.name === 'string' && /\.exe$/i.test(a.name));
        if (setupAsset && typeof setupAsset.browser_download_url === 'string' && isSafeHttpsUrl(setupAsset.browser_download_url)) {
          downloadUrl = setupAsset.browser_download_url;
        }
      }

      if (latestVersion && compareSemver(currentVersion, latestVersion) > 0) {
        return {
          status: 'update-available',
          currentVersion,
          latestVersion,
          releaseNotes: releaseNotes || 'Includes latest DSWD XII form improvements and security updates.',
          downloadUrl,
          publishedAt,
          message: `Version v${latestVersion} is available! Your %APPDATA%\\BNISIntake database will remain 100% intact during upgrade.`,
          checkedAt,
        };
      }

      return {
        status: 'up-to-date',
        currentVersion,
        latestVersion: latestVersion || currentVersion,
        message: `BNIS Intake Desktop v${currentVersion} is already up to date.`,
        checkedAt,
      };
    } catch {
      return {
        status: 'error',
        currentVersion,
        message: 'Could not connect to the update server. Check internet access or your Release Feed URL.',
        checkedAt,
      };
    }
  });

  // Downloads the verified Setup .exe into an isolated temp folder and launches an in-place upgrade
  // (never touches %APPDATA%\BNISIntake\bnis-intake.db)
  ipcMain.handle('bnis:downloadAndInstallUpdate', async (_e, downloadUrl) => {
    if (!isSafeHttpsUrl(downloadUrl) || !/\.exe(\?.*)?$/i.test(downloadUrl)) {
      return { ok: false, message: 'Invalid or non-HTTPS Windows installer (.exe) download URL.' };
    }

    try {
      const updateDir = path.resolve(app.getPath('temp'), 'BNISIntakeUpdate');
      fs.mkdirSync(updateDir, { recursive: true });
      const targetFile = path.resolve(updateDir, `BNIS-Intake-Update-${Date.now()}.exe`);
      // Strict path confinement check
      if (!targetFile.startsWith(updateDir + path.sep)) {
        return { ok: false, message: 'Blocked unsafe update file path.' };
      }

      const resp = await fetch(downloadUrl, {
        headers: { 'User-Agent': `BNIS-Intake-DSWD12/${app.getVersion()}` },
      });
      if (!resp.ok) {
        return { ok: false, message: `Failed to download update installer (HTTP ${resp.status}).` };
      }

      const arrayBuf = await resp.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      // Verify Windows PE executable header ("MZ") and minimum size
      if (buf.length < 1024 * 100 || buf[0] !== 0x4d || buf[1] !== 0x5a) {
        return { ok: false, message: 'Downloaded file is not a valid Windows executable (.exe).' };
      }

      fs.writeFileSync(targetFile, buf);

      // Launch installer detached without shell interpolation so user upgrades in-place seamlessly
      const child = spawn(targetFile, [], {
        detached: true,
        stdio: 'ignore',
        shell: false,
      });
      child.unref();

      setTimeout(() => app.quit(), 800);
      return {
        ok: true,
        message: 'Update installer launched. Closing BNIS Intake so the in-place upgrade can complete safely (your database is preserved).',
      };
    } catch {
      return { ok: false, message: 'Could not download or launch the update installer.' };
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
