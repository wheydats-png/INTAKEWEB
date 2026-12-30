import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

interface NetworkInformationLike {
  effectiveType?: 'slow-2g' | '2g' | '3g' | '4g';
  downlink?: number; // Mbps
  rtt?: number; // ms
  saveData?: boolean;
  addEventListener?: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener?: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

type SignalQuality = 'offline' | 'weak' | 'fair' | 'good' | 'strong';

interface SignalSnapshot {
  online: boolean;
  bars: 0 | 1 | 2 | 3 | 4;
  quality: SignalQuality;
  label: string;
  effectiveType: string | null;
  downlinkMbps: number | null;
  rttMs: number | null;
  checkedAt: string;
}

function getBrowserConnection(): NetworkInformationLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

function classifySignal(
  online: boolean,
  rttMs: number | null,
  downlinkMbps: number | null,
  effectiveType: string | null
): { bars: 0 | 1 | 2 | 3 | 4; quality: SignalQuality; label: string } {
  if (!online) {
    return { bars: 0, quality: 'offline', label: 'Offline' };
  }

  // Factor 1: Measured RTT (most accurate indicator of live responsiveness)
  let rttScore: number | null = null;
  if (rttMs !== null && rttMs >= 0) {
    if (rttMs <= 120) rttScore = 4;
    else if (rttMs <= 280) rttScore = 3;
    else if (rttMs <= 650) rttScore = 2;
    else rttScore = 1;
  }

  // Factor 2: Browser Network Information API (downlink & effectiveType)
  let netScore: number | null = null;
  if (effectiveType === 'slow-2g' || effectiveType === '2g') {
    netScore = 1;
  } else if (effectiveType === '3g') {
    netScore = 2;
  } else if (downlinkMbps !== null && downlinkMbps > 0) {
    if (downlinkMbps >= 8) netScore = 4;
    else if (downlinkMbps >= 2.5) netScore = 3;
    else if (downlinkMbps >= 0.7) netScore = 2;
    else netScore = 1;
  } else if (effectiveType === '4g') {
    netScore = 4;
  }

  let finalBars: 1 | 2 | 3 | 4 = 3;
  if (rttScore !== null && netScore !== null) {
    finalBars = Math.max(1, Math.min(4, Math.round((rttScore * 0.6 + netScore * 0.4)))) as
      | 1
      | 2
      | 3
      | 4;
  } else if (rttScore !== null) {
    finalBars = rttScore as 1 | 2 | 3 | 4;
  } else if (netScore !== null) {
    finalBars = netScore as 1 | 2 | 3 | 4;
  }

  switch (finalBars) {
    case 4:
      return { bars: 4, quality: 'strong', label: 'Strong' };
    case 3:
      return { bars: 3, quality: 'good', label: 'Good' };
    case 2:
      return { bars: 2, quality: 'fair', label: 'Fair' };
    default:
      return { bars: 1, quality: 'weak', label: 'Weak' };
  }
}

export const NetworkSignalIndicator: React.FC = () => {
  const [signal, setSignal] = useState<SignalSnapshot>(() => {
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const conn = getBrowserConnection();
    const initial = classifySignal(
      online,
      conn?.rtt ?? null,
      conn?.downlink ?? null,
      conn?.effectiveType ?? null
    );
    return {
      online,
      ...initial,
      effectiveType: conn?.effectiveType ? conn.effectiveType.toUpperCase() : null,
      downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : null,
      rttMs: typeof conn?.rtt === 'number' && conn.rtt > 0 ? conn.rtt : null,
      checkedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
  });

  const [testing, setTesting] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const measureConnection = useCallback(async (withActiveProbe = false) => {
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const conn = getBrowserConnection();
    const effectiveType = conn?.effectiveType ?? null;
    const downlinkMbps = typeof conn?.downlink === 'number' ? conn.downlink : null;
    let measuredRtt: number | null =
      typeof conn?.rtt === 'number' && conn.rtt > 0 ? conn.rtt : null;

    if (!online) {
      setSignal({
        online: false,
        bars: 0,
        quality: 'offline',
        label: 'Offline',
        effectiveType: null,
        downlinkMbps: null,
        rttMs: null,
        checkedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
      return;
    }

    // Perform a lightweight latency probe when HTTP/HTTPS (skip file:// Electron local origin ping if offline)
    if (withActiveProbe || measuredRtt === null) {
      const isHttpOrigin =
        typeof window !== 'undefined' &&
        (window.location.protocol === 'http:' || window.location.protocol === 'https:');
      const probeUrl = isHttpOrigin
        ? `${window.location.origin}/manifest.webmanifest?_sig=${Date.now()}`
        : `https://api.github.com/zen?_sig=${Date.now()}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);
      const start = performance.now();
      try {
        await fetch(probeUrl, {
          method: 'HEAD',
          cache: 'no-store',
          mode: isHttpOrigin ? 'same-origin' : 'no-cors',
          signal: controller.signal,
        });
        measuredRtt = Math.max(1, Math.round(performance.now() - start));
      } catch {
        // Fallback to connection API if probe blocked or timed out
        if (measuredRtt === null) {
          measuredRtt = 750;
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }

    const classified = classifySignal(true, measuredRtt, downlinkMbps, effectiveType);
    setSignal({
      online: true,
      ...classified,
      effectiveType: effectiveType ? effectiveType.toUpperCase() : null,
      downlinkMbps,
      rttMs: measuredRtt,
      checkedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }, []);

  useEffect(() => {
    void measureConnection(true);
    const conn = getBrowserConnection();

    const handleOnline = () => void measureConnection(true);
    const handleOffline = () => void measureConnection(false);
    const handleConnChange = () => void measureConnection(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    conn?.addEventListener?.('change', handleConnChange);

    // Periodic silent refresh every 45 seconds when online
    const interval = setInterval(() => {
      if (navigator.onLine) {
        void measureConnection(false);
      }
    }, 45000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      conn?.removeEventListener?.('change', handleConnChange);
      clearInterval(interval);
    };
  }, [measureConnection]);

  useEffect(() => {
    if (!popoverOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [popoverOpen]);

  const handleManualRetest = async () => {
    setTesting(true);
    try {
      await measureConnection(true);
    } finally {
      setTesting(false);
    }
  };

  const activeBarColor =
    signal.quality === 'strong' || signal.quality === 'good'
      ? 'bg-[#6B9E2E] dark:bg-[#A8D96B]'
      : signal.quality === 'fair'
      ? 'bg-[#D97706] dark:bg-[#FBBF24]'
      : signal.quality === 'weak'
      ? 'bg-[#E05D3C] dark:bg-[#FFA58C]'
      : 'bg-[#D32F2F] dark:bg-[#FF9494]';

  const labelTextColor =
    signal.quality === 'strong' || signal.quality === 'good'
      ? 'text-[#1F3806] dark:text-[#A8D96B]'
      : signal.quality === 'fair'
      ? 'text-[#9C5900] dark:text-[#FBBF24]'
      : signal.quality === 'weak' || signal.quality === 'offline'
      ? 'text-[#B71C1C] dark:text-[#FF9494]'
      : 'text-[#4B5669] dark:text-[#9AA7BC]';

  const barHeights = ['h-1.5', 'h-2.5', 'h-3.5', 'h-4'];

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setPopoverOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] hover:border-[#2962B2] dark:hover:border-[#8FB8FF] px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        aria-label={`Internet signal: ${signal.label} (${signal.bars} of 4 bars)`}
        title="Click to inspect or re-test internet signal strength"
      >
        {/* 4-Bar Ascending Signal Strength Graphic */}
        <span className="inline-flex items-end gap-[2px] h-4" aria-hidden="true">
          {[1, 2, 3, 4].map((level, idx) => {
            const filled = signal.bars >= level;
            return (
              <span
                key={level}
                className={`w-[3px] rounded-xs transition-colors ${barHeights[idx]} ${
                  filled ? activeBarColor : 'bg-[#CBD5E4] dark:bg-[#2D394D]'
                }`}
              />
            );
          })}
        </span>
        <span className={`hidden sm:inline ${labelTextColor}`}>{signal.label}</span>
      </button>

      {popoverOpen && (
        <div className="absolute right-0 mt-2 w-64 rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-4 shadow-xl z-40 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA]">
                Internet Signal Strength
              </p>
              <p className={`text-xs font-semibold mt-0.5 ${labelTextColor}`}>
                {signal.online
                  ? `${signal.label} Connection (${signal.bars}/4 bars)`
                  : 'Offline Mode (0/4 bars)'}
              </p>
            </div>
            <div className="inline-flex items-end gap-[3px] h-5" aria-hidden="true">
              {[1, 2, 3, 4].map((level, idx) => (
                <span
                  key={level}
                  className={`w-1 rounded-xs ${barHeights[idx]} ${
                    signal.bars >= level ? activeBarColor : 'bg-[#CBD5E4] dark:bg-[#2D394D]'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="pt-2.5 border-t border-[#E4EAF3] dark:border-[#2D394D] space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#4B5669] dark:text-[#9AA7BC]">Network Type</span>
              <span className="font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA]">
                {signal.online ? signal.effectiveType || 'Connected' : 'Disconnected'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#4B5669] dark:text-[#9AA7BC]">Est. Speed</span>
              <span className="font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA]">
                {signal.online && signal.downlinkMbps !== null
                  ? `${signal.downlinkMbps.toFixed(1)} Mbps`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#4B5669] dark:text-[#9AA7BC]">Response Time</span>
              <span className="font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA]">
                {signal.online && signal.rttMs !== null ? `${signal.rttMs} ms` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#4B5669] dark:text-[#9AA7BC]">Offline Storage</span>
              <span className="font-semibold text-[#6B9E2E] dark:text-[#A8D96B]">Always Active</span>
            </div>
          </div>

          <div className="pt-2.5 border-t border-[#E4EAF3] dark:border-[#2D394D] flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
              Checked {signal.checkedAt}
            </span>
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleManualRetest()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-2.5 py-1 text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Testing...' : 'Re-test'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
