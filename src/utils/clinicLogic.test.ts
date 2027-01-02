import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMedicineSelectionToRxRow,
  buildAppointmentReminderEmail,
  buildClinicLocalUrl,
  buildVisitBaselineHistory,
  calculateAgeFromBirthday,
  calculateBmi,
  computeBatchReceiptTotalQty,
  computeDefaultReminderSendDate,
  computeInventoryCountVariance,
  escapeHtml,
  filterExistingPatientsForFollowUp,
  filterMedicinesForPrescription,
  findClinicBranchDetails,
  formatAppointmentDateHuman,
  formatClinicCode,
  formatPatientNumber,
  formatPrescriptionQtyDisplay,
  formatVisitFolderType,
  formatVisitOrdinal,
  getExpiryStatus,
  getKioskModeFromSearch,
  getNextPatientSequence,
  getNextVisitSequence,
  getStockStatus,
  groupPatientsWithLatestVisit,
  isAuthorizedDoctorEmail,
  maskContactNumber,
  matchPrescriptionItemsToInventory,
  planFefoDeduction,
  resolveClinicShareBaseUrl,
} from './clinicLogic.ts';

test('calculateAgeFromBirthday computes exact years, months, and days', () => {
  const ref = new Date(2026, 11, 28); // Dec 28, 2026
  const res = calculateAgeFromBirthday('1975-06-18', ref);
  assert.equal(res.years, 51);
  assert.equal(res.months, 6);
  assert.equal(res.days, 10);
  assert.equal(res.label, '51 Y/O');
});

test('calculateAgeFromBirthday handles future or invalid dates gracefully', () => {
  const ref = new Date(2026, 11, 28);
  assert.equal(calculateAgeFromBirthday('2030-01-01', ref).label, '—');
  assert.equal(calculateAgeFromBirthday('', ref).label, '—');
});

test('calculateBmi returns formatted BMI or dash', () => {
  assert.equal(calculateBmi(170, 68), '23.5');
  assert.equal(calculateBmi('', 68), '—');
  assert.equal(calculateBmi(0, 68), '—');
});

test('getStockStatus classifies out of stock, low stock, and in stock', () => {
  assert.equal(getStockStatus(0, 20), 'OUT_OF_STOCK');
  assert.equal(getStockStatus(15, 20), 'LOW_STOCK');
  assert.equal(getStockStatus(20, 20), 'LOW_STOCK');
  assert.equal(getStockStatus(21, 20), 'IN_STOCK');
});

test('getExpiryStatus identifies expired, near expiry, and valid batches', () => {
  const ref = new Date(2026, 11, 28); // Dec 28, 2026
  assert.equal(getExpiryStatus('2026-12-27', ref), 'EXPIRED');
  assert.equal(getExpiryStatus('2027-02-15', ref), 'NEAR_EXPIRY');
  assert.equal(getExpiryStatus('2027-12-01', ref), 'VALID');
});

test('planFefoDeduction deducts earliest non-expired batches first', () => {
  const ref = new Date(2026, 11, 28);
  const plan = planFefoDeduction(
    [
      { id: 1, batchNumber: 'B-OLD-EXP', quantityRemaining: 50, expiryDate: '2026-11-01' },
      { id: 2, batchNumber: 'B-LATER', quantityRemaining: 30, expiryDate: '2027-09-01' },
      { id: 3, batchNumber: 'B-SOON', quantityRemaining: 10, expiryDate: '2027-02-01' },
    ],
    24,
    ref,
  );

  assert.equal(plan.totalDeducted, 24);
  assert.equal(plan.shortfall, 0);
  assert.deepEqual(plan.deductions, [
    { batchId: 3, batchNumber: 'B-SOON', deductedQty: 10, remainingAfter: 0 },
    { batchId: 2, batchNumber: 'B-LATER', deductedQty: 14, remainingAfter: 16 },
  ]);
});

test('formatClinicCode, formatPatientNumber, and monotonic sequence helpers increment cleanly', () => {
  assert.equal(formatClinicCode('DOCAL', 7, 2026), 'DOCAL-2026-0007');
  assert.equal(formatClinicCode('OPD', 124, 2026), 'OPD-2026-0124');
  assert.equal(formatPatientNumber(1, 2026), 'PN-260001');
  assert.equal(formatPatientNumber(42, 2026), 'PN-260042');
  assert.equal(getNextPatientSequence([], 2026), 1);
  assert.equal(getNextPatientSequence(['PN-260001', 'PN-260003'], 2026), 4);
  assert.equal(getNextVisitSequence(['OPD-2026-0001', 'OPD-2026-0002'], 2026), 3);
});

