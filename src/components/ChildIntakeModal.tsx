import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Copy, Save, Users, X } from 'lucide-react';
import {
  DISABILITY_OPTIONS,
  EXTENSION_NAMES,
  INCOME_SOURCE_OPTIONS,
  IP_AFFILIATION_OPTIONS,
  MEAL_TYPE_OPTIONS,
  PES_MODULES,
} from '../data/region12Lgus';
import {
  AttendanceRecord,
  BeneficiaryType,
  Center,
  ChildRecord,
  ReferralStatus,
  Sex,
  WeighingEntry,
} from '../types/bnis';
import { findPreviousCenterFeedingHistory } from '../utils/feedingSchedule';
import {
  calculateAgeInDays,
  duplicateReasonLabel,
  findDuplicateChildren,
  findPossibleSiblings,
  formatAgeHuman,
  formatDateInWords,
  formatIntakeFullName,
  generateChildCode,
  generateId,
  siblingReasonLabel,
  todayIsoDate,
  validateMiddleName,
} from '../utils/formatters';
import { auditChildNsDataIssues, nsIssueCodeLabel } from '../utils/nsDataQuality';
import { evaluateStage, formatZScore, whoSeverityClasses } from '../utils/whoGrowth';
import { DswdDateInput } from './DswdDateInput';
import { InlineFeedbackBanner } from './StatusFeedback';

interface ChildIntakeModalProps {
  center: Center;
  allCenters: Center[];
  allChildren: ChildRecord[];
  allAttendance?: AttendanceRecord[];
  initialChild?: ChildRecord | null;
  siblingTemplate?: ChildRecord | null;
  defaultBeneficiaryType?: BeneficiaryType;
  initialStep?: 1 | 2 | 3 | 4;
  onSave: (child: ChildRecord) => Promise<void> | void;
  onClose: () => void;
}

const STEP_LABELS: { step: 1 | 2 | 3 | 4; title: string; subtitle: string }[] = [
  { step: 1, title: '1. Child Profile', subtitle: 'Identity, PSN & status' },
  { step: 2, title: '2. Health & Meals', subtitle: 'Vitamins, allergies & care' },
  { step: 3, title: '3. Parent & PES', subtitle: 'Guardian, 4Ps & modules' },
  { step: 4, title: '4. Nutritional Status', subtitle: 'Baseline, 90d & 180d WHO' },
];

