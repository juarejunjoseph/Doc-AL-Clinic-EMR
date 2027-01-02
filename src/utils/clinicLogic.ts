import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type {
  ClinicBranchSetting,
  ClinicPublicProfile,
  MedicineRecord,
  PrescriptionLineItem,
} from '../types/clinic.ts';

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

/**
 * Escapes untrusted user text for safe inclusion in HTML email templates.
 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Computes a YYYY-MM-DD reminder send date `daysBefore` (default 1 day) prior to an appointment date.
 */
export function computeDefaultReminderSendDate(
  appointmentDate: string,
  daysBefore: number = 1,
): string {
  if (!appointmentDate || !/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)) {
    return '';
  }
  const [y, m, d] = appointmentDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return '';
  dt.setUTCDate(dt.getUTCDate() - Math.max(0, Math.floor(daysBefore)));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Formats a YYYY-MM-DD appointment date into a human-friendly clinic date string.
 */
export function formatAppointmentDateHuman(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return dateStr || '—';
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return dateStr;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export interface AppointmentReminderEmailInput {
  patientName: string;
  appointmentDate: string;
  clinicLocation?: string | null;
  chiefComplaints?: string | null;
  doctorNote?: string | null;
  logoUrl?: string;
  clinicProfile?: Partial<ClinicPublicProfile> | null;
}

export interface BuiltAppointmentReminderEmail {
  subject: string;
  humanAppointmentDate: string;
  clinicName: string;
  clinicAddress: string;
  clinicSchedule: string;
  reasonText: string;
  doctorGuidance: string;
  text: string;
  html: string;
}

/**
 * Resolves a clinic branch name/address/schedule from dynamic clinic profile settings or defaults.
 */
export function findClinicBranchDetails(
  clinicLocation?: string | null,
  clinicsList?: readonly ClinicBranchSetting[],
): ClinicBranchSetting {
  const source: readonly ClinicBranchSetting[] =
    clinicsList && clinicsList.length > 0 ? clinicsList : DOCTOR_PROFILE.clinics;
  const query = clinicLocation?.trim().toLowerCase() ?? '';
  if (query) {
    const exact = source.find((c) => c.name.trim().toLowerCase() === query);
    if (exact) return exact;
    const partial = source.find(
      (c) =>
        query.includes(c.id.toLowerCase()) ||
        c.name.toLowerCase().includes(query) ||
        query.includes(c.name.toLowerCase()),
    );
    if (partial) return partial;
  }
  return source[0];
}

/**
 * Builds the doctor-authored appointment reminder email (subject, plain-text, and escaped HTML)
 * featuring the Doc AL logo, personalized greeting, chief complaint/preparation guidance, and
 * landing-page-style clinic locations & services footer.
 */
export function buildAppointmentReminderEmail(
  input: AppointmentReminderEmailInput,
): BuiltAppointmentReminderEmail {
  const patientName = input.patientName.trim() || 'Patient';
  const humanAppointmentDate = formatAppointmentDateHuman(input.appointmentDate);
  const doctorName = input.clinicProfile?.doctorName?.trim() || DOCTOR_PROFILE.name;
  const doctorSpecialty = input.clinicProfile?.doctorSpecialty?.trim() || DOCTOR_PROFILE.specialty;
  const clinicCity = input.clinicProfile?.clinicCity?.trim() || DOCTOR_PROFILE.city;
  const clinicsSource: readonly ClinicBranchSetting[] =
    input.clinicProfile?.clinics && input.clinicProfile.clinics.length > 0
      ? input.clinicProfile.clinics
      : DOCTOR_PROFILE.clinics;

  const matchedClinic = findClinicBranchDetails(input.clinicLocation, clinicsSource);

  const clinicName = input.clinicLocation?.trim() || matchedClinic.name;
  const clinicAddress = matchedClinic.address;
  const clinicSchedule = matchedClinic.schedule;
  const reasonText =
    input.chiefComplaints?.trim() || 'Follow-up Internal Medicine Consultation';
  const customNote = input.doctorNote?.trim() || '';
  const standardPrep =
    'Please bring your previous prescriptions, recent laboratory or imaging results, and any home blood pressure or blood sugar logs so we can review your progress thoroughly.';
  const doctorGuidance = customNote ? `${customNote} ${standardPrep}` : standardPrep;

  const subject = `Appointment Reminder: Check-up with ${doctorName} on ${humanAppointmentDate}`;
  const logoUrl = input.logoUrl?.trim() || 'cid:docal-logo';

  const clinicsText = clinicsSource
    .map((c) => `- ${c.name}\n  ${c.address}\n  Schedule: ${c.schedule}`)
    .join('\n');
  const servicesText = DOCTOR_PROFILE.services.map((s) => s.label).join(' · ');

  const text = [
    'DOC AL CLINICS — Your health is a priority.',
    '',
    `Greetings, ${patientName}!`,
    '',
    `This is a warm reminder from the clinic of ${doctorName} (${doctorSpecialty}) regarding your upcoming follow-up appointment.`,
    '',
    `Scheduled Appointment Date: ${humanAppointmentDate}`,
    `Clinic Location: ${clinicName} (${clinicAddress})`,
    `Clinic Hours: ${clinicSchedule}`,
    `Reason for Visit / Chief Complaint: ${reasonText}`,
    '',
    `Doctor's Reminder:`,
    doctorGuidance,
    '',
    'We look forward to seeing you and continuing your care. If you need to reschedule, kindly inform the clinic ahead of time.',
    '',
    `Warm regards,`,
    `${doctorName}`,
    `${doctorSpecialty}`,
    '',
    '----------------------------------------',
    `${doctorName} — ${doctorSpecialty}`,
    '',
    'Clinic Locations & Schedules:',
    clinicsText,
    '',
    `Available Services: ${servicesText}`,
  ].join('\n');

  const safeName = escapeHtml(patientName);
  const safeDate = escapeHtml(humanAppointmentDate);
  const safeClinicName = escapeHtml(clinicName);
  const safeClinicAddress = escapeHtml(clinicAddress);
  const safeClinicSchedule = escapeHtml(clinicSchedule);
  const safeReason = escapeHtml(reasonText);
  const safeGuidance = escapeHtml(doctorGuidance);
  const safeLogoUrl = escapeHtml(logoUrl);

  const clinicsHtml = clinicsSource
    .map(
      (c) => `
      <div style="margin-bottom: 10px; padding: 10px 12px; background-color: #ffffff; border: 1px solid #cbd5e1;">
        <div style="font-size: 13px; font-weight: 700; color: #0B3B8C;">${escapeHtml(c.name)}</div>
        <div style="font-size: 12px; color: #334155; margin-top: 2px;">${escapeHtml(c.address)}</div>
        <div style="font-size: 12px; color: #0077C8; font-weight: 600; margin-top: 3px;">${escapeHtml(c.schedule)}</div>
      </div>`,
    )
    .join('');

  const servicesHtml = DOCTOR_PROFILE.services
    .map(
      (s) =>
        `<span style="display:inline-block; margin: 2px 6px 2px 0; padding: 3px 8px; background:#eff6ff; border:1px solid #bfdbfe; color:#0B3B8C; font-size:11px; font-weight:700;">${escapeHtml(s.label)}</span>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0; padding:20px; background-color:#f1f5f9; font-family: Arial, Helvetica, sans-serif; color:#0f172a;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:620px; margin:0 auto; background-color:#ffffff; border:1px solid #cbd5e1;">
    <tr>
      <td style="padding:20px 24px; text-align:center; border-bottom:3px solid #0B3B8C; background-color:#ffffff;">
        <img src="${safeLogoUrl}" alt="Doc AL — Your health is a priority." style="max-height:96px; width:auto; display:inline-block;" />
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 12px 0; font-size:16px; font-weight:700; color:#0B3B8C;">Greetings, ${safeName}!</p>
        <p style="margin:0 0 16px 0; font-size:14px; line-height:1.6; color:#334155;">
          This is a friendly medical reminder from the clinic of <strong>${escapeHtml(doctorName)}</strong> (${escapeHtml(doctorSpecialty)}) regarding your upcoming follow-up consultation. Please visit our clinic on your scheduled date below:
        </p>

        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #bfdbfe; background-color:#f8fafc; margin-bottom:18px;">
          <tr>
            <td style="padding:14px 16px; border-bottom:1px solid #e2e8f0;">
              <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; font-weight:700; color:#0077C8;">Scheduled Appointment Date</div>
              <div style="font-size:16px; font-weight:700; color:#0B3B8C; margin-top:3px;">${safeDate}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 16px; border-bottom:1px solid #e2e8f0;">
              <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; font-weight:700; color:#64748b;">Clinic Location &amp; Hours</div>
              <div style="font-size:13px; font-weight:700; color:#0f172a; margin-top:3px;">${safeClinicName}</div>
              <div style="font-size:12px; color:#475569; margin-top:2px;">${safeClinicAddress}</div>
              <div style="font-size:12px; color:#0077C8; font-weight:600; margin-top:2px;">${safeClinicSchedule}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 16px;">
              <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; font-weight:700; color:#64748b;">Reason for Follow-up / Chief Complaint</div>
              <div style="font-size:13px; font-weight:600; color:#0f172a; margin-top:3px;">${safeReason}</div>
            </td>
          </tr>
        </table>

        <div style="padding:12px 14px; background-color:#eff6ff; border-left:4px solid #0B3B8C; margin-bottom:18px;">
          <div style="font-size:12px; font-weight:700; color:#0B3B8C; margin-bottom:4px;">Doctor&rsquo;s Preparation Note</div>
          <div style="font-size:13px; line-height:1.55; color:#1e293b;">${safeGuidance}</div>
        </div>

        <p style="margin:0 0 16px 0; font-size:13px; line-height:1.6; color:#475569;">
          Your health and steady recovery remain our priority. If you experience worsening symptoms before your visit or need to adjust your schedule, please reach out or visit the clinic early.
        </p>

        <p style="margin:0; font-size:14px; font-weight:700; color:#0B3B8C;">${escapeHtml(doctorName)}</p>
        <p style="margin:2px 0 0 0; font-size:12px; font-weight:600; color:#0077C8;">${escapeHtml(doctorSpecialty)} &middot; ${escapeHtml(clinicCity)}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:18px 24px; background-color:#f8fafc; border-top:2px solid #cbd5e1;">
        <div style="font-size:14px; font-weight:700; color:#0B3B8C;">${escapeHtml(doctorName)}</div>
        <div style="font-size:12px; font-weight:600; color:#0077C8; margin-bottom:12px;">${escapeHtml(doctorSpecialty)}</div>

        <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; font-weight:700; color:#475569; margin-bottom:6px;">Clinic Locations &amp; Schedules</div>
        ${clinicsHtml}

        <div style="font-size:11px; text-transform:uppercase; letter-spacing:0.05em; font-weight:700; color:#475569; margin:12px 0 6px 0;">Available Services</div>
        <div>${servicesHtml}</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject,
    humanAppointmentDate,
    clinicName,
    clinicAddress,
    clinicSchedule,
    reasonText,
    doctorGuidance,
    text,
    html,
  };
}

export const DEFAULT_CLINIC_HOSTNAME = 'draldin-clinic';

/**
 * Builds the clinic LAN URL from a host label (appending `.local` if missing) and port.
 */
export function buildClinicLocalUrl(
  port: number | string = 3000,
  hostnameInput: string = DEFAULT_CLINIC_HOSTNAME,
): string {
  const cleanHost = (hostnameInput || DEFAULT_CLINIC_HOSTNAME)
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
  const localHost = /\.local$/i.test(cleanHost) ? cleanHost : `${cleanHost || DEFAULT_CLINIC_HOSTNAME}.local`;
  const numericPort = Number(port) || 3000;
  return numericPort === 80 ? `http://${localHost}` : `http://${localHost}:${numericPort}`;
}

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]' || lower === '::1' || lower === '0.0.0.0';
}

