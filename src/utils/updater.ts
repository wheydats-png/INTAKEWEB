import { SystemUpdateCheckResult } from '../types/bnis';
import { validateSafeHttpsUpdateUrl } from './security';

export const APP_VERSION = '1.3.1';
export const DEFAULT_UPDATE_FEED_URL =
  'https://api.github.com/repos/wheydats-png/INTAKEWEB/releases/latest';
const FALLBACK_RELEASES_LIST_URL =
  'https://api.github.com/repos/wheydats-png/INTAKEWEB/releases?per_page=1';

/**
 * Compares two SemVer strings (e.g., "1.1.0" vs "1.2.0").
 * Returns > 0 if b > a, 0 if equal, < 0 if b < a.
 */
export function compareSemver(current: string, candidate: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('.')
      .map((part) => parseInt(part.replace(/\D.*$/, ''), 10) || 0);
  const a = parse(current);
  const b = parse(candidate);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (b[i] || 0) - (a[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Unified "Check for System Updates" engine supporting:
 * 1) Windows Desktop (.exe) via secure Electron IPC (uses Chromium net.fetch + zero-rate-limit redirect fallback)
 * 2) Installable Offline PWA via Service Worker update check + GitHub Releases check
 * Guarantees zero data loss (%APPDATA%\BNISIntake\ and IndexedDB are never wiped).
 */
export async function checkForSystemUpdates(_updateFeedUrl?: string): Promise<SystemUpdateCheckResult> {
  const checkedAt = new Date().toISOString();
  const isDesktop = typeof window !== 'undefined' && Boolean(window.bnisDesktop?.isElectron);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'offline',
      currentVersion: APP_VERSION,
      message: 'No internet connection detected. Connect briefly to check for new versions — your offline work continues uninterrupted.',
      checkedAt,
    };
  }

  // Always use the permanently embedded official update feed URL
  const targetUrl = DEFAULT_UPDATE_FEED_URL;
  const urlCheck = validateSafeHttpsUpdateUrl(targetUrl);
  if (!urlCheck.valid) {
    return {
      status: 'error',
      currentVersion: APP_VERSION,
      message: urlCheck.error || 'Official update service configuration error.',
      checkedAt,
    };
  }
  const cleanUrl = urlCheck.normalized || DEFAULT_UPDATE_FEED_URL;

  // 1. Electron Windows Desktop Mode
  if (isDesktop && window.bnisDesktop?.checkForUpdates) {
    try {
      const desktopRes = await window.bnisDesktop.checkForUpdates(cleanUrl);
      return {
        ...desktopRes,
        checkedAt,
      };
    } catch {
      return {
        status: 'error',
        currentVersion: APP_VERSION,
        message: 'Could not reach the official update server. Check your internet connection and try again.',
        checkedAt,
      };
    }
  }

  // 2. Web / Offline PWA Mode — check Service Worker update first
  let swUpdateReady = false;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update();
        if (reg.waiting || reg.installing) {
          swUpdateReady = true;
        }
      }
    } catch {
      // Service worker might not be active in dev preview
    }
  }

  if (swUpdateReady) {
    return {
      status: 'pwa-ready',
      currentVersion: APP_VERSION,
      latestVersion: 'New Web/PWA Build',
      message: 'A newer version of BNIS Intake is downloaded and ready. Click "Apply Update Now" to reload safely without losing any encoded records.',
      checkedAt,
    };
  }

  // 3. Official GitHub Releases API check (with fallback to /releases?per_page=1)
  if (cleanUrl) {
    try {
      let resp = await fetch(cleanUrl, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });

      let data: Record<string, unknown> | null = null;

      if (resp.status === 404) {
        const listResp = await fetch(FALLBACK_RELEASES_LIST_URL, {
          headers: { Accept: 'application/vnd.github+json' },
          cache: 'no-store',
        });
        if (listResp.ok) {
          const list = (await listResp.json()) as unknown;
          if (Array.isArray(list) && list.length > 0 && typeof list[0] === 'object' && list[0] !== null) {
            data = list[0] as Record<string, unknown>;
          }
        }
      } else if (resp.ok) {
        data = (await resp.json()) as Record<string, unknown>;
      } else {
        if (resp.status === 403 || resp.status === 429) {
          return {
            status: 'error',
            currentVersion: APP_VERSION,
            message: 'Update server temporarily rate-limited on this shared network. Please try again in a few minutes.',
            checkedAt,
          };
        }
        return {
          status: 'error',
          currentVersion: APP_VERSION,
          message: `Official update server responded with HTTP ${resp.status}. Please try again later.`,
          checkedAt,
        };
      }

      if (!data) {
        return {
          status: 'up-to-date',
          currentVersion: APP_VERSION,
          latestVersion: APP_VERSION,
          message: `BNIS Intake v${APP_VERSION} is up to date. No newer release is published yet.`,
          checkedAt,
        };
      }

      const rawTag = String(data.version || data.tag_name || '').trim();
      const latestVersion = rawTag.replace(/^v/i, '');
      const notes = String(data.releaseNotes || data.body || '').slice(0, 600);
      const publishedAt =
        typeof data.published_at === 'string'
          ? data.published_at
          : typeof data.publishedAt === 'string'
          ? data.publishedAt
          : undefined;

      // Resolve Windows Setup .exe download URL from GitHub Releases assets or direct manifest field
      let downloadUrl: string | undefined;
      if (typeof data.downloadUrl === 'string' && validateSafeHttpsUpdateUrl(data.downloadUrl).valid) {
        downloadUrl = data.downloadUrl;
      } else if (Array.isArray(data.assets)) {
        const exeAsset =
          (data.assets as Record<string, unknown>[]).find(
            (a) =>
              typeof a.name === 'string' &&
              /setup.*\.exe$/i.test(a.name) &&
              typeof a.browser_download_url === 'string'
          ) ||
          (data.assets as Record<string, unknown>[]).find(
            (a) =>
              typeof a.name === 'string' &&
              /\.exe$/i.test(a.name) &&
              typeof a.browser_download_url === 'string'
          );
        if (exeAsset && typeof exeAsset.browser_download_url === 'string') {
          downloadUrl = exeAsset.browser_download_url;
        }
      }

      if (latestVersion && compareSemver(APP_VERSION, latestVersion) > 0) {
        return {
          status: 'update-available',
          currentVersion: APP_VERSION,
          latestVersion,
          releaseNotes: notes || 'New features, form template improvements, and security updates.',
          downloadUrl,
          publishedAt,
          message: `Version v${latestVersion} is available (you are on v${APP_VERSION}).`,
          checkedAt,
        };
      }

      return {
        status: 'up-to-date',
        currentVersion: APP_VERSION,
        latestVersion: latestVersion || APP_VERSION,
        message: `BNIS Intake v${APP_VERSION} is up to date (latest official release: v${latestVersion || APP_VERSION}).`,
        checkedAt,
      };
    } catch {
      return {
        status: 'error',
        currentVersion: APP_VERSION,
        message: 'Unable to reach the official update server. Check your internet connection.',
        checkedAt,
      };
    }
  }

  return {
    status: 'up-to-date',
    currentVersion: APP_VERSION,
    latestVersion: APP_VERSION,
    message: `BNIS Intake v${APP_VERSION} is running the latest installed build.`,
    checkedAt,
  };
}

/**
 * Applies a pending PWA Service Worker update cleanly without touching IndexedDB.
 */
export async function applyPwaUpdateNow(): Promise<void> {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  }
  window.location.reload();
}