test('groupPatientsWithLatestVisit deduplicates multiple visits per patient to one Patient List row', () => {
  const patients = [{ id: 1, name: 'Juare' }, { id: 2, name: 'Santos' }];
  const visits = [
    { id: 10, patientId: 1, visitDate: '2026-12-29T09:00:00Z' },
    { id: 11, patientId: 1, visitDate: '2026-12-29T12:00:00Z' },
    { id: 12, patientId: 2, visitDate: '2026-12-29T10:30:00Z' },
  ];
  const grouped = groupPatientsWithLatestVisit(patients, visits);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].patient.id, 1);
  assert.equal(grouped[0].latestVisit.id, 11);
  assert.equal(grouped[0].visitCount, 2);
  assert.equal(grouped[1].patient.id, 2);
  assert.equal(grouped[1].visitCount, 1);
});

test('isAuthorizedDoctorEmail enforces allowlist when configured', () => {
  assert.equal(isAuthorizedDoctorEmail('doctor@gmail.com', 'doctor@gmail.com, admin@clinic.ph'), true);
  assert.equal(isAuthorizedDoctorEmail('DOCTOR@GMAIL.COM', 'doctor@gmail.com'), true);
  assert.equal(isAuthorizedDoctorEmail('patient@gmail.com', 'doctor@gmail.com'), false);
  assert.equal(isAuthorizedDoctorEmail('anyone@gmail.com', ''), true);
  assert.equal(isAuthorizedDoctorEmail('', ''), false);
});

test('getKioskModeFromSearch opens patient registration form directly when QR URL is scanned', () => {
  assert.deepEqual(getKioskModeFromSearch('?mode=register&clinic=doc123'), {
    isKioskUrl: true,
    openRegistrationForm: true,
    clinicUid: 'doc123',
  });
  assert.deepEqual(getKioskModeFromSearch('?mode=kiosk'), {
    isKioskUrl: true,
    openRegistrationForm: true,
    clinicUid: null,
  });
  assert.deepEqual(getKioskModeFromSearch(''), {
    isKioskUrl: false,
    openRegistrationForm: false,
    clinicUid: null,
  });
});

test('formatVisitOrdinal and formatVisitFolderType label visits cleanly without redundant text', () => {
  assert.equal(formatVisitOrdinal(0), 'Visit #1 — Initial Visit');
  assert.equal(formatVisitOrdinal(1), 'Visit #2 — Follow-up Check-up');
  assert.equal(formatVisitFolderType(0), 'Initial Visit');
  assert.equal(formatVisitFolderType(1), 'Follow-up Check-up');
});

test('computeInventoryCountVariance and computeBatchReceiptTotalQty compute SAP inventory figures', () => {
  assert.equal(computeInventoryCountVariance(965, 965), 0);
  assert.equal(computeInventoryCountVariance(1091, 1100), 9);
  assert.equal(computeInventoryCountVariance(971, 800), -171);
  assert.equal(
    computeBatchReceiptTotalQty([{ quantity: 30 }, { quantity: 15 }, { quantity: -5 }]),
    45,
  );
});

test('computeDefaultReminderSendDate schedules reminder cleanly before check-up', () => {
  assert.equal(computeDefaultReminderSendDate('2027-01-15', 1), '2027-01-14');
  assert.equal(computeDefaultReminderSendDate('2027-01-01', 1), '2026-12-31');
  assert.equal(computeDefaultReminderSendDate('2027-01-15', 3), '2027-01-12');
  assert.equal(computeDefaultReminderSendDate('invalid', 1), '');
  assert.equal(formatAppointmentDateHuman('2027-01-15'), 'Friday, January 15, 2027');
});

test('buildAppointmentReminderEmail escapes HTML and includes clinic footer and doctor guidance', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  const built = buildAppointmentReminderEmail({
    patientName: 'Maria <Santos>',
    appointmentDate: '2027-01-15',
    clinicLocation: 'Main Clinic — Doc Al Clinics',
    chiefComplaints: 'Follow-up for BP & Fasting Sugar',
    doctorNote: 'Please fast 8-10 hours prior to morning blood test.',
    logoUrl: 'https://clinic.local/assets/aistudio/image_0c7018f8.png',
  });

  assert.match(built.subject, /Dr\. Aldin L\. Inocencio/);
  assert.match(built.subject, /January 15, 2027/);
  assert.ok(!built.html.includes('<script>'));
  assert.ok(built.html.includes('Maria &lt;Santos&gt;'));
  assert.ok(built.html.includes('Follow-up for BP &amp; Fasting Sugar'));
  assert.ok(built.html.includes('Please fast 8-10 hours prior to morning blood test.'));
  assert.ok(built.html.includes('Main Clinic — Doc Al Clinics'));
  assert.ok(built.html.includes('Mall Clinic — The Medical City Clinic'));
  assert.ok(built.html.includes('Medical Certificate Only'));
  assert.ok(built.text.includes('Greetings, Maria <Santos>!'));
});

