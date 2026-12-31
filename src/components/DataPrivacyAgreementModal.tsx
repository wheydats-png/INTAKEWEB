import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  Lock,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import privacyDocRaw from '../../electron/assets/docs/DATA-PRIVACY-AGREEMENT.txt?raw';

export const CURRENT_PRIVACY_AGREEMENT_VERSION = 'RA-10173-v1.0';

interface DataPrivacyAgreementModalProps {
  mode: 'gate' | 'review';
  appVersion: string;
  initialOperatorName?: string;
  acceptedAt?: string | null;
  acceptedBy?: string | null;
  acceptedVersion?: string | null;
  onAccept?: (operatorName: string) => Promise<void> | void;
  onClose?: () => void;
}

const TAGALOG_PRIVACY_SUMMARY = `BNIS INTAKE — KASUNDUAN SA PRIBASIYA AT PROTEKSYON NG DATOS
REPUBLIC ACT NO. 10173 (DATA PRIVACY ACT OF 2012 NG PILIPINAS)
DSWD FIELD OFFICE XII — SUPPLEMENTARY FEEDING PROGRAM (SFP CY 2026)
====================================================================
Bersyon ng Kasunduan: ${CURRENT_PRIVACY_AGREEMENT_VERSION}

1. LAYUNIN AT BATAYANG LEGAL
   Ang Kasunduang ito ay sumasaklaw sa ligtas, legal, at offline na
   pagkolekta, pag-encode, pag-imbak, at pag-uulat ng Personal at
   Sensitibong Impormasyon ng mga batang benepisyaryo (edad 2–5) at ng
   kanilang mga magulang/tagapag-alaga sa ilalim ng DSWD Field Office XII
   Supplementary Feeding Program (SFP), alinsunod sa Republic Act No. 10173
   (Data Privacy Act of 2012) at mga panuntunan ng National Privacy Commission.

2. MGA DATOS NA PINOPROSESO
   - Impormasyon ng Bata: Buong pangalan, kasarian, petsa ng kapanganakan,
     PhilSys Number (PSN), kategorya ng benepisyaryo, kapansanan, kalusugan
     (deworming, Vitamin A, allergy/kondisyon), at WHO Nutritional Status
     (Baseline, Midline 90-day, at Endline 180-day).
   - Impormasyon ng Magulang / Pamilya: Pangalan, PhilSys PSN, pinagkukunan
     ng kita, IP Affiliation, 4Ps Household #, at natapos na PES Modules.
   - Operasyon ng Programa: 120-day feeding attendance, RHU/BHS referrals,
     at lokal na offline audit log ng mga pagbabago.

3. 100% OFFLINE NA IMBAKAN AT ENCRYPTION (AES-256-GCM)
   - Walang hindi awtorisadong pagpapadala sa internet: Lahat ng tala ay
     nananatiling lokal at naka-encrypt sa kompyuter na ito.
   - Protektado ang database, snapshots, at audit logs gamit ang AES-256-GCM
     encryption na nakatali sa Windows DPAPI at opsyonal na Master Vault
     Passphrase / 4-Digit PIN.
   - Ang mga backup sa USB flash drive ay dapat naka-encrypt (.bnis.json)
     kapag ipinapasa sa C/MSWDO o DSWD Field Office XII.

4. TUNGKULIN NG AWTORISADONG OPERATOR / CDW / FOCAL
   Sa pagtanggap ng kasunduang ito, ikaw ay nangangako na:
   a) Gagamitin lamang ang mga datos para sa opisyal na operasyon ng DSWD
      SFP CY 2026, WHO nutrition monitoring, BNIS encoding, at ulat ng LGU.
   b) Titiyaking may pahintulot (informed consent) ang magulang o
      tagapag-alaga bago i-encode ang personal at pangkalusugang datos ng bata.
   c) Iingatan ang laptop gamit ang PIN o Vault Passphrase, magla-logout
      kapag iiwan ang kompyuter, at itatago nang maayos ang mga printed
      masterlist at USB backup.
   d) Hindi kailanman ibabahagi, ipo-post, o kukunan ng larawan para sa
      hindi awtorisadong tao ang anumang listahan ng benepisyaryo o PhilSys PSN.
   e) Agad na iuulat sa C/MSWDO at DSWD Field Office XII Data Protection
      Officer (DPO) kung mawala ang device/USB o may pinaghihinalaang data breach.

5. KARAPATAN NG MAGULANG AT TAGAPAG-ALAGA (DATA SUBJECTS)
   May karapatan ang magulang o legal na tagapag-alaga na malaman kung
   paano ginagamit ang datos ng kanilang anak, humiling ng pagwawasto sa
   maling entry, at magtanong sa CDW, C/MSWDO, o DSWD XII DPO.`;

