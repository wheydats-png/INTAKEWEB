import React, { useEffect, useState } from 'react';
import { Delete, Lock, ShieldAlert } from 'lucide-react';
import { verifyLocalPin } from '../utils/formatters';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';

interface PinLockScreenProps {
  pinHash: string;
  pinSalt: string;
  customLogoDataUrl: string | null;
  onUnlock: () => void;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;
const LOCKOUT_KEY = 'bnis_pin_lock_until';
const ATTEMPTS_KEY = 'bnis_pin_fail_count';

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  pinHash,
  pinSalt,
  customLogoDataUrl,
  onUnlock,
}) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [failedCount, setFailedCount] = useState<number>(() => {
    try {
      return Number(sessionStorage.getItem(ATTEMPTS_KEY) || '0') || 0;
    } catch {
      return 0;
    }
  });
  const [lockUntil, setLockUntil] = useState<number>(() => {
    try {
      return Number(sessionStorage.getItem(LOCKOUT_KEY) || '0') || 0;
    } catch {
      return 0;
    }
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  const remainingSeconds = Math.max(0, Math.ceil((lockUntil - nowMs) / 1000));
  const isLockedOut = remainingSeconds > 0;

  useEffect(() => {
    if (!isLockedOut) return;
    const interval = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(interval);
  }, [isLockedOut]);

  const tryVerify = async (candidate: string) => {
    if (isLockedOut) return;
    setChecking(true);
    setError(null);
    const ok = await verifyLocalPin(candidate, pinHash, pinSalt);
    setChecking(false);
    if (ok) {
      try {
        sessionStorage.removeItem(ATTEMPTS_KEY);
        sessionStorage.removeItem(LOCKOUT_KEY);
      } catch {
        // Ignore storage errors
      }
      onUnlock();
    } else {
      const nextFails = failedCount + 1;
      setFailedCount(nextFails);
      setDigits('');
      if (nextFails >= MAX_ATTEMPTS) {
        const until = Date.now() + LOCKOUT_SECONDS * 1000;
        setLockUntil(until);
        setNowMs(Date.now());
        setFailedCount(0);
        try {
          sessionStorage.setItem(LOCKOUT_KEY, String(until));
          sessionStorage.setItem(ATTEMPTS_KEY, '0');
        } catch {
          // Ignore storage errors
        }
        setError(`Too many incorrect attempts. Keypad locked for ${LOCKOUT_SECONDS} seconds.`);
      } else {
        try {
          sessionStorage.setItem(ATTEMPTS_KEY, String(nextFails));
        } catch {
          // Ignore storage errors
        }
        setError(`Incorrect 4-digit PIN (${MAX_ATTEMPTS - nextFails} attempt${MAX_ATTEMPTS - nextFails === 1 ? '' : 's'} left before cooldown).`);
      }
    }
  };

  const pushDigit = (d: string) => {
    if (checking || isLockedOut || digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);
    setError(null);
    if (next.length === 4) {
      void tryVerify(next);
    }
  };

  const popDigit = () => {
    if (checking || isLockedOut) return;
    setDigits((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isLockedOut) return;
      if (/^[0-9]$/.test(e.key)) {
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        popDigit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#DCE2EC] dark:bg-[#11161F] p-4 sm:p-6">
      <div className="w-full max-w-sm java-panel shadow-xl overflow-hidden text-center">
        <div className="px-4 py-2.5 java-dialog-titlebar flex items-center justify-between gap-2 text-left">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Lock className="w-4 h-4 shrink-0" />
            <span>BNIS Intake — PIN Sign-In</span>
          </div>
        </div>
        <div className="p-6 sm:p-7 bg-[#F7F9FC] dark:bg-[#181F2B]">
        <div className="flex justify-center">
          <BatangNutriCareLogo customLogoDataUrl={customLogoDataUrl} compact />
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-sm font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
          <Lock className="w-4 h-4 text-[#1E4D8C] dark:text-[#6DA3F5]" />
          <span>Enter 4-Digit Local PIN</span>
        </div>
        <p className="mt-1 text-xs text-[#556070] dark:text-[#B0B8C5]">
          Protected beneficiary records on this workstation
        </p>

        {/* PIN Indicators */}
        <div className="mt-5 flex items-center justify-center gap-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-11 h-11 rounded-lg border flex items-center justify-center text-lg font-mono-num font-bold transition-colors ${
                digits.length > idx
                  ? 'border-[#2962B2] bg-[#DCE9FF] dark:bg-[#1A335C] text-[#0A2454] dark:text-[#DCE9FF]'
                  : 'border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F]'
              }`}
            >
              {digits.length > idx ? '•' : ''}
            </div>
          ))}
        </div>

        {isLockedOut ? (
          <div className="mt-4 rounded-lg bg-[#FFE0DF] dark:bg-[#441618] px-3.5 py-2.5 text-xs font-semibold text-[#B71C1C] dark:text-[#FF9494] flex items-center justify-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Keypad locked · Retry in {remainingSeconds}s</span>
          </div>
        ) : (
          error && (
            <p className="mt-3 text-xs font-medium text-[#D32F2F] dark:text-[#FF9494]">{error}</p>
          )
        )}

        {/* Keypad */}
        <div className="mt-6 grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              disabled={isLockedOut}
              onClick={() => pushDigit(n)}
              className="h-12 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-base font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#DCE9FF]/50 dark:hover:bg-[#1A335C] disabled:opacity-40 transition-colors cursor-pointer"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={isLockedOut}
            onClick={() => setDigits('')}
            className="h-12 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] disabled:opacity-40 cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={isLockedOut}
            onClick={() => pushDigit('0')}
            className="h-12 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-base font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#DCE9FF]/50 dark:hover:bg-[#1A335C] disabled:opacity-40 transition-colors cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            disabled={isLockedOut}
            onClick={popDigit}
            className="h-12 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-center text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] disabled:opacity-40 cursor-pointer"
            aria-label="Backspace"
          >
            <Delete className="w-4 h-4" />
          </button>
        </div>
        </div>
      </div>
    </div>
  );
};
