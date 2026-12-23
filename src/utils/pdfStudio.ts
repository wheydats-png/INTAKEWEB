import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { resolveLogoForPdf } from '../components/BatangNutriCareLogo';
import { BeneficiaryType, Center, ChildRecord, PaperSize } from '../types/bnis';
import {
  beneficiaryTypeLabel,
  calculateAgeInDays,
  formatChildIntakeName,
  formatDswdDate,
  formatParentIntakeName,
  sortBeneficiariesOfficial,
} from './formatters';
import { evaluateChildWho, evaluateStage, formatZScore } from './whoGrowth';

export type PdfDocumentType =
  | 'ORIGINAL_MASTERLIST'
  | 'ADDITIONAL_LIST'
  | 'REPLACEMENT_LIST'
  | 'DROPOUT_LIST'
  | 'WHO_SUMMARY'
  | 'AT_RISK_REFERRAL'
  | 'QR_ID_CARDS';

/**
 * Paper dimensions in millimeters (Landscape)
 */
function getPaperFormatMm(paperSize: PaperSize): [number, number] {
  switch (paperSize) {
    case 'legal':
      return [355.6, 215.9]; // 14 x 8.5 in
    case 'folio':
      return [330.2, 215.9]; // 13 x 8.5 in (Philippine Long Bond)
    case 'a4':
      return [297, 210];
  }
}

function createLandscapeDoc(paperSize: PaperSize): jsPDF {
  const [w, h] = getPaperFormatMm(paperSize);
  return new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [w, h],
  });
}

