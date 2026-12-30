const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, net, session, shell } = require('electron');
const db = require('./sqlite-db.cjs');

let mainWindow = null;
const GITHUB_REPO = 'wheydats-png/INTAKEWEB';
const DEFAULT_UPDATE_FEED_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const FALLBACK_RELEASES_LIST_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=1`;
const FALLBACK_WEB_LATEST_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;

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

  // Safe HTTPS-only System Update Checker (uses Chromium net.fetch + zero-rate-limit GitHub redirect fallback)
  ipcMain.handle('bnis:checkForUpdates', async () => {
    const currentVersion = app.getVersion();
    const checkedAt = new Date().toISOString();
    const effectiveUrl = DEFAULT_UPDATE_FEED_URL;

    if (!isSafeHttpsUrl(effectiveUrl)) {
      return {
        status: 'error',
        currentVersion,
        message: 'Official update service configuration error.',
        checkedAt,
      };
    }

    const buildResultFromRelease = (latestVersion, releaseNotes, downloadUrl, publishedAt) => {
      if (latestVersion && compareSemver(currentVersion, latestVersion) > 0) {
        return {
          status: 'update-available',
          currentVersion,
          latestVersion,
          releaseNotes: releaseNotes || 'Includes latest DSWD XII form improvements and security updates.',
          downloadUrl,
          publishedAt,
          message: `Version v${latestVersion} is available (installed: v${currentVersion})! Your %APPDATA%\\BNISIntake database will remain 100% intact during upgrade.`,
          checkedAt,
        };
      }
      return {
        status: 'up-to-date',
        currentVersion,
        latestVersion: latestVersion || currentVersion,
        message: `BNIS Intake Desktop v${currentVersion} is already up to date (latest official release: v${latestVersion || currentVersion}).`,
        checkedAt,
      };
    };

    // Fallback when api.github.com is rate-limited (HTTP 403/429 on shared office Wi-Fi) or unreachable
    const tryWebRedirectFallback = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const resp = await desktopFetch(FALLBACK_WEB_LATEST_URL, {
          headers: { 'User-Agent': `BNIS-Intake-DSWD12/${currentVersion}` },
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
        return buildResultFromRelease(
          latestVersion,
          'Official BNIS Intake Windows Installer release from DSWD XII release channel.',
          isSafeHttpsUrl(downloadUrl) ? downloadUrl : undefined,
          undefined
        );
      } catch {
        clearTimeout(timer);
        return null;
      }
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      const response = await desktopFetch(effectiveUrl, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `BNIS-Intake-DSWD12/${currentVersion}`,
        },
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timer);

      let data = null;

      if (response.ok) {
        data = await response.json();
      } else if (response.status === 404) {
        const listResp = await desktopFetch(FALLBACK_RELEASES_LIST_URL, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `BNIS-Intake-DSWD12/${currentVersion}`,
          },
          cache: 'no-store',
        });
        if (listResp.ok) {
          const list = await listResp.json();
          if (Array.isArray(list) && list.length > 0) {
            data = list[0];
          }
        }
      } else {
        // Rate limited (403/429) or transient 5xx -> use zero-rate-limit web redirect fallback
        const fallbackRes = await tryWebRedirectFallback();
        if (fallbackRes) return fallbackRes;
        return {
          status: 'error',
          currentVersion,
          message: `Official update server responded with HTTP ${response.status}. Please try again later.`,
          checkedAt,
        };
      }

      if (!data) {
        const fallbackRes = await tryWebRedirectFallback();
        if (fallbackRes) return fallbackRes;
        return {
          status: 'up-to-date',
          currentVersion,
          latestVersion: currentVersion,
          message: `BNIS Intake v${currentVersion} is up to date. No newer release is published yet.`,
          checkedAt,
        };
      }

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
        if (
          setupAsset &&
          typeof setupAsset.browser_download_url === 'string' &&
          isSafeHttpsUrl(setupAsset.browser_download_url)
        ) {
          downloadUrl = setupAsset.browser_download_url;
        }
      }

      return buildResultFromRelease(latestVersion, releaseNotes, downloadUrl, publishedAt);
    } catch {
      const fallbackRes = await tryWebRedirectFallback();
      if (fallbackRes) return fallbackRes;
      return {
        status: 'error',
        currentVersion,
        message: 'Could not connect to the official update server. Please check your internet connection and try again.',
        checkedAt,
      };
    }
  });

  // Downloads the verified Setup .exe into an isolated temp folder via streaming and launches an in-place upgrade
  // using shell.openPath (ShellExecuteExW) so Windows UAC elevation works reliably.
  // Never touches %APPDATA%\BNISIntake\bnis-intake.db.
  ipcMain.handle('bnis:downloadAndInstallUpdate', async (_e, downloadUrl) => {
    if (!isSafeHttpsUrl(downloadUrl) || !/\.exe(\?.*)?$/i.test(downloadUrl)) {
      return { ok: false, message: 'Invalid or non-HTTPS Windows installer (.exe) download URL.' };
    }

    let targetFile = '';
    try {
      const updateDir = path.resolve(app.getPath('temp'), 'BNISIntakeUpdate');
      fs.mkdirSync(updateDir, { recursive: true });
      targetFile = path.resolve(updateDir, `BNIS-Intake-Update-${Date.now()}.exe`);
      // Strict path confinement check
      if (!targetFile.startsWith(updateDir + path.sep)) {
        return { ok: false, message: 'Blocked unsafe update file path.' };
      }

      const resp = await desktopFetch(downloadUrl, {
        headers: { 'User-Agent': `BNIS-Intake-DSWD12/${app.getVersion()}` },
        redirect: 'follow',
      });
      if (!resp.ok || !resp.body) {
        return { ok: false, message: `Failed to download update installer (HTTP ${resp.status}).` };
      }

      // Stream directly to disk to avoid loading 115+ MB into RAM
      const writer = fs.createWriteStream(targetFile);
      const reader = resp.body.getReader();
      let totalBytes = 0;
      let headerVerified = false;
      let headerPrefix = Buffer.alloc(0);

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
        }
      } finally {
        await new Promise((resolve, reject) => {
          writer.on('error', reject);
          writer.end(resolve);
        });
      }

      if (!headerVerified || totalBytes < 1024 * 100) {
        try {
          fs.unlinkSync(targetFile);
        } catch {
          // ignore cleanup error
        }
        return { ok: false, message: 'Downloaded file is incomplete or not a valid Windows installer (.exe).' };
      }

      // Launch installer via shell.openPath so Windows UAC elevation prompts properly
      const openErr = await shell.openPath(targetFile);
      if (openErr) {
        return {
          ok: false,
          message: `Downloaded installer saved, but Windows blocked auto-launch (${openErr}).`,
        };
      }

      setTimeout(() => app.quit(), 1200);
      return {
        ok: true,
        message: 'Update installer launched. Closing BNIS Intake so the in-place upgrade can complete safely (your encrypted database is preserved).',
      };
    } catch (err) {
      if (targetFile && fs.existsSync(targetFile)) {
        try {
          fs.unlinkSync(targetFile);
        } catch {
          // ignore cleanup error
        }
      }
      if (err && err.message === 'INVALID_PE_HEADER') {
        return { ok: false, message: 'Downloaded file is not a valid Windows executable (.exe).' };
      }
      return { ok: false, message: 'Could not download or launch the update installer. Check your internet connection and try again.' };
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
