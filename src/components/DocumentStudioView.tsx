import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Landmark,
  Printer,
  QrCode,
  Settings,
  Table,
  X,
} from 'lucide-react';
import { Center, ChildRecord, PaperSize } from '../types/bnis';
import { exportCenterCsv, exportCenterExcelWorkbook } from '../utils/excelExport';
import { PdfDocumentType, generateOfficialPdf } from '../utils/pdfStudio';
import { evaluateChildWho } from '../utils/whoGrowth';
import { BagongPilipinasLogo } from './BagongPilipinasLogo';
import { BatangNutriCareLogo } from './BatangNutriCareLogo';

interface DocumentStudioViewProps {
  centers: Center[];
  childrenRecords: ChildRecord[];
  selectedCenterId: string | null;
  paperSize: PaperSize;
  customLogoDataUrl: string | null;
  lguLogoDataUrl: string | null;
  bagongPilipinasLogoDataUrl: string | null;
  onChangeCenter: (centerId: string) => void;
  onChangePaperSize: (size: PaperSize) => void;
  onOpenSettings: () => void;
  onOpenLguReports?: () => void;
  onNotify: (msg: string) => void;
}

export const DocumentStudioView: React.FC<DocumentStudioViewProps> = ({
  centers,
  childrenRecords,
  selectedCenterId,
  paperSize,
  customLogoDataUrl,
  lguLogoDataUrl,
  bagongPilipinasLogoDataUrl,
  onChangeCenter,
  onChangePaperSize,
  onOpenSettings,
  onOpenLguReports,
  onNotify,
}) => {
  const activeCenter = useMemo(
    () => centers.find((c) => c.id === selectedCenterId) || centers[0] || null,
    [centers, selectedCenterId]
  );

  const centerChildren = useMemo(
    () => (activeCenter ? childrenRecords.filter((c) => c.centerId === activeCenter.id) : []),
    [activeCenter, childrenRecords]
  );

  const counts = useMemo(() => {
    const orig = centerChildren.filter((c) => c.beneficiaryType === 'ORIGINAL').length;
    const add = centerChildren.filter((c) => c.beneficiaryType === 'ADDITIONAL').length;
    const repl = centerChildren.filter((c) => c.beneficiaryType === 'REPLACEMENT').length;
    const trans = centerChildren.filter((c) => c.beneficiaryType === 'TRANSFEREE').length;
    const drop = centerChildren.filter((c) => c.beneficiaryType === 'DROP_OUT').length;
    const atRisk = centerChildren.filter((c) => evaluateChildWho(c).isAtRisk).length;
    return { orig, add, repl, trans, drop, atRisk, total: centerChildren.length };
  }, [centerChildren]);

  const [busyDoc, setBusyDoc] = useState<PdfDocumentType | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [preview, setPreview] = useState<{ title: string; blobUrl: string; filename: string } | null>(
    null
  );
  const previewFrameRef = React.useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    return () => {
      if (preview?.blobUrl) URL.revokeObjectURL(preview.blobUrl);
    };
  }, [preview]);

  const handleGeneratePdf = async (
    docType: PdfDocumentType,
    title: string,
    mode: 'preview' | 'download'
  ) => {
    if (!activeCenter) return;
    setBusyDoc(docType);
    try {
      const result = await generateOfficialPdf(
        docType,
        activeCenter,
        centerChildren,
        paperSize,
        customLogoDataUrl,
        lguLogoDataUrl,
        bagongPilipinasLogoDataUrl
      );
      if (mode === 'download') {
        result.doc.save(result.filename);
        URL.revokeObjectURL(result.blobUrl);
        onNotify(`Saved ${result.filename}`);
      } else {
        if (preview?.blobUrl) URL.revokeObjectURL(preview.blobUrl);
        setPreview({ title, blobUrl: result.blobUrl, filename: result.filename });
      }
    } catch {
      onNotify('Could not build PDF preview. Try resetting or re-uploading your custom logo in Settings.');
    } finally {
      setBusyDoc(null);
    }
  };

  const handleExcelExport = async () => {
    if (!activeCenter) return;
    setExportingExcel(true);
    try {
      const filename = await exportCenterExcelWorkbook(activeCenter, centerChildren);
      onNotify(`Exported 6-tab workbook: ${filename}`);
    } finally {
      setExportingExcel(false);
    }
  };

  const handleCsvExport = () => {
    if (!activeCenter) return;
    const filename = exportCenterCsv(activeCenter, centerChildren);
    onNotify(`Exported CSV: ${filename}`);
  };

  const pdfCards: {
    id: PdfDocumentType;
    title: string;
    subtitle: string;
    metric: string;
    accent: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'ORIGINAL_MASTERLIST',
      title: '1. Original Beneficiaries Intake Masterlist PDF',
      subtitle:
        '3-page wide DSWD layout per 20-child batch (#1–#20, #21–#40): Page 1 Child & Health, Page 2 Parent & PES, Page 3 Baseline → 90d → 180d + Signatories.',
      metric: `${counts.orig} children · ${Math.max(1, Math.ceil(counts.orig / 20))} batch(es)`,
      accent: 'text-[#2962B2] dark:text-[#8FB8FF]',
      icon: <FileText className="w-5 h-5" />,
    },
    {
      id: 'ADDITIONAL_LIST',
      title: '2. Separate Additional Beneficiaries List PDF',
      subtitle: 'Clearly titled ADDITIONAL BENEFICIARIES with full 3-page DSWD layout, auto-sorted Male then Female.',
      metric: `${counts.add} children`,
      accent: 'text-[#6B9E2E] dark:text-[#A8D96B]',
      icon: <FileText className="w-5 h-5" />,
    },
    {
      id: 'REPLACEMENT_LIST',
      title: '3. Separate Replacement Beneficiaries List PDF',
      subtitle: 'Clearly titled REPLACEMENT BENEFICIARIES with complete profile, PES, and 3-stage nutritional tracking.',
      metric: `${counts.repl} children`,
      accent: 'text-[#E05D3C] dark:text-[#FFA58C]',
      icon: <FileText className="w-5 h-5" />,
    },
    {
      id: 'TRANSFEREE_LIST',
      title: '4. Separate Transferee Beneficiaries List PDF',
      subtitle: 'Clearly titled TRANSFEREE BENEFICIARIES for children transferred from another CDC/SNP facility.',
      metric: `${counts.trans} children`,
      accent: 'text-[#0D7A7A] dark:text-[#8BE6E4]',
      icon: <FileText className="w-5 h-5" />,
    },
    {
      id: 'DROPOUT_LIST',
      title: '5. Separate Drop Out Beneficiaries List PDF',
      subtitle: 'Clearly titled DROP OUT BENEFICIARIES audit record sheet separated cleanly from active feeding rosters.',
      metric: `${counts.drop} children`,
      accent: 'text-[#D32F2F] dark:text-[#FF9494]',
      icon: <FileText className="w-5 h-5" />,
    },
    {
      id: 'WHO_SUMMARY',
      title: '6. WHO Nutritional Status Summary Report PDF',
      subtitle: 'Aggregate tally broken down by Original, Additional, Replacement, Transferee, Drop Out, Male/Female, and WFA/HFA/WFH status.',
      metric: `${counts.total} total assessed`,
      accent: 'text-[#2962B2] dark:text-[#8FB8FF]',
      icon: <Table className="w-5 h-5" />,
    },
    {
      id: 'AT_RISK_REFERRAL',
      title: '7. At-Risk Child Referral Slip PDF',
      subtitle: 'Lists every moderately or severely undernourished child (Underweight, Stunted, Wasted) for RHU/BHS health referral.',
      metric: `${counts.atRisk} flagged children`,
      accent: 'text-[#D32F2F] dark:text-[#FF9494]',
      icon: <AlertTriangle className="w-5 h-5" />,
    },
    {
      id: 'QR_ID_CARDS',
      title: '8. Printable Student QR / Barcode ID Cards PDF',
      subtitle: '9-up landscape ID cards featuring unique CDC26-XXXXXX QR codes for rapid webcam or USB barcode weighing lookup.',
      metric: `${counts.total} ID cards`,
      accent: 'text-[#6B9E2E] dark:text-[#A8D96B]',
      icon: <QrCode className="w-5 h-5" />,
    },
    {
      id: 'CHILD_GROWTH_CARDS',
      title: '9. Individual Child Growth & Referral Cards PDF',
      subtitle: '2-up landscape printable cards per child showing Baseline → 90d → 180d WHO table, growth progress bars, RHU referral notes, and custom signatories.',
      metric: `${counts.total} growth cards · ${Math.max(1, Math.ceil(counts.total / 2))} sheet(s)`,
      accent: 'text-[#2962B2] dark:text-[#8FB8FF]',
      icon: <Activity className="w-5 h-5" />,
    },
  ];

  if (!activeCenter) {
    return (
      <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-12 text-center">
        <FileText className="w-10 h-10 text-[#4B5669] mx-auto" />
        <h2 className="mt-3 text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
          No Center Selected for Document Studio
        </h2>
        <p className="mt-1 text-xs text-[#4B5669] dark:text-[#9AA7BC]">
          Create or load a CDC / SNP Center first to generate official printable PDFs and 6-tab Excel workbooks.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Studio Controls Header */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-6 py-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#141923] dark:text-[#EDF2FA]">
            Official Document Studio — Government PDFs &amp; Offline Excel
          </h2>
          <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1">
            Official Philippine Government letterhead (DSWD FO XII + LGU Seal + Bagong Pilipinas) · 20 children per batch · 100% offline
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Center Picker */}
          <select
            value={activeCenter.id}
            onChange={(e) => onChangeCenter(e.target.value)}
            aria-label="Select Center"
            className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-3.5 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]"
          >
            {centers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.facilityName} ({c.cityMunicipality})
              </option>
            ))}
          </select>

          {/* Paper Size Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F2F5FA] dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D]">
            {(
              [
                { id: 'legal', label: 'Legal 8.5×14"' },
                { id: 'folio', label: 'Folio 8.5×13"' },
                { id: 'a4', label: 'A4 Landscape' },
              ] as { id: PaperSize; label: string }[]
            ).map((ps) => (
              <button
                key={ps.id}
                type="button"
                onClick={() => onChangePaperSize(ps.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                  paperSize === ps.id
                    ? 'bg-[#2962B2] text-white'
                    : 'text-[#4B5669] dark:text-[#9AA7BC] hover:text-[#141923] dark:hover:text-white'
                }`}
              >
                {ps.label}
              </button>
            ))}
          </div>

          {onOpenLguReports && (
            <button
              type="button"
              onClick={onOpenLguReports}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3.5 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[#6B9E2E] dark:text-[#A8D96B]" />
              LGU Consolidated Reports
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3.5 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Page
          </button>
        </div>
      </section>

      {/* Live Official Government PDF Header Preview */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#CBD5E4]/80 dark:border-[#2D394D] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
            <h3 className="text-xs font-bold text-[#141923] dark:text-[#EDF2FA] uppercase tracking-wide">
              Active PDF Government Letterhead Preview
            </h3>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3 py-1.5 text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            {lguLogoDataUrl ? 'Change LGU / Header Logos' : 'Upload LGU Logo in Settings'}
          </button>
        </div>

        <div className="bg-white px-6 py-5 text-[#141923]">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr_1fr] items-center gap-4">
            <div className="flex justify-center md:justify-start">
              <BatangNutriCareLogo customLogoDataUrl={customLogoDataUrl} compact />
            </div>

            <div className="text-center leading-tight space-y-0.5">
              <p className="text-[11px] text-[#4B5669]">Republic of the Philippines</p>
              <p className="text-xs sm:text-sm font-extrabold text-[#0A2454]">
                DEPARTMENT OF SOCIAL WELFARE AND DEVELOPMENT
              </p>
              <p className="text-[11px] font-bold text-[#2962B2]">Field Office XII — SOCCSKSARGEN</p>
              <p className="text-[11px] font-semibold text-[#141923]">
                Supplementary Feeding Program (SFP) · {activeCenter.cycleYear}
              </p>
              <p className="text-[10px] italic text-[#4B5669]">
                Local Government Unit of {activeCenter.cityMunicipality}, {activeCenter.province}
              </p>
            </div>

            <div className="flex items-center justify-center md:justify-end gap-3.5">
              {lguLogoDataUrl ? (
                <img
                  src={lguLogoDataUrl}
                  alt="LGU Official Seal"
                  className="h-13 w-13 object-contain"
                />
              ) : (
                <span className="text-[10px] font-medium text-[#64748B] border border-dashed border-[#CBD5E4] rounded-full px-2.5 py-2 text-center">
                  Optional LGU Logo
                </span>
              )}
              <BagongPilipinasLogo
                customOverrideDataUrl={bagongPilipinasLogoDataUrl}
                className="h-14 w-auto"
              />
            </div>
          </div>
          <div className="mt-3.5 border-t-2 border-[#0A2454] pt-0.5">
            <div className="border-t border-[#6B9E2E]" />
          </div>
        </div>
      </section>

      {/* Offline Excel & CSV Export Banner */}
      <section className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#E1F3C6] dark:bg-[#243812] text-[#1F3806] dark:text-[#A8D96B] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
              Multi-Sheet Excel Workbook (.xlsx) &amp; CSV Export
            </h3>
            <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] mt-1 leading-relaxed">
              6 structured tabs: <strong className="font-mono-num">Masterlist_CY2026</strong>,{' '}
              <strong className="font-mono-num">WHO_Nutritional_Status</strong>,{' '}
              <strong className="font-mono-num">Additional_List</strong>,{' '}
              <strong className="font-mono-num">Replacement_List</strong>,{' '}
              <strong className="font-mono-num">Transferee_List</strong>, and{' '}
              <strong className="font-mono-num">DropOut_List</strong> — comma-formatted names, Date of Birth in words, formula-injection protected cells, and Baseline → 90d → 180d columns after PES.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={exportingExcel}
            onClick={() => void handleExcelExport()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B9E2E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#5A8726] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingExcel ? 'Exporting...' : 'Save 6-Tab Excel (.xlsx)'}
          </button>
          <button
            type="button"
            onClick={handleCsvExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2.5 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Save CSV
          </button>
        </div>
      </section>

      {/* 8 Official Printable PDFs Grid (Generous Spacing) */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {pdfCards.map((card) => {
          const isBusy = busyDoc === card.id;
          return (
            <div
              key={card.id}
              className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] p-6 flex flex-col justify-between gap-5"
            >
              <div className="flex items-start gap-4">
                <div className={`mt-0.5 shrink-0 ${card.accent}`}>{card.icon}</div>
                <div className="min-w-0 space-y-1.5">
                  <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">{card.title}</h3>
                  <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC] leading-relaxed">
                    {card.subtitle}
                  </p>
                  <p className="pt-1 text-xs font-mono-num font-semibold text-[#141923] dark:text-[#EDF2FA]">
                    {card.metric}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#CBD5E4]/60 dark:border-[#2D394D]">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleGeneratePdf(card.id, card.title, 'preview')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3.5 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] disabled:opacity-50 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {isBusy ? 'Building...' : 'Preview / Print'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleGeneratePdf(card.id, card.title, 'download')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#215195] disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save PDF
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* In-App PDF Preview Modal */}
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-6xl h-[90vh] rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#CBD5E4] dark:border-[#2D394D] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA] truncate">
                  {preview.title}
                </h3>
                <p className="text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC] truncate">
                  {preview.filename}
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      previewFrameRef.current?.contentWindow?.focus();
                      previewFrameRef.current?.contentWindow?.print();
                    } catch {
                      onNotify('Use Download PDF to print from your PDF viewer.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-3.5 py-2 text-xs font-semibold text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <a
                  href={preview.blobUrl}
                  download={preview.filename}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#215195]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </a>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="p-1.5 rounded-lg text-[#4B5669] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <iframe
              ref={previewFrameRef}
              src={`${preview.blobUrl}#toolbar=1&navpanes=0&view=FitH`}
              title={preview.title}
              className="w-full flex-1 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