function drawOfficialLetterhead(
  doc: jsPDF,
  center: Center,
  logo: { dataUrl: string; aspectRatio: number },
  sheetTitle: string,
  subtitle: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 10;

  // Centered non-cramped official horizontal Batang Nutri-Care logo banner
  if (logo.dataUrl) {
    try {
      const logoH = 20;
      const logoW = Math.min(logoH * logo.aspectRatio, 96);
      doc.addImage(logo.dataUrl, 'PNG', (pageWidth - logoW) / 2, 4.5, logoW, logoH, undefined, 'FAST');
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(41, 98, 178);
      doc.text('BATANG NUTRI-CARE — DSWD REGION XII SUPPLEMENTARY FEEDING PROGRAM', pageWidth / 2, 14, {
        align: 'center',
      });
    }
  }

  // Subtle regional line directly beneath the centered official logo
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(75, 86, 105);
  doc.text('DEPARTMENT OF SOCIAL WELFARE AND DEVELOPMENT · FIELD OFFICE XII (SOCCSKSARGEN)', pageWidth / 2, 26.8, {
    align: 'center',
  });

  // Document Sheet Title Banner
  doc.setFillColor(41, 98, 178);
  doc.rect(marginX, 29, pageWidth - marginX * 2, 7.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(sheetTitle.toUpperCase(), marginX + 3, 33.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(subtitle, pageWidth - marginX - 3, 33.8, { align: 'right' });

  // Clean 2-row facility metadata block
  doc.setTextColor(20, 25, 35);
  doc.setFontSize(7.6);
  const y1 = 40.5;
  const y2 = 45.0;

  doc.setFont('helvetica', 'bold');
  doc.text('Facility:', marginX, y1);
  doc.setFont('helvetica', 'normal');
  doc.text(`${center.facilityName} (${center.category})`, marginX + 14, y1);

  doc.setFont('helvetica', 'bold');
  doc.text('City/Municipality & Province:', pageWidth * 0.36, y1);
  doc.setFont('helvetica', 'normal');
  doc.text(`${center.cityMunicipality}, ${center.province}`, pageWidth * 0.36 + 42, y1);

  doc.setFont('helvetica', 'bold');
  doc.text('Cycle Year:', pageWidth * 0.78, y1);
  doc.setFont('helvetica', 'normal');
  doc.text(center.cycleYear, pageWidth * 0.78 + 18, y1);

  doc.setFont('helvetica', 'bold');
  doc.text('Location:', marginX, y2);
  doc.setFont('helvetica', 'normal');
  doc.text(center.locationBarangay, marginX + 16, y2);

  doc.setFont('helvetica', 'bold');
  doc.text('CDW / Worker:', pageWidth * 0.36, y2);
  doc.setFont('helvetica', 'normal');
  doc.text(center.cdwName, pageWidth * 0.36 + 22, y2);

  doc.setFont('helvetica', 'bold');
  doc.text('Indicators:', pageWidth * 0.68, y2);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `PPAN: ${center.ppanPriority ? 'Yes' : 'No'} | Garden: ${center.communityGarden ? 'Yes' : 'No'} | WASH: ${
      center.washFacility ? 'Yes' : 'No'
    }`,
    pageWidth * 0.68 + 16,
    y2
  );

  // Hairline rule
  doc.setDrawColor(203, 213, 228);
  doc.setLineWidth(0.3);
  doc.line(marginX, 47.5, pageWidth - marginX, 47.5);

  return 50;
}

function drawSignatories(doc: jsPDF, center: Center, startY: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const y = Math.min(Math.max(startY + 6, pageHeight - 28), pageHeight - 22);
  const colW = (pageWidth - 20) / 3;

  const blocks = [
    { role: 'Prepared By (CDW / SNP Worker):', name: center.preparedByName || center.cdwName, date: center.preparedByDate },
    { role: 'Noted By (C/MSWDO / SFP Focal):', name: center.notedByName || '____________________________', date: center.notedByDate },
    { role: 'Approved By (Local Chief Exec / Head):', name: center.approvedByName || '____________________________', date: center.approvedByDate },
  ];

  doc.setTextColor(20, 25, 35);
  blocks.forEach((b, i) => {
    const x = 10 + i * colW;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(75, 86, 105);
    doc.text(b.role, x, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(20, 25, 35);
    doc.text(b.name, x, y + 6.5);

    doc.setDrawColor(140, 155, 175);
    doc.setLineWidth(0.25);
    doc.line(x, y + 8, x + colW - 14, y + 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(75, 86, 105);
    doc.text(`Date: ${formatDswdDate(b.date) || '________________'}`, x, y + 12);
  });
}

function drawPageFooter(doc: jsPDF, center: Center) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 112, 130);
    doc.text(
      `BNIS Intake · DSWD Region XII (${center.cityMunicipality}, ${center.province}) · ${center.facilityName}`,
      10,
      pageHeight - 5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 10, pageHeight - 5, { align: 'right' });
  }
}

/**
 * Generates the official 3-Page-Per-Batch (20 children per batch: #1-#20, #21-#40, ...)
 * DSWD Intake Masterlist PDF for Original, Additional, Replacement, or Drop Out lists.
 */
