import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Keyboard,
  Plus,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import { BeneficiaryType, Center, ChildRecord, Sex } from '../types/bnis';
import {
  duplicateReasonLabel,
  findDuplicateChildren,
  findPossibleSiblings,
  generateChildCode,
  generateId,
  normalizePsn,
  siblingReasonLabel,
  validateMiddleName,
} from '../utils/formatters';
import { DswdDateInput } from './DswdDateInput';

interface FastBatchEncodingViewProps {
  center: Center;
  allCenters: Center[];
  allChildren: ChildRecord[];
  onSaveBulk: (newChildren: ChildRecord[]) => Promise<void>;
  onBack: () => void;
  onNotify: (msg: string) => void;
}

interface BatchRowDraft {
  key: string;
  beneficiaryType: BeneficiaryType;
  firstName: string;
  middleName: string;
  noMiddleName: boolean;
  lastName: string;
  sex: Sex;
  dob: string;
  childPsn: string;
  parentFirstName: string;
  parentMiddleName: string;
  parentNoMiddleName: boolean;
  parentLastName: string;
  sourceOfIncome: string;
}

function createEmptyRow(defaultList: BeneficiaryType = 'ORIGINAL'): BatchRowDraft {
  return {
    key: generateId('row'),
    beneficiaryType: defaultList,
    firstName: '',
    middleName: '',
    noMiddleName: false,
    lastName: '',
    sex: 'M',
    dob: '',
    childPsn: '',
    parentFirstName: '',
    parentMiddleName: '',
    parentNoMiddleName: false,
    parentLastName: '',
    sourceOfIncome: '',
  };
}

function isRowTouched(r: BatchRowDraft): boolean {
  return Boolean(
    r.firstName.trim() ||
      r.lastName.trim() ||
      r.dob.trim() ||
      r.childPsn.trim() ||
      r.parentFirstName.trim() ||
      r.parentLastName.trim()
  );
}

