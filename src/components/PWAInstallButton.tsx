import React, { useState } from 'react';
import { Download, MonitorDown, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center justify-center gap-2 rounded-lg bg-[#2962B2] text-white font-medium hover:bg-[#215195] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-2 text-xs w-full' : 'px-3.5 py-2 text-xs'
        }`}
        title="Install BNIS Intake for offline desktop use"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install Offline App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#1F2735] text-[#141923] dark:text-[#EDF2FA] font-medium hover:bg-[#F2F5FA] dark:hover:bg-[#263143] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-2 text-xs w-full' : 'px-3 py-1.5 text-xs'
        }`}
      >
        <MonitorDown className="w-3.5 h-3.5 shrink-0 text-[#2962B2] dark:text-[#8FB8FF]" />
        <span>{isIOS ? 'Install on iOS' : 'Install Offline App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-base font-semibold text-[#141923] dark:text-[#EDF2FA]">
                {isIOS ? 'Install on iPhone or iPad' : 'Install BNIS Intake Offline'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-md text-[#4B5669] hover:text-[#141923] dark:text-[#9AA7BC] dark:hover:text-white cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-[#4B5669] dark:text-[#9AA7BC] list-decimal list-inside">
                <li>Tap the <strong>Share</strong> icon in Safari’s toolbar.</li>
                <li>Scroll down and choose <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch BNIS Intake offline anytime.</li>
              </ol>
            ) : (
              <div className="mt-3 space-y-2.5 text-sm text-[#4B5669] dark:text-[#9AA7BC]">
                <p>
                  <strong>Chrome / Edge Desktop:</strong> Click the <strong>Install</strong> icon in the address bar
                  (or Menu → <em>Save and share</em> → <em>Install BNIS Intake</em>) to pin a standalone offline
                  shortcut to your Windows desktop.
                </p>
                <p>
                  <strong>Standalone Windows .exe:</strong> Package with <code className="font-mono-num text-xs bg-[#F2F5FA] dark:bg-[#11161F] px-1.5 py-0.5 rounded">npm run build:win</code> to store records permanently in <code className="font-mono-num text-xs bg-[#F2F5FA] dark:bg-[#11161F] px-1.5 py-0.5 rounded">%APPDATA%\BNISIntake\</code>.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#2962B2] py-2 text-sm font-medium text-white hover:bg-[#215195] transition-colors cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-3 py-2 text-xs font-medium text-[#141923] dark:text-[#EDF2FA] shadow-md">
      <WifiOff className="w-3.5 h-3.5 text-[#E05D3C] shrink-0" />
      <span>Offline Mode — All records save locally</span>
    </div>
  );
};
