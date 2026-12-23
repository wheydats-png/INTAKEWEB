import { BeneficiaryType, Center, ChildRecord, Sex } from '../types/bnis';
import { generateId } from '../utils/formatters';

interface SeedChildSpec {
  firstName: string;
  middleName: string;
  noMiddleName?: boolean;
  lastName: string;
  ext?: string;
  sex: Sex;
  dob: string;
  type: BeneficiaryType;
  bH: number;
  bW: number;
  mH?: number;
  mW?: number;
  eH?: number;
  eW?: number;
  parentFirst: string;
  parentMid: string;
  parentLast: string;
  parentSex: Sex;
  fourPs?: string;
  ip?: string;
  encoded?: boolean;
}

const SAMPLE_SPECS: SeedChildSpec[] = [
  // ORIGINAL (18) — mix of boys and girls, normal + at-risk (UW, Stunted, Wasted, Severely Underweight)
  { firstName: 'Liam Gabriel', middleName: 'Santos', lastName: 'Alvarez', sex: 'M', dob: '2022-04-14', type: 'ORIGINAL', bH: 98.2, bW: 14.9, mH: 100.1, mW: 15.8, eH: 102.0, eW: 16.5, parentFirst: 'Marites', parentMid: 'Cruz', parentLast: 'Alvarez', parentSex: 'F', fourPs: '126306001-0421-00012', encoded: true },
  { firstName: 'Noah Miguel', middleName: 'Reyes', lastName: 'Bautista', sex: 'M', dob: '2022-08-22', type: 'ORIGINAL', bH: 89.4, bW: 10.6, mH: 91.5, mW: 11.7, eH: 93.4, eW: 12.6, parentFirst: 'Arlene', parentMid: 'Ramos', parentLast: 'Bautista', parentSex: 'F', fourPs: '126306001-0421-00045', encoded: true },
  { firstName: 'Nathaniel', middleName: 'Diaz', lastName: 'Castillo', ext: 'Jr.', sex: 'M', dob: '2021-11-05', type: 'ORIGINAL', bH: 102.5, bW: 15.9, mH: 104.2, mW: 16.7, eH: 106.1, eW: 17.4, parentFirst: 'Nathaniel', parentMid: 'Lopez', parentLast: 'Castillo', parentSex: 'M', encoded: true },
  { firstName: 'Caleb Josh', middleName: 'Mendoza', lastName: 'Dela Cruz', sex: 'M', dob: '2023-02-18', type: 'ORIGINAL', bH: 86.2, bW: 9.4, mH: 88.6, mW: 10.6, parentFirst: 'Jonalyn', parentMid: 'Aquino', parentLast: 'Dela Cruz', parentSex: 'F', fourPs: '126306001-0421-00108', encoded: false },
  { firstName: 'Ethan Carl', middleName: 'Villanueva', lastName: 'Espinosa', sex: 'M', dob: '2022-01-30', type: 'ORIGINAL', bH: 101.8, bW: 16.2, mH: 103.5, mW: 16.9, eH: 105.0, eW: 17.7, parentFirst: 'Clarissa', parentMid: 'Bautista', parentLast: 'Espinosa', parentSex: 'F', encoded: true },
  { firstName: 'Mateo Luis', middleName: 'Torres', lastName: 'Fernandez', sex: 'M', dob: '2022-07-09', type: 'ORIGINAL', bH: 95.6, bW: 14.3, mH: 97.4, mW: 15.1, parentFirst: 'Grace', parentMid: 'Salazar', parentLast: 'Fernandez', parentSex: 'F', encoded: true },
  { firstName: 'Jacob Rey', middleName: 'Navarro', lastName: 'Gomez', sex: 'M', dob: '2021-10-19', type: 'ORIGINAL', bH: 94.0, bW: 11.4, mH: 96.2, mW: 12.6, eH: 98.1, eW: 13.8, parentFirst: 'Liza', parentMid: 'Ocampo', parentLast: 'Gomez', parentSex: 'F', ip: "B'laan", fourPs: '126306001-0421-00192', encoded: false },
  { firstName: 'Lucas James', middleName: 'Flores', lastName: 'Hernandez', sex: 'M', dob: '2022-05-27', type: 'ORIGINAL', bH: 99.1, bW: 15.5, mH: 101.0, mW: 16.3, eH: 102.9, eW: 17.0, parentFirst: 'Rodel', parentMid: 'Soriano', parentLast: 'Hernandez', parentSex: 'M', encoded: true },
  { firstName: 'Daniel Vince', middleName: 'Pascual', lastName: 'Lim', sex: 'M', dob: '2022-12-03', type: 'ORIGINAL', bH: 94.5, bW: 14.1, mH: 96.2, mW: 14.8, parentFirst: 'Cherry', parentMid: 'Tan', parentLast: 'Lim', parentSex: 'F', encoded: true },
  { firstName: 'Chloe Ann', middleName: 'Mercado', lastName: 'Aquino', sex: 'F', dob: '2022-03-11', type: 'ORIGINAL', bH: 97.8, bW: 14.6, mH: 99.6, mW: 15.4, eH: 101.3, eW: 16.1, parentFirst: 'Sheryl', parentMid: 'De Leon', parentLast: 'Aquino', parentSex: 'F', encoded: true },
  { firstName: 'Sofia Grace', middleName: 'Ramos', lastName: 'Cabrera', sex: 'F', dob: '2022-09-16', type: 'ORIGINAL', bH: 88.5, bW: 10.2, mH: 90.8, mW: 11.4, eH: 93.0, eW: 12.5, parentFirst: 'Evelyn', parentMid: 'Pineda', parentLast: 'Cabrera', parentSex: 'F', fourPs: '126306001-0421-00214', encoded: true },
  { firstName: 'Hannah Mae', middleName: '', noMiddleName: true, lastName: 'Dizon', sex: 'F', dob: '2021-12-21', type: 'ORIGINAL', bH: 101.4, bW: 15.6, mH: 103.0, mW: 16.3, eH: 104.8, eW: 17.1, parentFirst: 'Rowena', parentMid: 'Perez', parentLast: 'Dizon', parentSex: 'F', encoded: true },
  { firstName: 'Althea Joy', middleName: 'Castro', lastName: 'Evangelista', sex: 'F', dob: '2022-06-08', type: 'ORIGINAL', bH: 96.2, bW: 14.0, mH: 98.1, mW: 14.9, parentFirst: 'Melanie', parentMid: 'Rivera', parentLast: 'Evangelista', parentSex: 'F', encoded: false },
  { firstName: 'Princess Bea', middleName: 'Morales', lastName: 'Galvez', sex: 'F', dob: '2023-01-12', type: 'ORIGINAL', bH: 89.2, bW: 11.9, mH: 91.1, mW: 12.7, parentFirst: 'Analyn', parentMid: 'Valdez', parentLast: 'Galvez', parentSex: 'F', ip: "T'boli", encoded: true },
  { firstName: 'Samantha Rose', middleName: 'Velasco', lastName: 'Ignacio', sex: 'F', dob: '2022-02-25', type: 'ORIGINAL', bH: 99.4, bW: 19.8, mH: 101.1, mW: 20.1, parentFirst: 'Karen', parentMid: 'Rosales', parentLast: 'Ignacio', parentSex: 'F', encoded: true },
  { firstName: 'Kylie Faith', middleName: 'Aguilar', lastName: 'Javier', sex: 'F', dob: '2022-10-04', type: 'ORIGINAL', bH: 92.8, bW: 12.8, mH: 94.7, mW: 13.7, eH: 96.5, eW: 14.4, parentFirst: 'Michelle', parentMid: 'Tolentino', parentLast: 'Javier', parentSex: 'F', fourPs: '126306001-0421-00288', encoded: true },
  { firstName: 'Zoe Nicole', middleName: 'Domingo', lastName: 'Mendoza', sex: 'F', dob: '2021-11-28', type: 'ORIGINAL', bH: 102.0, bW: 15.8, mH: 103.8, mW: 16.5, eH: 105.5, eW: 17.3, parentFirst: 'Lorna', parentMid: 'Jimenez', parentLast: 'Mendoza', parentSex: 'F', encoded: true },
  { firstName: 'Yasmine Claire', middleName: 'Corpuz', lastName: 'Padilla', sex: 'F', dob: '2022-08-01', type: 'ORIGINAL', bH: 94.6, bW: 13.7, mH: 96.4, mW: 14.6, parentFirst: 'Nora', parentMid: 'Padilla', parentLast: 'Corpuz', parentSex: 'F', encoded: false },

  // ADDITIONAL (3)
  { firstName: 'Gabriel Jose', middleName: 'Salazar', lastName: 'Quinto', sex: 'M', dob: '2022-05-11', type: 'ADDITIONAL', bH: 97.5, bW: 14.4, mH: 99.4, mW: 15.3, parentFirst: 'Mylene', parentMid: 'Diaz', parentLast: 'Quinto', parentSex: 'F', encoded: false },
  { firstName: 'Mikaela Joy', middleName: 'Pineda', lastName: 'Rosales', sex: 'F', dob: '2022-11-19', type: 'ADDITIONAL', bH: 91.2, bW: 10.9, mH: 93.4, mW: 12.1, parentFirst: 'Aileen', parentMid: 'Garcia', parentLast: 'Rosales', parentSex: 'F', fourPs: '126306001-0421-00351', encoded: false },
  { firstName: 'Rafael Ken', middleName: 'Ocampo', lastName: 'Salcedo', sex: 'M', dob: '2022-04-02', type: 'ADDITIONAL', bH: 98.8, bW: 15.1, parentFirst: 'Dennis', parentMid: 'Cruz', parentLast: 'Salcedo', parentSex: 'M', encoded: true },

  // REPLACEMENT (2)
  { firstName: 'Andre Paulo', middleName: 'Soriano', lastName: 'Tolentino', sex: 'M', dob: '2022-07-24', type: 'REPLACEMENT', bH: 95.2, bW: 13.9, mH: 97.0, mW: 14.7, parentFirst: 'Jenny', parentMid: 'Reyes', parentLast: 'Tolentino', parentSex: 'F', encoded: true },
  { firstName: 'Bianca Marie', middleName: 'Valdez', lastName: 'Villanueva', sex: 'F', dob: '2022-03-30', type: 'REPLACEMENT', bH: 96.9, bW: 14.1, parentFirst: 'Teresita', parentMid: 'Alvarez', parentLast: 'Villanueva', parentSex: 'F', encoded: false },

  // DROP OUT (1)
  { firstName: 'Marco Polo', middleName: 'Ramos', lastName: 'Zamora', sex: 'M', dob: '2022-01-15', type: 'DROP_OUT', bH: 100.2, bW: 15.3, parentFirst: 'Helen', parentMid: 'Castro', parentLast: 'Zamora', parentSex: 'F', encoded: true },
];

