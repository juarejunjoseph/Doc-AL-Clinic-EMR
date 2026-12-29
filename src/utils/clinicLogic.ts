export interface BatchStockItem {
  id: number;
  batchNumber: string;
  quantityRemaining: number;
  expiryDate: string; // YYYY-MM-DD
}

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
export type ExpiryStatus = 'EXPIRED' | 'NEAR_EXPIRY' | 'VALID';

export interface BatchDeductionResult {
  deductions: Array<{
    batchId: number;
    batchNumber: string;
    deductedQty: number;
    remainingAfter: number;
  }>;
  totalDeducted: number;
  shortfall: number;
}

/**
 * Computes age in full years (plus months/days summary) from a YYYY-MM-DD birthday.
 */
export function calculateAgeFromBirthday(
  birthday: string,
  referenceDate: Date = new Date(),
): { years: number; months: number; days: number; label: string } {
  if (!birthday || !/^\d{4}-\d{2}-\d{2}$/.test(birthday)) {
    return { years: 0, months: 0, days: 0, label: '—' };
  }

  const [yStr, mStr, dStr] = birthday.split('-');
  const birthYear = Number(yStr);
  const birthMonth = Number(mStr) - 1;
  const birthDay = Number(dStr);

  const dob = new Date(birthYear, birthMonth, birthDay);
  if (Number.isNaN(dob.getTime()) || dob > referenceDate) {
    return { years: 0, months: 0, days: 0, label: '—' };
  }

  let years = referenceDate.getFullYear() - dob.getFullYear();
  let months = referenceDate.getMonth() - dob.getMonth();
  let days = referenceDate.getDate() - dob.getDate();

  if (days < 0) {
    const prevMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 0);
    days += prevMonth.getDate();
    months -= 1;
  }

  if (months < 0) {
    months += 12;
    years -= 1;
  }

  return {
    years,
    months,
    days,
    label: `${years} Y/O`,
  };
}

/**
 * Computes BMI from height in cm and weight in kg.
 */
export function calculateBmi(heightCm: string | number | null | undefined, weightKg: string | number | null | undefined): string {
  const h = Number(heightCm);
  const w = Number(weightKg);
  if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 0 || w <= 0) {
    return '—';
  }
  const meters = h / 100;
  const bmi = w / (meters * meters);
  return bmi.toFixed(1);
}

/**
 * Determines stock status from total remaining quantity and reorder threshold.
 */
export function getStockStatus(totalRemaining: number, reorderLevel: number): StockStatus {
  if (totalRemaining <= 0) return 'OUT_OF_STOCK';
  if (totalRemaining <= reorderLevel) return 'LOW_STOCK';
  return 'IN_STOCK';
}

/**
 * Classifies batch expiry status relative to a reference date.
 * Near expiry is within `nearExpiryDays` (default 90 days).
 */
export function getExpiryStatus(
  expiryDate: string,
  referenceDate: Date = new Date(),
  nearExpiryDays: number = 90,
): ExpiryStatus {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    return 'VALID';
  }
  const [y, m, d] = expiryDate.split('-').map(Number);
  const exp = new Date(y, m - 1, d, 23, 59, 59, 999);
  const refStart = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0,
  );
  if (exp < refStart) {
    return 'EXPIRED';
  }
  const threshold = new Date(refStart.getTime() + nearExpiryDays * 24 * 60 * 60 * 1000);
  if (exp <= threshold) {
    return 'NEAR_EXPIRY';
  }
  return 'VALID';
}

/**
 * Computes FEFO (First Expired, First Out) deductions across batches.
 * Skips already-expired batches unless allowExpired is true.
 */
export function planFefoDeduction(
  batches: BatchStockItem[],
  requestedQty: number,
  referenceDate: Date = new Date(),
  allowExpired: boolean = false,
): BatchDeductionResult {
  if (requestedQty <= 0) {
    return { deductions: [], totalDeducted: 0, shortfall: 0 };
  }

  const eligible = batches
    .filter((b) => b.quantityRemaining > 0)
    .filter((b) => allowExpired || getExpiryStatus(b.expiryDate, referenceDate) !== 'EXPIRED')
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  let remainingNeeded = requestedQty;
  const deductions: BatchDeductionResult['deductions'] = [];

  for (const batch of eligible) {
    if (remainingNeeded <= 0) break;
    const take = Math.min(batch.quantityRemaining, remainingNeeded);
    deductions.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      deductedQty: take,
      remainingAfter: batch.quantityRemaining - take,
    });
    remainingNeeded -= take;
  }

  const totalDeducted = requestedQty - remainingNeeded;
  return {
    deductions,
    totalDeducted,
    shortfall: remainingNeeded,
  };
}

/**
 * Generates a standardized clinic MRN or Visit code.
 */
export function formatClinicCode(prefix: 'DOCAL' | 'OPD', sequence: number, year: number = new Date().getFullYear()): string {
  const padded = String(Math.max(1, sequence)).padStart(4, '0');
  return `${prefix}-${year}-${padded}`;
}

/**
 * Generates standardized short patient number: PN-YYNNNN (e.g., PN-260001).
 */
export function formatPatientNumber(sequence: number, year: number = new Date().getFullYear()): string {
  const shortYear = String(year).slice(-2).padStart(2, '0');
  const padded = String(Math.max(1, sequence)).padStart(4, '0');
  return `PN-${shortYear}${padded}`;
}

