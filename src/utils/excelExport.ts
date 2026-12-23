import writeXlsxFile, { type Row, type Sheet, type FileContent } from 'write-excel-file/browser';
import { BeneficiaryType, Center, ChildRecord } from '../types/bnis';
import {
  beneficiaryTypeLabel,
  calculateAgeInDays,
  formatChildIntakeName,
  formatDswdDate,
  formatParentIntakeName,
  sortBeneficiariesOfficial,
} from './formatters';
import { sanitizeSpreadsheetCell } from './security';
import { evaluateChildWho, evaluateStage, formatZScore } from './whoGrowth';

/**
 * Builds canonical masterlist row objects with comma-formatted names, Child PSN,
 * Health & PES columns, followed by Baseline -> Midline (90d) -> Endline (180d) columns placed AFTER PES.
 * Every cell is sanitized against spreadsheet formula injection (=, +, -, @, tab, CR).
 */
function buildMasterlistRows(center: Center, records: ChildRecord[]): Record<string, string | number>[] {
  const sorted = sortBeneficiariesOfficial(records);
  return sorted.map((c, idx) => {
    const b = evaluateStage(c.sex, c.dob, c.baseline);
    const m = evaluateStage(c.sex, c.dob, c.midline90, c.baseline);
    const e = evaluateStage(c.sex, c.dob, c.endline180, c.baseline);

    const raw: Record<string, unknown> = {
      'Seq #': idx + 1,
      'Child Code': c.childCode,
      'Cycle Year': center.cycleYear,
      Province: center.province,
      'City / Municipality': center.cityMunicipality,
      'CDC / SNP Facility': center.facilityName,
      Category: center.category,
      'Barangay / Location': center.locationBarangay,
      'CDW Name': center.cdwName,
      'Beneficiary List': beneficiaryTypeLabel(c.beneficiaryType),
      'Child Full Name (FIRST, MIDDLE, LAST)': formatChildIntakeName(c),
      Sex: c.sex,
      'Date of Birth (MMMM/DD/YYYY)': formatDswdDate(c.dob),
      'Exact Age (Days)': calculateAgeInDays(c.dob, c.baseline.date) ?? '',
      'Child PSN / PhilSys #': c.childPsn,
      'Disability Type': c.disabilityType,
      'Child of Solo Parent': c.childOfSoloParent ? 'Yes' : 'No',
      'Monitored EO 70': c.monitoredEo70 ? 'Yes' : 'No',
      'Provided Meal Type': c.mealType,
      Dewormed: c.dewormed ? 'Yes' : 'No',
      'Provided Vitamin A': c.vitaminA ? 'Yes' : 'No',
      'Food Intolerance / Allergy': c.foodAllergy,
      'Other Medical Conditions': c.otherMedicalConditions,
      'Referred for Social Services': c.referredSocialServices ? 'Yes' : 'No',
      'Parent Full Name (FIRST, MIDDLE, LAST)': formatParentIntakeName(c),
      'Parent Sex': c.parentSex,
      'Parent PSN / PhilSys #': c.parentPsn,
      'Source of Income': c.sourceOfIncome,
      'IP Affiliation': c.ipAffiliation,
      'Pantawid (4Ps) HH #': c.pantawidHouseholdNo,
      'Parent with Disability': c.parentWithDisability ? 'Yes' : 'No',
      'Previously Attended PES': c.attendedPes ? 'Yes' : 'No',
      'PES Modules Completed (1-13)': c.pesModules.join(', '),
      'Baseline Date': formatDswdDate(c.baseline.date),
      'Baseline Height (cm)': c.baseline.heightCm ?? '',
      'Baseline Weight (kg)': c.baseline.weightKg ?? '',
      'Baseline WFA': b.wfa.label,
      'Baseline HFA': b.hfa.label,
      'Baseline WFH': b.wfh.label,
      'Midline (90d) Date': formatDswdDate(c.midline90.date),
      'Midline (90d) Height (cm)': c.midline90.heightCm ?? '',
      'Midline (90d) Weight (kg)': c.midline90.weightKg ?? '',
      'Midline (90d) WFA': m.wfa.label,
      'Midline (90d) HFA': m.hfa.label,
      'Midline (90d) WFH': m.wfh.label,
      'Endline (180d) Date': formatDswdDate(c.endline180.date),
      'Endline (180d) Height (cm)': c.endline180.heightCm ?? '',
      'Endline (180d) Weight (kg)': c.endline180.weightKg ?? '',
      'Endline (180d) WFA': e.wfa.label,
      'Endline (180d) HFA': e.hfa.label,
      'Endline (180d) WFH': e.wfh.label,
      'BNIS Portal Encoded': c.bnisEncoded ? 'Yes' : 'No',
    };

    const sanitized: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(raw)) {
      sanitized[k] = sanitizeSpreadsheetCell(v);
    }
    return sanitized;
  });
}

