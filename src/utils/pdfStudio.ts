import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import {
  resolveBagongPilipinasForPdf,
  resolveLguLogoForPdf,
} from '../components/BagongPilipinasLogo';
import { resolveLogoForPdf } from '../components/BatangNutriCareLogo';
import { AttendanceRecord, BeneficiaryType, Center, ChildRecord, PaperSize } from '../types/bnis';
import { getChildFeedingTotals, getFacilityFeedingSummary } from './feedingSchedule';
import {
  beneficiaryTypeLabel,
  calculateAgeInDays,
  formatChildIntakeName,
  formatDateInWords,
  formatDswdDate,
  formatParentIntakeName,
  referralStatusLabel,
  sortBeneficiariesOfficial,
} from './formatters';
import { evaluateChildWho, evaluateStage, formatZScore } from './whoGrowth';

export type PdfDocumentType =
  | 'ORIGINAL_MASTERLIST'
  | 'ADDITIONAL_LIST'
  | 'REPLACEMENT_LIST'
  | 'TRANSFEREE_LIST'
  | 'DROPOUT_LIST'
  | 'WHO_SUMMARY'
  | 'AT_RISK_REFERRAL'
  | 'QR_ID_CARDS'
  | 'CHILD_GROWTH_CARDS';

export interface PdfLogoAsset {
  dataUrl: string;
  aspectRatio: number;
  format: 'JPEG' | 'PNG';
}

export interface PdfLogoBundle {
  sfpLogo: PdfLogoAsset;
  lguLogo: PdfLogoAsset | null;
  bagongPilipinas: PdfLogoAsset;
}

function fitLogoBox(aspectRatio: number, maxW: number, maxH: number): { w: number; h: number } {
  const safeRatio = Number.isFinite(aspectRatio) && aspectRatio > 0.1 && aspectRatio < 15 ? aspectRatio : 1;
  let w = maxH * safeRatio;
  let h = maxH;
  if (w > maxW) {
    w = maxW;
    h = w / safeRatio;
  }
  return { w, h };
}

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

/**
 * Draws an authentic Philippine Government (DSWD Field Office XII) Official Letterhead:
 *  - Left:  Batang Nutri-Care / Supplementary Feeding Program logo
 *  - Center: Republic of the Philippines / DSWD / Field Office XII / SFP / LGU text hierarchy
 *  - Right: Optional LGU Official Seal (positioned immediately before) + Bagong Pilipinas emblem on far right
 *  - Followed by an official double-rule divider, document title band, and a non-overlapping bordered Facility Metadata grid.
 */