test('buildClinicLocalUrl and resolveClinicShareBaseUrl resolve .local clinic URLs for LAN QR codes', () => {
  assert.equal(buildClinicLocalUrl(3000, 'draldin-clinic'), 'http://draldin-clinic.local:3000');
  assert.equal(buildClinicLocalUrl(80, 'draldin-clinic.local'), 'http://draldin-clinic.local');
  assert.equal(
    resolveClinicShareBaseUrl('http://localhost:3000', 'http://draldin-clinic.local:3000/'),
    'http://draldin-clinic.local:3000',
  );
  assert.equal(
    resolveClinicShareBaseUrl('http://127.0.0.1:3000', 'http://draldin-clinic.local'),
    'http://draldin-clinic.local',
  );
  assert.equal(
    resolveClinicShareBaseUrl('http://draldin-clinic.local:3000', 'http://localhost:3000'),
    'http://draldin-clinic.local:3000',
  );
  assert.equal(
    resolveClinicShareBaseUrl('https://clinic-preview.example.com', 'http://draldin-clinic.local:3000'),
    'https://clinic-preview.example.com',
  );
});

test('findClinicBranchDetails and matchPrescriptionItemsToInventory map schedules and SAP dispense rows', () => {
  const customBranches = [
    { id: 'main', name: 'Main Clinic', address: 'Rizal St', schedule: 'Mon-Sat 9am-3pm' },
    { id: 'mall', name: 'Mall Clinic', address: 'SM Roxas', schedule: 'Sun 7am-7pm' },
  ];
  assert.equal(findClinicBranchDetails('Mall Clinic', customBranches).schedule, 'Sun 7am-7pm');
  assert.equal(findClinicBranchDetails('Unknown', customBranches).name, 'Main Clinic');

  const inventory = [
    { id: 10, name: 'Cefixime (Bacticef) 200 mg/tablet', genericName: 'Cefixime' },
    { id: 11, name: 'Losartan 50 mg/tablet', genericName: 'Losartan Potassium' },
  ];
  const rows = matchPrescriptionItemsToInventory(
    [
      { medicineName: 'Cefixime 200mg', frequency: '1 tab 2x/day', quantity: '14 tabs' },
      { medicineName: 'Losartan 50 mg/tablet', frequency: '1 tab OD', quantity: '30', medicineId: 11 },
      { medicineName: 'Custom Vitamin', frequency: '1 cap OD', quantity: '1 bottle' },
    ],
    inventory,
  );
  assert.equal(rows[0].medicineId, '10');
  assert.equal(rows[0].quantity, '14');
  assert.equal(rows[1].medicineId, '11');
  assert.equal(rows[1].quantity, '30');
  assert.equal(rows[2].medicineId, '');
  assert.equal(rows[2].quantity, '1');
});

test('filterExistingPatientsForFollowUp supports Google-style multi-token search by name, PN, or phone', () => {
  const patients = [
    { id: 1, mrn: 'PN-260001', firstName: 'Jun', lastName: 'Juare', contactNumber: '09171112222', address: 'Roxas City' },
    { id: 2, mrn: 'PN-260002', firstName: 'Maria', lastName: 'Santos', contactNumber: '09183334444', address: 'Panay, Capiz' },
    { id: 3, mrn: 'PN-260003', firstName: 'Aldrin', lastName: 'Reyes', contactNumber: '09195556666', address: 'Dao, Capiz' },
  ];

  assert.equal(filterExistingPatientsForFollowUp(patients, '', 2).length, 2);
  assert.deepEqual(
    filterExistingPatientsForFollowUp(patients, 'pn-260002').map((p) => p.id),
    [2],
  );
  assert.deepEqual(
    filterExistingPatientsForFollowUp(patients, 'jun juare').map((p) => p.id),
    [1],
  );
  assert.deepEqual(
    filterExistingPatientsForFollowUp(patients, '0919555').map((p) => p.id),
    [3],
  );
  assert.deepEqual(filterExistingPatientsForFollowUp(patients, 'nonexistent'), []);
});