export const ChildIntakeModal: React.FC<ChildIntakeModalProps> = ({
  center,
  allCenters,
  allChildren,
  allAttendance = [],
  initialChild,
  siblingTemplate,
  defaultBeneficiaryType = 'ORIGINAL',
  initialStep = 1,
  onSave,
  onClose,
}) => {
  const isEditing = Boolean(initialChild);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(initialStep);

  // Step 1
  const [firstName, setFirstName] = useState(initialChild?.firstName || '');
  const [middleName, setMiddleName] = useState(initialChild?.middleName || '');
  const [noMiddleName, setNoMiddleName] = useState(initialChild?.noMiddleName || false);
  const [lastName, setLastName] = useState(initialChild?.lastName || siblingTemplate?.lastName || '');
  const [extensionName, setExtensionName] = useState(initialChild?.extensionName || '');
  const [sex, setSex] = useState<Sex>(initialChild?.sex || 'M');
  const [dob, setDob] = useState(initialChild?.dob || '');
  const [childPsn, setChildPsn] = useState(initialChild?.childPsn || '');
  const [beneficiaryType, setBeneficiaryType] = useState<BeneficiaryType>(
    initialChild?.beneficiaryType || defaultBeneficiaryType
  );
  const [previousFeedingDays, setPreviousFeedingDays] = useState<string>(
    typeof initialChild?.previousFeedingDays === 'number' && initialChild.previousFeedingDays > 0
      ? String(initialChild.previousFeedingDays)
      : ''
  );
  const [previousCenterName, setPreviousCenterName] = useState<string>(
    initialChild?.previousCenterName || ''
  );
  const [disabilityType, setDisabilityType] = useState(initialChild?.disabilityType || 'None');
  const [childOfSoloParent, setChildOfSoloParent] = useState(
    initialChild?.childOfSoloParent ?? siblingTemplate?.childOfSoloParent ?? false
  );
  const [monitoredEo70, setMonitoredEo70] = useState(
    initialChild?.monitoredEo70 ?? siblingTemplate?.monitoredEo70 ?? false
  );

  // Step 2
  const [mealType, setMealType] = useState(initialChild?.mealType || 'Hotmeal and Milk');
  const [dewormed, setDewormed] = useState(initialChild?.dewormed ?? false);
  const [vitaminA, setVitaminA] = useState(initialChild?.vitaminA ?? false);
  const [foodAllergy, setFoodAllergy] = useState(initialChild?.foodAllergy || 'None');
  const [otherMedicalConditions, setOtherMedicalConditions] = useState(
    initialChild?.otherMedicalConditions || 'None'
  );
  const [referredSocialServices, setReferredSocialServices] = useState(
    initialChild?.referredSocialServices ?? false
  );

  // Step 3 (Cloned if Add Sibling!)
  const parentSrc = initialChild || siblingTemplate;
  const [parentFirstName, setParentFirstName] = useState(parentSrc?.parentFirstName || '');
  const [parentMiddleName, setParentMiddleName] = useState(parentSrc?.parentMiddleName || '');
  const [parentNoMiddleName, setParentNoMiddleName] = useState(parentSrc?.parentNoMiddleName || false);
  const [parentLastName, setParentLastName] = useState(parentSrc?.parentLastName || '');
  const [parentExtensionName, setParentExtensionName] = useState(parentSrc?.parentExtensionName || '');
  const [parentSex, setParentSex] = useState<Sex>(parentSrc?.parentSex || 'F');
  const [parentPsn, setParentPsn] = useState(parentSrc?.parentPsn || '');
  const [sourceOfIncome, setSourceOfIncome] = useState(parentSrc?.sourceOfIncome || '');
  const [ipAffiliation, setIpAffiliation] = useState(parentSrc?.ipAffiliation || 'None');
  const [pantawidHouseholdNo, setPantawidHouseholdNo] = useState(parentSrc?.pantawidHouseholdNo || '');
  const [parentWithDisability, setParentWithDisability] = useState(parentSrc?.parentWithDisability ?? false);
  const [attendedPes, setAttendedPes] = useState(parentSrc?.attendedPes ?? false);
  const [pesModules, setPesModules] = useState<number[]>(parentSrc?.pesModules || []);
  const [dataPrivacyConsent, setDataPrivacyConsent] = useState<boolean>(
    initialChild?.dataPrivacyConsent ?? false
  );

  // Step 4 — 3 Stages Only (Baseline, Midline 90d, Endline 180d)
  const [baseline, setBaseline] = useState<WeighingEntry>(
    initialChild?.baseline || { date: todayIsoDate(), heightCm: null, weightKg: null }
  );
  const [midline90, setMidline90] = useState<WeighingEntry>(
    initialChild?.midline90 || { date: '', heightCm: null, weightKg: null }
  );
  const [endline180, setEndline180] = useState<WeighingEntry>(
    initialChild?.endline180 || { date: '', heightCm: null, weightKg: null }
  );

  // RHU / BHS Referral Follow-up
  const [referralStatus, setReferralStatus] = useState<ReferralStatus>(
    initialChild?.referralStatus || 'NONE'
  );
  const [referralDate, setReferralDate] = useState(initialChild?.referralDate || '');
  const [referralFacility, setReferralFacility] = useState(initialChild?.referralFacility || '');
  const [referralNotes, setReferralNotes] = useState(initialChild?.referralNotes || '');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const childPreview = formatIntakeFullName(firstName, middleName, noMiddleName, lastName, extensionName);
  const parentPreview = formatIntakeFullName(
    parentFirstName,
    parentMiddleName,
    parentNoMiddleName,
    parentLastName,
    parentExtensionName
  );

  const childMiddleErr = useMemo(() => {
    if (!middleName && !noMiddleName) return null;
    return validateMiddleName(middleName, noMiddleName);
  }, [middleName, noMiddleName]);

  const parentMiddleErr = useMemo(() => {
    if (!parentMiddleName && !parentNoMiddleName) return null;
    return validateMiddleName(parentMiddleName, parentNoMiddleName);
  }, [parentMiddleName, parentNoMiddleName]);

  const exactAgeDays = useMemo(
    () => calculateAgeInDays(dob, baseline.date || todayIsoDate()),
    [dob, baseline.date]
  );

  const duplicateMatches = useMemo(
    () =>
      findDuplicateChildren(
        firstName,
        lastName,
        dob,
        allChildren,
        allCenters,
        initialChild?.id,
        childPsn,
        {
          middleName,
          noMiddleName,
          parentFirstName,
          parentLastName,
          pantawidHouseholdNo,
        }
      ),
    [
      firstName,
      middleName,
      noMiddleName,
      lastName,
      dob,
      allChildren,
      allCenters,
      initialChild?.id,
      childPsn,
      parentFirstName,
      parentLastName,
      pantawidHouseholdNo,
    ]
  );

  const siblingMatches = useMemo(
    () =>
      findPossibleSiblings(
        {
          firstName,
          middleName,
          noMiddleName,
          lastName,
          dob,
          childPsn,
          parentFirstName,
          parentLastName,
          pantawidHouseholdNo,
        },
        allChildren,
        allCenters,
        initialChild?.id
      ),
    [
      firstName,
      middleName,
      noMiddleName,
      lastName,
      dob,
      childPsn,
      parentFirstName,
      parentLastName,
      pantawidHouseholdNo,
      allChildren,
      allCenters,
      initialChild?.id,
    ]
  );

  const previousCenterMatches = useMemo(() => {
    if (beneficiaryType !== 'TRANSFEREE') return [];
    return findPreviousCenterFeedingHistory(
      { firstName, lastName, dob, childPsn },
      allChildren,
      allCenters,
      allAttendance,
      center.id,
      initialChild?.id
    );
  }, [
    beneficiaryType,
    firstName,
    lastName,
    dob,
    childPsn,
    allChildren,
    allCenters,
    allAttendance,
    center.id,
    initialChild?.id,
  ]);

  const applySiblingFamilyDetails = (src: ChildRecord) => {
    setParentFirstName(src.parentFirstName || '');
    setParentMiddleName(src.parentMiddleName || '');
    setParentNoMiddleName(Boolean(src.parentNoMiddleName));
    setParentLastName(src.parentLastName || '');
    setParentExtensionName(src.parentExtensionName || '');
    setParentSex(src.parentSex || 'F');
    setParentPsn(src.parentPsn || '');
    setSourceOfIncome(src.sourceOfIncome || '');
    setPantawidHouseholdNo(src.pantawidHouseholdNo || '');
    setIpAffiliation(src.ipAffiliation || 'None');
    setParentWithDisability(Boolean(src.parentWithDisability));
    setAttendedPes(Boolean(src.attendedPes));
    setChildOfSoloParent(Boolean(src.childOfSoloParent));
    setMonitoredEo70(Boolean(src.monitoredEo70));
    if (src.pesModules && src.pesModules.length > 0) {
      setPesModules([...src.pesModules]);
    }
    setActionSuccess(`Copied parent/guardian, 4Ps, and PES details from ${src.firstName} ${src.lastName}.`);
  };

  // Live WHO evaluations for the 3 stages
  const evalBaseline = useMemo(() => evaluateStage(sex, dob, baseline), [sex, dob, baseline]);
  const evalMidline = useMemo(
    () => evaluateStage(sex, dob, midline90, baseline),
    [sex, dob, midline90, baseline]
  );
  const evalEndline = useMemo(
    () => evaluateStage(sex, dob, endline180, baseline),
    [sex, dob, endline180, baseline]
  );

  // Live NS data quality & plausibility alerts (height decrease, rapid midline/endline jumps, swapped H/W, extreme WHO Z-scores, bad dates)
  const liveNsIssues = useMemo(
    () =>
      auditChildNsDataIssues(
        {
          ...(initialChild || {}),
          id: initialChild?.id || 'draft-child',
          centerId: center.id,
          firstName,
          middleName,
          noMiddleName,
          lastName,
          extensionName,
          sex,
          dob,
          baseline,
          midline90,
          endline180,
        } as ChildRecord,
        center.facilityName
      ),
    [
      initialChild,
      center.id,
      center.facilityName,
      firstName,
      middleName,
      noMiddleName,
      lastName,
      extensionName,
      sex,
      dob,
      baseline,
      midline90,
      endline180,
    ]
  );

  const hasAnyNsMeasurement = Boolean(
    baseline.heightCm !== null ||
      baseline.weightKg !== null ||
      midline90.heightCm !== null ||
      midline90.weightKg !== null ||
      endline180.heightCm !== null ||
      endline180.weightKg !== null
  );

  const togglePesModule = (modId: number) => {
    setPesModules((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId].sort((a, b) => a - b)
    );
  };

  const validateStep = (targetStep: 1 | 2 | 3 | 4): string | null => {
    if (targetStep === 1) {
      if (!firstName.trim()) return 'Child First Name is required.';
      if (!lastName.trim()) return 'Child Last Name is required.';
      const midErr = validateMiddleName(middleName, noMiddleName);
      if (midErr) return `Child Middle Name: ${midErr}`;
      if (!dob) return 'Child Date of Birth is required.';
    }
    if (targetStep === 3) {
      if (parentFirstName.trim() || parentLastName.trim()) {
        const pMidErr = validateMiddleName(parentMiddleName, parentNoMiddleName);
        if (pMidErr) return `Parent Middle Name: ${pMidErr}`;
      }
    }
    return null;
  };

  const handleNext = () => {
    const err = validateStep(step);
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    if (step < 4) setStep((step + 1) as 1 | 2 | 3 | 4);
  };

  const handleFinalSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const err1 = validateStep(1);
    if (err1) {
      setStep(1);
      setValidationError(err1);
      return;
    }
    const err3 = validateStep(3);
    if (err3) {
      setStep(3);
      setValidationError(err3);
      return;
    }

    setValidationError(null);
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const existingCodes = new Set(allChildren.map((c) => c.childCode));
      const record: ChildRecord = {
        id: initialChild?.id || generateId('chd'),
        centerId: center.id,
        childCode: initialChild?.childCode || generateChildCode(existingCodes),
        beneficiaryType,
        bnisEncoded: initialChild?.bnisEncoded ?? false,
        firstName: firstName.trim(),
        middleName: noMiddleName ? '' : middleName.trim(),
        noMiddleName,
        lastName: lastName.trim(),
        extensionName: extensionName.trim(),
        sex,
        dob,
        childPsn: childPsn.trim(),
        disabilityType: disabilityType.trim() || 'None',
        childOfSoloParent,
        monitoredEo70,
        mealType: mealType.trim() || 'Hotmeal and Milk',
        dewormed,
        vitaminA,
        foodAllergy: foodAllergy.trim() || 'None',
        otherMedicalConditions: otherMedicalConditions.trim() || 'None',
        referredSocialServices,
        parentFirstName: parentFirstName.trim(),
        parentMiddleName: parentNoMiddleName ? '' : parentMiddleName.trim(),
        parentNoMiddleName,
        parentLastName: parentLastName.trim(),
        parentExtensionName: parentExtensionName.trim(),
        parentSex,
        parentPsn: parentPsn.trim(),
        sourceOfIncome: sourceOfIncome.trim(),
        ipAffiliation: ipAffiliation.trim() || 'None',
        pantawidHouseholdNo: pantawidHouseholdNo.trim(),
        parentWithDisability,
        attendedPes,
        pesModules,
        baseline,
        midline90,
        endline180,
        referralStatus: referralStatus !== 'NONE' ? referralStatus : undefined,
        referralDate: referralDate.trim() || undefined,
        referralFacility: referralFacility.trim() || undefined,
        referralNotes: referralNotes.trim() || undefined,
        previousFeedingDays:
          beneficiaryType === 'TRANSFEREE' && previousFeedingDays.trim() !== ''
            ? Math.max(0, Math.min(365, Math.round(Number(previousFeedingDays) || 0)))
            : undefined,
        previousCenterName:
          beneficiaryType === 'TRANSFEREE' && previousCenterName.trim()
            ? previousCenterName.trim()
            : undefined,
        dataPrivacyConsent,
        dataPrivacyConsentDate: dataPrivacyConsent
          ? initialChild?.dataPrivacyConsentDate || todayIsoDate()
          : undefined,
        createdAt: initialChild?.createdAt || now,
        updatedAt: now,
      };
      await onSave(record);
      onClose();
    } catch {
      setValidationError('Could not save child record. Please check local storage and try again.');
    } finally {
      setSaving(false);
    }
  };

  const parseNum = (val: string): number | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const n = parseFloat(trimmed);
    return isNaN(n) || n <= 0 ? null : n;
  };

  const inputCls =
    'w-full rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#11161F] px-3 py-2 text-sm text-[#141923] dark:text-[#EDF2FA] placeholder:text-[#4B5669]/60 focus:border-[#2962B2] dark:focus:border-[#8FB8FF] focus:outline-none';
  const labelCls = 'block text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC] mb-1.5';

  const renderStageCard = (
    title: string,
    subtitle: string,
    entry: WeighingEntry,
    setEntry: React.Dispatch<React.SetStateAction<WeighingEntry>>,
    evaluation: ReturnType<typeof evaluateStage>,
    showDeltas: boolean
  ) => (
    <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">{title}</h4>
          <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">{subtitle}</p>
        </div>
        {evaluation.ageDays !== null && (
          <span className="text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC]">
            Age at weighing: <strong className="text-[#141923] dark:text-[#EDF2FA]">{evaluation.ageDays} days</strong> ({evaluation.ageMonths}m)
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className={labelCls}>Date of Weighing (In Words)</label>
          <DswdDateInput
            value={entry.date}
            onChange={(iso) => setEntry((prev) => ({ ...prev, date: iso }))}
            displayFormat="words"
            placeholder="e.g., 4 → April 15, 2026"
            ariaLabel={`${title} date in words`}
          />
        </div>
        <div>
          <label className={labelCls}>Height / Length (cm)</label>
          <input
            type="number"
            step="0.1"
            min="45"
            max="130"
            value={entry.heightCm ?? ''}
            onChange={(e) => setEntry((prev) => ({ ...prev, heightCm: parseNum(e.target.value) }))}
            className={`${inputCls} font-mono-num`}
            placeholder="e.g., 95.4"
          />
        </div>
        <div>
          <label className={labelCls}>Weight (kg)</label>
          <input
            type="number"
            step="0.1"
            min="2"
            max="45"
            value={entry.weightKg ?? ''}
            onChange={(e) => setEntry((prev) => ({ ...prev, weightKg: parseNum(e.target.value) }))}
            className={`${inputCls} font-mono-num`}
            placeholder="e.g., 14.2"
          />
        </div>
      </div>

      {/* Live WHO Classification Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#CBD5E4]/70 dark:border-[#2D394D]">
        {[
          { code: 'WFA', name: 'Weight-for-Age', res: evaluation.wfa },
          { code: 'HFA', name: 'Height-for-Age', res: evaluation.hfa },
          { code: 'WFH', name: 'Weight-for-Height', res: evaluation.wfh },
        ].map((metric) => (
          <div
            key={metric.code}
            className={`rounded-lg px-3 py-2 flex items-center justify-between gap-2 ${whoSeverityClasses(
              metric.res.severity
            )}`}
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold opacity-80">{metric.code} · {metric.name}</p>
              <p className="text-xs font-bold truncate">{metric.res.label}</p>
            </div>
            <span className="text-xs font-mono-num font-bold shrink-0">
              {metric.res.zScore !== null ? `Z ${formatZScore(metric.res.zScore)}` : '—'}
            </span>
          </div>
        ))}
      </div>

      {showDeltas && (evaluation.weightGainKg !== null || evaluation.heightGainCm !== null) && (
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono-num text-[#4B5669] dark:text-[#9AA7BC] pt-1">
          {evaluation.weightGainKg !== null && (
            <span>
              Weight change from Baseline:{' '}
              <strong
                className={
                  evaluation.weightGainKg >= 0
                    ? 'text-[#126639] dark:text-[#7BE0A8]'
                    : 'text-[#B71C1C] dark:text-[#FF9494]'
                }
              >
                {evaluation.weightGainKg > 0 ? `+${evaluation.weightGainKg.toFixed(2)}` : evaluation.weightGainKg.toFixed(2)} kg
              </strong>
            </span>
          )}
          {evaluation.heightGainCm !== null && (
            <span>
              Height gain from Baseline:{' '}
              <strong className="text-[#2962B2] dark:text-[#8FB8FF]">
                {evaluation.heightGainCm > 0 ? `+${evaluation.heightGainCm.toFixed(1)}` : evaluation.heightGainCm.toFixed(1)} cm
              </strong>
            </span>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] shadow-2xl my-4 flex flex-col max-h-[92vh]">
        {/* Classic Java JDialog Titlebar */}
        <div className="px-4 py-2.5 java-dialog-titlebar flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white truncate">
              {isEditing
                ? `Edit Beneficiary · ${initialChild?.childCode}`
                : siblingTemplate
                ? 'Encode Sibling (Parent & PES Pre-filled)'
                : `New Beneficiary Intake · ${center.facilityName}`}
            </h2>
            <p className="text-[11px] text-white/80">
              Official DSWD Region XII 4-Step Intake · Tab to navigate fields rapidly
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 border border-white/30 text-white hover:bg-white/15 cursor-pointer"
            aria-label="Close intake form"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Classic Java JTabbedPane 4-Step Strip */}
        <div className="px-3 pt-2 border-b border-[#9AA7BA] dark:border-[#2B364A] bg-[#DCE2EC] dark:bg-[#141A24] grid grid-cols-2 sm:grid-cols-4 gap-1 shrink-0">
          {STEP_LABELS.map((item) => {
            const active = step === item.step;
            const completed = step > item.step;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => {
                  const err = validateStep(step);
                  if (item.step > step && err) {
                    setValidationError(err);
                    return;
                  }
                  setValidationError(null);
                  setStep(item.step);
                }}
                className={`px-3 py-1.5 text-left border-t border-l border-r transition-colors cursor-pointer -mb-px ${
                  active
                    ? 'bg-white dark:bg-[#19202C] border-[#8E9BAE] dark:border-[#35435A] text-[#1E4D8C] dark:text-[#6DA3F5] border-b border-b-white dark:border-b-[#19202C]'
                    : completed
                    ? 'bg-[#E1F2CC] dark:bg-[#223511] border-[#8DAE62] dark:border-[#3A5A1C] text-[#1D3507] dark:text-[#E1F2CC]'
                    : 'bg-[#E5EAF2] dark:bg-[#1E2634] border-[#AEB8C8] dark:border-[#2B364A] text-[#425066] dark:text-[#9AA8BE] hover:bg-[#EFF3FA] dark:hover:bg-[#242E40]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold whitespace-nowrap">{item.title}</span>
                  {completed && <Check className="w-3.5 h-3.5 shrink-0" />}
                </div>
                <p className="text-[10px] opacity-80 truncate">{item.subtitle}</p>
              </button>
            );
          })}
        </div>

        {/* Form Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {validationError && (
            <InlineFeedbackBanner
              variant="error"
              title="Check Required Fields"
              message={validationError}
              onDismiss={() => setValidationError(null)}
            />
          )}

          {actionSuccess && (
            <InlineFeedbackBanner
              variant="success"
              title="Applied"
              message={actionSuccess}
              onDismiss={() => setActionSuccess(null)}
            />
          )}

          {/* Enhanced Cross-Center Duplicate Warning */}
          {duplicateMatches.length > 0 && (
            <div className="rounded-lg border border-[#E05D3C]/50 bg-[#FFF0D1] dark:bg-[#3D2B0D] px-4 py-3 flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-[#9C5900] dark:text-[#FFCA6B] shrink-0 mt-0.5" />
              <div className="text-xs text-[#9C5900] dark:text-[#FFCA6B] space-y-1.5">
                <p className="font-bold">Possible Duplicate Child Detected Across Centers</p>
                <ul className="space-y-1 list-disc list-inside">
                  {duplicateMatches.map((m) => (
                    <li key={m.existingChild.id}>
                      <strong>[{m.confidence}] {duplicateReasonLabel(m.matchReason)}</strong> —{' '}
                      {m.existingChild.firstName} {m.existingChild.lastName} ({m.existingChild.childCode}, DOB:{' '}
                      {formatDateInWords(m.existingChild.dob) || '—'}) in <strong>{m.centerName}</strong>
                      <span className="block pl-4 opacity-90">{m.detail}</span>
                    </li>
                  ))}
                </ul>
                <p>Verify before saving to avoid double counting across CDC / SNP centers.</p>
              </div>
            </div>
          )}

          {/* Live Possible Sibling / Twin Relation Banner */}
          {siblingMatches.length > 0 && (
            <div className="rounded-lg border border-[#0D7A7A]/40 bg-[#D7F3F2]/55 dark:bg-[#123A3B]/55 px-4 py-3 flex items-start gap-3">
              <Users className="w-4 h-4 text-[#084C4C] dark:text-[#8BE6E4] shrink-0 mt-0.5" />
              <div className="text-xs text-[#084C4C] dark:text-[#8BE6E4] space-y-1.5 flex-1">
                <p className="font-bold">
                  Possible Sibling / Family Relation Detected ({siblingMatches.length})
                </p>
                <ul className="space-y-1.5">
                  {siblingMatches.slice(0, 3).map((m) => (
                    <li
                      key={m.existingChild.id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        <strong>{siblingReasonLabel(m.matchReason)}</strong> —{' '}
                        {m.existingChild.firstName} {m.existingChild.lastName} (DOB:{' '}
                        {formatDateInWords(m.existingChild.dob) || '—'}) in{' '}
                        <strong>{m.centerName}</strong> · <span className="opacity-90">{m.detail}</span>
                      </span>
                      {!initialChild && (
                        <button
                          type="button"
                          onClick={() => applySiblingFamilyDetails(m.existingChild)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#0D7A7A]/50 bg-white/80 dark:bg-[#19202C] px-2 py-0.5 text-[11px] font-semibold text-[#084C4C] dark:text-[#8BE6E4] hover:bg-white dark:hover:bg-[#222B3B] cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          Copy Parent &amp; 4Ps
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* STEP 1 — CHILD PROFILE */}
          {step === 1 && (
            <div className="space-y-5">
              {/* Live Intake Format Preview */}
              <div className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC]">
                    Intake format (FIRST, MIDDLE, LAST):
                  </span>{' '}
                  <span className="text-sm font-bold text-[#2962B2] dark:text-[#8FB8FF] ml-1">
                    {childPreview || '—'}
                  </span>
                </div>
                {exactAgeDays !== null && (
                  <span className="text-xs font-mono-num text-[#141923] dark:text-[#EDF2FA]">
                    Exact Age: <strong>{exactAgeDays} days</strong> ({formatAgeHuman(exactAgeDays)})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>First Name *</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className={inputCls}
                    placeholder="e.g., Juan"
                    autoFocus
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
                      Middle Name {!noMiddleName && '*'}
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-[#4B5669] dark:text-[#9AA7BC] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={noMiddleName}
                        onChange={(e) => {
                          setNoMiddleName(e.target.checked);
                          if (e.target.checked) setMiddleName('');
                        }}
                        className="accent-[#2962B2]"
                      />
                      No Middle Name
                    </label>
                  </div>
                  <input
                    type="text"
                    value={middleName}
                    disabled={noMiddleName}
                    onChange={(e) => setMiddleName(e.target.value)}
                    className={`${inputCls} disabled:opacity-50`}
                    placeholder={noMiddleName ? 'Not applicable' : 'Full middle name (no initials)'}
                  />
                  {childMiddleErr && (
                    <p className="mt-1 text-[11px] font-medium text-[#D32F2F] dark:text-[#FF9494]">
                      {childMiddleErr}
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Last Name *</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className={inputCls}
                    placeholder="e.g., Dela Cruz"
                  />
                </div>
                <div>
                  <label className={labelCls}>Extension Name</label>
                  <select
                    value={extensionName}
                    onChange={(e) => setExtensionName(e.target.value)}
                    className={inputCls}
                  >
                    {EXTENSION_NAMES.map((ext) => (
                      <option key={ext || 'none'} value={ext}>
                        {ext || 'None'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Sex *</label>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#F2F5FA] dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D]">
                    {(['M', 'F'] as Sex[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSex(s)}
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          sex === s
                            ? 'bg-[#2962B2] text-white'
                            : 'text-[#4B5669] dark:text-[#9AA7BC]'
                        }`}
                      >
                        {s === 'M' ? 'Male (M)' : 'Female (F)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className={labelCls}>Date of Birth (In Words) *</label>
                  <DswdDateInput
                    value={dob}
                    onChange={setDob}
                    displayFormat="words"
                    placeholder="e.g., 4 → April 15, 2022"
                    ariaLabel="Child Date of Birth in words"
                  />
                </div>

                <div>
                  <label className={labelCls}>Child PSN / PhilSys Number</label>
                  <input
                    type="text"
                    value={childPsn}
                    onChange={(e) => setChildPsn(e.target.value)}
                    className={`${inputCls} font-mono-num`}
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Beneficiary Status (Dedicated Roster List) *</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
                    {(
                      [
                        { id: 'ORIGINAL', label: 'Original' },
                        { id: 'ADDITIONAL', label: 'Additional' },
                        { id: 'REPLACEMENT', label: 'Replacement' },
                        { id: 'TRANSFEREE', label: 'Transferee' },
                        { id: 'DROP_OUT', label: 'Drop Out' },
                      ] as { id: BeneficiaryType; label: string }[]
                    ).map((bt) => (
                      <button
                        key={bt.id}
                        type="button"
                        onClick={() => setBeneficiaryType(bt.id)}
                        className={`px-2 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                          beneficiaryType === bt.id
                            ? bt.id === 'DROP_OUT'
                              ? 'border-[#D32F2F] bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494]'
                              : bt.id === 'ADDITIONAL'
                              ? 'border-[#6B9E2E] bg-[#E1F3C6] text-[#1F3806] dark:bg-[#243812] dark:text-[#E1F3C6]'
                              : bt.id === 'REPLACEMENT'
                              ? 'border-[#E05D3C] bg-[#FFE0D6] text-[#4A1506] dark:bg-[#4E2216] dark:text-[#FFE0D6]'
                              : bt.id === 'TRANSFEREE'
                              ? 'border-[#0D7A7A] bg-[#D7F3F2] text-[#084C4C] dark:bg-[#123A3B] dark:text-[#8BE6E4]'
                              : 'border-[#2962B2] bg-[#DCE9FF] text-[#0A2454] dark:bg-[#1A335C] dark:text-[#DCE9FF]'
                            : 'border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC]'
                        }`}
                      >
                        {bt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className={labelCls}>Disability Type</label>
                  <select
                    value={disabilityType}
                    onChange={(e) => setDisabilityType(e.target.value)}
                    className={inputCls}
                  >
                    {DISABILITY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {beneficiaryType === 'TRANSFEREE' && (
                <div className="rounded-xl border border-[#0D7A7A]/35 bg-[#D7F3F2]/35 dark:bg-[#123A3B]/40 p-4 space-y-3">
                  <div>
                    <p className="text-xs font-bold text-[#084C4C] dark:text-[#8BE6E4]">
                      Transferee Feeding Days Carry-Over (Previous Center)
                    </p>
                    <p className="text-[11px] text-[#4B5669] dark:text-[#9AA7BC] mt-0.5">
                      Record how many feeding days this child already received food at their previous CDC/SNP center so their total feeding progress carries over automatically.
                    </p>
                  </div>

                  {previousCenterMatches.length > 0 && (
                    <div className="space-y-1.5">
                      {previousCenterMatches.map((match) => (
                        <div
                          key={match.previousChild.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#0D7A7A]/40 bg-white/85 dark:bg-[#11161F]/80 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-[#084C4C] dark:text-[#8BE6E4]">
                              Previous record found in {match.previousCenterName}
                              {match.previousCenterCycle ? ` (${match.previousCenterCycle})` : ''}:
                            </span>{' '}
                            <span className="font-mono-num font-bold text-[#141923] dark:text-[#EDF2FA]">
                              {match.daysFed} feeding day{match.daysFed === 1 ? '' : 's'} received
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviousFeedingDays(String(match.daysFed));
                              setPreviousCenterName(match.previousCenterName);
                              setActionSuccess(
                                `Applied ${match.daysFed} previous feeding day(s) from ${match.previousCenterName}.`
                              );
                            }}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold bg-[#0D7A7A] hover:bg-[#096161] text-white cursor-pointer"
                          >
                            Use {match.daysFed} Days &amp; Center
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Previous Center Feeding Days Received</label>
                      <input
                        type="number"
                        min={0}
                        max={365}
                        value={previousFeedingDays}
                        onChange={(e) => setPreviousFeedingDays(e.target.value)}
                        className={`${inputCls} font-mono-num`}
                        placeholder="e.g., 35"
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Previous CDC / SNP Center (Optional)</label>
                      <input
                        type="text"
                        value={previousCenterName}
                        onChange={(e) => setPreviousCenterName(e.target.value)}
                        className={inputCls}
                        placeholder="e.g., Brgy. Morales CDC"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center justify-between rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2.5 cursor-pointer">
                  <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                    Child of Solo Parent
                  </span>
                  <input
                    type="checkbox"
                    checked={childOfSoloParent}
                    onChange={(e) => setChildOfSoloParent(e.target.checked)}
                    className="w-4 h-4 accent-[#2962B2]"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2.5 cursor-pointer">
                  <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                    Monitored under EO 70
                  </span>
                  <input
                    type="checkbox"
                    checked={monitoredEo70}
                    onChange={(e) => setMonitoredEo70(e.target.checked)}
                    className="w-4 h-4 accent-[#2962B2]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* STEP 2 — HEALTH, NUTRITION & MEAL SERVICES */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Provided Meal Type</label>
                  <select
                    value={mealType}
                    onChange={(e) => setMealType(e.target.value)}
                    className={inputCls}
                  >
                    {MEAL_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Food Intolerance / Allergy</label>
                  <input
                    type="text"
                    value={foodAllergy}
                    onChange={(e) => setFoodAllergy(e.target.value)}
                    className={inputCls}
                    placeholder="None (or specify e.g., Peanuts, Seafood, Lactose)"
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Other Medical Conditions</label>
                <input
                  type="text"
                  value={otherMedicalConditions}
                  onChange={(e) => setOtherMedicalConditions(e.target.value)}
                  className={inputCls}
                  placeholder="None (or specify e.g., Asthma, Congenital condition)"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex items-center justify-between rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-3 cursor-pointer">
                  <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">Dewormed</span>
                  <input
                    type="checkbox"
                    checked={dewormed}
                    onChange={(e) => setDewormed(e.target.checked)}
                    className="w-4 h-4 accent-[#6B9E2E]"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-3 cursor-pointer">
                  <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                    Provided Vitamin A
                  </span>
                  <input
                    type="checkbox"
                    checked={vitaminA}
                    onChange={(e) => setVitaminA(e.target.checked)}
                    className="w-4 h-4 accent-[#6B9E2E]"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-3 cursor-pointer">
                  <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                    Referred for Social Services
                  </span>
                  <input
                    type="checkbox"
                    checked={referredSocialServices}
                    onChange={(e) => setReferredSocialServices(e.target.checked)}
                    className="w-4 h-4 accent-[#E05D3C]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* STEP 3 — PARENT / GUARDIAN & PES */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] px-4 py-3">
                <span className="text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC]">
                  Parent Intake format (FIRST, MIDDLE, LAST):
                </span>{' '}
                <span className="text-sm font-bold text-[#2962B2] dark:text-[#8FB8FF] ml-1">
                  {parentPreview || '—'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>Parent / Guardian First Name</label>
                  <input
                    type="text"
                    value={parentFirstName}
                    onChange={(e) => setParentFirstName(e.target.value)}
                    className={inputCls}
                    placeholder="First name"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
                      Parent Middle Name
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-[#4B5669] dark:text-[#9AA7BC] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={parentNoMiddleName}
                        onChange={(e) => {
                          setParentNoMiddleName(e.target.checked);
                          if (e.target.checked) setParentMiddleName('');
                        }}
                        className="accent-[#2962B2]"
                      />
                      No Middle Name
                    </label>
                  </div>
                  <input
                    type="text"
                    value={parentMiddleName}
                    disabled={parentNoMiddleName}
                    onChange={(e) => setParentMiddleName(e.target.value)}
                    className={`${inputCls} disabled:opacity-50`}
                    placeholder={parentNoMiddleName ? 'Not applicable' : 'Full middle name'}
                  />
                  {parentMiddleErr && (
                    <p className="mt-1 text-[11px] font-medium text-[#D32F2F] dark:text-[#FF9494]">
                      {parentMiddleErr}
                    </p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Parent Last Name</label>
                  <input
                    type="text"
                    value={parentLastName}
                    onChange={(e) => setParentLastName(e.target.value)}
                    className={inputCls}
                    placeholder="Last name"
                  />
                </div>

                <div>
                  <label className={labelCls}>Extension Name</label>
                  <select
                    value={parentExtensionName}
                    onChange={(e) => setParentExtensionName(e.target.value)}
                    className={inputCls}
                  >
                    {EXTENSION_NAMES.map((ext) => (
                      <option key={ext || 'none'} value={ext}>
                        {ext || 'None'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Parent Sex</label>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#F2F5FA] dark:bg-[#11161F] border border-[#CBD5E4] dark:border-[#2D394D]">
                    {(['F', 'M'] as Sex[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setParentSex(s)}
                        className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                          parentSex === s
                            ? 'bg-[#2962B2] text-white'
                            : 'text-[#4B5669] dark:text-[#9AA7BC]'
                        }`}
                      >
                        {s === 'M' ? 'Male (M)' : 'Female (F)'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className={labelCls}>Parent PSN / PhilSys Number</label>
                  <input
                    type="text"
                    value={parentPsn}
                    onChange={(e) => setParentPsn(e.target.value)}
                    className={`${inputCls} font-mono-num`}
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                  />
                </div>

                <div>
                  <label className={labelCls}>Pantawid (4Ps) Household No.</label>
                  <input
                    type="text"
                    value={pantawidHouseholdNo}
                    onChange={(e) => setPantawidHouseholdNo(e.target.value)}
                    className={`${inputCls} font-mono-num`}
                    placeholder="Leave blank if non-4Ps"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Source of Income</label>
                  <input
                    type="text"
                    list="income-source-list"
                    value={sourceOfIncome}
                    onChange={(e) => setSourceOfIncome(e.target.value)}
                    className={inputCls}
                    placeholder="Select or type source of income..."
                  />
                  <datalist id="income-source-list">
                    {INCOME_SOURCE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className={labelCls}>IP Affiliation</label>
                  <select
                    value={ipAffiliation}
                    onChange={(e) => setIpAffiliation(e.target.value)}
                    className={inputCls}
                  >
                    {IP_AFFILIATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center justify-between rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2.5 cursor-pointer">
                  <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                    Parent with Disability
                  </span>
                  <input
                    type="checkbox"
                    checked={parentWithDisability}
                    onChange={(e) => setParentWithDisability(e.target.checked)}
                    className="w-4 h-4 accent-[#2962B2]"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] px-4 py-2.5 cursor-pointer">
                  <span className="text-sm font-medium text-[#141923] dark:text-[#EDF2FA]">
                    Previously Attended PES
                  </span>
                  <input
                    type="checkbox"
                    checked={attendedPes}
                    onChange={(e) => setAttendedPes(e.target.checked)}
                    className="w-4 h-4 accent-[#6B9E2E]"
                  />
                </label>
              </div>

              {/* RA 10173 Parent / Guardian Data Privacy Consent */}
              <label className="flex items-start gap-3 rounded-lg border border-[#9BB7E0] dark:border-[#2E4B78] bg-[#EBF3FF]/70 dark:bg-[#16253E]/70 px-4 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dataPrivacyConsent}
                  onChange={(e) => setDataPrivacyConsent(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#1E4D8C] shrink-0"
                />
                <div className="text-xs leading-relaxed">
                  <p className="font-bold text-[#133463] dark:text-[#C9DFFF]">
                    RA 10173 Parent / Guardian Data Privacy Informed Consent Obtained
                  </p>
                  <p className="text-[#425066] dark:text-[#A3B0C5] mt-0.5">
                    Confirms that the parent/guardian consented to encoding this child&apos;s personal, PhilSys PSN, household, and WHO nutritional records strictly for DSWD Region XII SFP CY 2026 monitoring.
                  </p>
                </div>
              </label>

              {/* PES Modules 1-13 Multi-Select */}
              <div className="pt-2 border-t border-[#CBD5E4] dark:border-[#2D394D]">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-[#141923] dark:text-[#EDF2FA]">
                    PES Modules Completed (1–13) · Selected: <span className="font-mono-num">{pesModules.length}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPesModules(PES_MODULES.map((m) => m.id))}
                      className="text-xs font-medium text-[#2962B2] dark:text-[#8FB8FF] hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setPesModules([])}
                      className="text-xs font-medium text-[#4B5669] dark:text-[#9AA7BC] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 lg:grid-cols-13 gap-1.5">
                  {PES_MODULES.map((mod) => {
                    const selected = pesModules.includes(mod.id);
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => togglePesModule(mod.id)}
                        title={`Module ${mod.id}: ${mod.title}`}
                        className={`h-9 rounded-lg border text-xs font-mono-num font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#6B9E2E] bg-[#E1F3C6] text-[#1F3806] dark:bg-[#243812] dark:text-[#E1F3C6]'
                            : 'border-[#CBD5E4] dark:border-[#2D394D] text-[#4B5669] dark:text-[#9AA7BC] hover:bg-[#F2F5FA] dark:hover:bg-[#1F2735]'
                        }`}
                      >
                        {mod.id}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4 — NUTRITIONAL STATUS (3 STAGES ONLY) */}
          {step === 4 && (
            <div className="space-y-4">
              {liveNsIssues.length > 0 ? (
                <div className="rounded-xl border border-[#E05D3C]/50 dark:border-[#E05D3C]/60 bg-[#FFF5F2] dark:bg-[#2F1713] p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-[#D32F2F] dark:text-[#FF9494] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#9A1B1B] dark:text-[#FFB4AC]">
                        NS Data Quality Alert ({liveNsIssues.length}{' '}
                        {liveNsIssues.length === 1 ? 'issue' : 'issues'} detected)
                      </p>
                      <p className="text-[11px] text-[#7A271A] dark:text-[#F5B8B0] mt-0.5">
                        Review height, weight, and weighing dates below before saving to avoid inaccurate WHO Z-scores or reporting anomalies.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2 pl-6">
                    {liveNsIssues.map((issue) => (
                      <div
                        key={issue.id}
                        className="rounded-lg border border-[#F3C5BA] dark:border-[#5D2920] bg-white/85 dark:bg-[#19202C]/90 px-3 py-2 text-xs space-y-1"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              issue.severity === 'ERROR'
                                ? 'bg-[#FFE0DF] text-[#B71C1C] dark:bg-[#441618] dark:text-[#FF9494]'
                                : 'bg-[#FFF0D1] text-[#9C5900] dark:bg-[#3D2B0D] dark:text-[#FFCA6B]'
                            }`}
                          >
                            {issue.severity === 'ERROR' ? 'Critical' : 'Warning'}
                          </span>
                          <span className="rounded bg-[#E6EDF8] dark:bg-[#223047] px-1.5 py-0.5 text-[10px] font-semibold text-[#1B3A6B] dark:text-[#B4D0FF]">
                            {issue.stage}
                          </span>
                          <span className="text-[10px] font-semibold text-[#4B5669] dark:text-[#9AA7BC]">
                            {nsIssueCodeLabel(issue.code)}
                          </span>
                          <span className="font-bold text-[#141923] dark:text-[#EDF2FA]">
                            — {issue.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#4B5669] dark:text-[#CBD5E4]">{issue.detail}</p>
                        <p className="text-[11px] text-[#2962B2] dark:text-[#8FB8FF] font-medium">
                          Tip: {issue.suggestion}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : hasAnyNsMeasurement ? (
                <InlineFeedbackBanner
                  variant="success"
                  title="NS Data Plausibility Check Passed"
                  message="Recorded height, weight, weighing dates, and WHO Z-scores look consistent across stages."
                />
              ) : null}

              {renderStageCard(
                '1. Baseline (Upon Entry)',
                'Initial anthropometric weighing prior to feeding start',
                baseline,
                setBaseline,
                evalBaseline,
                false
              )}
              {renderStageCard(
                '2. Midline (90 Days)',
                'Mid-cycle weighing at Day 90 of Supplementary Feeding',
                midline90,
                setMidline90,
                evalMidline,
                true
              )}
              {renderStageCard(
                '3. Endline (180 Days)',
                'Final exit weighing at Day 180 of Supplementary Feeding',
                endline180,
                setEndline180,
                evalEndline,
                true
              )}

              {/* RHU / BHS Referral Follow-up */}
              <div className="rounded-xl border border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] p-4 space-y-3">
                <div>
                  <h4 className="text-sm font-bold text-[#141923] dark:text-[#EDF2FA]">
                    RHU / BHS Nutrition Referral Follow-Up (Optional)
                  </h4>
                  <p className="text-xs text-[#4B5669] dark:text-[#9AA7BC]">
                    Track Rural Health Unit or Barangay Health Station follow-up for underweight, stunted, or wasted children.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls}>Referral Status</label>
                    <select
                      value={referralStatus}
                      onChange={(e) => setReferralStatus(e.target.value as ReferralStatus)}
                      className={inputCls}
                    >
                      <option value="NONE">No Referral Needed</option>
                      <option value="PENDING">Pending Referral</option>
                      <option value="UNDER_CARE">Under BHS / RHU Care</option>
                      <option value="RECOVERED">Recovered / Normalized</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Referral Date (In Words)</label>
                    <DswdDateInput
                      value={referralDate}
                      onChange={setReferralDate}
                      displayFormat="words"
                      placeholder="e.g., 4 → April 15, 2026"
                      ariaLabel="Referral Follow-Up Date in words"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>RHU / BHS Facility</label>
                    <input
                      type="text"
                      value={referralFacility}
                      onChange={(e) => setReferralFacility(e.target.value)}
                      className={inputCls}
                      placeholder="e.g., RHU Koronadal / BHS Zone III"
                    />
                  </div>
                </div>

                <div>
                  <label className={labelCls}>Follow-Up Notes / Action Taken</label>
                  <input
                    type="text"
                    value={referralNotes}
                    onChange={(e) => setReferralNotes(e.target.value)}
                    className={inputCls}
                    placeholder="e.g., Given micronutrient powder, scheduled re-weighing next month"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-6 py-4 border-t border-[#CBD5E4] dark:border-[#2D394D] bg-[#F8FAFD] dark:bg-[#11161F] flex items-center justify-between gap-3 shrink-0 rounded-b-xl">
          <button
            type="button"
            onClick={() => {
              if (step > 1) {
                setValidationError(null);
                setStep((step - 1) as 1 | 2 | 3 | 4);
              } else {
                onClose();
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E4] dark:border-[#2D394D] bg-white dark:bg-[#19202C] px-4 py-2 text-sm font-medium text-[#141923] dark:text-[#EDF2FA] hover:bg-[#F2F5FA] dark:hover:bg-[#263143] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            {step > 1 ? 'Previous Step' : 'Cancel'}
          </button>

          <div className="flex items-center gap-2.5">
            {isEditing && step < 4 && (
              <button
                type="button"
                onClick={() => void handleFinalSave()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2962B2] text-[#2962B2] dark:border-[#8FB8FF] dark:text-[#8FB8FF] px-4 py-2 text-sm font-semibold hover:bg-[#DCE9FF]/50 dark:hover:bg-[#1A335C] cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save Now
              </button>
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2962B2] px-5 py-2 text-sm font-semibold text-white hover:bg-[#215195] transition-colors cursor-pointer"
              >
                Next Step
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleFinalSave()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B9E2E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#5A8726] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving Record...' : isEditing ? 'Save Changes' : 'Save Child Record'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