/**
 * Resolves the shareable base URL for Front Desk QR codes so opening the app via
 * localhost on the clinic server PC still produces a LAN-reachable `.local` QR URL for iPads/phones.
 */
export function resolveClinicShareBaseUrl(
  browserOrigin: string,
  configuredAppUrl?: string | null,
): string {
  const cleanBrowser = (browserOrigin || '').trim().replace(/\/+$/, '');
  const cleanConfigured = (configuredAppUrl || '').trim().replace(/\/+$/, '');

  let browserParsed: URL | null = null;
  if (cleanBrowser) {
    try {
      browserParsed = new URL(cleanBrowser);
    } catch {
      browserParsed = null;
    }
  }

  let configuredParsed: URL | null = null;
  if (cleanConfigured) {
    try {
      const candidate = new URL(cleanConfigured);
      if (candidate.protocol === 'http:' || candidate.protocol === 'https:') {
        configuredParsed = candidate;
      }
    } catch {
      configuredParsed = null;
    }
  }

  if (browserParsed) {
    if (
      isLoopbackHostname(browserParsed.hostname) &&
      configuredParsed &&
      !isLoopbackHostname(configuredParsed.hostname)
    ) {
      return configuredParsed.origin;
    }
    return browserParsed.origin;
  }

  if (configuredParsed) {
    return configuredParsed.origin;
  }

  return buildClinicLocalUrl(3000, DEFAULT_CLINIC_HOSTNAME);
}