test('maskContactNumber hides leading digits for public kiosk patient lookup', () => {
  assert.equal(maskContactNumber('09673376083'), '••••6083');
  assert.equal(maskContactNumber('1234'), '••••');
  assert.equal(maskContactNumber(''), 'No mobile on file');
});

test('buildVisitBaselineHistory preserves screening history text cleanly', () => {
  assert.deepEqual(
    buildVisitBaselineHistory({
      isSmoker: true,
      isDrinker: false,
      hasSurgicalHistory: true,
      surgicalHistoryNotes: 'Appendectomy 2018',
      hasObHistory: false,
      hasSexualHistory: false,
    }),
    {
      pastMedicalHistory: 'Surgical history: Appendectomy 2018',
      personalSocialHistory: 'Smoker · Surgical: Appendectomy 2018',
    },
  );
  assert.deepEqual(
    buildVisitBaselineHistory({
      isSmoker: false,
      isDrinker: false,
      hasSurgicalHistory: false,
      hasObHistory: false,
      hasSexualHistory: false,
    }),
    {
      pastMedicalHistory: 'None reported',
      personalSocialHistory: 'Non-smoker, non-drinker',
    },
  );
});

test('filterMedicinesForPrescription ranks matching medicines by keyword across brand, generic, and unit', () => {
  const catalog = [
    {
      id: 1,
      name: 'Cefixime (Bacticef) 200 mg/tablet',
      genericName: 'Cefixime',
      form: 'Tablet',
      unit: 'tablet',
      defaultFrequency: '1 tablet every 12 hours for 7 days',
    },
    {
      id: 2,
      name: 'Kamillosan Plus Throat Spray',
      genericName: 'Chamomile + Essential Oils',
      form: 'Spray',
      unit: 'bottle',
      defaultFrequency: '2 puffs 3-4x/day as needed',
    },
    {
      id: 3,
      name: 'Alcohol Prep Pad 70%',
      genericName: 'Isopropyl Alcohol',
      form: 'Patch / Pad',
      unit: 'pad',
      defaultFrequency: 'Apply topically before injection',
    },
  ];

  assert.equal(filterMedicinesForPrescription(catalog, '', 2).length, 2);
  assert.deepEqual(
    filterMedicinesForPrescription(catalog, 'kamillosan').map((m) => m.id),
    [2],
  );
  assert.deepEqual(
    filterMedicinesForPrescription(catalog, 'bottle').map((m) => m.id),
    [2],
  );
  assert.deepEqual(
    filterMedicinesForPrescription(catalog, 'pad').map((m) => m.id),
    [3],
  );
  assert.deepEqual(
    filterMedicinesForPrescription(catalog, 'cefixime 200').map((m) => m.id),
    [1],
  );
});

test('applyMedicineSelectionToRxRow defaults qty to 1 and populates frequency and qty unit', () => {
  const pickedBottle = applyMedicineSelectionToRxRow(
    { medicineName: 'kami', frequency: '', quantity: '' },
    {
      id: 2,
      name: 'Kamillosan Plus Throat Spray',
      unit: 'bottle',
      defaultFrequency: '2 puffs 3-4x/day as needed for throat discomfort',
    },
  );
  assert.equal(pickedBottle.medicineId, 2);
  assert.equal(pickedBottle.medicineName, 'Kamillosan Plus Throat Spray');
  assert.equal(pickedBottle.frequency, '2 puffs 3-4x/day as needed for throat discomfort');
  assert.equal(pickedBottle.quantity, '1');
  assert.equal(pickedBottle.quantityUnit, 'bottle');

  const switchedToPadNoDefault = applyMedicineSelectionToRxRow(pickedBottle, {
    id: 3,
    name: 'Alcohol Prep Pad 70%',
    unit: 'pad',
    defaultFrequency: null,
  });
  assert.equal(switchedToPadNoDefault.medicineId, 3);
  assert.equal(switchedToPadNoDefault.frequency, '');
  assert.equal(switchedToPadNoDefault.quantity, '1');
  assert.equal(switchedToPadNoDefault.quantityUnit, 'pad');
});

test('formatPrescriptionQtyDisplay formats numeric qty + unit cleanly without duplicating legacy units', () => {
  assert.equal(formatPrescriptionQtyDisplay('1', 'bottle'), '#1 bottle');
  assert.equal(formatPrescriptionQtyDisplay('14', 'tablet'), '#14 tablet');
  assert.equal(formatPrescriptionQtyDisplay('1 bottle', 'bottle'), '#1 bottle');
  assert.equal(formatPrescriptionQtyDisplay('10', ''), '#10');
  assert.equal(formatPrescriptionQtyDisplay('', 'pad'), '');
});
