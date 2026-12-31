import React, { useState } from 'react';
import { FileCheck2, LogIn, ShieldCheck, Shield, User } from 'lucide-react';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';

interface WorkstationLoginScreenProps {
  appVersion: string;
  customLogoDataUrl: string | null;
  initialOperatorName: string;
  onSignIn: (operatorName: string, openSecuritySettings?: boolean) => void;
  onViewPrivacyAgreement?: () => void;
}

export const WorkstationLoginScreen: React.FC<WorkstationLoginScreenProps> = ({
  appVersion,
  customLogoDataUrl,
  initialOperatorName,
  onSignIn,
  onViewPrivacyAgreement,
}) => {
  const [operatorName, setOperatorName] = useState(initialOperatorName);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSignIn(operatorName.trim(), false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#DCE2EC] dark:bg-[#11161F] p-4 sm:p-6">
      <div className="w-full max-w-md java-panel shadow-xl overflow-hidden">
        {/* Classic Java Swing Titlebar */}
        <div className="px-4 py-2.5 java-dialog-titlebar flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="w-4 h-4 shrink-0" />
            <span>BNIS Intake — Workstation Sign-In</span>
          </div>
          <span className="text-xs font-mono-num text-white/85">v{appVersion}</span>
        </div>

        <div className="p-6 sm:p-7 space-y-5 bg-[#F7F9FC] dark:bg-[#181F2B]">
          <div className="flex justify-center">
            <BatangNutriCareLogo customLogoDataUrl={customLogoDataUrl} compact />
          </div>

          <div className="border border-[#9CC58A] dark:border-[#2F5922] bg-[#E8F6E2] dark:bg-[#1B2F15] px-3.5 py-2.5 text-xs text-[#1E4615] dark:text-[#BBE5A8] flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#3B7A23] dark:text-[#8CD172]" />
            <span>
              <strong>Logged out safely.</strong> All centers, children, and feeding logs remain securely saved and encrypted on this device.
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                Staff / CDW Name <span className="font-normal text-[#556070] dark:text-[#B0B8C5]">(Optional)</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#556070] dark:text-[#B0B8C5] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  autoFocus
                  placeholder="e.g. Maria Santos (SFP Focal / CDW)"
                  className="w-full border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] pl-9 pr-3 py-2 text-sm text-[#1C1E21] dark:text-[#E4E6EB] focus:border-[#1E4D8C] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 java-btn-primary px-4 py-2.5 text-sm font-semibold cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In to Workspace</span>
            </button>
          </form>

          <div className="pt-3 border-t border-[#BCC6D6] dark:border-[#2B364A] flex flex-col gap-2 text-center">
            <p className="text-xs text-[#556070] dark:text-[#B0B8C5]">
              Want password or 4-digit PIN protection every time you log out?
            </p>
            <button
              type="button"
              onClick={() => onSignIn(operatorName.trim(), true)}
              className="java-btn px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Sign In &amp; Setup 4-Digit PIN / Vault Passphrase
            </button>
            {onViewPrivacyAgreement && (
              <button
                type="button"
                onClick={onViewPrivacyAgreement}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#1E4D8C] dark:text-[#6DA3F5] hover:underline pt-1 cursor-pointer"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                View Data Privacy Agreement (Republic Act No. 10173)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