export interface DispenseDraftRow {
  medicineId: string;
  prescribedName: string;
  quantity: string;
  instructions: string;
}

/**
 * Matches doctor-prescribed items against clinic medicine inventory so selecting a Prescription
 * auto-populates the SAP B1 Dispense table with live stock and editable quantity/instructions.
 */
export function matchPrescriptionItemsToInventory(
  rxItems: PrescriptionLineItem[],
  inventoryMedicines: Pick<MedicineRecord, 'id' | 'name' | 'genericName'>[],
): DispenseDraftRow[] {
  return rxItems.map((item) => {
    const rawName = (item.medicineName || '').trim();
    const lowerName = rawName.toLowerCase();

    let matched =
      item.medicineId && Number.isFinite(Number(item.medicineId))
        ? inventoryMedicines.find((m) => m.id === Number(item.medicineId))
        : undefined;

    if (!matched && lowerName) {
      matched =
        inventoryMedicines.find((m) => m.name.trim().toLowerCase() === lowerName) ??
        inventoryMedicines.find((m) => {
          const medLower = m.name.trim().toLowerCase();
          const genLower = (m.genericName ?? '').trim().toLowerCase();
          return (
            medLower.includes(lowerName) ||
            lowerName.includes(medLower) ||
            (genLower.length > 2 && lowerName.includes(genLower))
          );
        });
    }

    const qtyMatch = String(item.quantity ?? '').match(/\d+/);
    const parsedQty = qtyMatch ? Math.max(1, Number(qtyMatch[0])) : 1;

    return {
      medicineId: matched ? String(matched.id) : '',
      prescribedName: rawName,
      quantity: String(parsedQty),
      instructions: (item.frequency || '').trim(),
    };
  });
}