function buildWhoStatusRows(records: ChildRecord[]): Record<string, string | number>[] {
  const sorted = sortBeneficiariesOfficial(records);
  return sorted.map((c, idx) => {
    const who = evaluateChildWho(c);
    const raw: Record<string, unknown> = {
      'Seq #': idx + 1,
      'Child Code': c.childCode,
      'Beneficiary List': beneficiaryTypeLabel(c.beneficiaryType),
      'Child Full Name': formatChildIntakeName(c),
      Sex: c.sex,
      'DOB (MMMM/DD/YYYY)': formatDswdDate(c.dob),
      'Base WFA Z': formatZScore(who.baseline.wfa.zScore),
      'Base WFA Class': who.baseline.wfa.label,
      'Base HFA Z': formatZScore(who.baseline.hfa.zScore),
      'Base HFA Class': who.baseline.hfa.label,
      'Base WFH Z': formatZScore(who.baseline.wfh.zScore),
      'Base WFH Class': who.baseline.wfh.label,
      '90d WFA Z': formatZScore(who.midline90.wfa.zScore),
      '90d WFA Class': who.midline90.wfa.label,
      '90d Weight Gain (kg)': who.midline90.weightGainKg ?? '',
      '90d Height Gain (cm)': who.midline90.heightGainCm ?? '',
      '180d WFA Z': formatZScore(who.endline180.wfa.zScore),
      '180d WFA Class': who.endline180.wfa.label,
      '180d HFA Class': who.endline180.hfa.label,
      '180d WFH Class': who.endline180.wfh.label,
      '180d Weight Gain (kg)': who.endline180.weightGainKg ?? '',
      '180d Height Gain (cm)': who.endline180.heightGainCm ?? '',
      'At-Risk Status (Latest)': who.isAtRisk ? 'AT-RISK' : 'Normal / Elevated',
    };

    const sanitized: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(raw)) {
      sanitized[k] = sanitizeSpreadsheetCell(v);
    }
    return sanitized;
  });
}

function buildStyledSheet(sheetName: string, rows: Record<string, string | number>[]): Sheet<FileContent> {
  if (rows.length === 0) {
    return {
      sheet: sheetName,
      orientation: 'landscape',
      columns: [{ width: 42 }],
      data: [
        [
          {
            value: 'Notice',
            fontWeight: 'bold',
            textColor: '#FFFFFF',
            backgroundColor: '#0A2454',
          },
        ],
        [{ value: 'No beneficiary records in this list.' }],
      ],
    };
  }

  const keys = Object.keys(rows[0]);
  const headerRow: Row = keys.map((k) => ({
    value: k,
    fontWeight: 'bold' as const,
    textColor: '#FFFFFF',
    backgroundColor: '#0A2454',
    alignVertical: 'center' as const,
  }));

  const bodyRows: Row[] = rows.map((row) =>
    keys.map((k) => {
      const val = row[k];
      if (typeof val === 'number') {
        return { type: Number, value: val };
      }
      return { type: String, value: String(val ?? '') };
    })
  );

  const columns = keys.map((k) => {
    const maxLen = Math.max(
      k.length,
      ...rows.slice(0, 80).map((r) => String(r[k] ?? '').length)
    );
    return { width: Math.min(Math.max(maxLen + 4, 12), 40) };
  });

  return {
    sheet: sheetName,
    orientation: 'landscape',
    columns,
    data: [headerRow, ...bodyRows],
  };
}

/**
 * Generates and downloads the 5-tab official offline Excel (.xlsx) workbook using
 * write-excel-file (zero SheetJS advisories) with formula-injection protection:
 * 1. Masterlist_CY2026
 * 2. WHO_Nutritional_Status
 * 3. Additional_List
 * 4. Replacement_List
 * 5. DropOut_List
 */
export async function exportCenterExcelWorkbook(center: Center, children: ChildRecord[]): Promise<string> {
  const filterBy = (t: BeneficiaryType) => children.filter((c) => c.beneficiaryType === t);

  const sheets: Sheet<FileContent>[] = [
    buildStyledSheet('Masterlist_CY2026', buildMasterlistRows(center, children)),
    buildStyledSheet('WHO_Nutritional_Status', buildWhoStatusRows(children)),
    buildStyledSheet('Additional_List', buildMasterlistRows(center, filterBy('ADDITIONAL'))),
    buildStyledSheet('Replacement_List', buildMasterlistRows(center, filterBy('REPLACEMENT'))),
    buildStyledSheet('DropOut_List', buildMasterlistRows(center, filterBy('DROP_OUT'))),
  ];

  const safeFacility = center.facilityName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Center';
  const filename = `BNIS_${safeFacility}_${center.cycleYear.replace(/\s+/g, '')}.xlsx`;
  await writeXlsxFile(sheets, { fontFamily: 'Calibri', fontSize: 10 }).toFile(filename);
  return filename;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Exports Masterlist CSV with UTF-8 BOM and formula-injection sanitization.
 */
export function exportCenterCsv(center: Center, children: ChildRecord[]): string {
  const rows = buildMasterlistRows(center, children);
  let csv = '';
  if (rows.length === 0) {
    csv = 'Notice\r\n"No records encoded."';
  } else {
    const keys = Object.keys(rows[0]);
    const headerLine = keys.map(escapeCsvCell).join(',');
    const dataLines = rows.map((r) => keys.map((k) => escapeCsvCell(r[k])).join(','));
    csv = [headerLine, ...dataLines].join('\r\n');
  }

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeFacility = center.facilityName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Center';
  const filename = `BNIS_${safeFacility}_Masterlist_CY2026.csv`;

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
