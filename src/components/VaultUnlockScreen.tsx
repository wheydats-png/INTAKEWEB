import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';

interface VaultUnlockScreenProps {
  onUnlock: (passphrase: string) => Promise<boolean>;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;
const LOCKOUT_KEY = 'bnis_vault_lock_until';
const ATTEMPTS_KEY = 'bnis_vault_fail_count';

export const VaultUnlockScreen: React.FC<VaultUnlockScreenProps> = ({ onUnlock }) => {
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedOut || unlocking) return;
    if (!passphrase.trim()) {
      setError('Enter your Master Vault Passphrase to decrypt the database.');
      return;
    }

    setUnlocking(true);
    setError(null);
    const ok = await onUnlock(passphrase);
    setUnlocking(false);

    if (ok) {
      setPassphrase('');
      try {
        sessionStorage.removeItem(ATTEMPTS_KEY);
        sessionStorage.removeItem(LOCKOUT_KEY);
      } catch {
        // ignore
      }
      return;
    }

    const nextFails = failedCount + 1;
    setFailedCount(nextFails);
    setPassphrase('');

    if (nextFails >= MAX_ATTEMPTS) {
      const until = Date.now() + LOCKOUT_SECONDS * 1000;
      setLockUntil(until);
      setNowMs(Date.now());
      setFailedCount(0);
      try {
        sessionStorage.setItem(LOCKOUT_KEY, String(until));
        sessionStorage.setItem(ATTEMPTS_KEY, '0');
      } catch {
        // ignore
      }
      setError(`Too many incorrect attempts. Vault unlock paused for ${LOCKOUT_SECONDS} seconds.`);
    } else {
      try {
        sessionStorage.setItem(ATTEMPTS_KEY, String(nextFails));
      } catch {
        // ignore
      }
      const left = MAX_ATTEMPTS - nextFails;
      setError(`Incorrect Master Vault Passphrase (${left} attempt${left === 1 ? '' : 's'} remaining).`);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#DCE2EC] dark:bg-[#11161F] p-4 sm:p-6">
      <div className="w-full max-w-md java-panel shadow-xl overflow-hidden">
        <div className="px-4 py-2.5 java-dialog-titlebar flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Lock className="w-4 h-4 shrink-0" />
            <span>BNIS Intake — Encrypted Vault Login</span>
          </div>
        </div>
        <div className="p-6 sm:p-7 space-y-5 bg-[#F7F9FC] dark:bg-[#181F2B]">
        <div className="flex justify-center">
          <BatangNutriCareLogo customLogoDataUrl={null} compact />
        </div>

        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
            <Lock className="w-4 h-4 text-[#1E4D8C] dark:text-[#6DA3F5]" />
            <span>Encrypted Data Vault Locked</span>
          </div>
          <p className="text-xs text-[#556070] dark:text-[#B0B8C5] leading-relaxed">
            All centers, child profiles, PhilSys PSNs, and feeding logs are encrypted with{' '}
            <span className="font-mono-num font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">AES-256-GCM</span>.
            Enter your Master Vault Passphrase to unlock this session.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
              Master Vault Passphrase
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#4B5669] dark:text-[#9AA7BC] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type={showPassphrase ? 'text' : 'password'}
                value={passphrase}
                disabled={isLockedOut || unlocking}
                onChange={(e) => {
                  setPassphrase(e.target.value);
                  setError(null);
                }}
                autoFocus
                autoComplete="current-password"
                placeholder="Enter your master passphrase"
                className="w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] pl-10 pr-10 py-2.5 text-sm text-[#141923] dark:text-[#EDF2FA] focus:border-[#2962B2] focus:outline-none disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowPassphrase((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#141923] dark:hover:text-white cursor-pointer"
                aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
              >
                {showPassphrase ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isLockedOut ? (
            <div className="rounded-lg bg-[#FFE0DF] dark:bg-[#441618] px-3.5 py-2.5 text-xs font-semibold text-[#B71C1C] dark:text-[#FF9494] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Unlock paused · Retry in {remainingSeconds}s</span>
            </div>
          ) : (
            error && (
              <p className="text-xs font-medium text-[#D32F2F] dark:text-[#FF9494]">{error}</p>
            )
          )}

          <button
            type="submit"
            disabled={isLockedOut || unlocking || !passphrase}
            className="w-full rounded-lg bg-[#2962B2] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#215195] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {unlocking ? 'Decrypting Vault...' : 'Unlock Encrypted Vault'}
          </button>
        </form>

        <div className="pt-3 border-t border-[#CBD5E4]/70 dark:border-[#2D394D] flex items-center justify-center gap-2 text-[11px] text-[#4B5669] dark:text-[#9AA7BC]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#6B9E2E] dark:text-[#A8D96B] shrink-0" />
          <span>Zero-knowledge key stays in memory only · PBKDF2-SHA256 (310,000 rounds)</span>
        </div>
        </div>
      </div>
    </div>
  );
};