export const DataPrivacyAgreementModal: React.FC<DataPrivacyAgreementModalProps> = ({
  mode,
  appVersion,
  initialOperatorName = '',
  acceptedAt,
  acceptedBy,
  acceptedVersion,
  onAccept,
  onClose,
}) => {
  const [lang, setLang] = useState<'en' | 'tl'>('en');
  const [operatorInput, setOperatorInput] = useState(initialOperatorName);
  const [checkAuthorized, setCheckAuthorized] = useState(false);
  const [checkConfidential, setCheckConfidential] = useState(false);
  const [checkConsent, setCheckConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const allChecked = checkAuthorized && checkConfidential && checkConsent;
  const activeDocText = lang === 'en' ? privacyDocRaw : TAGALOG_PRIVACY_SUMMARY;

  const handleDownloadCopy = () => {
    const header =
      acceptedAt
        ? `ACCEPTED RECORD: ${acceptedBy || 'Authorized Operator'} on ${new Date(acceptedAt).toLocaleString()} (Version ${acceptedVersion || CURRENT_PRIVACY_AGREEMENT_VERSION})\n\n`
        : '';
    const blob = new Blob([header + activeDocText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BNIS_Intake_Data_Privacy_Agreement_${CURRENT_PRIVACY_AGREEMENT_VERSION}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleAcceptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allChecked || !onAccept || submitting) return;
    setSubmitting(true);
    try {
      await onAccept(operatorInput.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dpa-modal-title"
    >
      <div className="w-full max-w-3xl java-panel shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Classic Java Swing Dialog Titlebar */}
        <div className="px-4 py-2.5 java-dialog-titlebar flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-sm font-bold text-white min-w-0">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span id="dpa-modal-title" className="truncate">
              Data Privacy &amp; Confidentiality Agreement (Republic Act No. 10173)
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono-num text-white/85 hidden sm:inline">
              v{appVersion} · {CURRENT_PRIVACY_AGREEMENT_VERSION}
            </span>
            {mode === 'review' && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1 text-white/85 hover:text-white hover:bg-white/15 cursor-pointer"
                aria-label="Close Data Privacy Agreement"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Sub-Toolbar: Language Toggle & Download Copy */}
        <div className="px-4 py-2 java-toolbar flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] mr-1">
              Language:
            </span>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                lang === 'en' ? 'java-btn-primary' : 'java-btn'
              }`}
            >
              English (Official)
            </button>
            <button
              type="button"
              onClick={() => setLang('tl')}
              className={`px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                lang === 'tl' ? 'java-btn-primary' : 'java-btn'
              }`}
            >
              Tagalog / Filipino
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadCopy}
            className="inline-flex items-center gap-1.5 java-btn px-2.5 py-1 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#1E4D8C] dark:text-[#6DA3F5]" />
            Save Copy (.txt)
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto bg-[#F7F9FC] dark:bg-[#181F2B] flex-1">
          {/* Acceptance Status Banner (Review Mode) */}
          {mode === 'review' && acceptedAt && (
            <div className="border border-[#9CC58A] dark:border-[#2F5922] bg-[#E8F6E2] dark:bg-[#1B2F15] px-3.5 py-2.5 text-xs text-[#1E4615] dark:text-[#BBE5A8] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#3B7A23] dark:text-[#8CD172]" />
                <span>
                  <strong>Accepted &amp; Logged:</strong>{' '}
                  {acceptedBy || 'Workstation Operator'} ·{' '}
                  <span className="font-mono-num">
                    {new Date(acceptedAt).toLocaleString()}
                  </span>{' '}
                  ({acceptedVersion || CURRENT_PRIVACY_AGREEMENT_VERSION})
                </span>
              </div>
              <span className="inline-flex items-center gap-1 font-semibold">
                <Lock className="w-3.5 h-3.5" />
                RA 10173 Active
              </span>
            </div>
          )}

          {/* Gate Notice */}
          {mode === 'gate' && (
            <div className="border border-[#9BB7E0] dark:border-[#2E4B78] bg-[#EBF3FF] dark:bg-[#16253E] px-3.5 py-2.5 text-xs text-[#133463] dark:text-[#C9DFFF] flex items-start gap-2">
              <FileCheck2 className="w-4 h-4 shrink-0 mt-0.5 text-[#1E4D8C] dark:text-[#6DA3F5]" />
              <span>
                {lang === 'en' ? (
                  <>
                    <strong>Required Before Encoding:</strong> Because BNIS Intake processes Sensitive Personal Information of minor children (ages 2–5) and families, please review and accept this{' '}
                    <strong>Republic Act No. 10173 (Data Privacy Act of 2012)</strong> agreement once on this workstation. Your acceptance is recorded in the encrypted offline Audit Log.
                  </>
                ) : (
                  <>
                    <strong>Kinakailangan Bago Mag-encode:</strong> Dahil nagpoproseso ang BNIS Intake ng Sensitibong Impormasyon ng mga bata (edad 2–5) at kanilang pamilya, basahin at tanggapin ang kasunduang ito sa ilalim ng{' '}
                    <strong>Republic Act No. 10173 (Data Privacy Act of 2012)</strong>. Itatala ang iyong pagsang-ayon sa naka-encrypt na offline Audit Log.
                  </>
                )}
              </span>
            </div>
          )}

          {/* Official Agreement Text Box */}
          <div className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#11161F] p-4 max-h-64 sm:max-h-72 overflow-y-auto">
            <pre className="whitespace-pre-wrap font-sans text-xs sm:text-[13px] leading-relaxed text-[#1C1E21] dark:text-[#E4E6EB]">
              {activeDocText}
            </pre>
          </div>

          {/* Interactive Acceptance Form (Gate Mode) */}
          {mode === 'gate' && (
            <form id="dpa-accept-form" onSubmit={(e) => void handleAcceptSubmit(e)} className="space-y-3">
              <div className="border border-[#9AA7BA] dark:border-[#35435A] bg-white dark:bg-[#141A24] p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <label className="text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                    {lang === 'en'
                      ? 'Authorized Operator / CDW / Focal Name'
                      : 'Pangalan ng Awtorisadong Operator / CDW / Focal'}
                    <span className="block font-normal text-[11px] text-[#556070] dark:text-[#9AA8BE]">
                      {lang === 'en'
                        ? 'Recorded in the encrypted local audit log'
                        : 'Itatala sa naka-encrypt na lokal na audit log'}
                    </span>
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-[#556070] dark:text-[#9AA8BE] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={operatorInput}
                      onChange={(e) => setOperatorInput(e.target.value)}
                      placeholder="e.g. Maria Santos (CDW / SFP Focal)"
                      className="w-full border border-[#8E9BAE] dark:border-[#35435A] bg-[#F7F9FC] dark:bg-[#11161F] pl-8 pr-2.5 py-1.5 text-xs text-[#1C1E21] dark:text-[#E4E6EB] focus:border-[#1E4D8C] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#DCE2EC] dark:border-[#242F42] space-y-2.5">
                  <label className="flex items-start gap-2.5 text-xs text-[#1C1E21] dark:text-[#E4E6EB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checkAuthorized}
                      onChange={(e) => setCheckAuthorized(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#1E4D8C] shrink-0"
                    />
                    <span>
                      {lang === 'en'
                        ? 'I confirm that I am an authorized DSWD Field Office XII, C/MSWDO, LGU, or CDC/SNP worker using this software strictly for official Supplementary Feeding Program (SFP) operations.'
                        : 'Pinatutunayan ko na ako ay awtorisadong tauhan ng DSWD Field Office XII, C/MSWDO, LGU, o CDC/SNP na gumagamit ng sistemang ito para lamang sa opisyal na operasyon ng SFP.'}
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-[#1C1E21] dark:text-[#E4E6EB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checkConfidential}
                      onChange={(e) => setCheckConfidential(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#1E4D8C] shrink-0"
                    />
                    <span>
                      {lang === 'en'
                        ? 'I will protect all child & parent personal data, PhilSys PSNs, and health/nutritional records from unauthorized disclosure, and secure all printed masterlists and encrypted USB backups (.bnis.json).'
                        : 'Iingatan ko ang lahat ng personal na datos ng bata at magulang, PhilSys PSN, at rekord ng kalusugan laban sa hindi awtorisadong pagbabahagi, at iingatan ang mga printed masterlist at naka-encrypt na USB backup.'}
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 text-xs text-[#1C1E21] dark:text-[#E4E6EB] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checkConsent}
                      onChange={(e) => setCheckConsent(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#1E4D8C] shrink-0"
                    />
                    <span>
                      {lang === 'en'
                        ? 'I acknowledge that parent/guardian informed consent is required when encoding minor beneficiaries in accordance with Republic Act No. 10173 (Data Privacy Act of 2012).'
                        : 'Kinikilala ko na kailangan ang pahintulot (informed consent) ng magulang o tagapag-alaga sa pag-encode ng mga batang benepisyaryo alinsunod sa Republic Act No. 10173 (Data Privacy Act of 2012).'}
                    </span>
                  </label>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="px-4 py-2.5 bg-[#EDF1F7] dark:bg-[#151B26] border-t border-[#9AA7BA] dark:border-[#2B364A] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-[#425066] dark:text-[#9AA8BE]">
            100% Offline · AES-256-GCM Encrypted · RA 10173 Compliant
          </span>

          {mode === 'gate' ? (
            <button
              type="submit"
              form="dpa-accept-form"
              disabled={!allChecked || submitting}
              className="inline-flex items-center gap-1.5 java-btn-success px-4 py-1.5 text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting
                ? 'Recording Acceptance…'
                : lang === 'en'
                  ? 'I Agree & Continue to BNIS Intake'
                  : 'Sumasang-ayon Ako at Magpatuloy'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="java-btn-primary px-4 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