function drawOfficialLetterhead(
  doc: jsPDF,
  center: Center,
  logos: PdfLogoBundle,
  sheetTitle: string,
  subtitle: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 11;
  const headerTop = 6;
  const logoMaxH = 18.5;

  // 1. LEFT ZONE: Official Batang Nutri-Care / DSWD SFP Logo (proportionally fitted, never stretched)
  if (logos.sfpLogo.dataUrl) {
    try {
      const { w: sfpW, h: sfpH } = fitLogoBox(logos.sfpLogo.aspectRatio, 54, logoMaxH);
      const sfpY = headerTop + (logoMaxH - sfpH) / 2;
      doc.addImage(logos.sfpLogo.dataUrl, logos.sfpLogo.format, marginX, sfpY, sfpW, sfpH, 'sfp-logo', 'FAST');
    } catch {
      // Fallback text handled by center government header
    }
  }

  // 2. RIGHT ZONE: Optional LGU Logo immediately BEFORE Bagong Pilipinas emblem on far right
  let rightCursorX = pageWidth - marginX;
  if (logos.bagongPilipinas.dataUrl) {
    try {
      const { w: bpW, h: bpH } = fitLogoBox(logos.bagongPilipinas.aspectRatio, 23, logoMaxH + 0.5);
      const bpY = headerTop + (logoMaxH - bpH) / 2;
      rightCursorX -= bpW;
      doc.addImage(
        logos.bagongPilipinas.dataUrl,
        logos.bagongPilipinas.format,
        rightCursorX,
        bpY,
        bpW,
        bpH,
        'bp-logo',
        'FAST'
      );
      rightCursorX -= 4.5; // Clean gap before LGU logo
    } catch {
      // Safe fallback
    }
  }

  if (logos.lguLogo && logos.lguLogo.dataUrl) {
    try {
      const { w: lguW, h: lguH } = fitLogoBox(logos.lguLogo.aspectRatio, 23, logoMaxH - 0.5);
      const lguY = headerTop + (logoMaxH - lguH) / 2;
      rightCursorX -= lguW;
      doc.addImage(
        logos.lguLogo.dataUrl,
        logos.lguLogo.format,
        rightCursorX,
        lguY,
        lguW,
        lguH,
        'lgu-logo',
        'FAST'
      );
    } catch {
      // Safe fallback
    }
  }

  // 3. CENTER ZONE: Authentic Philippine Government Letterhead Typography
  const centerX = pageWidth / 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(55, 65, 81);
  doc.text('Republic of the Philippines', centerX, headerTop + 3.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(10, 36, 84);
  doc.text('DEPARTMENT OF SOCIAL WELFARE AND DEVELOPMENT', centerX, headerTop + 8.0, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(41, 98, 178);
  doc.text('Field Office XII — SOCCSKSARGEN', centerX, headerTop + 12.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(35, 45, 60);
  doc.text(`Supplementary Feeding Program (SFP) · ${center.cycleYear}`, centerX, headerTop + 16.0, {
    align: 'center',
  });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.1);
  doc.setTextColor(75, 86, 105);
  doc.text(`Local Government Unit of ${center.cityMunicipality}, ${center.province}`, centerX, headerTop + 19.6, {
    align: 'center',
  });

  // 4. Official Government Double-Rule Divider
  const ruleY = headerTop + 21.8;
  doc.setDrawColor(10, 36, 84);
  doc.setLineWidth(0.65);
  doc.line(marginX, ruleY, pageWidth - marginX, ruleY);
  doc.setDrawColor(107, 158, 46);
  doc.setLineWidth(0.28);
  doc.line(marginX, ruleY + 1.1, pageWidth - marginX, ruleY + 1.1);

  // 5. Document Sheet Title Banner
  const bannerY = ruleY + 2.6;
  doc.setFillColor(10, 36, 84);
  doc.rect(marginX, bannerY, pageWidth - marginX * 2, 7.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(255, 255, 255);
  doc.text(sheetTitle.toUpperCase(), marginX + 3.5, bannerY + 4.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.text(subtitle, pageWidth - marginX - 3.5, bannerY + 4.8, { align: 'right' });

  // 6. Structured Non-Overlapping Facility Metadata Grid (2 Rows x 3 Clean Columns)
  const metaY = bannerY + 8.6;
  const totalW = pageWidth - marginX * 2;
  const colWidths = [totalW * 0.37, totalW * 0.37, totalW * 0.26];
  const rowH = 5.8;

  doc.setFillColor(246, 249, 253);
  doc.setDrawColor(197, 209, 226);
  doc.setLineWidth(0.25);
  doc.rect(marginX, metaY, totalW, rowH * 2, 'FD');

  // Internal grid lines
  doc.line(marginX, metaY + rowH, marginX + totalW, metaY + rowH);
  doc.line(marginX + colWidths[0], metaY, marginX + colWidths[0], metaY + rowH * 2);
  doc.line(marginX + colWidths[0] + colWidths[1], metaY, marginX + colWidths[0] + colWidths[1], metaY + rowH * 2);

  const drawMetaCell = (colIdx: number, rowIdx: number, label: string, value: string) => {
    const xStart =
      marginX + (colIdx === 0 ? 0 : colIdx === 1 ? colWidths[0] : colWidths[0] + colWidths[1]) + 2.5;
    const maxCellW = colWidths[colIdx] - 5;
    const baselineY = metaY + rowIdx * rowH + 4.0;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(55, 65, 81);
    doc.text(label, xStart, baselineY);
    const labelW = doc.getTextWidth(label) + 1.8;

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(20, 25, 35);
    const trimmedVal = doc.splitTextToSize(value || '—', Math.max(20, maxCellW - labelW))[0] || '—';
    doc.text(trimmedVal, xStart + labelW, baselineY);
  };

  drawMetaCell(0, 0, 'CDC / SNP Facility:', `${center.facilityName} (${center.category})`);
  drawMetaCell(1, 0, 'City / Municipality & Province:', `${center.cityMunicipality}, ${center.province}`);
  drawMetaCell(2, 0, 'Cycle Year:', center.cycleYear);
  drawMetaCell(0, 1, 'Location / Barangay:', center.locationBarangay);
  drawMetaCell(1, 1, 'CDW / SNP Worker:', center.cdwName);
  drawMetaCell(
    2,
    1,
    'Indicators:',
    `PPAN: ${center.ppanPriority ? 'Yes' : 'No'} | Garden: ${center.communityGarden ? 'Yes' : 'No'} | WASH: ${
      center.washFacility ? 'Yes' : 'No'
    }`
  );

  return metaY + rowH * 2 + 3.5;
}

function drawSignatories(doc: jsPDF, center: Center, startY: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 11;
  const y = Math.min(Math.max(startY + 7, pageHeight - 28), pageHeight - 22);
  const colW = (pageWidth - marginX * 2) / 3;

  const prepTitle = center.preparedByTitle?.trim() || 'CDW / SNP Worker';
  const notedTitle = center.notedByTitle?.trim() || 'C/MSWDO / SFP Focal';
  const apprTitle = center.approvedByTitle?.trim() || 'Local Chief Exec / Head';

  const blocks = [
    { role: `Prepared By (${prepTitle}):`, name: center.preparedByName || center.cdwName, date: center.preparedByDate },
    { role: `Noted By (${notedTitle}):`, name: center.notedByName || '____________________________', date: center.notedByDate },
    { role: `Approved By (${apprTitle}):`, name: center.approvedByName || '____________________________', date: center.approvedByDate },
  ];

  blocks.forEach((b, i) => {
    const x = marginX + i * colW;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(75, 86, 105);
    doc.text(b.role, x, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(20, 25, 35);
    doc.text(b.name, x, y + 6.5);

    doc.setDrawColor(140, 155, 175);
    doc.setLineWidth(0.25);
    doc.line(x, y + 8, x + colW - 16, y + 8);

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
      `BNIS Intake · DSWD Field Office XII (${center.cityMunicipality}, ${center.province}) · ${center.facilityName}`,
      11,
      pageHeight - 5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 11, pageHeight - 5, { align: 'right' });
  }
}

/**
 * Generates the official 3-Page-Per-Batch (20 children per batch: #1-#20, #21-#40, ...)
 * DSWD Intake Masterlist PDF with generous cell padding & explicit column spacing.
 */
function buildIntakeListPdf(
  doc: jsPDF,
  center: Center,
  children: ChildRecord[],
  listType: BeneficiaryType,
  logos: PdfLogoBundle
) {
  const sorted = sortBeneficiariesOfficial(children.filter((c) => c.beneficiaryType === listType));
  const titleMap: Record<BeneficiaryType, string> = {
    ORIGINAL: 'ORIGINAL BENEFICIARIES — SFP CY 2026 INTAKE MASTERLIST',
    ADDITIONAL: 'ADDITIONAL BENEFICIARIES — SFP CY 2026 INTAKE SHEET',
    REPLACEMENT: 'REPLACEMENT BENEFICIARIES — SFP CY 2026 INTAKE SHEET',
    TRANSFEREE: 'TRANSFEREE BENEFICIARIES — SFP CY 2026 INTAKE SHEET',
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
      logos,
      `${titleMap[listType]} · PAGE 1 (CHILD & HEALTH)`,
      batchLabel
    );

    const page1Rows = batch.map((c, idx) => [
      String(startNum + idx),
      formatChildIntakeName(c),
      c.sex,
      formatDateInWords(c.dob),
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
      margin: { left: 11, right: 11, bottom: 14 },
      theme: 'grid',
      styles: {
        fontSize: 6.6,
        cellPadding: { top: 2.0, right: 1.9, bottom: 2.0, left: 1.9 },
        valign: 'middle',
        textColor: [20, 25, 35],
        lineColor: [197, 209, 226],
        lineWidth: 0.2,
      },
      alternateRowStyles: { fillColor: [248, 250, 253] },
      headStyles: {
        fillColor: [220, 233, 255],
        textColor: [10, 36, 84],
        fontStyle: 'bold',
        fontSize: 6.4,
        halign: 'center',
        valign: 'middle',
        cellPadding: { top: 2.2, right: 1.8, bottom: 2.2, left: 1.8 },
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { halign: 'left', cellWidth: 'auto' },
        2: { halign: 'center', cellWidth: 9 },
        3: { halign: 'center', cellWidth: 26 },
        4: { halign: 'center', cellWidth: 14 },
        5: { halign: 'center', cellWidth: 26 },
        6: { halign: 'left', cellWidth: 18 },
        7: { halign: 'center', cellWidth: 12 },
        8: { halign: 'center', cellWidth: 11 },
        9: { halign: 'left', cellWidth: 22 },
        10: { halign: 'center', cellWidth: 13 },
        11: { halign: 'center', cellWidth: 10 },
        12: { halign: 'left', cellWidth: 18 },
        13: { halign: 'left', cellWidth: 20 },
        14: { halign: 'center', cellWidth: 13 },
      },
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
      logos,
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
      margin: { left: 11, right: 11, bottom: 14 },
      theme: 'grid',
      styles: {
        fontSize: 6.9,
        cellPadding: { top: 2.1, right: 2.2, bottom: 2.1, left: 2.2 },
        valign: 'middle',
        textColor: [20, 25, 35],
        lineColor: [197, 209, 226],
        lineWidth: 0.2,
      },
      alternateRowStyles: { fillColor: [248, 250, 253] },
      headStyles: {
        fillColor: [225, 243, 198],
        textColor: [31, 56, 6],
        fontStyle: 'bold',
        fontSize: 6.7,
        halign: 'center',
        valign: 'middle',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        3: { halign: 'center', cellWidth: 10 },
        8: { halign: 'center', cellWidth: 16 },
        9: { halign: 'center', cellWidth: 18 },
      },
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
      logos,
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
        formatDateInWords(c.baseline.date) || '—',
        c.baseline.heightCm ? `${c.baseline.heightCm}` : '—',
        c.baseline.weightKg ? `${c.baseline.weightKg}` : '—',
        `${b.wfa.shortLabel} / ${b.hfa.shortLabel} / ${b.wfh.shortLabel}`,
        formatDateInWords(c.midline90.date) || '—',
        c.midline90.heightCm ? `${c.midline90.heightCm}` : '—',
        c.midline90.weightKg ? `${c.midline90.weightKg}` : '—',
        `${m.wfa.shortLabel} / ${m.hfa.shortLabel} / ${m.wfh.shortLabel}`,
        formatDateInWords(c.endline180.date) || '—',
        c.endline180.heightCm ? `${c.endline180.heightCm}` : '—',
        c.endline180.weightKg ? `${c.endline180.weightKg}` : '—',
        `${e.wfa.shortLabel} / ${e.hfa.shortLabel} / ${e.wfh.shortLabel}`,
      ];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: 11, right: 11, bottom: 33 },
      theme: 'grid',
      styles: {
        fontSize: 6.4,
        cellPadding: { top: 2.0, right: 1.8, bottom: 2.0, left: 1.8 },
        valign: 'middle',
        textColor: [20, 25, 35],
        lineColor: [197, 209, 226],
        lineWidth: 0.2,
      },
      alternateRowStyles: { fillColor: [248, 250, 253] },
      headStyles: {
        fillColor: [255, 224, 214],
        textColor: [74, 21, 6],
        fontStyle: 'bold',
        fontSize: 6.2,
        halign: 'center',
        valign: 'middle',
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        2: { halign: 'center', cellWidth: 9 },
        3: { halign: 'center', cellWidth: 21 },
        4: { halign: 'right', cellWidth: 12 },
        5: { halign: 'right', cellWidth: 12 },
        6: { halign: 'center', cellWidth: 25 },
        7: { halign: 'center', cellWidth: 21 },
        8: { halign: 'right', cellWidth: 12 },
        9: { halign: 'right', cellWidth: 12 },
        10: { halign: 'center', cellWidth: 25 },
        11: { halign: 'center', cellWidth: 21 },
        12: { halign: 'right', cellWidth: 12 },
        13: { halign: 'right', cellWidth: 12 },
        14: { halign: 'center', cellWidth: 25 },
      },
      head: [[
        '#',
        'Child Full Name',
        'Sex',
        'Base Date',
        'Ht(cm)',
        'Wt(kg)',
        'Base WFA / HFA / WFH',
        '90d Date',
        'Ht(cm)',
        'Wt(kg)',
        '90d WFA / HFA / WFH',
        '180d Date',
        'Ht(cm)',
        'Wt(kg)',
        '180d WFA / HFA / WFH',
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
  logos: PdfLogoBundle
) {
  const y = drawOfficialLetterhead(
    doc,
    center,
    logos,
    'WHO NUTRITIONAL STATUS SUMMARY REPORT (WFA · HFA · WFH)',
    `Total Encoded: ${children.length} · Generated ${formatDswdDate(new Date().toISOString().slice(0, 10))}`
  );

  const types: BeneficiaryType[] = ['ORIGINAL', 'ADDITIONAL', 'REPLACEMENT', 'TRANSFEREE', 'DROP_OUT'];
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
    margin: { left: 11, right: 11 },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: { top: 2.4, right: 3, bottom: 2.4, left: 3 }, textColor: [20, 25, 35], valign: 'middle' },
    alternateRowStyles: { fillColor: [248, 250, 253] },
    headStyles: { fillColor: [41, 98, 178], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center', fontStyle: 'bold' },
      4: { halign: 'center' },
      5: { halign: 'center' },
    },
    head: [['Beneficiary List', 'Male', 'Female', 'Total', 'At-Risk NS (Latest)', 'BNIS Portal Encoded']],
    body: listSummaryRows,
  });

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
    margin: { left: 11, right: 11, bottom: 33 },
    theme: 'grid',
    styles: { fontSize: 7.4, cellPadding: { top: 2.0, right: 2.4, bottom: 2.0, left: 2.4 }, textColor: [20, 25, 35], valign: 'middle' },
    alternateRowStyles: { fillColor: [248, 250, 253] },
    headStyles: { fillColor: [107, 158, 46], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center', fontStyle: 'bold' },
      5: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center', fontStyle: 'bold' },
      8: { halign: 'center' },
      9: { halign: 'center' },
      10: { halign: 'center', fontStyle: 'bold' },
    },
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
  logos: PdfLogoBundle
) {
  const sorted = sortBeneficiariesOfficial(children);
  const atRiskList = sorted
    .map((child) => ({ child, who: evaluateChildWho(child) }))
    .filter((item) => item.who.isAtRisk);

  const y = drawOfficialLetterhead(
    doc,
    center,
    logos,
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
      formatDateInWords(child.dob),
      formatParentIntakeName(child) || '—',
      `${stageName} (${formatDateInWords(stageEntry.date) || '—'})`,
      `${stageEntry.weightKg ?? '—'} kg / ${stageEntry.heightCm ?? '—'} cm`,
      `${ev.wfa.label} (${formatZScore(ev.wfa.zScore)})`,
      `${ev.hfa.label} (${formatZScore(ev.hfa.zScore)})`,
      `${ev.wfh.label} (${formatZScore(ev.wfh.zScore)})`,
      child.referralStatus && child.referralStatus !== 'NONE'
        ? `${referralStatusLabel(child.referralStatus)}${child.referralFacility ? ` (${child.referralFacility})` : ''}`
        : child.referredSocialServices
        ? 'Referred'
        : 'Pending',
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: 11, right: 11, bottom: 33 },
    theme: 'grid',
    styles: {
      fontSize: 7.1,
      cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
      textColor: [20, 25, 35],
      valign: 'middle',
    },
    alternateRowStyles: { fillColor: [255, 248, 248] },
    headStyles: { fillColor: [211, 47, 47], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      2: { halign: 'center', cellWidth: 10 },
      10: { halign: 'center', cellWidth: 18 },
    },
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

async function buildQrIdCardsPdf(doc: jsPDF, center: Center, children: ChildRecord[], logos: PdfLogoBundle) {
  const sorted = sortBeneficiariesOfficial(children);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 11;
  const marginY = 10;
  const cols = 3;
  const rowsPerPage = 3;
  const gapX = 7;
  const gapY = 6.5;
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

    // Card frame (crisp white background + navy border)
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(10, 36, 84);
    doc.setLineWidth(0.45);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, 'FD');

    // Top White Official Logo Header Band (Horizontal Batang Nutri-Care + Center Text + LGU + Bagong Pilipinas)
    const headerH = 13.5;
    let leftTextLimitX = x + 3;
    let rightTextLimitX = x + cardW - 3;

    // 1. Left: Horizontal Batang Nutri-Care Logo
    if (logos.sfpLogo.dataUrl) {
      try {
        const { w: sfpW, h: sfpH } = fitLogoBox(logos.sfpLogo.aspectRatio, 26, headerH - 3.2);
        const sfpX = x + 2.5;
        const sfpY = y + (headerH - sfpH) / 2;
        doc.addImage(logos.sfpLogo.dataUrl, logos.sfpLogo.format, sfpX, sfpY, sfpW, sfpH, 'sfp-logo', 'FAST');
        leftTextLimitX = sfpX + sfpW + 2;
      } catch {
        // Fallback handled by center text
      }
    }

    // 2. Right: Bagong Pilipinas (far right) + LGU Official Seal (immediately before Bagong Pilipinas)
    let rightEdgeX = x + cardW - 2.2;
    if (logos.bagongPilipinas.dataUrl) {
      try {
        const { w: bpW, h: bpH } = fitLogoBox(logos.bagongPilipinas.aspectRatio, 9.5, headerH - 3.2);
        rightEdgeX -= bpW;
        const bpY = y + (headerH - bpH) / 2;
        doc.addImage(
          logos.bagongPilipinas.dataUrl,
          logos.bagongPilipinas.format,
          rightEdgeX,
          bpY,
          bpW,
          bpH,
          'bp-logo',
          'FAST'
        );
        rightEdgeX -= 1.8;
      } catch {
        // Ignore if unable to render mini emblem
      }
    }

    if (logos.lguLogo?.dataUrl) {
      try {
        const { w: sealW, h: sealH } = fitLogoBox(logos.lguLogo.aspectRatio, 9.2, headerH - 3.4);
        rightEdgeX -= sealW;
        const sealY = y + (headerH - sealH) / 2;
        doc.addImage(
          logos.lguLogo.dataUrl,
          logos.lguLogo.format,
          rightEdgeX,
          sealY,
          sealW,
          sealH,
          'lgu-logo',
          'FAST'
        );
        rightEdgeX -= 1.5;
      } catch {
        // Ignore if unable to render mini seal
      }
    }
    rightTextLimitX = rightEdgeX;

    // 3. Center Header Text (fits cleanly between Batang Nutri-Care and LGU/Bagong Pilipinas)
    const centerAvailW = Math.max(20, rightTextLimitX - leftTextLimitX);
    const headerCenterX = leftTextLimitX + centerAvailW / 2;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(10, 36, 84);
    const titleLine = doc.splitTextToSize('DSWD FIELD OFFICE XII', centerAvailW)[0] || 'DSWD FO XII';
    doc.text(titleLine, headerCenterX, y + 4.8, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.2);
    doc.setTextColor(41, 98, 178);
    const progLine = doc.splitTextToSize(`SFP · ${center.cycleYear}`, centerAvailW)[0] || 'SFP CY 2026';
    doc.text(progLine, headerCenterX, y + 8.1, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.0);
    doc.setTextColor(75, 86, 105);
    const facLine =
      doc.splitTextToSize(`${center.facilityName}, ${center.cityMunicipality}`, centerAvailW)[0] ||
      center.facilityName;
    doc.text(facLine, headerCenterX, y + 11.2, { align: 'center' });

    // Official Government Navy + Nutri-Care Green Accent Bar under Header
    doc.setFillColor(10, 36, 84);
    doc.rect(x + 0.25, y + headerH, cardW - 0.5, 1.0, 'F');
    doc.setFillColor(107, 158, 46);
    doc.rect(x + 0.25, y + headerH + 1.0, cardW - 0.5, 0.75, 'F');

    // QR Code image
    const qrPayload = `${child.childCode}|${formatChildIntakeName(child)}|${child.dob}`;
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 180,
      color: { dark: '#141923', light: '#FFFFFF' },
    });
    const bodyTop = y + headerH + 3.2;
    const qrSize = Math.min(31, cardH - headerH - 9.5);
    doc.addImage(qrDataUrl, 'PNG', x + 4, bodyTop, qrSize, qrSize);

    // Student details beside QR
    const infoX = x + qrSize + 7.5;
    const infoMaxW = cardW - qrSize - 11;

    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(41, 98, 178);
    doc.text(child.childCode, infoX, bodyTop + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(20, 25, 35);
    const nameLines = doc.splitTextToSize(formatChildIntakeName(child), infoMaxW) as string[];
    doc.text(nameLines.slice(0, 2), infoX, bodyTop + 10.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(75, 86, 105);
    doc.text(`Sex: ${child.sex === 'M' ? 'Male' : 'Female'}  |  ${beneficiaryTypeLabel(child.beneficiaryType)}`, infoX, bodyTop + 19.6);
    doc.text(`DOB: ${formatDateInWords(child.dob) || '—'}`, infoX, bodyTop + 24.1);
    const parentLine = doc.splitTextToSize(`Parent: ${formatParentIntakeName(child) || '—'}`, infoMaxW)[0] || 'Parent: —';
    doc.text(parentLine, infoX, bodyTop + 28.6);

    // Barcode-style footer strip below QR
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(20, 25, 35);
    doc.text(`*${child.childCode}*`, x + 4 + qrSize / 2, y + cardH - 2.4, { align: 'center' });
  }
}

/**
 * Generates 2-up landscape printable Individual Child Growth & Referral Cards (2 cards per sheet)
 * with 3-stage Baseline -> 90d -> 180d anthropometry table, visual weight/height progression bars,
 * and RHU/BHS referral follow-up notes.
 */
function buildChildGrowthCardsPdf(
  doc: jsPDF,
  center: Center,
  children: ChildRecord[],
  logos: PdfLogoBundle
) {
  const sorted = sortBeneficiariesOfficial(children);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 11;
  const marginY = 10;
  const gapX = 8;
  const cardW = (pageWidth - marginX * 2 - gapX) / 2;
  const cardH = pageHeight - marginY * 2 - 8;

  if (sorted.length === 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('No beneficiary records available to generate Individual Child Growth Cards.', 15, 25);
    return;
  }

  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && i % 2 === 0) {
      doc.addPage();
    }
    const slot = i % 2;
    const x = marginX + slot * (cardW + gapX);
    const y = marginY;
    const child = sorted[i];
    const who = evaluateChildWho(child);

    // Outer card frame
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(10, 36, 84);
    doc.setLineWidth(0.5);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, 'FD');

    // Mini Official Letterhead Header Band
    const headerH = 16;
    if (logos.sfpLogo.dataUrl) {
      try {
        const { w: sfpW, h: sfpH } = fitLogoBox(logos.sfpLogo.aspectRatio, 30, headerH - 3.5);
        doc.addImage(logos.sfpLogo.dataUrl, logos.sfpLogo.format, x + 3, y + (headerH - sfpH) / 2, sfpW, sfpH, 'sfp-logo', 'FAST');
      } catch {
        // Safe fallback
      }
    }

    let rightX = x + cardW - 3;
    if (logos.bagongPilipinas.dataUrl) {
      try {
        const { w: bpW, h: bpH } = fitLogoBox(logos.bagongPilipinas.aspectRatio, 12, headerH - 3.5);
        rightX -= bpW;
        doc.addImage(logos.bagongPilipinas.dataUrl, logos.bagongPilipinas.format, rightX, y + (headerH - bpH) / 2, bpW, bpH, 'bp-logo', 'FAST');
        rightX -= 2;
      } catch {
        // Safe fallback
      }
    }
    if (logos.lguLogo?.dataUrl) {
      try {
        const { w: lguW, h: lguH } = fitLogoBox(logos.lguLogo.aspectRatio, 12, headerH - 3.5);
        rightX -= lguW;
        doc.addImage(logos.lguLogo.dataUrl, logos.lguLogo.format, rightX, y + (headerH - lguH) / 2, lguW, lguH, 'lgu-logo', 'FAST');
      } catch {
        // Safe fallback
      }
    }

    const cx = x + cardW / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(10, 36, 84);
    doc.text('INDIVIDUAL CHILD GROWTH & REFERRAL CARD', cx, y + 5.6, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(41, 98, 178);
    doc.text(`DSWD Field Office XII · SFP ${center.cycleYear}`, cx, y + 9.4, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.0);
    doc.setTextColor(75, 86, 105);
    const subFacility = doc.splitTextToSize(`${center.facilityName} · ${center.cityMunicipality}, ${center.province}`, cardW - 62)[0] || center.facilityName;
    doc.text(subFacility, cx, y + 13.0, { align: 'center' });

    // Double accent bar
    doc.setFillColor(10, 36, 84);
    doc.rect(x + 0.25, y + headerH, cardW - 0.5, 1.0, 'F');
    doc.setFillColor(107, 158, 46);
    doc.rect(x + 0.25, y + headerH + 1.0, cardW - 0.5, 0.7, 'F');

    // Child Profile Box
    const profY = y + headerH + 4;
    doc.setFillColor(246, 249, 253);
    doc.setDrawColor(197, 209, 226);
    doc.setLineWidth(0.25);
    doc.rect(x + 4, profY, cardW - 8, 25, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(10, 36, 84);
    const childNameLine = doc.splitTextToSize(formatChildIntakeName(child), cardW - 44)[0] || 'Unnamed Child';
    doc.text(childNameLine, x + 6.5, profY + 6);

    doc.setFont('courier', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(41, 98, 178);
    doc.text(child.childCode, x + cardW - 6.5, profY + 6, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(55, 65, 81);
    doc.text(
      `Sex: ${child.sex === 'M' ? 'Male' : 'Female'}   ·   DOB: ${formatDateInWords(child.dob) || '—'}   ·   List: ${beneficiaryTypeLabel(child.beneficiaryType)}`,
      x + 6.5,
      profY + 12.2
    );
    doc.text(
      `Child PSN: ${child.childPsn || '—'}   ·   Meal: ${child.mealType}`,
      x + 6.5,
      profY + 17.4
    );
    const parentStr = doc.splitTextToSize(`Parent/Guardian: ${formatParentIntakeName(child) || '—'}`, cardW - 14)[0] || 'Parent/Guardian: —';
    doc.text(parentStr, x + 6.5, profY + 22.4);

    // 3-Stage WHO Anthropometry Table
    const tblY = profY + 28.5;
    const stages: { name: string; entry: ChildRecord['baseline']; ev: ReturnType<typeof evaluateStage> }[] = [
      { name: 'Baseline (Day 1)', entry: child.baseline, ev: who.baseline },
      { name: 'Midline (90d)', entry: child.midline90, ev: who.midline90 },
      { name: 'Endline (180d)', entry: child.endline180, ev: who.endline180 },
    ];

    autoTable(doc, {
      startY: tblY,
      margin: { left: x + 4, right: pageWidth - (x + cardW - 4) },
      tableWidth: cardW - 8,
      theme: 'grid',
      styles: {
        fontSize: 6.8,
        cellPadding: { top: 2.0, right: 1.8, bottom: 2.0, left: 1.8 },
        textColor: [20, 25, 35],
        lineColor: [197, 209, 226],
        lineWidth: 0.2,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [10, 36, 84],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
        fontSize: 6.5,
      },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 26 },
        1: { halign: 'center', cellWidth: 23 },
        2: { halign: 'right', cellWidth: 15 },
        3: { halign: 'right', cellWidth: 15 },
      },
      head: [['Stage', 'Date', 'Wt (kg)', 'Ht (cm)', 'WFA / HFA / WFH (Z)']],
      body: stages.map((st) => [
        st.name,
        formatDateInWords(st.entry.date) || '—',
        st.entry.weightKg !== null ? st.entry.weightKg.toFixed(1) : '—',
        st.entry.heightCm !== null ? st.entry.heightCm.toFixed(1) : '—',
        st.entry.weightKg || st.entry.heightCm
          ? `${st.ev.wfa.shortLabel} (${formatZScore(st.ev.wfa.zScore)}) · ${st.ev.hfa.shortLabel} · ${st.ev.wfh.shortLabel}`
          : 'Not yet weighed',
      ]),
    });

    const afterTblY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? tblY + 38;

    // Visual Growth Progress Bar Panel (Weight & Height Progression)
    const chartY = afterTblY + 4;
    const chartH = 38;
    doc.setFillColor(248, 250, 253);
    doc.setDrawColor(197, 209, 226);
    doc.rect(x + 4, chartY, cardW - 8, chartH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(10, 36, 84);
    doc.text('WEIGHT & HEIGHT PROGRESSION (BASELINE -> 90D -> 180D)', x + 7, chartY + 5.5);

    const wVals = [child.baseline.weightKg, child.midline90.weightKg, child.endline180.weightKg];
    const hVals = [child.baseline.heightCm, child.midline90.heightCm, child.endline180.heightCm];
    const maxW = Math.max(20, ...wVals.filter((v): v is number => v !== null));
    const maxH = Math.max(120, ...hVals.filter((v): v is number => v !== null));
    const barMaxW = (cardW - 22) / 2 - 18;
    const labels = ['Base', '90d', '180d'];
    const barColors: [number, number, number][] = [
      [41, 98, 178],
      [107, 158, 46],
      [10, 36, 84],
    ];

    // Weight bars (left half)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(55, 65, 81);
    doc.text('Weight (kg)', x + 7, chartY + 11);
    labels.forEach((lbl, idx) => {
      const rowY = chartY + 14.5 + idx * 7;
      const val = wVals[idx];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(75, 86, 105);
      doc.text(lbl, x + 7, rowY + 3.2);
      doc.setFillColor(228, 234, 243);
      doc.rect(x + 17, rowY, barMaxW, 4, 'F');
      if (val !== null) {
        const [r, g, b] = barColors[idx];
        doc.setFillColor(r, g, b);
        doc.rect(x + 17, rowY, Math.max(2, (val / maxW) * barMaxW), 4, 'F');
        doc.setFont('courier', 'bold');
        doc.setTextColor(20, 25, 35);
        doc.text(`${val.toFixed(1)}`, x + 18.5 + barMaxW, rowY + 3.2);
      } else {
        doc.text('—', x + 18.5 + barMaxW, rowY + 3.2);
      }
    });

    // Height bars (right half)
    const rightHalfX = x + cardW / 2 + 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(55, 65, 81);
    doc.text('Height (cm)', rightHalfX, chartY + 11);
    labels.forEach((lbl, idx) => {
      const rowY = chartY + 14.5 + idx * 7;
      const val = hVals[idx];
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.4);
      doc.setTextColor(75, 86, 105);
      doc.text(lbl, rightHalfX, rowY + 3.2);
      doc.setFillColor(228, 234, 243);
      doc.rect(rightHalfX + 10, rowY, barMaxW, 4, 'F');
      if (val !== null) {
        const [r, g, b] = barColors[idx];
        doc.setFillColor(r, g, b);
        doc.rect(rightHalfX + 10, rowY, Math.max(2, (val / maxH) * barMaxW), 4, 'F');
        doc.setFont('courier', 'bold');
        doc.setTextColor(20, 25, 35);
        doc.text(`${val.toFixed(1)}`, rightHalfX + 11.5 + barMaxW, rowY + 3.2);
      } else {
        doc.text('—', rightHalfX + 11.5 + barMaxW, rowY + 3.2);
      }
    });

    // RHU / BHS Referral & Follow-up Box
    const refY = chartY + chartH + 4;
    const refH = Math.max(28, y + cardH - refY - 19);
    const isAtRisk = who.isAtRisk;
    doc.setFillColor(isAtRisk ? 255 : 246, isAtRisk ? 248 : 252, isAtRisk ? 248 : 243);
    doc.setDrawColor(isAtRisk ? 211 : 107, isAtRisk ? 47 : 158, isAtRisk ? 47 : 46);
    doc.setLineWidth(0.3);
    doc.rect(x + 4, refY, cardW - 8, refH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(isAtRisk ? 185 : 53, isAtRisk ? 28 : 98, isAtRisk ? 28 : 16);
    doc.text(
      isAtRisk
        ? 'NUTRITIONAL STATUS: AT-RISK — RHU / BHS FOLLOW-UP'
        : 'NUTRITIONAL STATUS: NORMAL / ON TRACK',
      x + 7,
      refY + 5.5
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    doc.setTextColor(35, 45, 60);
    doc.text(
      `Referral Status: ${referralStatusLabel(child.referralStatus)}   ·   Date: ${formatDateInWords(child.referralDate) || '—'}`,
      x + 7,
      refY + 11.2
    );
    doc.text(`RHU / BHS Facility: ${child.referralFacility || '—'}`, x + 7, refY + 16.2);
    const notesText = child.referralNotes?.trim() || 'No referral notes recorded yet.';
    const wrappedNotes = doc.splitTextToSize(`Follow-Up Notes: ${notesText}`, cardW - 15) as string[];
    doc.text(wrappedNotes.slice(0, 2), x + 7, refY + 21.4);

    // Compact Signatory Footer inside Card
    const sigY = y + cardH - 12;
    const prepTitle = center.preparedByTitle?.trim() || 'CDW / SNP Worker';
    const notedTitle = center.notedByTitle?.trim() || 'C/MSWDO / SFP Focal';
    doc.setDrawColor(160, 174, 192);
    doc.setLineWidth(0.2);
    doc.line(x + 5, sigY + 3.5, x + cardW / 2 - 4, sigY + 3.5);
    doc.line(x + cardW / 2 + 4, sigY + 3.5, x + cardW - 5, sigY + 3.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(20, 25, 35);
    doc.text(center.preparedByName || center.cdwName || '—', x + 5, sigY + 2.4);
    doc.text(center.notedByName || '_______________________', x + cardW / 2 + 4, sigY + 2.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.9);
    doc.setTextColor(75, 86, 105);
    doc.text(`Prepared By (${prepTitle})`, x + 5, sigY + 7.2);
    doc.text(`Noted By (${notedTitle})`, x + cardW / 2 + 4, sigY + 7.2);
  }
}

export async function generateOfficialPdf(
  type: PdfDocumentType,
  center: Center,
  children: ChildRecord[],
  paperSize: PaperSize,
  customLogoDataUrl: string | null,
  lguLogoDataUrl: string | null = null,
  bagongPilipinasLogoDataUrl: string | null = null
): Promise<{ blobUrl: string; filename: string; doc: jsPDF }> {
  const doc = createLandscapeDoc(paperSize);
  const [sfpLogo, lguLogo, bagongPilipinas] = await Promise.all([
    resolveLogoForPdf(customLogoDataUrl),
    resolveLguLogoForPdf(lguLogoDataUrl),
    resolveBagongPilipinasForPdf(bagongPilipinasLogoDataUrl),
  ]);
  const logos: PdfLogoBundle = { sfpLogo, lguLogo, bagongPilipinas };

  const safeFacility = center.facilityName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Center';
  let filename = `BNIS_${safeFacility}_${center.cycleYear.replace(/\s+/g, '')}.pdf`;

  switch (type) {
    case 'ORIGINAL_MASTERLIST':
      buildIntakeListPdf(doc, center, children, 'ORIGINAL', logos);
      filename = `BNIS_${safeFacility}_Original_Masterlist.pdf`;
      break;
    case 'ADDITIONAL_LIST':
      buildIntakeListPdf(doc, center, children, 'ADDITIONAL', logos);
      filename = `BNIS_${safeFacility}_Additional_Beneficiaries.pdf`;
      break;
    case 'REPLACEMENT_LIST':
      buildIntakeListPdf(doc, center, children, 'REPLACEMENT', logos);
      filename = `BNIS_${safeFacility}_Replacement_Beneficiaries.pdf`;
      break;
    case 'TRANSFEREE_LIST':
      buildIntakeListPdf(doc, center, children, 'TRANSFEREE', logos);
      filename = `BNIS_${safeFacility}_Transferee_Beneficiaries.pdf`;
      break;
    case 'DROPOUT_LIST':
      buildIntakeListPdf(doc, center, children, 'DROP_OUT', logos);
      filename = `BNIS_${safeFacility}_DropOut_Beneficiaries.pdf`;
      break;
    case 'WHO_SUMMARY':
      buildWhoSummaryPdf(doc, center, children, logos);
      filename = `BNIS_${safeFacility}_WHO_Nutritional_Summary.pdf`;
      break;
    case 'AT_RISK_REFERRAL':
      buildAtRiskReferralPdf(doc, center, children, logos);
      filename = `BNIS_${safeFacility}_AtRisk_Referral_Slip.pdf`;
      break;
    case 'QR_ID_CARDS':
      await buildQrIdCardsPdf(doc, center, children, logos);
      filename = `BNIS_${safeFacility}_Student_QR_ID_Cards.pdf`;
      break;
    case 'CHILD_GROWTH_CARDS':
      buildChildGrowthCardsPdf(doc, center, children, logos);
      filename = `BNIS_${safeFacility}_Child_Growth_Cards.pdf`;
      break;
  }

  drawPageFooter(doc, center);
  const pdfBytes = doc.output('arraybuffer');
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);
  return { blobUrl, filename, doc };
}

/**
 * Generates an official Monthly / Cycle Feeding Attendance Summary PDF for a single center
 * respecting per-facility target feeding days, Sat/Sun schedule, strict meal-received counts,
 * and Transferee previous-center carry-over days.
 */
export async function generateAttendancePdf(
  center: Center,
  children: ChildRecord[],
  centerAttendance: AttendanceRecord[],
  monthLabel: string,
  paperSize: PaperSize,
  customLogoDataUrl: string | null,
  lguLogoDataUrl: string | null = null,
  bagongPilipinasLogoDataUrl: string | null = null
): Promise<{ blobUrl: string; filename: string; doc: jsPDF }> {
  const doc = createLandscapeDoc(paperSize);
  const [sfpLogo, lguLogo, bagongPilipinas] = await Promise.all([
    resolveLogoForPdf(customLogoDataUrl),
    resolveLguLogoForPdf(lguLogoDataUrl),
    resolveBagongPilipinasForPdf(bagongPilipinasLogoDataUrl),
  ]);
  const logos: PdfLogoBundle = { sfpLogo, lguLogo, bagongPilipinas };

  const activeChildren = sortBeneficiariesOfficial(
    children.filter((c) => c.beneficiaryType !== 'DROP_OUT')
  );
  const sortedAtt = [...centerAttendance].sort((a, b) => a.date.localeCompare(b.date));
  const totalMealsServed = sortedAtt.reduce((sum, r) => sum + r.presentChildIds.length, 0);
  const schedule = getFacilityFeedingSummary(center, sortedAtt);

  const scheduleRangeText = schedule.startDate
    ? `${formatDswdDate(schedule.startDate)} – ${formatDswdDate(schedule.endDate)}`
    : 'Start Date Not Set';

  const y = drawOfficialLetterhead(
    doc,
    center,
    logos,
    `${schedule.targetDays}-DAY FEEDING ATTENDANCE SUMMARY (${monthLabel.toUpperCase()})`,
    `Schedule: ${schedule.scheduleLabel} (${scheduleRangeText}) · Cycle Day: ${schedule.effectiveCycleDay}/${schedule.targetDays} · Logged: ${sortedAtt.length}d · Meals Served: ${totalMealsServed}`
  );

  // Per-child attendance count (absent / no-meal days strictly NOT counted)
  const childCountMap = new Map<string, number>();
  for (const rec of sortedAtt) {
    for (const cid of rec.presentChildIds) {
      childCountMap.set(cid, (childCountMap.get(cid) || 0) + 1);
    }
  }

  const rows = activeChildren.map((c, idx) => {
    const daysFed = childCountMap.get(c.id) || 0;
    const totals = getChildFeedingTotals(c, daysFed, schedule.targetDays);
    const rate = sortedAtt.length > 0 ? Math.round((daysFed / sortedAtt.length) * 100) : 0;
    const daysCell =
      totals.previousDays > 0
        ? `${totals.totalDays} (${totals.previousDays} prev + ${totals.currentDays} here)`
        : String(totals.currentDays);
    return [
      String(idx + 1),
      c.childCode,
      formatChildIntakeName(c),
      c.sex,
      beneficiaryTypeLabel(c.beneficiaryType),
      c.mealType,
      daysCell,
      `${rate}%`,
      `${totals.totalDays} / ${schedule.targetDays} (${totals.progressPct}%)`,
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: 11, right: 11, bottom: 33 },
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: { top: 2.0, right: 2.4, bottom: 2.0, left: 2.4 },
      textColor: [20, 25, 35],
      valign: 'middle',
    },
    alternateRowStyles: { fillColor: [248, 250, 253] },
    headStyles: { fillColor: [10, 36, 84], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { halign: 'center', cellWidth: 26 },
      3: { halign: 'center', cellWidth: 12 },
      4: { halign: 'center', cellWidth: 24 },
      6: { halign: 'center', fontStyle: 'bold', cellWidth: 34 },
      7: { halign: 'center', cellWidth: 22 },
      8: { halign: 'center', cellWidth: 32 },
    },
    head: [[
      '#',
      'Child Code',
      'Child Full Name (FIRST, MIDDLE, LAST)',
      'Sex',
      'List',
      'Meal Type',
      'Meals Received (Excl. Absent)',
      'Center Rate',
      `${schedule.targetDays}-Day Progress`,
    ]],
    body:
      rows.length > 0
        ? rows
        : [['—', '—', 'No active beneficiaries encoded.', '', '', '', '0', '0%', `0 / ${schedule.targetDays}`]],
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  drawSignatories(doc, center, finalY);
  drawPageFooter(doc, center);

  const safeFacility = center.facilityName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Center';
  const safeMonth = monthLabel.replace(/[^a-zA-Z0-9]+/g, '_');
  const filename = `BNIS_${safeFacility}_Feeding_Attendance_${safeMonth}.pdf`;
  const pdfBytes = doc.output('arraybuffer');
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  return { blobUrl: URL.createObjectURL(blob), filename, doc };
}

/**
 * Generates an official LGU-Wide Consolidated SFP Report PDF aggregating multiple centers.
 */
export async function generateLguConsolidatedPdf(
  lguLabel: string,
  provinceLabel: string,
  cycleYear: string,
  centers: Center[],
  children: ChildRecord[],
  attendance: AttendanceRecord[],
  paperSize: PaperSize,
  customLogoDataUrl: string | null,
  lguLogoDataUrl: string | null = null,
  bagongPilipinasLogoDataUrl: string | null = null
): Promise<{ blobUrl: string; filename: string; doc: jsPDF }> {
  const doc = createLandscapeDoc(paperSize);
  const [sfpLogo, lguLogo, bagongPilipinas] = await Promise.all([
    resolveLogoForPdf(customLogoDataUrl),
    resolveLguLogoForPdf(lguLogoDataUrl),
    resolveBagongPilipinasForPdf(bagongPilipinasLogoDataUrl),
  ]);
  const logos: PdfLogoBundle = { sfpLogo, lguLogo, bagongPilipinas };

  const primaryCenter: Center = centers[0] || {
    id: 'lgu-summary',
    cycleYear,
    cityMunicipality: lguLabel,
    province: provinceLabel,
    facilityName: `All ${centers.length} CDC / SNP Facilities`,
    locationBarangay: 'LGU-Wide Consolidated',
    cdwName: 'C/MSWDO SFP Focal Person',
    category: 'CDC',
    ppanPriority: false,
    communityGarden: false,
    washFacility: false,
    preparedByName: '',
    preparedByTitle: 'SFP Focal Person',
    preparedByDate: new Date().toISOString().slice(0, 10),
    notedByName: '',
    notedByTitle: 'C/MSWDO',
    notedByDate: new Date().toISOString().slice(0, 10),
    approvedByName: '',
    approvedByTitle: 'Local Chief Executive',
    approvedByDate: new Date().toISOString().slice(0, 10),
    createdAt: '',
    updatedAt: '',
  };

  const syntheticHeaderCenter: Center = {
    ...primaryCenter,
    cycleYear,
    cityMunicipality: lguLabel,
    province: provinceLabel,
    facilityName: `LGU Consolidated (${centers.length} Centers)`,
    locationBarangay: 'All Covered Barangays',
    cdwName: 'Municipal / City SFP Focal',
  };

  const activeChildren = children.filter((c) => c.beneficiaryType !== 'DROP_OUT');
  const totalAtRisk = activeChildren.filter((c) => evaluateChildWho(c).isAtRisk).length;
  const totalMeals = attendance.reduce((sum, a) => sum + a.presentChildIds.length, 0);

  const y = drawOfficialLetterhead(
    doc,
    syntheticHeaderCenter,
    logos,
    `LGU-WIDE CONSOLIDATED SFP REPORT — ${lguLabel.toUpperCase()}`,
    `Centers: ${centers.length} · Active Beneficiaries: ${activeChildren.length} · At-Risk: ${totalAtRisk} · Meals Logged: ${totalMeals}`
  );

  // Center-by-Center Consolidation Table
  const centerRows = centers.map((c, idx) => {
    const cKids = children.filter((ch) => ch.centerId === c.id);
    const active = cKids.filter((ch) => ch.beneficiaryType !== 'DROP_OUT');
    const orig = cKids.filter((ch) => ch.beneficiaryType === 'ORIGINAL').length;
    const add = cKids.filter((ch) => ch.beneficiaryType === 'ADDITIONAL').length;
    const rep = cKids.filter((ch) => ch.beneficiaryType === 'REPLACEMENT').length;
    const trans = cKids.filter((ch) => ch.beneficiaryType === 'TRANSFEREE').length;
    const drop = cKids.filter((ch) => ch.beneficiaryType === 'DROP_OUT').length;
    const m = active.filter((ch) => ch.sex === 'M').length;
    const f = active.filter((ch) => ch.sex === 'F').length;
    const risk = active.filter((ch) => evaluateChildWho(ch).isAtRisk).length;
    const bnis = cKids.filter((ch) => ch.bnisEncoded).length;
    const feedSummary = getFacilityFeedingSummary(c, attendance);

    return [
      String(idx + 1),
      `${c.facilityName} (${c.category})`,
      c.locationBarangay,
      c.cdwName || '—',
      String(orig),
      String(add),
      String(rep),
      String(trans),
      String(drop),
      `${m} / ${f}`,
      String(active.length),
      String(risk),
      `${bnis}/${cKids.length}`,
      `${feedSummary.effectiveCycleDay}/${feedSummary.targetDays}`,
    ];
  });

  // Grand Total row
  const totOrig = children.filter((c) => c.beneficiaryType === 'ORIGINAL').length;
  const totAdd = children.filter((c) => c.beneficiaryType === 'ADDITIONAL').length;
  const totRep = children.filter((c) => c.beneficiaryType === 'REPLACEMENT').length;
  const totTrans = children.filter((c) => c.beneficiaryType === 'TRANSFEREE').length;
  const totDrop = children.filter((c) => c.beneficiaryType === 'DROP_OUT').length;
  const totM = activeChildren.filter((c) => c.sex === 'M').length;
  const totF = activeChildren.filter((c) => c.sex === 'F').length;
  const totBnis = children.filter((c) => c.bnisEncoded).length;

  centerRows.push([
    '',
    `GRAND TOTAL (${centers.length} CENTERS)`,
    '',
    '',
    String(totOrig),
    String(totAdd),
    String(totRep),
    String(totTrans),
    String(totDrop),
    `${totM} / ${totF}`,
    String(activeChildren.length),
    String(totalAtRisk),
    `${totBnis}/${children.length}`,
    `${totalMeals} meals`,
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: 11, right: 11, bottom: 33 },
    theme: 'grid',
    styles: {
      fontSize: 6.9,
      cellPadding: { top: 2.0, right: 1.8, bottom: 2.0, left: 1.8 },
      textColor: [20, 25, 35],
      valign: 'middle',
    },
    alternateRowStyles: { fillColor: [248, 250, 253] },
    headStyles: { fillColor: [10, 36, 84], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      4: { halign: 'center', cellWidth: 13 },
      5: { halign: 'center', cellWidth: 13 },
      6: { halign: 'center', cellWidth: 13 },
      7: { halign: 'center', cellWidth: 14 },
      8: { halign: 'center', cellWidth: 13 },
      9: { halign: 'center', cellWidth: 17 },
      10: { halign: 'center', fontStyle: 'bold', cellWidth: 15 },
      11: { halign: 'center', cellWidth: 15 },
      12: { halign: 'center', cellWidth: 19 },
      13: { halign: 'center', cellWidth: 19 },
    },
    head: [[
      '#',
      'CDC / SNP Facility',
      'Barangay',
      'CDW / Worker',
      'Orig',
      'Add',
      'Repl',
      'Transf',
      'Drop',
      'M / F',
      'Active',
      'At-Risk',
      'BNIS Done',
      'Feeding Days',
    ]],
    body: centerRows,
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;
  drawSignatories(doc, syntheticHeaderCenter, finalY);
  drawPageFooter(doc, syntheticHeaderCenter);

  const safeLgu = lguLabel.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'LGU';
  const safeCycle = cycleYear.replace(/\s+/g, '');
  const filename = `BNIS_LGU_Consolidated_${safeLgu}_${safeCycle}.pdf`;
  const pdfBytes = doc.output('arraybuffer');
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  return { blobUrl: URL.createObjectURL(blob), filename, doc };
}