export const FastBatchEncodingView: React.FC<FastBatchEncodingViewProps> = ({
  center,
  allCenters,
  allChildren,
  onSaveBulk,
  onBack,
  onNotify,
}) => {
  const [defaultList, setDefaultList] = useState<BeneficiaryType>('ORIGINAL');
  const [rows, setRows] = useState<BatchRowDraft[]>(() =>
    Array.from({ length: 5 }, () => createEmptyRow('ORIGINAL'))
  );
  const [saving, setSaving] = useState(false);
  const cellRefs = useRef<Map<string, HTMLInputElement | HTMLSelectElement>>(new Map());

  const setCellRef = (rowIdx: number, colIdx: number) => (el: HTMLInputElement | HTMLSelectElement | null) => {
    const k = `${rowIdx}:${colIdx}`;
    if (el) cellRefs.current.set(k, el);
    else cellRefs.current.delete(k);
  };

  const focusCell = (rowIdx: number, colIdx: number) => {
    setTimeout(() => {
      const el = cellRefs.current.get(`${rowIdx}:${colIdx}`);
      if (el) {
        el.focus();
        if (el instanceof HTMLInputElement && el.type === 'text') {
          el.select();
        }
      }
    }, 0);
  };

  const updateRow = <K extends keyof BatchRowDraft>(idx: number, field: K, value: BatchRowDraft[K]) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const copyParentFromAbove = (idx: number) => {
    if (idx <= 0) return;
    setRows((prev) => {
      const above = prev[idx - 1];
      return prev.map((r, i) =>
        i === idx
          ? {
              ...r,
              lastName: r.lastName || above.lastName,
              middleName: r.middleName || above.middleName,
              noMiddleName: r.middleName ? r.noMiddleName : above.noMiddleName,
              parentFirstName: above.parentFirstName,
              parentMiddleName: above.parentMiddleName,
              parentNoMiddleName: above.parentNoMiddleName,
              parentLastName: above.parentLastName,
              sourceOfIncome: above.sourceOfIncome,
            }
          : r
      );
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent, rowIdx: number, colIdx: number) => {
    // Ctrl+D or Cmd+D: copy parent & surname from row above for siblings
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      copyParentFromAbove(rowIdx);
      return;
    }

    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (rowIdx === rows.length - 1) {
        setRows((prev) => [...prev, createEmptyRow(defaultList)]);
        focusCell(rowIdx + 1, colIdx);
      } else {
        focusCell(rowIdx + 1, colIdx);
      }
    } else if (e.key === 'ArrowUp' && rowIdx > 0) {
      e.preventDefault();
      focusCell(rowIdx - 1, colIdx);
    }
  };

  const rowEvaluations = useMemo(() => {
    return rows.map((row, idx) => {
      const touched = isRowTouched(row);
      if (!touched) {
        return {
          touched: false,
          errors: [] as string[],
          duplicateWarning: null as string | null,
          siblingNote: null as string | null,
        };
      }

      const errors: string[] = [];
      if (!row.firstName.trim()) errors.push('First Name required');
      if (!row.lastName.trim()) errors.push('Last Name required');
      const midErr = validateMiddleName(row.middleName, row.noMiddleName);
      if (midErr) errors.push('Full Middle Name or N/A required');
      if (!row.dob) errors.push('DOB required');

      // Check duplicates against existing DB across ALL centers (with phonetic, swapped & DOB typo detection)
      const dbMatches = findDuplicateChildren(
        row.firstName,
        row.lastName,
        row.dob,
        allChildren,
        allCenters,
        undefined,
        row.childPsn,
        {
          middleName: row.middleName,
          noMiddleName: row.noMiddleName,
          parentFirstName: row.parentFirstName,
          parentLastName: row.parentLastName,
        }
      );

      let duplicateWarning: string | null = null;
      if (dbMatches.length > 0) {
        const m = dbMatches[0];
        duplicateWarning = `${duplicateReasonLabel(m.matchReason)} in ${m.centerName}`;
      } else {
        // Also check against earlier rows in this batch
        const normPsn = normalizePsn(row.childPsn);
        const f = row.firstName.trim().toLowerCase();
        const l = row.lastName.trim().toLowerCase();
        for (let prevIdx = 0; prevIdx < idx; prevIdx++) {
          const other = rows[prevIdx];
          const otherPsn = normalizePsn(other.childPsn);
          if (normPsn.length >= 6 && normPsn === otherPsn) {
            duplicateWarning = `Duplicate PSN with Row #${prevIdx + 1}`;
            break;
          }
          const of = other.firstName.trim().toLowerCase();
          const ol = other.lastName.trim().toLowerCase();
          if (f && l && row.dob && other.dob === row.dob) {
            if (of === f && ol === l) {
              duplicateWarning = `Duplicate Name & DOB with Row #${prevIdx + 1}`;
              break;
            }
            if (of === l && ol === f) {
              duplicateWarning = `Swapped Name & Same DOB with Row #${prevIdx + 1}`;
              break;
            }
          }
        }
      }

      // Check possible sibling/twin relations (when not flagged as duplicate)
      let siblingNote: string | null = null;
      if (!duplicateWarning) {
        const dbSiblings = findPossibleSiblings(
          {
            firstName: row.firstName,
            middleName: row.middleName,
            noMiddleName: row.noMiddleName,
            lastName: row.lastName,
            dob: row.dob,
            childPsn: row.childPsn,
            parentFirstName: row.parentFirstName,
            parentLastName: row.parentLastName,
          },
          allChildren,
          allCenters
        );
        if (dbSiblings.length > 0) {
          const s = dbSiblings[0];
          siblingNote = `${siblingReasonLabel(s.matchReason)}: ${s.existingChild.firstName} ${s.existingChild.lastName} (${s.centerName})`;
        } else {
          const f = row.firstName.trim().toLowerCase();
          const l = row.lastName.trim().toLowerCase();
          const m = row.noMiddleName ? '' : row.middleName.trim().toLowerCase();
          const pf = row.parentFirstName.trim().toLowerCase();
          const pl = row.parentLastName.trim().toLowerCase();
          for (let prevIdx = 0; prevIdx < idx; prevIdx++) {
            const other = rows[prevIdx];
            const of = other.firstName.trim().toLowerCase();
            const ol = other.lastName.trim().toLowerCase();
            const om = other.noMiddleName ? '' : other.middleName.trim().toLowerCase();
            const opf = other.parentFirstName.trim().toLowerCase();
            const opl = other.parentLastName.trim().toLowerCase();
            if (f && of && f !== of && l && l === ol && row.dob && row.dob === other.dob) {
              siblingNote = `Possible Twin with Row #${prevIdx + 1}`;
              break;
            }
            if (pf && pl && pf === opf && pl === opl) {
              siblingNote = `Possible Sibling of Row #${prevIdx + 1} (Same Parent)`;
              break;
            }
            if (f && of && f !== of && l && l === ol && m.length >= 2 && m === om) {
              siblingNote = `Possible Sibling of Row #${prevIdx + 1} (Same Middle & Surname)`;
              break;
            }
          }
        }
      }

      return { touched: true, errors, duplicateWarning, siblingNote };
    });
  }, [rows, allChildren, allCenters]);

  const touchedCount = rowEvaluations.filter((r) => r.touched).length;
  const validRows = rows.filter((_, idx) => rowEvaluations[idx].touched && rowEvaluations[idx].errors.length === 0);
  const invalidCount = rowEvaluations.filter((r) => r.touched && r.errors.length > 0).length;
  const duplicateCount = rowEvaluations.filter((r) => r.touched && r.duplicateWarning).length;

  const handleSaveBatch = async () => {
    if (validRows.length === 0) return;
    setSaving(true);
    try {
      const existingCodes = new Set(allChildren.map((c) => c.childCode));
      const now = new Date().toISOString();
      const newRecords: ChildRecord[] = validRows.map((row) => {
        const code = generateChildCode(existingCodes);
        existingCodes.add(code);
        return {
          id: generateId('child'),
          centerId: center.id,
          childCode: code,
          beneficiaryType: row.beneficiaryType,
          bnisEncoded: false,
          firstName: row.firstName.trim(),
          middleName: row.noMiddleName ? '' : row.middleName.trim(),
          noMiddleName: row.noMiddleName,
          lastName: row.lastName.trim(),
          extensionName: '',
          sex: row.sex,
          dob: row.dob,
          childPsn: row.childPsn.trim(),
          disabilityType: 'None',
          childOfSoloParent: false,
          monitoredEo70: false,
          mealType: 'Hotmeal and Milk',
          dewormed: false,
          vitaminA: false,
          foodAllergy: 'None',
          otherMedicalConditions: 'None',
          referredSocialServices: false,
          parentFirstName: row.parentFirstName.trim(),
          parentMiddleName: row.parentNoMiddleName ? '' : row.parentMiddleName.trim(),
          parentNoMiddleName: row.parentNoMiddleName,
          parentLastName: row.parentLastName.trim(),
          parentExtensionName: '',
          parentSex: 'F',
          parentPsn: '',
          sourceOfIncome: row.sourceOfIncome.trim(),
          ipAffiliation: 'None',
          pantawidHouseholdNo: '',
          parentWithDisability: false,
          attendedPes: false,
          pesModules: [],
          baseline: { date: '', heightCm: null, weightKg: null },
          midline90: { date: '', heightCm: null, weightKg: null },
          endline180: { date: '', heightCm: null, weightKg: null },
          createdAt: now,
          updatedAt: now,
        };
      });

      await onSaveBulk(newRecords);
      onNotify(`Saved ${newRecords.length} beneficiaries into ${center.facilityName}.`);
      onBack();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2962B2] dark:text-[#8FB8FF] hover:underline mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to {center.facilityName} Roster
          </button>
          <h1 className="text-xl font-bold text-[#141923] dark:text-[#F4F7FC] tracking-tight">
            Keyboard-First Fast Batch Encoding
          </h1>
          <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
            Rapid spreadsheet entry for {center.facilityName} · Live middle-name & cross-center PSN duplicate validation
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={defaultList}
            onChange={(e) => setDefaultList(e.target.value as BeneficiaryType)}
            aria-label="Default list for new rows"
            className="h-9 px-2.5 rounded-lg bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] text-xs font-medium text-[#141923] dark:text-[#F4F7FC]"
          >
            <option value="ORIGINAL">New rows: Original</option>
            <option value="ADDITIONAL">New rows: Additional</option>
            <option value="REPLACEMENT">New rows: Replacement</option>
            <option value="TRANSFEREE">New rows: Transferee</option>
          </select>

          <button
            type="button"
            onClick={() =>
              setRows((prev) => [...prev, ...Array.from({ length: 5 }, () => createEmptyRow(defaultList))])
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] hover:bg-[#F2F5FA] dark:hover:bg-[#222B3B] text-[#141923] dark:text-[#F4F7FC] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add 5 Rows
          </button>

          <button
            type="button"
            disabled={saving || validRows.length === 0}
            onClick={handleSaveBatch}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#2962B2] hover:bg-[#1E4F94] text-white disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving…' : `Save ${validRows.length} Valid Row${validRows.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </div>

      {/* Keyboard Shortcuts & Validation Summary Bar */}
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-[#4B5669] dark:text-[#A3B0C5]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#141923] dark:text-[#F4F7FC]">
            <Keyboard className="w-4 h-4 text-[#2962B2] dark:text-[#8FB8FF]" />
            Shortcuts:
          </span>
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-[#F2F5FA] dark:bg-[#222B3B] border border-[#CBD5E4] dark:border-[#2D394D] font-mono-num">
              Tab
            </kbd>{' '}
            Next cell
          </span>
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-[#F2F5FA] dark:bg-[#222B3B] border border-[#CBD5E4] dark:border-[#2D394D] font-mono-num">
              Enter
            </kbd>{' '}
            Next row (auto-adds)
          </span>
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-[#F2F5FA] dark:bg-[#222B3B] border border-[#CBD5E4] dark:border-[#2D394D] font-mono-num">
              Ctrl+D
            </kbd>{' '}
            Copy parent from row above (siblings)
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono-num">
          <span className="text-[#6B9E2E] dark:text-[#A8D96B] font-semibold">
            Ready: {validRows.length}
          </span>
          {invalidCount > 0 && (
            <span className="text-[#E05D3C] font-semibold">Incomplete: {invalidCount}</span>
          )}
          {duplicateCount > 0 && (
            <span className="text-[#D32F2F] dark:text-[#FCA5A5] font-semibold">
              Duplicates: {duplicateCount}
            </span>
          )}
          <span className="text-[#4B5669] dark:text-[#A3B0C5]">Touched: {touchedCount}</span>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="bg-white dark:bg-[#19202C] border border-[#CBD5E4] dark:border-[#2D394D] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse min-w-[1180px]">
            <thead>
              <tr className="bg-[#F6F9FD] dark:bg-[#141A24] border-b border-[#CBD5E4] dark:border-[#2D394D] font-semibold text-[#4B5669] dark:text-[#A3B0C5]">
                <th className="py-2.5 px-2.5 w-9 text-center">#</th>
                <th className="py-2.5 px-2 w-28">List</th>
                <th className="py-2.5 px-2">Child First Name *</th>
                <th className="py-2.5 px-2">Middle Name (or N/A) *</th>
                <th className="py-2.5 px-2">Last Name *</th>
                <th className="py-2.5 px-2 w-16">Sex</th>
                <th className="py-2.5 px-2 w-48">Date of Birth (In Words) *</th>
                <th className="py-2.5 px-2 w-36">Child PSN</th>
                <th className="py-2.5 px-2">Parent First</th>
                <th className="py-2.5 px-2">Parent Last</th>
                <th className="py-2.5 px-2">Source of Income</th>
                <th className="py-2.5 px-2.5 w-44">Status / Validation</th>
                <th className="py-2.5 px-2 w-16 text-center">Row</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4EAF3] dark:divide-[#242F42]">
              {rows.map((row, idx) => {
                const ev = rowEvaluations[idx];
                return (
                  <tr
                    key={row.key}
                    className={
                      ev.duplicateWarning
                        ? 'bg-[#FEF2F2] dark:bg-[#3A1E22]/50'
                        : ev.touched && ev.errors.length === 0
                        ? 'bg-[#F4FAEC]/60 dark:bg-[#1F2E1A]/30'
                        : ''
                    }
                  >
                    <td className="py-1.5 px-2.5 text-center font-mono-num text-[#4B5669] dark:text-[#A3B0C5]">
                      {idx + 1}
                    </td>

                    <td className="py-1.5 px-1.5">
                      <select
                        ref={setCellRef(idx, 0)}
                        value={row.beneficiaryType}
                        onChange={(e) => updateRow(idx, 'beneficiaryType', e.target.value as BeneficiaryType)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 0)}
                        className="w-full h-8 px-1.5 rounded bg-[#F6F9FD] dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC]"
                      >
                        <option value="ORIGINAL">Original</option>
                        <option value="ADDITIONAL">Additional</option>
                        <option value="REPLACEMENT">Replacement</option>
                        <option value="TRANSFEREE">Transferee</option>
                      </select>
                    </td>

                    <td className="py-1.5 px-1.5">
                      <input
                        ref={setCellRef(idx, 1)}
                        type="text"
                        value={row.firstName}
                        onChange={(e) => updateRow(idx, 'firstName', e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 1)}
                        placeholder="Juan"
                        className="w-full h-8 px-2 rounded bg-white dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC]"
                      />
                    </td>

                    <td className="py-1.5 px-1.5">
                      <div className="flex items-center gap-1">
                        <input
                          ref={setCellRef(idx, 2)}
                          type="text"
                          disabled={row.noMiddleName}
                          value={row.noMiddleName ? '' : row.middleName}
                          onChange={(e) => updateRow(idx, 'middleName', e.target.value)}
                          onKeyDown={(e) => handleKeyDown(e, idx, 2)}
                          placeholder={row.noMiddleName ? 'N/A' : 'Full Middle'}
                          className="w-full h-8 px-2 rounded bg-white dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC] disabled:opacity-50"
                        />
                        <label
                          title="Check if child has no middle name"
                          className="inline-flex items-center gap-0.5 text-[10px] text-[#4B5669] dark:text-[#A3B0C5] shrink-0 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={row.noMiddleName}
                            onChange={(e) => updateRow(idx, 'noMiddleName', e.target.checked)}
                          />
                          N/A
                        </label>
                      </div>
                    </td>

                    <td className="py-1.5 px-1.5">
                      <input
                        ref={setCellRef(idx, 3)}
                        type="text"
                        value={row.lastName}
                        onChange={(e) => updateRow(idx, 'lastName', e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 3)}
                        placeholder="Dela Cruz"
                        className="w-full h-8 px-2 rounded bg-white dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC]"
                      />
                    </td>

                    <td className="py-1.5 px-1.5">
                      <select
                        ref={setCellRef(idx, 4)}
                        value={row.sex}
                        onChange={(e) => updateRow(idx, 'sex', e.target.value as Sex)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 4)}
                        className="w-full h-8 px-1.5 rounded bg-white dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC]"
                      >
                        <option value="M">M</option>
                        <option value="F">F</option>
                      </select>
                    </td>

                    <td className="py-1.5 px-1.5">
                      <DswdDateInput
                        compact
                        displayFormat="words"
                        inputRef={setCellRef(idx, 5)}
                        value={row.dob}
                        onChange={(iso) => updateRow(idx, 'dob', iso)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 5)}
                        placeholder="4 → April 15, 2022"
                        ariaLabel={`Row ${idx + 1} Date of Birth in words`}
                      />
                    </td>

                    <td className="py-1.5 px-1.5">
                      <input
                        ref={setCellRef(idx, 6)}
                        type="text"
                        value={row.childPsn}
                        onChange={(e) => updateRow(idx, 'childPsn', e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 6)}
                        placeholder="1234-5678-..."
                        className="w-full h-8 px-2 rounded bg-white dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] font-mono-num text-[#141923] dark:text-[#F4F7FC]"
                      />
                    </td>

                    <td className="py-1.5 px-1.5">
                      <input
                        ref={setCellRef(idx, 7)}
                        type="text"
                        value={row.parentFirstName}
                        onChange={(e) => updateRow(idx, 'parentFirstName', e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 7)}
                        placeholder="Maria"
                        className="w-full h-8 px-2 rounded bg-white dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC]"
                      />
                    </td>

                    <td className="py-1.5 px-1.5">
                      <input
                        ref={setCellRef(idx, 8)}
                        type="text"
                        value={row.parentLastName}
                        onChange={(e) => updateRow(idx, 'parentLastName', e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 8)}
                        placeholder="Dela Cruz"
                        className="w-full h-8 px-2 rounded bg-white dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC]"
                      />
                    </td>

                    <td className="py-1.5 px-1.5">
                      <input
                        ref={setCellRef(idx, 9)}
                        type="text"
                        value={row.sourceOfIncome}
                        onChange={(e) => updateRow(idx, 'sourceOfIncome', e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, idx, 9)}
                        placeholder="Farming / Laborer"
                        className="w-full h-8 px-2 rounded bg-white dark:bg-[#141A24] border border-[#CBD5E4] dark:border-[#2D394D] text-[#141923] dark:text-[#F4F7FC]"
                      />
                    </td>

                    <td className="py-1.5 px-2.5">
                      {!ev.touched ? (
                        <span className="text-[#4B5669] dark:text-[#A3B0C5]">Blank</span>
                      ) : ev.duplicateWarning ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[#D32F2F] dark:text-[#FCA5A5]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[155px]" title={ev.duplicateWarning}>
                            {ev.duplicateWarning}
                          </span>
                        </span>
                      ) : ev.errors.length > 0 ? (
                        <span className="text-[#E05D3C] font-medium" title={ev.errors.join(', ')}>
                          {ev.errors[0]}
                        </span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex items-center gap-1 font-semibold text-[#6B9E2E] dark:text-[#A8D96B]">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Ready to save
                          </span>
                          {ev.siblingNote && (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#084C4C] dark:text-[#8BE6E4]"
                              title={ev.siblingNote}
                            >
                              <Users className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[150px]">{ev.siblingNote}</span>
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-1.5 px-2 text-center">
                      <div className="inline-flex items-center gap-1">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => copyParentFromAbove(idx)}
                            title="Copy parent & surname from row above (Ctrl+D)"
                            className="p-1 rounded text-[#2962B2] dark:text-[#8FB8FF] hover:bg-[#EBF2FC] dark:hover:bg-[#222B3B] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                            title="Remove row"
                            className="p-1 rounded text-[#4B5669] hover:text-[#D32F2F] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-[#4B5669] dark:text-[#A3B0C5]">
        Tip: You can add Health, PES modules, and Baseline weighings right after saving via the Center Roster or Batch Weighing Sheet.
      </p>
    </div>
  );
};
