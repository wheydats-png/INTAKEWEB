import React, { useEffect, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { verifyLocalPin } from '../utils/formatters';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';

interface PinLockScreenProps {
  pinHash: string;
  pinSalt: string;
  customLogoDataUrl: string | null;
  onUnlock: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  pinHash,
  pinSalt,
  customLogoDataUrl,
  onUnlock,
}) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const tryVerify = async (candidate: string) => {
    setChecking(true);
    setError(null);
    const ok = await verifyLocalPin(candidate, pinHash, pinSalt);
    setChecking(false);
    if (ok) {
      onUnlock();
    } else {
      setError('Incorrect 4-digit PIN. Please try again.');
      setDigits('');
    }
  };

  const pushDigit = (d: string) => {
    if (checking || digits.length >= 4) return;
    const next = digits + d;
    setDigits(next);
    setError(null);
    if (next.length === 4) {
      void tryVerify(next);
    }
  };

  const popDigit = () => {
    if (checking) return;
    setDigits((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
    <div className="min-h-screen flex items-center justify-center bg-[#F2F5FA] dark:bg-[#11161F] p-6">
      <div className="w-full max-w-sm rounded-2xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-7 shadow-lg text-center">
        <div className="flex justify-center">
          <BatangNutriCareLogo customLogoDataUrl={customLogoDataUrl} compact />
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 text-sm font-semibold text-[#141923] dark:text-[#EDF2FA]">
          <Lock className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
          <span>Enter 4-Digit Local PIN</span>
        </div>
        <p className="mt-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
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

        {error && (
          <p className="mt-3 text-xs font-medium text-[#D32F2F] dark:text-[#FF9494]">{error}</p>
        )}

        {/* Keypad */}
        <div className="mt-6 grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => pushDigit(n)}
              className="h-12 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-base font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#DCE9FF]/50 dark:hover:bg-[#1A335C] transition-colors cursor-pointer"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setDigits('')}
            className="h-12 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => pushDigit('0')}
            className="h-12 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] text-base font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#DCE9FF]/50 dark:hover:bg-[#1A335C] transition-colors cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={popDigit}
            className="h-12 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-center text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
            aria-label="Backspace"
          >
            <Delete className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