export function formatPurposeLabel(purpose: string): string {
  switch (purpose) {
    case 'CONSULTATION':
      return 'Consultation';
    case 'PEME':
      return 'PEME';
    case 'APE':
      return 'APE';
    case 'MED_CERT':
      return 'Medical Certificate';
    default:
      return purpose;
  }
}

/**
 * Checks whether a signed-in Google email is authorized for Doctor EMR access.
 * When AUTHORIZED_DOCTOR_EMAILS is unset/empty, any verified clinic Google account is permitted.
 */
export function isAuthorizedDoctorEmail(
  email: string | null | undefined,
  allowlistRaw: string | undefined,
): boolean {
  const configured = (allowlistRaw ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (configured.length === 0) {
    return Boolean(email && email.trim().length > 0);
  }

  const normalized = (email ?? '').trim().toLowerCase();
  return Boolean(normalized) && configured.includes(normalized);
}

/**
 * Determines whether the URL query parameters indicate a scanned QR or direct iPad registration form view.
 */
export function getKioskModeFromSearch(search: string): {
  isKioskUrl: boolean;
  openRegistrationForm: boolean;
  clinicUid: string | null;
} {
  const params = new URLSearchParams(search);
  const mode = (params.get('mode') ?? '').toLowerCase();
  const clinicUid = params.get('clinic')?.trim() || null;

  if (mode === 'register' || mode === 'kiosk') {
    return {
      isKioskUrl: true,
      openRegistrationForm: true,
      clinicUid,
    };
  }

  return {
    isKioskUrl: false,
    openRegistrationForm: false,
    clinicUid,
  };
}

/**
 * Formats a chronological patient visit index (0-based from oldest) into Initial Visit / Follow-up Check-up labels.
 */
export function formatVisitOrdinal(indexFromOldest: number): string {
  const n = Math.max(1, Math.floor(indexFromOldest) + 1);
  return n === 1 ? `Visit #1 — Initial Visit` : `Visit #${n} — Follow-up Check-up`;
}

/**
 * Clean non-redundant visit label for the organized Visit Folder table.
 */
export function formatVisitFolderType(indexFromOldest: number): string {
  return Math.max(0, Math.floor(indexFromOldest)) === 0
    ? 'Initial Visit'
    : 'Follow-up Check-up';
}

/**
 * Computes the next monotonic sequence number for PN-YYNNNN patient numbers.
 */
export function getNextPatientSequence(
  existingMrns: string[],
  year: number = new Date().getFullYear(),
): number {
  const shortYear = String(year).slice(-2).padStart(2, '0');
  let maxSeq = 0;
  for (const mrn of existingMrns) {
    const match = mrn.match(new RegExp(`^PN-${shortYear}(\\d+)$`, 'i'));
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return Math.max(maxSeq, existingMrns.length) + 1;
}

/**
 * Computes the next monotonic sequence number for OPD-YYYY-NNNN visit codes.
 */
export function getNextVisitSequence(
  existingVisitCodes: string[],
  year: number = new Date().getFullYear(),
): number {
  let maxSeq = 0;
  for (const code of existingVisitCodes) {
    const match = code.match(new RegExp(`^OPD-${year}-(\\d+)$`, 'i'));
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return Math.max(maxSeq, existingVisitCodes.length) + 1;
}

/**
 * Pairs each unique patient with their latest visit (newest first) so Follow-up Check-ups never duplicate rows in Patient List.
 */
export function groupPatientsWithLatestVisit<
  P extends { id: number },
  V extends { id: number; patientId: number; visitDate: string | Date },
>(
  patients: P[],
  visits: V[],
): Array<{ patient: P; latestVisit: V; visitCount: number }> {
  const visitsByPatient = new Map<number, V[]>();
  for (const v of visits) {
    const list = visitsByPatient.get(v.patientId);
    if (list) {
      list.push(v);
    } else {
      visitsByPatient.set(v.patientId, [v]);
    }
  }

  const rows: Array<{ patient: P; latestVisit: V; visitCount: number }> = [];
  for (const patient of patients) {
    const pVisits = visitsByPatient.get(patient.id);
    if (!pVisits || pVisits.length === 0) continue;
    const sorted = [...pVisits].sort(
      (a, b) => new Date(b.visitDate).getTime() - new Date(a.visitDate).getTime() || b.id - a.id,
    );
    rows.push({
      patient,
      latestVisit: sorted[0],
      visitCount: sorted.length,
    });
  }

  return rows.sort(
    (a, b) =>
      new Date(b.latestVisit.visitDate).getTime() - new Date(a.latestVisit.visitDate).getTime() ||
      b.latestVisit.id - a.latestVisit.id,
  );
}

/**
 * Computes SAP-style inventory counting variance (Counted Qty - System Qty).
 */
export function computeInventoryCountVariance(systemQty: number, countedQty: number): number {
  const sys = Number.isFinite(systemQty) ? systemQty : 0;
  const cnt = Number.isFinite(countedQty) ? countedQty : 0;
  return cnt - sys;
}

/**
 * Computes total quantity across batch stock-in receipt line items.
 */
export function computeBatchReceiptTotalQty(items: Array<{ quantity: number }>): number {
  return items.reduce((sum, item) => {
    const qty = Number(item.quantity);
    return sum + (Number.isFinite(qty) && qty > 0 ? qty : 0);
  }, 0);
}


