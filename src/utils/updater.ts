import { SystemUpdateCheckResult } from '../types/bnis';
import { validateSafeHttpsUpdateUrl } from './security';

export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim() ? __APP_VERSION__.trim() : '1.4.0';
export const DEFAULT_UPDATE_FEED_URL =
  'https://api.github.com/repos/wheydats-png/INTAKEWEB/releases?per_page=10';
const FALLBACK_LATEST_API_URL =
  'https://api.github.com/repos/wheydats-png/INTAKEWEB/releases/latest';
export const OFFICIAL_RELEASES_PAGE_URL =
  'https://github.com/wheydats-png/INTAKEWEB/releases/latest';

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

function extractReleaseRecord(data: Record<string, unknown>): {
  latestVersion: string;
  notes: string;
  publishedAt?: string;
  downloadUrl?: string;
} | null {
  const rawTag = String(data.version || data.tag_name || '').trim();
  const latestVersion = rawTag.replace(/^v/i, '');
  if (!latestVersion) return null;

  const notes = String(data.releaseNotes || data.body || '').slice(0, 600);
  const publishedAt =
    typeof data.published_at === 'string'
      ? data.published_at
      : typeof data.publishedAt === 'string'
      ? data.publishedAt
      : undefined;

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
  if (!downloadUrl) {
    const tag = rawTag.startsWith('v') ? rawTag : `v${latestVersion}`;
    downloadUrl = `https://github.com/wheydats-png/INTAKEWEB/releases/download/${tag}/BNIS-Intake-DSWD12-CY2026-Setup-${latestVersion}.exe`;
  }

  return { latestVersion, notes, publishedAt, downloadUrl };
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

  // 3. Official GitHub Releases API check (scans highest-SemVer non-draft release + fallback to /releases/latest)
  if (cleanUrl) {
    try {
      const headers = { Accept: 'application/vnd.github+json' };
      const listResp = await fetch(`${cleanUrl}&_t=${Date.now()}`, {
        headers,
        cache: 'no-store',
      });

      let best: ReturnType<typeof extractReleaseRecord> = null;

      if (listResp.ok) {
        const list = (await listResp.json()) as unknown;
        if (Array.isArray(list)) {
          for (const item of list) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as Record<string, unknown>;
            if (rec.draft === true) continue;
            const parsed = extractReleaseRecord(rec);
            if (parsed && (!best || compareSemver(best.latestVersion, parsed.latestVersion) > 0)) {
              best = parsed;
            }
          }
        }
      } else if (listResp.status === 404) {
        const latestResp = await fetch(`${FALLBACK_LATEST_API_URL}?_t=${Date.now()}`, {
          headers,
          cache: 'no-store',
        });
        if (latestResp.ok) {
          const single = (await latestResp.json()) as Record<string, unknown>;
          best = extractReleaseRecord(single);
        }
      } else if (listResp.status === 403 || listResp.status === 429) {
        return {
          status: 'error',
          currentVersion: APP_VERSION,
          message: 'Update server temporarily rate-limited on this shared network. Please try again in a few minutes.',
          checkedAt,
        };
      } else {
        return {
          status: 'error',
          currentVersion: APP_VERSION,
          message: `Official update server responded with HTTP ${listResp.status}. Please try again later.`,
          checkedAt,
        };
      }

      if (!best) {
        return {
          status: 'up-to-date',
          currentVersion: APP_VERSION,
          latestVersion: APP_VERSION,
          message: `BNIS Intake v${APP_VERSION} is up to date. No newer release is published yet.`,
          checkedAt,
        };
      }

      if (compareSemver(APP_VERSION, best.latestVersion) > 0) {
        return {
          status: 'update-available',
          currentVersion: APP_VERSION,
          latestVersion: best.latestVersion,
          releaseNotes: best.notes || 'New features, form template improvements, and security updates.',
          downloadUrl: best.downloadUrl,
          publishedAt: best.publishedAt,
          message: `Version v${best.latestVersion} is available (you are on v${APP_VERSION}).`,
          checkedAt,
        };
      }

      return {
        status: 'up-to-date',
        currentVersion: APP_VERSION,
        latestVersion: best.latestVersion || APP_VERSION,
        message: `BNIS Intake v${APP_VERSION} is up to date (latest official release: v${best.latestVersion || APP_VERSION}).`,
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
