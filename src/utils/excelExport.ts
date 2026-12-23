import * as XLSX from 'xlsx';
import { BeneficiaryType, Center, ChildRecord } from '../types/bnis';
import {
  beneficiaryTypeLabel,
  calculateAgeInDays,
  formatChildIntakeName,
  formatDswdDate,
  formatParentIntakeName,
  sortBeneficiariesOfficial,
} from './formatters';
import { evaluateChildWho, evaluateStage, formatZScore } from './whoGrowth';

/**
 * Builds canonical masterlist row objects with comma-formatted names, Child PSN,
 * Health & PES columns, followed by Baseline -> Midline (90d) -> Endline (180d) columns placed AFTER PES.
 */
function buildMasterlistRows(center: Center, records: ChildRecord[]) {
  const sorted = sortBeneficiariesOfficial(records);
  return sorted.map((c, idx) => {
    const b = evaluateStage(c.sex, c.dob, c.baseline);
    const m = evaluateStage(c.sex, c.dob, c.midline90, c.baseline);
    const e = evaluateStage(c.sex, c.dob, c.endline180, c.baseline);

    return {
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
      // Nutritional Status placed strictly AFTER PES: Baseline -> Midline 90d -> Endline 180d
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
  });
}

function buildWhoStatusRows(records: ChildRecord[]) {
  const sorted = sortBeneficiariesOfficial(records);
  return sorted.map((c, idx) => {
    const who = evaluateChildWho(c);
    return {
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
  });
}

function autoFitSheet(rows: Record<string, unknown>[]): XLSX.WorkSheet {
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Notice: 'No records in this list.' }]);
  if (rows.length > 0) {
    const keys = Object.keys(rows[0]);
    ws['!cols'] = keys.map((k) => {
      const maxLen = Math.max(
        k.length,
        ...rows.slice(0, 60).map((r) => String(r[k] ?? '').length)
      );
      return { wch: Math.min(Math.max(maxLen + 2, 10), 38) };
    });
  }
  return ws;
}

/**
 * Generates and downloads the 5-tab official offline Excel (.xlsx) workbook:
 * 1. Masterlist_CY2026
 * 2. WHO_Nutritional_Status
 * 3. Additional_List
 * 4. Replacement_List
 * 5. DropOut_List
 */
export function exportCenterExcelWorkbook(center: Center, children: ChildRecord[]): string {
  const wb = XLSX.utils.book_new();

  const filterBy = (t: BeneficiaryType) => children.filter((c) => c.beneficiaryType === t);

  XLSX.utils.book_append_sheet(wb, autoFitSheet(buildMasterlistRows(center, children)), 'Masterlist_CY2026');
  XLSX.utils.book_append_sheet(wb, autoFitSheet(buildWhoStatusRows(children)), 'WHO_Nutritional_Status');
  XLSX.utils.book_append_sheet(
    wb,
    autoFitSheet(buildMasterlistRows(center, filterBy('ADDITIONAL'))),
    'Additional_List'
  );
  XLSX.utils.book_append_sheet(
    wb,
    autoFitSheet(buildMasterlistRows(center, filterBy('REPLACEMENT'))),
    'Replacement_List'
  );
  XLSX.utils.book_append_sheet(
    wb,
    autoFitSheet(buildMasterlistRows(center, filterBy('DROP_OUT'))),
    'DropOut_List'
  );

  const safeFacility = center.facilityName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const filename = `BNIS_${safeFacility}_${center.cycleYear.replace(/\s+/g, '')}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Exports Masterlist CSV with UTF-8 BOM for offline spreadsheet import.
 */
export function exportCenterCsv(center: Center, children: ChildRecord[]): string {
  const rows = buildMasterlistRows(center, children);
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Notice: 'No records encoded.' }]);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeFacility = center.facilityName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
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
