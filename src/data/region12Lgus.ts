export interface Region12Lgu {
  name: string;
  province: 'Cotabato' | 'Sarangani' | 'South Cotabato' | 'Sultan Kudarat';
  type: 'Municipality' | 'Component City' | 'Highly Urbanized City';
}

/**
 * Complete official list of all 49 Local Government Units (LGUs)
 * in DSWD Region XII (SOCCSKSARGEN):
 * - Cotabato: 18 (1 City + 17 Municipalities)
 * - Sarangani: 7 (7 Municipalities)
 * - South Cotabato: 12 (Koronadal City + General Santos City + 10 Municipalities)
 * - Sultan Kudarat: 12 (1 City + 11 Municipalities)
 */
export const REGION_12_LGUS: Region12Lgu[] = [
  // Cotabato (18)
  { name: 'Alamada', province: 'Cotabato', type: 'Municipality' },
  { name: 'Aleosan', province: 'Cotabato', type: 'Municipality' },
  { name: 'Antipas', province: 'Cotabato', type: 'Municipality' },
  { name: 'Arakan', province: 'Cotabato', type: 'Municipality' },
  { name: 'Banisilan', province: 'Cotabato', type: 'Municipality' },
  { name: 'Carmen', province: 'Cotabato', type: 'Municipality' },
  { name: 'Kabacan', province: 'Cotabato', type: 'Municipality' },
  { name: 'Kidapawan City', province: 'Cotabato', type: 'Component City' },
  { name: 'Libungan', province: 'Cotabato', type: 'Municipality' },
  { name: 'Magpet', province: 'Cotabato', type: 'Municipality' },
  { name: 'Makilala', province: 'Cotabato', type: 'Municipality' },
  { name: 'Matalam', province: 'Cotabato', type: 'Municipality' },
  { name: 'Midsayap', province: 'Cotabato', type: 'Municipality' },
  { name: "M'lang", province: 'Cotabato', type: 'Municipality' },
  { name: 'Pigcawayan', province: 'Cotabato', type: 'Municipality' },
  { name: 'Pikit', province: 'Cotabato', type: 'Municipality' },
  { name: 'President Roxas', province: 'Cotabato', type: 'Municipality' },
  { name: 'Tulunan', province: 'Cotabato', type: 'Municipality' },

  // Sarangani (7)
  { name: 'Alabel', province: 'Sarangani', type: 'Municipality' },
  { name: 'Glan', province: 'Sarangani', type: 'Municipality' },
  { name: 'Kiamba', province: 'Sarangani', type: 'Municipality' },
  { name: 'Maasim', province: 'Sarangani', type: 'Municipality' },
  { name: 'Maitum', province: 'Sarangani', type: 'Municipality' },
  { name: 'Malapatan', province: 'Sarangani', type: 'Municipality' },
  { name: 'Malungon', province: 'Sarangani', type: 'Municipality' },

  // South Cotabato (12)
  { name: 'Banga', province: 'South Cotabato', type: 'Municipality' },
  { name: 'General Santos City', province: 'South Cotabato', type: 'Highly Urbanized City' },
  { name: 'Koronadal City', province: 'South Cotabato', type: 'Component City' },
  { name: 'Lake Sebu', province: 'South Cotabato', type: 'Municipality' },
  { name: 'Norala', province: 'South Cotabato', type: 'Municipality' },
  { name: 'Polomolok', province: 'South Cotabato', type: 'Municipality' },
  { name: 'Santo Niño', province: 'South Cotabato', type: 'Municipality' },
  { name: 'Surallah', province: 'South Cotabato', type: 'Municipality' },
  { name: 'Tampakan', province: 'South Cotabato', type: 'Municipality' },
  { name: 'Tantangan', province: 'South Cotabato', type: 'Municipality' },
  { name: "T'Boli", province: 'South Cotabato', type: 'Municipality' },
  { name: 'Tupi', province: 'South Cotabato', type: 'Municipality' },

  // Sultan Kudarat (12)
  { name: 'Bagumbayan', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Columbio', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Esperanza', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Isulan', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Kalamansig', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Lambayong', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Lebak', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Lutayan', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Palimbang', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'President Quirino', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Senator Ninoy Aquino', province: 'Sultan Kudarat', type: 'Municipality' },
  { name: 'Tacurong City', province: 'Sultan Kudarat', type: 'Component City' },
];

export const REGION_12_PROVINCES = [
  'Cotabato',
  'Sarangani',
  'South Cotabato',
  'Sultan Kudarat',
] as const;

export const EXTENSION_NAMES = ['', 'Jr.', 'Sr.', 'I', 'II', 'III', 'IV', 'V'];

export const MEAL_TYPE_OPTIONS = [
  'Hotmeal and Milk',
  'Hotmeal Only',
  'Nutritious Food Products (NFP) and Milk',
  'Nutritious Food Products (NFP)',
  'Milk Feeding Only',
];

export const DISABILITY_OPTIONS = [
  'None',
  'Visual Impairment',
  'Hearing Impairment',
  'Speech / Language Impairment',
  'Physical / Orthopedic Disability',
  'Intellectual Disability',
  'Learning Disability',
  'Psychosocial Disability',
  'Autism Spectrum',
  'Multiple Disabilities',
];

export const INCOME_SOURCE_OPTIONS = [
  'Farming / Agriculture',
  'Fishing / Aquaculture',
  'Daily Wage Laborer',
  'Small Business / Sari-Sari Store',
  'Tricycle / Habal-Habal Driver',
  'Construction / Carpentry',
  'Vendor / Market Trader',
  'Private Employee',
  'Government / Barangay Worker',
  'OFW Remittance',
  'Domestic Helper / Laundry',
  'Unemployed / No Regular Income',
];

export const IP_AFFILIATION_OPTIONS = [
  'None',
  "B'laan",
  "T'boli",
  'Teduray / Tiruray',
  'Manobo (Obo / Aromanon / Dulangan)',
  'Lambangian',
  'Tagakaolo',
  'Maguindanaon',
  'Iranun',
  'Kalagan',
  'Other IP Group',
];

export const PES_MODULES: { id: number; title: string }[] = [
  { id: 1, title: 'Understanding Myself as a Person' },
  { id: 2, title: 'Understanding Myself as a Parent' },
  { id: 3, title: 'Filipino Family Values & Culture' },
  { id: 4, title: 'Understanding Child Growth & Development' },
  { id: 5, title: 'Positive Discipline & Behavior Management' },
  { id: 6, title: 'Health, Nutrition & Early Childhood Care' },
  { id: 7, title: 'Keeping Children Safe from Abuse & Neglect' },
  { id: 8, title: 'Building Children’s Self-Esteem' },
  { id: 9, title: 'Parent-Child Communication' },
  { id: 10, title: 'Home Management & Family Budgeting' },
  { id: 11, title: 'Preventing Substance Abuse & Risks' },
  { id: 12, title: 'Gender Sensitivity & Responsible Parenthood' },
  { id: 13, title: 'Community Participation & Child Rights' },
];

export function findProvinceForLgu(lguName: string): string | null {
  const normalized = lguName.trim().toLowerCase();
  const match = REGION_12_LGUS.find((l) => l.name.toLowerCase() === normalized);
  return match ? match.province : null;
}
