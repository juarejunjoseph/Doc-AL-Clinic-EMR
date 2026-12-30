export const DOCTOR_PROFILE = {
  clinicName: 'Doc AL Clinics',
  name: 'Dr. Aldin L. Inocencio',
  credentials: 'MD, FPCP',
  specialty: 'Internal Medicine',
  licenseNumber: '',
  city: 'Roxas City, Capiz',
  portraitUrl: '/src/assets/images/dr_aldin_official_portrait_1798515236000.jpg',
  clinics: [
    {
      id: 'main',
      name: 'Main Clinic — Doc Al Clinics',
      address: '2nd Floor, Room 5, Medicus Building, Rizal Street, Roxas City',
      schedule: 'Monday to Saturday, 9:30 AM – 3:20 PM',
    },
    {
      id: 'mall',
      name: 'Mall Clinic — The Medical City Clinic',
      address: 'SM City Roxas, Arnaldo Boulevard, Roxas City',
      schedule: 'Monday to Friday, 4:00 PM – 7:00 PM · Sunday, 7:00 AM – 7:00 PM',
    },
  ],
  services: [
    {
      code: 'CONSULTATION',
      label: 'Consultation',
      detail: 'Walk-in or HMO Registered',
    },
    {
      code: 'PEME',
      label: 'PEME',
      detail: 'Pre-Employment Medical Examination',
    },
    {
      code: 'APE',
      label: 'APE',
      detail: 'Annual Physical Examination',
    },
    {
      code: 'MED_CERT',
      label: 'Medical Certificate Only',
      detail: 'Clearance & Fitness Certification',
    },
  ],
} as const;

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'] as const;

export const HMO_PROVIDERS = [
  'Maxicare',
  'Medicard',
  'Intellicare',
  'PhilCare',
  'Cocolife',
  'Cooperative Health Management Federation',
  'ValuCare',
  'Kaiser',
  'Avega',
  'Other HMO',
] as const;

export const DOCUMENT_TYPES = [
  'Laboratory Results',
  'Radiology Results',
  'Medical Document',
] as const;