function buildIntakeListPdf(
  doc: jsPDF,
  center: Center,
  children: ChildRecord[],
  listType: BeneficiaryType,
  logo: { dataUrl: string; aspectRatio: number }
) {
  const sorted = sortBeneficiariesOfficial(children.filter((c) => c.beneficiaryType === listType));
  const titleMap: Record<BeneficiaryType, string> = {
    ORIGINAL: 'ORIGINAL BENEFICIARIES — SFP CY 2026 INTAKE MASTERLIST',
    ADDITIONAL: 'ADDITIONAL BENEFICIARIES — SFP CY 2026 INTAKE SHEET',
    REPLACEMENT: 'REPLACEMENT BENEFICIARIES — SFP CY 2026 INTAKE SHEET',
    DROP_OUT: 'DROP OUT BENEFICIARIES — SFP CY 2026 RECORD SHEET',
  };

  const BATCH_SIZE = 20;
  const batches: ChildRecord[][] = [];
  if (sorted.length === 0) {
    batches.push([]);
  } else {
    for (let i = 0; i < sorted.length; i += BATCH_SIZE) {
      batches.push(sorted.slice(i, i + BATCH_SIZE));
    }
  }

  batches.forEach((batch, batchIdx) => {
    const startNum = batchIdx * BATCH_SIZE + 1;
    const endNum = batchIdx * BATCH_SIZE + Math.max(batch.length, 0);
    const batchLabel =
      batch.length > 0
        ? `Batch ${batchIdx + 1}/${batches.length} · Beneficiaries #${startNum}–#${endNum} (Total: ${sorted.length})`
        : `No ${beneficiaryTypeLabel(listType)} Beneficiaries Encoded`;

    // PAGE 1 OF BATCH: CHILD PROFILE & HEALTH/MEAL SERVICES
    if (batchIdx > 0) doc.addPage();
    let y = drawOfficialLetterhead(
      doc,
      center,
      logo,
      `${titleMap[listType]} · PAGE 1 (CHILD & HEALTH)`,
      batchLabel
    );

    const page1Rows = batch.map((c, idx) => [
      String(startNum + idx),
      formatChildIntakeName(c),
      c.sex,
      formatDswdDate(c.dob),
      String(calculateAgeInDays(c.dob, c.baseline.date) ?? '—'),
      c.childPsn || '—',
      c.disabilityType || 'None',
      c.childOfSoloParent ? 'Yes' : 'No',
      c.monitoredEo70 ? 'Yes' : 'No',
      c.mealType,
      c.dewormed ? 'Yes' : 'No',
      c.vitaminA ? 'Yes' : 'No',
      c.foodAllergy || 'None',
      c.otherMedicalConditions || 'None',
      c.referredSocialServices ? 'Yes' : 'No',
    ]);

    autoTable(doc, {
      startY: y,
      margin: { left: 10, right: 10 },
      theme: 'grid',
      styles: { fontSize: 6.7, cellPadding: 1.4, textColor: [20, 25, 35], lineColor: [203, 213, 228] },
      headStyles: { fillColor: [220, 233, 255], textColor: [10, 36, 84], fontStyle: 'bold', fontSize: 6.5 },
      head: [[
        '#',
        'Child Full Name (FIRST, MIDDLE, LAST)',
        'Sex',
        'Date of Birth',
        'Age (Days)',
        'Child PSN / PhilSys',
        'Disability',
        'Solo Parent',
        'EO 70',
        'Meal Type',
        'Dewormed',
        'Vit A',
        'Food Allergy',
        'Medical Cond.',
        'Referred',
      ]],
      body: page1Rows.length > 0 ? page1Rows : [['—', 'No records in this list.', '', '', '', '', '', '', '', '', '', '', '', '', '']],
    });

    // PAGE 2 OF BATCH: PARENT / GUARDIAN & PES
    doc.addPage();
    y = drawOfficialLetterhead(
      doc,
      center,
      logo,
      `${titleMap[listType]} · PAGE 2 (PARENT / GUARDIAN & PES)`,
      batchLabel
    );

    const page2Rows = batch.map((c, idx) => [
      String(startNum + idx),
      formatChildIntakeName(c),
      formatParentIntakeName(c) || '—',
      c.parentSex,
      c.parentPsn || '—',
      c.sourceOfIncome || '—',
      c.ipAffiliation || 'None',
      c.pantawidHouseholdNo || 'Non-4Ps',
      c.parentWithDisability ? 'Yes' : 'No',
      c.attendedPes ? 'Yes' : 'No',
      c.pesModules.length > 0 ? c.pesModules.join(', ') : 'None',
    ]);

    autoTable(doc, {
      startY: y,
      margin: { left: 10, right: 10 },
      theme: 'grid',
      styles: { fontSize: 6.9, cellPadding: 1.5, textColor: [20, 25, 35], lineColor: [203, 213, 228] },
      headStyles: { fillColor: [225, 243, 198], textColor: [31, 56, 6], fontStyle: 'bold', fontSize: 6.7 },
      head: [[
        '#',
        'Child Reference Name',
        'Parent / Guardian Full Name (FIRST, MIDDLE, LAST)',
        'Sex',
        'Parent PSN / PhilSys',
        'Source of Income',
        'IP Affiliation',
        'Pantawid (4Ps) HH #',
        'Parent PWD',
        'Attended PES',
        'PES Modules (1–13)',
      ]],
      body: page2Rows.length > 0 ? page2Rows : [['—', 'No records in this list.', '', '', '', '', '', '', '', '', '']],
    });

    // PAGE 3 OF BATCH: NUTRITIONAL STATUS (BASELINE -> MIDLINE 90D -> ENDLINE 180D) + SIGNATORIES
    doc.addPage();
    y = drawOfficialLetterhead(
      doc,
      center,
      logo,
      `${titleMap[listType]} · PAGE 3 (NUTRITIONAL STATUS & SIGNATORIES)`,
      batchLabel
    );

    const page3Rows = batch.map((c, idx) => {
      const b = evaluateStage(c.sex, c.dob, c.baseline);
      const m = evaluateStage(c.sex, c.dob, c.midline90, c.baseline);
      const e = evaluateStage(c.sex, c.dob, c.endline180, c.baseline);
      return [
        String(startNum + idx),
        formatChildIntakeName(c),
        c.sex,
        formatDswdDate(c.baseline.date) || '—',
        c.baseline.heightCm ? `${c.baseline.heightCm}` : '—',
        c.baseline.weightKg ? `${c.baseline.weightKg}` : '—',
        `${b.wfa.shortLabel}/${b.hfa.shortLabel}/${b.wfh.shortLabel}`,
        formatDswdDate(c.midline90.date) || '—',
        c.midline90.heightCm ? `${c.midline90.heightCm}` : '—',
        c.midline90.weightKg ? `${c.midline90.weightKg}` : '—',
        `${m.wfa.shortLabel}/${m.hfa.shortLabel}/${m.wfh.shortLabel}`,
        formatDswdDate(c.endline180.date) || '—',
        c.endline180.heightCm ? `${c.endline180.heightCm}` : '—',
        c.endline180.weightKg ? `${c.endline180.weightKg}` : '—',
        `${e.wfa.shortLabel}/${e.hfa.shortLabel}/${e.wfh.shortLabel}`,
      ];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: 10, right: 10, bottom: 32 },
      theme: 'grid',
      styles: { fontSize: 6.4, cellPadding: 1.3, textColor: [20, 25, 35], lineColor: [203, 213, 228] },
      headStyles: { fillColor: [255, 224, 214], textColor: [74, 21, 6], fontStyle: 'bold', fontSize: 6.2 },
      head: [[
        '#',
        'Child Full Name',
        'Sex',
        'Base Date',
        'Ht(cm)',
        'Wt(kg)',
        'Base WFA/HFA/WFH',
        '90d Date',
        'Ht(cm)',
        'Wt(kg)',
        '90d WFA/HFA/WFH',
        '180d Date',
        'Ht(cm)',
        'Wt(kg)',
        '180d WFA/HFA/WFH',
      ]],
      body: page3Rows.length > 0 ? page3Rows : [['—', 'No records in this list.', '', '', '', '', '', '', '', '', '', '', '', '', '']],
    });

    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
    drawSignatories(doc, center, finalY);
  });
}