export function buildSampleRegion12Center(): { center: Center; children: ChildRecord[] } {
  const now = new Date().toISOString();
  const centerId = generateId('ctr');

  const center: Center = {
    id: centerId,
    cycleYear: 'CY 2026',
    cityMunicipality: 'Koronadal City',
    province: 'South Cotabato',
    facilityName: 'Zone III Child Development Center',
    locationBarangay: 'Barangay Zone III, Purok Maligaya',
    cdwName: 'Elena M. Soriano',
    category: 'CDC',
    ppanPriority: true,
    communityGarden: true,
    washFacility: true,
    preparedByName: 'Elena M. Soriano',
    preparedByDate: '2026-07-06',
    notedByName: 'Marilou D. Cabanban, RSW',
    notedByDate: '2026-07-08',
    approvedByName: 'Hon. Eliordo U. Ogena',
    approvedByDate: '2026-07-10',
    createdAt: now,
    updatedAt: now,
  };

  const children: ChildRecord[] = SAMPLE_SPECS.map((spec, idx) => {
    const num = String(idx + 1).padStart(4, '0');
    return {
      id: generateId('chd'),
      centerId,
      childCode: `CDC26-KR${num}`,
      beneficiaryType: spec.type,
      bnisEncoded: Boolean(spec.encoded),
      firstName: spec.firstName,
      middleName: spec.noMiddleName ? '' : spec.middleName,
      noMiddleName: Boolean(spec.noMiddleName),
      lastName: spec.lastName,
      extensionName: spec.ext || '',
      sex: spec.sex,
      dob: spec.dob,
      childPsn: `4812-${String(2000 + idx * 37).slice(0, 4)}-${String(5100 + idx * 19).slice(0, 4)}-${String(1000 + idx * 13).slice(0, 4)}`,
      disabilityType: 'None',
      childOfSoloParent: idx % 7 === 0,
      monitoredEo70: false,
      mealType: 'Hotmeal and Milk',
      dewormed: idx % 5 !== 0,
      vitaminA: idx % 4 !== 0,
      foodAllergy: idx === 11 ? 'Peanuts' : 'None',
      otherMedicalConditions: 'None',
      referredSocialServices: idx === 1 || idx === 3 || idx === 10,
      parentFirstName: spec.parentFirst,
      parentMiddleName: spec.parentMid,
      parentNoMiddleName: false,
      parentLastName: spec.parentLast,
      parentExtensionName: '',
      parentSex: spec.parentSex,
      parentPsn: `3194-${String(4100 + idx * 29).slice(0, 4)}-${String(6200 + idx * 23).slice(0, 4)}-${String(3000 + idx * 17).slice(0, 4)}`,
      sourceOfIncome: idx % 3 === 0 ? 'Farming / Agriculture' : idx % 3 === 1 ? 'Daily Wage Laborer' : 'Small Business / Sari-Sari Store',
      ipAffiliation: spec.ip || 'None',
      pantawidHouseholdNo: spec.fourPs || '',
      parentWithDisability: false,
      attendedPes: idx % 2 === 0,
      pesModules: idx % 2 === 0 ? [1, 2, 4, 6, 7] : [1, 4, 6],
      baseline: {
        date: '2026-07-06',
        heightCm: spec.bH,
        weightKg: spec.bW,
      },
      midline90: {
        date: spec.mH ? '2026-10-05' : '',
        heightCm: spec.mH ?? null,
        weightKg: spec.mW ?? null,
      },
      endline180: {
        date: spec.eH ? '2027-01-04' : '',
        heightCm: spec.eH ?? null,
        weightKg: spec.eW ?? null,
      },
      createdAt: now,
      updatedAt: now,
    };
  });

  return { center, children };
}
