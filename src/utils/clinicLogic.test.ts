import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAgeFromBirthday,
  calculateBmi,
  computeBatchReceiptTotalQty,
  computeInventoryCountVariance,
  formatClinicCode,
  formatPatientNumber,
  formatVisitFolderType,
  formatVisitOrdinal,
  getExpiryStatus,
  getKioskModeFromSearch,
  getNextPatientSequence,
  getNextVisitSequence,
  getStockStatus,
  groupPatientsWithLatestVisit,
  isAuthorizedDoctorEmail,
  planFefoDeduction,
} from './clinicLogic';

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

