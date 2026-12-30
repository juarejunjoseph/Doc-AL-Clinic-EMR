import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import type { ClinicPublicProfile } from '../types/clinic.ts';
import { buildAppointmentReminderEmail } from '../utils/clinicLogic.ts';

export interface SmtpStatusInfo {
  configured: boolean;
  fromAddress: string | null;
  host: string | null;
}

export interface SmtpOverrideConfig {
  smtpHost?: string | null;
  smtpPort?: number | null;
  smtpSecure?: boolean | null;
  smtpUser?: string | null;
  smtpPass?: string | null;
  smtpFrom?: string | null;
}

function resolveSmtpValues(override?: SmtpOverrideConfig | null) {
  const host = override?.smtpHost?.trim() || process.env.SMTP_HOST?.trim() || '';
  const port = Number(override?.smtpPort ?? process.env.SMTP_PORT) || 587;
  const secure =
    override?.smtpSecure !== undefined && override?.smtpSecure !== null
      ? Boolean(override.smtpSecure) || port === 465
      : process.env.SMTP_SECURE === 'true' || port === 465;
  const user = override?.smtpUser?.trim() || process.env.SMTP_USER?.trim() || '';
  const pass = override?.smtpPass?.trim() || process.env.SMTP_PASS?.trim() || '';
  const fromAddress =
    override?.smtpFrom?.trim() || process.env.SMTP_FROM?.trim() || user || null;

  return { host, port, secure, user, pass, fromAddress };
}

export function getSmtpStatus(override?: SmtpOverrideConfig | null): SmtpStatusInfo {
  const resolved = resolveSmtpValues(override);
  return {
    configured: Boolean(resolved.host && resolved.user && resolved.pass),
    fromAddress: resolved.fromAddress,
    host: resolved.host || null,
  };
}

export async function sendAppointmentReminderViaSmtp(input: {
  recipientEmail: string;
  patientName: string;
  appointmentDate: string;
  clinicLocation?: string | null;
  chiefComplaints?: string | null;
  doctorNote?: string | null;
  smtpConfig?: SmtpOverrideConfig | null;
  clinicProfile?: Partial<ClinicPublicProfile> | null;
}): Promise<{
  sent: boolean;
  configured: boolean;
  subject: string;
  errorMessage?: string;
}> {
  const resolved = resolveSmtpValues(input.smtpConfig);
  const configured = Boolean(resolved.host && resolved.user && resolved.pass);
  const appUrl = process.env.APP_URL?.trim().replace(/\/$/, '') || '';
  const logoPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'image_0c7018f8.png');

  let hasLocalLogo = false;
  try {
    await fs.access(logoPath);
    hasLocalLogo = true;
  } catch {
    hasLocalLogo = false;
  }

  const built = buildAppointmentReminderEmail({
    patientName: input.patientName,
    appointmentDate: input.appointmentDate,
    clinicLocation: input.clinicLocation,
    chiefComplaints: input.chiefComplaints,
    doctorNote: input.doctorNote,
    clinicProfile: input.clinicProfile,
    logoUrl: hasLocalLogo
      ? 'cid:docal-logo'
      : appUrl
        ? `${appUrl}/assets/aistudio/image_0c7018f8.png`
        : 'cid:docal-logo',
  });

  if (!configured) {
    return {
      sent: false,
      configured: false,
      subject: built.subject,
      errorMessage:
        'SMTP is not configured yet. Configure SMTP in Settings or .env to enable automatic email delivery.',
    };
  }

  const transporter = nodemailer.createTransport({
    host: resolved.host,
    port: resolved.port,
    secure: resolved.secure,
    auth: {
      user: resolved.user,
      pass: resolved.pass,
    },
  });

  try {
    await transporter.sendMail({
      from: resolved.fromAddress || resolved.user,
      to: input.recipientEmail.trim(),
      subject: built.subject,
      text: built.text,
      html: built.html,
      attachments: hasLocalLogo
        ? [
            {
              filename: 'doc-al-logo.png',
              path: logoPath,
              cid: 'docal-logo',
            },
          ]
        : [],
    });

    return {
      sent: true,
      configured: true,
      subject: built.subject,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP delivery failed.';
    return {
      sent: false,
      configured: true,
      subject: built.subject,
      errorMessage: msg,
    };
  }
}

export async function sendTestSmtpEmail(input: {
  toEmail: string;
  smtpConfig?: SmtpOverrideConfig | null;
  clinicName?: string;
  doctorName?: string;
}): Promise<{ sent: boolean; errorMessage?: string }> {
  const resolved = resolveSmtpValues(input.smtpConfig);
  if (!resolved.host || !resolved.user || !resolved.pass) {
    return {
      sent: false,
      errorMessage: 'SMTP Host, Username, and Password are required before sending a test email.',
    };
  }

  const transporter = nodemailer.createTransport({
    host: resolved.host,
    port: resolved.port,
    secure: resolved.secure,
    auth: {
      user: resolved.user,
      pass: resolved.pass,
    },
  });

  const clinicTitle = input.clinicName?.trim() || 'Doc AL Clinics';
  const doctorTitle = input.doctorName?.trim() || 'Dr. Aldin L. Inocencio';
  try {
    await transporter.sendMail({
      from: resolved.fromAddress || resolved.user,
      to: input.toEmail.trim(),
      subject: `${clinicTitle} — SMTP Email Test`,
      text: `This is a test email confirming that appointment reminder delivery is properly configured for ${clinicTitle} (${doctorTitle}).`,
    });
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      errorMessage: err instanceof Error ? err.message : 'Failed to send test email.',
    };
  }
}