function buildWhoSummaryPdf(
  doc: jsPDF,
  center: Center,
  children: ChildRecord[],
  logo: { dataUrl: string; aspectRatio: number }
) {
  const y = drawOfficialLetterhead(
    doc,
    center,
    logo,
    'WHO NUTRITIONAL STATUS SUMMARY REPORT (WFA · HFA · WFH)',
    `Total Encoded: ${children.length} · Generated ${formatDswdDate(new Date().toISOString().slice(0, 10))}`
  );

  // Table 1: Breakdown by Beneficiary Type & Sex
  const types: BeneficiaryType[] = ['ORIGINAL', 'ADDITIONAL', 'REPLACEMENT', 'DROP_OUT'];
  const listSummaryRows = types.map((t) => {
    const group = children.filter((c) => c.beneficiaryType === t);
    const male = group.filter((c) => c.sex === 'M').length;
    const female = group.filter((c) => c.sex === 'F').length;
    const atRisk = group.filter((c) => evaluateChildWho(c).isAtRisk).length;
    const encoded = group.filter((c) => c.bnisEncoded).length;
    return [beneficiaryTypeLabel(t), String(male), String(female), String(group.length), String(atRisk), String(encoded)];
  });
  const totalM = children.filter((c) => c.sex === 'M').length;
  const totalF = children.filter((c) => c.sex === 'F').length;
  const totalAtRisk = children.filter((c) => evaluateChildWho(c).isAtRisk).length;
  const totalEnc = children.filter((c) => c.bnisEncoded).length;
  listSummaryRows.push(['TOTAL', String(totalM), String(totalF), String(children.length), String(totalAtRisk), String(totalEnc)]);

  autoTable(doc, {
    startY: y,
    margin: { left: 10, right: 10 },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: [20, 25, 35] },
    headStyles: { fillColor: [41, 98, 178], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['Beneficiary List', 'Male', 'Female', 'Total', 'At-Risk NS (Latest)', 'BNIS Portal Encoded']],
    body: listSummaryRows,
  });

  // Table 2: WHO Nutritional Status Counts Across Baseline, Midline (90d), Endline (180d)
  const countMetric = (
    stage: 'baseline' | 'midline90' | 'endline180',
    metric: 'wfa' | 'hfa' | 'wfh',
    label: string,
    sex?: 'M' | 'F'
  ) =>
    children.filter((c) => {
      if (sex && c.sex !== sex) return false;
      const ev = evaluateChildWho(c)[stage];
      return ev[metric].label === label;
    }).length;

  const categories: { group: string; metric: 'wfa' | 'hfa' | 'wfh'; label: string }[] = [
    { group: 'WFA', metric: 'wfa', label: 'Severely Underweight' },
    { group: 'WFA', metric: 'wfa', label: 'Underweight' },
    { group: 'WFA', metric: 'wfa', label: 'Normal' },
    { group: 'WFA', metric: 'wfa', label: 'Overweight' },
    { group: 'HFA', metric: 'hfa', label: 'Severely Stunted' },
    { group: 'HFA', metric: 'hfa', label: 'Stunted' },
    { group: 'HFA', metric: 'hfa', label: 'Normal' },
    { group: 'HFA', metric: 'hfa', label: 'Tall' },
    { group: 'WFH', metric: 'wfh', label: 'Severely Wasted' },
    { group: 'WFH', metric: 'wfh', label: 'Wasted' },
    { group: 'WFH', metric: 'wfh', label: 'Normal' },
    { group: 'WFH', metric: 'wfh', label: 'Overweight' },
    { group: 'WFH', metric: 'wfh', label: 'Obese' },
  ];

  const whoRows = categories.map((cat) => [
    cat.group,
    cat.label,
    String(countMetric('baseline', cat.metric, cat.label, 'M')),
    String(countMetric('baseline', cat.metric, cat.label, 'F')),
    String(countMetric('baseline', cat.metric, cat.label)),
    String(countMetric('midline90', cat.metric, cat.label, 'M')),
    String(countMetric('midline90', cat.metric, cat.label, 'F')),
    String(countMetric('midline90', cat.metric, cat.label)),
    String(countMetric('endline180', cat.metric, cat.label, 'M')),
    String(countMetric('endline180', cat.metric, cat.label, 'F')),
    String(countMetric('endline180', cat.metric, cat.label)),
  ]);

  const afterTable1 = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 95;
  autoTable(doc, {
    startY: afterTable1 + 6,
    margin: { left: 10, right: 10, bottom: 32 },
    theme: 'grid',
    styles: { fontSize: 7.4, cellPadding: 1.6, textColor: [20, 25, 35] },
    headStyles: { fillColor: [107, 158, 46], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [[
      'Index',
      'WHO Classification',
      'Base (M)',
      'Base (F)',
      'Base Total',
      '90d (M)',
      '90d (F)',
      '90d Total',
      '180d (M)',
      '180d (F)',
      '180d Total',
    ]],
    body: whoRows,
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 160;
  drawSignatories(doc, center, finalY);
}

function buildAtRiskReferralPdf(
  doc: jsPDF,
  center: Center,
  children: ChildRecord[],
  logo: { dataUrl: string; aspectRatio: number }
) {
  const sorted = sortBeneficiariesOfficial(children);
  const atRiskList = sorted
    .map((child) => ({ child, who: evaluateChildWho(child) }))
    .filter((item) => item.who.isAtRisk);

  const y = drawOfficialLetterhead(
    doc,
    center,
    logo,
    'AT-RISK CHILD HEALTH & NUTRITION REFERRAL SLIP (MODERATE / SEVERE)',
    `Flagged Children: ${atRiskList.length} · For Barangay Health Station / RHU Nutritionist Action`
  );

  const rows = atRiskList.map(({ child, who }, idx) => {
    const ev = who.latestEvaluation;
    const stageEntry =
      who.latestStage === 'endline180'
        ? child.endline180
        : who.latestStage === 'midline90'
        ? child.midline90
        : child.baseline;
    const stageName =
      who.latestStage === 'endline180'
        ? 'Endline 180d'
        : who.latestStage === 'midline90'
        ? 'Midline 90d'
        : 'Baseline';

    return [
      String(idx + 1),
      formatChildIntakeName(child),
      child.sex,
      formatDswdDate(child.dob),
      formatParentIntakeName(child) || '—',
      `${stageName} (${formatDswdDate(stageEntry.date) || '—'})`,
      `${stageEntry.weightKg ?? '—'} kg / ${stageEntry.heightCm ?? '—'} cm`,
      `${ev.wfa.label} (${formatZScore(ev.wfa.zScore)})`,
      `${ev.hfa.label} (${formatZScore(ev.hfa.zScore)})`,
      `${ev.wfh.label} (${formatZScore(ev.wfh.zScore)})`,
      child.referredSocialServices ? 'Yes' : 'Pending',
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: 10, right: 10, bottom: 32 },
    theme: 'grid',
    styles: { fontSize: 7.1, cellPadding: 1.6, textColor: [20, 25, 35] },
    headStyles: { fillColor: [211, 47, 47], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [[
      '#',
      'Child Full Name',
      'Sex',
      'DOB',
      'Parent / Guardian',
      'Latest Stage',
      'Wt / Ht',
      'WFA Status (Z)',
      'HFA Status (Z)',
      'WFH Status (Z)',
      'Referred',
    ]],
    body:
      rows.length > 0
        ? rows
        : [['—', 'No children currently classified as moderately or severely undernourished.', '', '', '', '', '', '', '', '', '']],
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  drawSignatories(doc, center, finalY);
}

async function buildQrIdCardsPdf(doc: jsPDF, center: Center, children: ChildRecord[]) {
  const sorted = sortBeneficiariesOfficial(children);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const marginY = 10;
  const cols = 3;
  const rowsPerPage = 3;
  const gapX = 5;
  const gapY = 5;
  const cardW = (pageWidth - marginX * 2 - gapX * (cols - 1)) / cols;
  const cardH = (pageHeight - marginY * 2 - gapY * (rowsPerPage - 1) - 8) / rowsPerPage;
  const perPage = cols * rowsPerPage;

  if (sorted.length === 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('No beneficiary records available to generate Student QR ID Cards.', 15, 25);
    return;
  }

  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && i % perPage === 0) {
      doc.addPage();
    }
    const slot = i % perPage;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);
    const child = sorted[i];

    // Card frame
    doc.setDrawColor(41, 98, 178);
    doc.setLineWidth(0.45);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, 'S');

    // Header band
    doc.setFillColor(41, 98, 178);
    doc.rect(x, y, cardW, 11, 'F');
    doc.setFillColor(107, 158, 46);
    doc.rect(x, y + 11, cardW, 1.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('BATANG NUTRI-CARE · DSWD XII SFP CY 2026', x + 3, y + 5.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(`${center.facilityName} · ${center.cityMunicipality}`, x + 3, y + 9.2);

    // QR Code image
    const qrPayload = `${child.childCode}|${formatChildIntakeName(child)}|${child.dob}`;
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 180,
      color: { dark: '#141923', light: '#FFFFFF' },
    });
    const qrSize = Math.min(34, cardH - 18);
    doc.addImage(qrDataUrl, 'PNG', x + 3.5, y + 15.5, qrSize, qrSize);

    // Student details beside QR
    const infoX = x + qrSize + 6.5;
    const infoMaxW = cardW - qrSize - 9;

    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(41, 98, 178);
    doc.text(child.childCode, infoX, y + 20);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(20, 25, 35);
    const nameLines = doc.splitTextToSize(formatChildIntakeName(child), infoMaxW) as string[];
    doc.text(nameLines.slice(0, 2), infoX, y + 26);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(75, 86, 105);
    doc.text(`Sex: ${child.sex === 'M' ? 'Male' : 'Female'}  |  List: ${beneficiaryTypeLabel(child.beneficiaryType)}`, infoX, y + 36);
    doc.text(`DOB: ${formatDswdDate(child.dob) || '—'}`, infoX, y + 41);
    doc.text(`Parent: ${(formatParentIntakeName(child) || '—').slice(0, 28)}`, infoX, y + 46);

    // Barcode-style footer strip
    doc.setFont('courier', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(20, 25, 35);
    doc.text(`*${child.childCode}*`, x + 3.5 + qrSize / 2, y + cardH - 2.5, { align: 'center' });
  }
}

export async function generateOfficialPdf(
  type: PdfDocumentType,
  center: Center,
  children: ChildRecord[],
  paperSize: PaperSize,
  customLogoDataUrl: string | null
): Promise<{ blobUrl: string; filename: string; doc: jsPDF }> {
  const doc = createLandscapeDoc(paperSize);
  const logo = await resolveLogoForPdf(customLogoDataUrl);
  const safeFacility = center.facilityName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');

  let filename = `BNIS_${safeFacility}_${center.cycleYear.replace(/\s+/g, '')}.pdf`;

  switch (type) {
    case 'ORIGINAL_MASTERLIST':
      buildIntakeListPdf(doc, center, children, 'ORIGINAL', logo);
      filename = `BNIS_${safeFacility}_Original_Masterlist.pdf`;
      break;
    case 'ADDITIONAL_LIST':
      buildIntakeListPdf(doc, center, children, 'ADDITIONAL', logo);
      filename = `BNIS_${safeFacility}_Additional_Beneficiaries.pdf`;
      break;
    case 'REPLACEMENT_LIST':
      buildIntakeListPdf(doc, center, children, 'REPLACEMENT', logo);
      filename = `BNIS_${safeFacility}_Replacement_Beneficiaries.pdf`;
      break;
    case 'DROPOUT_LIST':
      buildIntakeListPdf(doc, center, children, 'DROP_OUT', logo);
      filename = `BNIS_${safeFacility}_DropOut_Beneficiaries.pdf`;
      break;
    case 'WHO_SUMMARY':
      buildWhoSummaryPdf(doc, center, children, logo);
      filename = `BNIS_${safeFacility}_WHO_Nutritional_Summary.pdf`;
      break;
    case 'AT_RISK_REFERRAL':
      buildAtRiskReferralPdf(doc, center, children, logo);
      filename = `BNIS_${safeFacility}_AtRisk_Referral_Slip.pdf`;
      break;
    case 'QR_ID_CARDS':
      await buildQrIdCardsPdf(doc, center, children);
      filename = `BNIS_${safeFacility}_Student_QR_ID_Cards.pdf`;
      break;
  }

  drawPageFooter(doc, center);
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, filename, doc };
}