export interface SearchableFollowUpPatient {
  id: number;
  mrn: string;
  firstName: string;
  lastName: string;
  contactNumber?: string | null;
  address?: string | null;
}

/**
 * Filters and ranks existing patients for the Google-style Follow-Up Check-Up search bar.
 * Matches multi-word queries across MRN (PN-...), full name, contact number, and address.
 */
export function filterExistingPatientsForFollowUp<T extends SearchableFollowUpPatient>(
  patients: readonly T[],
  query: string,
  limit: number = 12,
): T[] {
  const maxItems = Math.max(1, limit);
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return patients.slice(0, maxItems);
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);

  const scored: Array<{ patient: T; score: number }> = [];
  for (const patient of patients) {
    const first = patient.firstName.trim().toLowerCase();
    const last = patient.lastName.trim().toLowerCase();
    const fullNameForward = `${first} ${last}`;
    const fullNameReverse = `${last}, ${first}`;
    const mrn = patient.mrn.trim().toLowerCase();
    const phone = (patient.contactNumber ?? '').trim().toLowerCase();
    const addr = (patient.address ?? '').trim().toLowerCase();
    const haystack = `${mrn} ${fullNameForward} ${fullNameReverse} ${phone} ${addr}`;

    const matchesAll = tokens.every((tok) => haystack.includes(tok));
    if (!matchesAll) continue;

    let score = 0;
    if (mrn === trimmed) score += 120;
    else if (mrn.startsWith(trimmed)) score += 90;
    if (last.startsWith(trimmed) || first.startsWith(trimmed)) score += 80;
    if (fullNameForward.startsWith(trimmed) || fullNameReverse.startsWith(trimmed)) score += 70;
    if (phone.includes(trimmed)) score += 50;

    scored.push({ patient, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.patient.lastName.localeCompare(b.patient.lastName) ||
      a.patient.firstName.localeCompare(b.patient.firstName),
  );

  return scored.slice(0, maxItems).map((item) => item.patient);
}

/**
 * Masks all but the last 4 digits of a contact number for public kiosk check-in search results.
 */
export function maskContactNumber(contactNumber: string | null | undefined): string {
  const clean = (contactNumber ?? '').trim();
  if (!clean) return 'No mobile on file';
  if (clean.length <= 4) return '••••';
  return `••••${clean.slice(-4)}`;
}

export interface VisitBaselineHistoryInput {
  isSmoker: boolean;
  isDrinker: boolean;
  hasSurgicalHistory: boolean;
  surgicalHistoryNotes?: string | null;
  hasObHistory: boolean;
  obHistoryNotes?: string | null;
  hasSexualHistory: boolean;
  sexualHistoryNotes?: string | null;
}

/**
 * Formats baseline Past Medical History and Personal/Social History strings for a visit folder
 * using either new-patient screening inputs or a returning patient's preserved profile.
 */
export function buildVisitBaselineHistory(source: VisitBaselineHistoryInput): {
  pastMedicalHistory: string;
  personalSocialHistory: string;
} {
  const historyParts: string[] = [];
  if (source.isSmoker) historyParts.push('Smoker');
  if (source.isDrinker) historyParts.push('Alcohol drinker');
  if (source.hasSurgicalHistory) {
    historyParts.push(`Surgical: ${source.surgicalHistoryNotes?.trim() || 'Yes'}`);
  }
  if (source.hasObHistory) {
    historyParts.push(`OB: ${source.obHistoryNotes?.trim() || 'Yes'}`);
  }
  if (source.hasSexualHistory) {
    historyParts.push(`Sexual: ${source.sexualHistoryNotes?.trim() || 'Yes'}`);
  }

  return {
    pastMedicalHistory: source.hasSurgicalHistory
      ? `Surgical history: ${source.surgicalHistoryNotes?.trim() || 'Yes'}`
      : 'None reported',
    personalSocialHistory: historyParts.length > 0 ? historyParts.join(' · ') : 'Non-smoker, non-drinker',
  };
}

export interface SearchablePrescriptionMedicine {
  id: number;
  name: string;
  genericName?: string | null;
  form?: string | null;
  unit?: string | null;
  defaultFrequency?: string | null;
}

/**
 * Filters and ranks clinic catalog medicines for automatic keyword preview while typing
 * in Prescription Medicine Name & Strength.
 */
export function filterMedicinesForPrescription<T extends SearchablePrescriptionMedicine>(
  medicines: readonly T[],
  query: string,
  limit: number = 10,
): T[] {
  const maxItems = Math.max(1, limit);
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return medicines.slice(0, maxItems);
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const scored: Array<{ medicine: T; score: number }> = [];

  for (const med of medicines) {
    const name = med.name.trim().toLowerCase();
    const generic = (med.genericName ?? '').trim().toLowerCase();
    const form = (med.form ?? '').trim().toLowerCase();
    const unit = (med.unit ?? '').trim().toLowerCase();
    const freq = (med.defaultFrequency ?? '').trim().toLowerCase();
    const haystack = `${name} ${generic} ${form} ${unit} ${freq}`;

    if (!tokens.every((tok) => haystack.includes(tok))) continue;

    let score = 0;
    if (name === trimmed) score += 140;
    else if (name.startsWith(trimmed)) score += 100;
    if (generic.startsWith(trimmed)) score += 80;
    if (name.includes(trimmed)) score += 40;
    if (generic.includes(trimmed)) score += 30;

    scored.push({ medicine: med, score });
  }

  scored.sort((a, b) => b.score - a.score || a.medicine.name.localeCompare(b.medicine.name));
  return scored.slice(0, maxItems).map((entry) => entry.medicine);
}

/**
 * Applies a selected catalog medicine onto a prescription line item, auto-filling
 * its configured default frequency, quantity unit (bottle, pad, tablet, etc.), and default qty of 1.
 */
export function applyMedicineSelectionToRxRow(
  currentRow: PrescriptionLineItem,
  medicine: SearchablePrescriptionMedicine,
): PrescriptionLineItem {
  const defaultFreq = (medicine.defaultFrequency ?? '').trim();
  const unit = (medicine.unit ?? '').trim();
  const currentQty = (currentRow.quantity ?? '').trim();
  const switchedMedicine =
    Boolean(currentRow.medicineId) && currentRow.medicineId !== medicine.id;

  return {
    ...currentRow,
    medicineId: medicine.id,
    medicineName: medicine.name,
    frequency: defaultFreq
      ? defaultFreq
      : switchedMedicine
        ? ''
        : currentRow.frequency || '',
    quantity: currentQty || '1',
    quantityUnit: unit || (switchedMedicine ? '' : currentRow.quantityUnit || ''),
  };
}

/**
 * Formats prescription quantity and unit cleanly for print preview without duplicating
 * units already typed inside legacy quantity values (e.g., "1 bottle").
 */
export function formatPrescriptionQtyDisplay(
  quantity: string | null | undefined,
  quantityUnit?: string | null,
): string {
  const cleanQty = (quantity ?? '').trim();
  if (!cleanQty) return '';
  const cleanUnit = (quantityUnit ?? '').trim();
  if (!cleanUnit || /[a-z]/i.test(cleanQty)) {
    return `#${cleanQty}`;
  }
  return `#${cleanQty} ${cleanUnit}`;
}
