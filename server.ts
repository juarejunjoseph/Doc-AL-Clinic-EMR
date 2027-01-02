import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { signSessionToken } from './src/lib/localAuth.ts';
import { resolveSafeUploadPath } from './src/lib/localFiles.ts';
import { getSmtpStatus, sendTestSmtpEmail } from './src/lib/mailer.ts';
import { buildClinicLocalUrl, DEFAULT_CLINIC_HOSTNAME } from './src/utils/clinicLogic.ts';
import {
  authenticateLocalClinicUser,
  createClinicAccount,
  createFollowUpVisit,
  createInitialAdminAccount,
  createMedicineWithOptionalBatch,
  createRxTemplate,
  deleteClinicAccount,
  deleteEmailReminder,
  deleteMedicalCertificate,
  deleteMedicineRecord,
  deletePatientRecord,
  deletePrescription,
  deleteRxTemplate,
  deleteScannedDocumentRecord,
  dispenseMedicine,
  dispenseMedicineBatch,
  ensureClinicSchema,
  getAdminClinicSettings,
  getClinicWorklist,
  getEffectiveSmtpOverride,
  getInventoryData,
  getPublicClinicProfile,
  issueMedicalCertificate,
  listClinicAccounts,
  needsInitialAdminSetup,
  postBatchStockReceipt,
  processDueEmailReminders,
  receiveMedicineStock,
  recountBatchStock,
  registerPatientAndVisit,
  resolveClinicOwnerUid,
  savePrescription,
  saveScannedDocumentRecord,
  searchPublicPatientsForFollowUp,
  sendEmailReminderById,
  updateAdminClinicSettings,
  updateClinicAccount,
  updateEmailReminder,
  updateMedicalCertificate,
  updateMedicineDetails,
  updatePatientDetails,
  updatePrescription,
  updateRxTemplate,
  updateVisitClinicalNotes,
  upsertEmailReminder,
} from './src/db/clinic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/clinic/network-info', (_req, res) => {
  const rawHost = process.env.CLINIC_HOSTNAME?.trim() || DEFAULT_CLINIC_HOSTNAME;
  const cleanHost = rawHost.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/:\d+$/, '') || DEFAULT_CLINIC_HOSTNAME;
  const localDomain = /\.local$/i.test(cleanHost) ? cleanHost : `${cleanHost}.local`;
  const clinicPort = Number(process.env.CLINIC_PORT) || PORT;
  const localUrl = buildClinicLocalUrl(clinicPort, cleanHost);
  const configuredAppUrl = process.env.APP_URL?.trim();

  res.json({
    hostname: cleanHost.replace(/\.local$/i, ''),
    localDomain,
    port: clinicPort,
    localUrl,
    appUrl: configuredAppUrl && configuredAppUrl !== 'MY_APP_URL' ? configuredAppUrl.replace(/\/+$/, '') : localUrl,
  });
});

app.get('/api/clinic/profile', async (_req, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const profile = await getPublicClinicProfile(workspaceUid);
    res.json(profile);
  } catch (error) {
    console.error('Public clinic profile error:', error);
    res.status(500).json({ error: 'Unable to load clinic profile.' });
  }
});

// Local Authentication Endpoints (No Google Login)
app.get('/api/auth/status', async (_req, res) => {
  try {
    const setupRequired = await needsInitialAdminSetup();
    res.json({ needsInitialAdminSetup: setupRequired });
  } catch (error) {
    console.error('Auth status error:', error);
    res.status(500).json({ error: 'Unable to check authentication status.' });
  }
});

app.post('/api/auth/setup', async (req, res) => {
  try {
    const { email, displayName, password } = req.body;
    if (!email || !password || String(password).length < 6) {
      res.status(400).json({ error: 'Username/email and a password (min 6 characters) are required.' });
      return;
    }

    const setupRequired = await needsInitialAdminSetup();
    if (!setupRequired) {
      res.status(403).json({ error: 'Initial admin account is already configured.' });
      return;
    }

    const user = await createInitialAdminAccount({
      email: String(email),
      displayName: String(displayName || 'Clinic Administrator'),
      password: String(password),
    });

    const token = signSessionToken(user);
    res.status(201).json({ token, user });
  } catch (error: unknown) {
    console.error('Admin setup error:', error);
    const message = error instanceof Error ? error.message : 'Admin setup failed.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      res.status(400).json({ error: 'Username/email and password are required.' });
      return;
    }

    const user = await authenticateLocalClinicUser(String(email), String(password));
    if (!user) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    const token = signSessionToken(user);
    res.json({ token, user });
  } catch (error: unknown) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Unable to sign in.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

// Admin-only Account Management
app.get('/api/admin/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const accounts = await listClinicAccounts();
    res.json({ users: accounts });
  } catch (error) {
    console.error('List accounts error:', error);
    res.status(500).json({ error: 'Failed to load clinic accounts.' });
  }
});

app.post('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { email, displayName, password, role } = req.body;
    if (!email || !password || String(password).length < 6) {
      res.status(400).json({ error: 'Username/email and password (min 6 chars) are required.' });
      return;
    }
    const normalizedRole = role === 'admin' ? 'admin' : 'doctor';
    const created = await createClinicAccount({
      email: String(email),
      displayName: String(displayName || email),
      password: String(password),
      role: normalizedRole,
    });
    res.status(201).json({ user: created });
  } catch (error: unknown) {
    console.error('Create account error:', error);
    const message = error instanceof Error ? error.message : 'Failed to create clinic account.';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/admin/users/:uid', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const uid = String(req.params.uid || '').trim();
    if (!uid) {
      res.status(400).json({ error: 'User ID required.' });
      return;
    }
    const { email, displayName, role, password } = req.body ?? {};
    const updated = await updateClinicAccount(uid, req.user!.uid, {
      email: email !== undefined ? String(email) : undefined,
      displayName: displayName !== undefined ? String(displayName) : undefined,
      role: role === 'admin' ? 'admin' : role === 'doctor' ? 'doctor' : undefined,
      password: password !== undefined ? String(password) : undefined,
    });
    res.json({ user: updated });
  } catch (error: unknown) {
    console.error('Update account error:', error);
    const message = error instanceof Error ? error.message : 'Failed to update clinic account.';
    res.status(400).json({ error: message });
  }
});

app.delete('/api/admin/users/:uid', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const uid = String(req.params.uid || '').trim();
    if (!uid) {
      res.status(400).json({ error: 'User ID required.' });
      return;
    }
    await deleteClinicAccount(uid, req.user!.uid);
    res.json({ deleted: true });
  } catch (error: unknown) {
    console.error('Delete account error:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete clinic account.';
    res.status(400).json({ error: message });
  }
});

app.get('/api/admin/settings', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const settings = await getAdminClinicSettings(workspaceUid);
    res.json(settings);
  } catch (error) {
    console.error('Load admin settings error:', error);
    res.status(500).json({ error: 'Failed to load clinic settings.' });
  }
});

app.put('/api/admin/settings', requireAuth, requireAdmin, async (req, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const body = req.body ?? {};
    const settings = await updateAdminClinicSettings(workspaceUid, {
      clinicName: String(body.clinicName || ''),
      doctorName: String(body.doctorName || ''),
      doctorCredentials: String(body.doctorCredentials || ''),
      doctorSpecialty: String(body.doctorSpecialty || ''),
      doctorLicenseNumber: String(body.doctorLicenseNumber || ''),
      clinicCity: String(body.clinicCity || ''),
      clinics: Array.isArray(body.clinics) ? body.clinics : [],
      smtpHost: body.smtpHost !== undefined ? String(body.smtpHost) : undefined,
      smtpPort: body.smtpPort !== undefined ? Number(body.smtpPort) : undefined,
      smtpSecure: body.smtpSecure !== undefined ? Boolean(body.smtpSecure) : undefined,
      smtpUser: body.smtpUser !== undefined ? String(body.smtpUser) : undefined,
      smtpPass: body.smtpPass !== undefined ? String(body.smtpPass) : undefined,
      clearSmtpPass: Boolean(body.clearSmtpPass),
      smtpFrom: body.smtpFrom !== undefined ? String(body.smtpFrom) : undefined,
    });
    res.json(settings);
  } catch (error: unknown) {
    console.error('Update admin settings error:', error);
    const message = error instanceof Error ? error.message : 'Failed to save clinic settings.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/admin/settings/test-smtp', requireAuth, requireAdmin, async (req, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { toEmail } = req.body ?? {};
    const recipient = String(toEmail || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      res.status(400).json({ error: 'Please enter a valid recipient email address for the test.' });
      return;
    }
    const [smtpConfig, profile] = await Promise.all([
      getEffectiveSmtpOverride(workspaceUid),
      getPublicClinicProfile(workspaceUid),
    ]);
    const result = await sendTestSmtpEmail({
      toEmail: recipient,
      smtpConfig,
      clinicName: profile.clinicName,
      doctorName: profile.doctorName,
    });
    if (!result.sent) {
      res.status(400).json({ error: result.errorMessage || 'SMTP test failed.' });
      return;
    }
    res.json({ sent: true });
  } catch (error: unknown) {
    console.error('Test SMTP error:', error);
    res.status(500).json({ error: 'Failed to send test email.' });
  }
});

// Local File Serving (Docker volume / local disk, authenticated)
app.get('/api/files/:filename', requireAuth, async (req, res) => {
  try {
    const filename = String(req.params.filename || '');
    const safePath = resolveSafeUploadPath(filename);
    await fs.access(safePath);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(safePath);
  } catch {
    res.status(404).json({ error: 'Document file not found.' });
  }
});

app.get('/api/worklist', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const data = await getClinicWorklist(workspaceUid);
    res.json(data);
  } catch (error: unknown) {
    console.error('Worklist fetch error:', error);
    const message = error instanceof Error ? error.message : 'Failed to fetch worklist';
    res.status(500).json({ error: message });
  }
});

app.post('/api/patients/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const body = req.body ?? {};
    const parsedExistingId =
      body.existingPatientId !== null &&
      body.existingPatientId !== undefined &&
      Number.isInteger(Number(body.existingPatientId)) &&
      Number(body.existingPatientId) > 0
        ? Number(body.existingPatientId)
        : null;

    if (!parsedExistingId && (!body.firstName || !body.lastName || !body.gender || !body.birthday || !body.contactNumber || !body.address)) {
      res.status(400).json({ error: 'Please complete all required patient registration fields.' });
      return;
    }

    const result = await registerPatientAndVisit(workspaceUid, {
      ...body,
      existingPatientId: parsedExistingId,
      preserveExistingProfile: Boolean(parsedExistingId && body.preserveExistingProfile),
      uploadedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
    });
    res.status(201).json(result);
  } catch (error: unknown) {
    console.error('Patient registration error:', error);
    const message = error instanceof Error ? error.message : 'Failed to register patient';
    res.status(500).json({ error: message });
  }
});

app.get('/api/public/patients/search', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) {
      res.json({ patients: [] });
      return;
    }

    const preferredClinicUid = typeof req.query.clinic === 'string' ? req.query.clinic : null;
    const ownerUid = await resolveClinicOwnerUid(preferredClinicUid);
    const patientsList = await searchPublicPatientsForFollowUp(ownerUid, q);
    res.json({ patients: patientsList });
  } catch (error: unknown) {
    console.error('Public patient search error:', error);
    res.status(500).json({ error: 'Unable to search returning patients.' });
  }
});

app.post('/api/public/register', async (req, res) => {
  try {
    const body = req.body ?? {};
    const parsedExistingId =
      body.existingPatientId !== null &&
      body.existingPatientId !== undefined &&
      Number.isInteger(Number(body.existingPatientId)) &&
      Number(body.existingPatientId) > 0
        ? Number(body.existingPatientId)
        : null;

    if (!parsedExistingId && (!body.firstName || !body.lastName || !body.gender || !body.birthday || !body.contactNumber || !body.address)) {
      res.status(400).json({ error: 'Please complete all required patient registration fields.' });
      return;
    }

    const preferredClinicUid = typeof body.clinicUid === 'string' ? body.clinicUid : null;
    const ownerUid = await resolveClinicOwnerUid(preferredClinicUid);

    const result = await registerPatientAndVisit(ownerUid, {
      ...body,
      existingPatientId: parsedExistingId,
      preserveExistingProfile: Boolean(parsedExistingId),
      firstName: String(body.firstName || ''),
      lastName: String(body.lastName || ''),
      gender: String(body.gender || 'Male'),
      birthday: String(body.birthday || ''),
      address: String(body.address || ''),
      contactNumber: String(body.contactNumber || ''),
      uploadedBy: 'Front Desk iPad / QR',
    });

    res.status(201).json({
      patient: {
        id: result.patient.id,
        mrn: result.patient.mrn,
        firstName: result.patient.firstName,
        lastName: result.patient.lastName,
      },
      visit: {
        id: result.visit.id,
        visitCode: result.visit.visitCode,
        status: result.visit.status,
      },
    });
  } catch (error: unknown) {
    console.error('Public kiosk registration error:', error);
    const message = error instanceof Error ? error.message : 'Failed to register patient';
    res.status(500).json({ error: message });
  }
});

app.post('/api/patients/:patientId/follow-up', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const patientId = Number(req.params.patientId);
    if (!Number.isInteger(patientId) || patientId <= 0) {
      res.status(400).json({ error: 'Invalid patient ID.' });
      return;
    }
    const visit = await createFollowUpVisit(workspaceUid, patientId, req.body ?? {});
    res.status(201).json({ visit });
  } catch (error: unknown) {
    console.error('Follow-up visit error:', error);
    const message = error instanceof Error ? error.message : 'Failed to create follow-up visit';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/patients/:patientId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const patientId = Number(req.params.patientId);
    if (!Number.isInteger(patientId) || patientId <= 0) {
      res.status(400).json({ error: 'Invalid patient ID.' });
      return;
    }
    const { firstName, lastName, gender, birthday, address, contactNumber } = req.body ?? {};
    if (!firstName || !lastName || !gender || !birthday || !address || !contactNumber) {
      res.status(400).json({ error: 'Required patient profile fields cannot be empty.' });
      return;
    }
    const patient = await updatePatientDetails(workspaceUid, patientId, req.body);
    res.json({ patient });
  } catch (error: unknown) {
    console.error('Update patient error:', error);
    const message = error instanceof Error ? error.message : 'Failed to update patient';
    res.status(400).json({ error: message });
  }
});

app.delete('/api/patients/:patientId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const patientId = Number(req.params.patientId);
    if (!Number.isInteger(patientId) || patientId <= 0) {
      res.status(400).json({ error: 'Invalid patient ID.' });
      return;
    }
    await deletePatientRecord(workspaceUid, patientId);
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('Delete patient error:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete patient';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/visits/:visitId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const visitId = Number(req.params.visitId);
    if (!Number.isInteger(visitId) || visitId <= 0) {
      res.status(400).json({ error: 'Invalid visit ID.' });
      return;
    }
    const updated = await updateVisitClinicalNotes(workspaceUid, visitId, req.body);
    res.json({ visit: updated });
  } catch (error: unknown) {
    console.error('Visit update error:', error);
    const message = error instanceof Error ? error.message : 'Failed to update visit';
    res.status(500).json({ error: message });
  }
});

app.post('/api/prescriptions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { visitId, patientId, diagnosis, otherInstructions, items } = req.body;
    if (!visitId || !patientId || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Prescription requires at least one medicine item.' });
      return;
    }
    const prescription = await savePrescription(workspaceUid, {
      visitId: Number(visitId),
      patientId: Number(patientId),
      diagnosis,
      otherInstructions,
      items,
    });
    res.status(201).json({ prescription });
  } catch (error: unknown) {
    console.error('Save prescription error:', error);
    const message = error instanceof Error ? error.message : 'Failed to save prescription';
    res.status(500).json({ error: message });
  }
});

app.put('/api/prescriptions/:prescriptionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const prescriptionId = Number(req.params.prescriptionId);
    const { diagnosis, otherInstructions, items } = req.body ?? {};
    if (!Number.isInteger(prescriptionId) || prescriptionId <= 0) {
      res.status(400).json({ error: 'Invalid prescription ID.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Prescription requires at least one medicine item.' });
      return;
    }
    const prescription = await updatePrescription(workspaceUid, prescriptionId, {
      diagnosis,
      otherInstructions,
      items,
    });
    res.json({ prescription });
  } catch (error: unknown) {
    console.error('Update prescription error:', error);
    const message = error instanceof Error ? error.message : 'Failed to update prescription';
    res.status(400).json({ error: message });
  }
});

app.delete('/api/prescriptions/:prescriptionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const prescriptionId = Number(req.params.prescriptionId);
    if (!Number.isInteger(prescriptionId) || prescriptionId <= 0) {
      res.status(400).json({ error: 'Invalid prescription ID.' });
      return;
    }
    await deletePrescription(workspaceUid, prescriptionId);
    res.json({ deleted: true });
  } catch (error: unknown) {
    console.error('Delete prescription error:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete prescription';
    res.status(400).json({ error: message });
  }
});

app.post('/api/rx-templates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { name, category, diagnosis, otherInstructions, items } = req.body;
    if (!name || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Template name and at least one medicine are required.' });
      return;
    }
    const template = await createRxTemplate(workspaceUid, {
      name,
      category,
      diagnosis,
      otherInstructions,
      items,
    });
    res.status(201).json({ template });
  } catch (error: unknown) {
    console.error('Create Rx template error:', error);
    const message = error instanceof Error ? error.message : 'Failed to save prefilled template';
    res.status(500).json({ error: message });
  }
});

app.put('/api/rx-templates/:templateId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const templateId = Number(req.params.templateId);
    const { name, category, diagnosis, otherInstructions, items } = req.body;
    if (!Number.isInteger(templateId) || templateId <= 0) {
      res.status(400).json({ error: 'Invalid template ID.' });
      return;
    }
    if (!name || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Template name and at least one medicine are required.' });
      return;
    }
    const template = await updateRxTemplate(workspaceUid, templateId, {
      name,
      category,
      diagnosis,
      otherInstructions,
      items,
    });
    res.json({ template });
  } catch (error: unknown) {
    console.error('Update Rx template error:', error);
    const message = error instanceof Error ? error.message : 'Failed to update prefilled template';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/rx-templates/:templateId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const templateId = Number(req.params.templateId);
    if (!Number.isInteger(templateId) || templateId <= 0) {
      res.status(400).json({ error: 'Invalid template ID.' });
      return;
    }
    await deleteRxTemplate(workspaceUid, templateId);
    res.json({ deleted: true });
  } catch (error: unknown) {
    console.error('Delete Rx template error:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete template';
    res.status(500).json({ error: message });
  }
});

app.post('/api/certificates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { visitId, patientId, templateType, diagnosis, recommendation, bodyText } = req.body;
    if (!visitId || !patientId || !templateType || !bodyText) {
      res.status(400).json({ error: 'Missing required certificate details.' });
      return;
    }
    const certificate = await issueMedicalCertificate(workspaceUid, {
      visitId: Number(visitId),
      patientId: Number(patientId),
      templateType,
      diagnosis,
      recommendation,
      bodyText,
    });
    res.status(201).json({ certificate });
  } catch (error: unknown) {
    console.error('Certificate error:', error);
    const message = error instanceof Error ? error.message : 'Failed to issue medical certificate';
    res.status(500).json({ error: message });
  }
});

app.put('/api/certificates/:certificateId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const certificateId = Number(req.params.certificateId);
    const { templateType, diagnosis, recommendation, bodyText } = req.body ?? {};
    if (!Number.isInteger(certificateId) || certificateId <= 0) {
      res.status(400).json({ error: 'Invalid certificate ID.' });
      return;
    }
    if (!templateType || !bodyText) {
      res.status(400).json({ error: 'Missing required certificate details.' });
      return;
    }
    const certificate = await updateMedicalCertificate(workspaceUid, certificateId, {
      templateType,
      diagnosis,
      recommendation,
      bodyText,
    });
    res.json({ certificate });
  } catch (error: unknown) {
    console.error('Update certificate error:', error);
    const message = error instanceof Error ? error.message : 'Failed to update medical certificate';
    res.status(400).json({ error: message });
  }
});

app.delete('/api/certificates/:certificateId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const certificateId = Number(req.params.certificateId);
    if (!Number.isInteger(certificateId) || certificateId <= 0) {
      res.status(400).json({ error: 'Invalid certificate ID.' });
      return;
    }
    await deleteMedicalCertificate(workspaceUid, certificateId);
    res.json({ deleted: true });
  } catch (error: unknown) {
    console.error('Delete certificate error:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete medical certificate';
    res.status(400).json({ error: message });
  }
});

app.post('/api/documents', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { patientId, visitId, documentName, documentType, mimeType, previewDataUrl } = req.body;
    if (!patientId || !documentName || !documentType) {
      res.status(400).json({ error: 'Missing scanned document details.' });
      return;
    }
    const document = await saveScannedDocumentRecord(workspaceUid, {
      patientId: Number(patientId),
      visitId: visitId ? Number(visitId) : null,
      documentName,
      documentType,
      mimeType: mimeType || 'image/jpeg',
      previewDataUrl,
      uploadedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
    });
    res.status(201).json({ document });
  } catch (error: unknown) {
    console.error('Save document error:', error);
    const message = error instanceof Error ? error.message : 'Failed to save scanned document';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/documents/:documentId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const documentId = Number(req.params.documentId);
    if (!Number.isInteger(documentId) || documentId <= 0) {
      res.status(400).json({ error: 'Invalid document ID.' });
      return;
    }
    const deleted = await deleteScannedDocumentRecord(workspaceUid, documentId);
    res.json({ deleted });
  } catch (error: unknown) {
    console.error('Delete document error:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete document';
    res.status(500).json({ error: message });
  }
});

app.get('/api/inventory', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const data = await getInventoryData(workspaceUid);
    res.json(data);
  } catch (error: unknown) {
    console.error('Inventory fetch error:', error);
    const message = error instanceof Error ? error.message : 'Failed to load inventory';
    res.status(500).json({ error: message });
  }
});

app.post('/api/medicines', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { name, genericName, form, unit, defaultFrequency, reorderLevel, initialBatch } = req.body;
    if (!name || !form || !unit) {
      res.status(400).json({ error: 'Medicine name, form, and qty type/unit are required.' });
      return;
    }
    const medicine = await createMedicineWithOptionalBatch(workspaceUid, {
      name,
      genericName,
      form,
      unit,
      defaultFrequency,
      reorderLevel: Number(reorderLevel) || 20,
      initialBatch: initialBatch || null,
      performedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
    });
    res.status(201).json({ medicine });
  } catch (error: unknown) {
    console.error('Create medicine error:', error);
    const message = error instanceof Error ? error.message : 'Failed to add medicine';
    res.status(500).json({ error: message });
  }
});

app.put('/api/medicines/:medicineId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const medicineId = Number(req.params.medicineId);
    if (!Number.isInteger(medicineId) || medicineId <= 0) {
      res.status(400).json({ error: 'Invalid medicine ID.' });
      return;
    }
    const { name, genericName, form, unit, defaultFrequency, reorderLevel } = req.body ?? {};
    if (!name || !String(name).trim() || !form || !String(form).trim() || !unit || !String(unit).trim()) {
      res.status(400).json({ error: 'Medicine name, form, and qty type/unit are required.' });
      return;
    }
    const medicine = await updateMedicineDetails(workspaceUid, medicineId, {
      name: String(name),
      genericName: genericName ? String(genericName) : null,
      form: String(form),
      unit: String(unit),
      defaultFrequency: defaultFrequency ? String(defaultFrequency) : null,
      reorderLevel: Number(reorderLevel) || 20,
    });
    res.json({ medicine });
  } catch (error: unknown) {
    console.error('Update medicine error:', error);
    const message = error instanceof Error ? error.message : 'Failed to update medicine';
    res.status(400).json({ error: message });
  }
});

app.delete('/api/medicines/:medicineId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const medicineId = Number(req.params.medicineId);
    if (!Number.isInteger(medicineId) || medicineId <= 0) {
      res.status(400).json({ error: 'Invalid medicine ID.' });
      return;
    }
    await deleteMedicineRecord(workspaceUid, medicineId);
    res.json({ deleted: true });
  } catch (error: unknown) {
    console.error('Delete medicine error:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete medicine';
    res.status(400).json({ error: message });
  }
});

app.post('/api/inventory/receive', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { medicineId, batchNumber, quantity, expiryDate, supplier, notes } = req.body;
    if (!medicineId || !batchNumber || !quantity || !expiryDate) {
      res.status(400).json({ error: 'Medicine, batch number, quantity, and expiry date are required.' });
      return;
    }
    const batch = await receiveMedicineStock(workspaceUid, {
      medicineId: Number(medicineId),
      batchNumber,
      quantity: Number(quantity),
      expiryDate,
      supplier,
      notes,
      performedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
    });
    res.status(201).json({ batch });
  } catch (error: unknown) {
    console.error('Receive stock error:', error);
    const message = error instanceof Error ? error.message : 'Failed to receive stock';
    res.status(500).json({ error: message });
  }
});

app.post('/api/inventory/stock-receipts', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { docNumber, receiptDate, supplier, referenceNo, remarks, items } = req.body;
    if (!receiptDate || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Stock-In date and at least one medicine line item are required.' });
      return;
    }

    const sanitizedItems = items.map((item: Record<string, unknown>) => ({
      medicineId: Number(item.medicineId),
      batchNumber: String(item.batchNumber || '').trim(),
      quantity: Number(item.quantity),
      expiryDate: String(item.expiryDate || '').trim(),
    }));

    for (const item of sanitizedItems) {
      if (!item.medicineId || !item.batchNumber || !Number.isFinite(item.quantity) || item.quantity <= 0 || !item.expiryDate) {
        res.status(400).json({ error: 'Every stock-in row requires medicine, batch #, positive quantity, and expiry date.' });
        return;
      }
    }

    const receipt = await postBatchStockReceipt(workspaceUid, {
      docNumber,
      receiptDate: String(receiptDate),
      supplier,
      referenceNo,
      remarks,
      receivedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
      items: sanitizedItems,
    });

    res.status(201).json({ receipt });
  } catch (error: unknown) {
    console.error('Batch stock-in error:', error);
    const message = error instanceof Error ? error.message : 'Failed to post batch stock-in.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/inventory/recount', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { batchId, countedQty, notes } = req.body;
    if (!batchId || countedQty === undefined || Number(countedQty) < 0) {
      res.status(400).json({ error: 'Valid batch ID and counted quantity are required.' });
      return;
    }
    const batch = await recountBatchStock(workspaceUid, {
      batchId: Number(batchId),
      countedQty: Number(countedQty),
      notes,
      performedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
    });
    res.json({ batch });
  } catch (error: unknown) {
    console.error('Recount stock error:', error);
    const message = error instanceof Error ? error.message : 'Failed to recount stock';
    res.status(500).json({ error: message });
  }
});

app.post('/api/inventory/dispense', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { patientId, visitId, patientName, medicineId, quantity, instructions } = req.body;
    if (!patientName || !medicineId || !quantity || Number(quantity) <= 0) {
      res.status(400).json({ error: 'Patient name, medicine, and positive quantity are required.' });
      return;
    }
    const records = await dispenseMedicine(workspaceUid, {
      patientId: patientId ? Number(patientId) : null,
      visitId: visitId ? Number(visitId) : null,
      patientName,
      medicineId: Number(medicineId),
      quantity: Number(quantity),
      instructions,
      dispensedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
    });
    res.status(201).json({ records });
  } catch (error: unknown) {
    console.error('Dispense medicine error:', error);
    const message = error instanceof Error ? error.message : 'Failed to dispense medicine';
    res.status(400).json({ error: message });
  }
});

app.post('/api/inventory/dispense-batch', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const { patientId, visitId, patientName, items } = req.body ?? {};
    if (!patientName || !String(patientName).trim()) {
      res.status(400).json({ error: 'Patient name is required.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Please add at least one medicine row to dispense.' });
      return;
    }

    const sanitizedItems = items.map((row: Record<string, unknown>) => ({
      medicineId: Number(row.medicineId),
      quantity: Number(row.quantity),
      instructions: row.instructions ? String(row.instructions) : '',
    }));

    for (const row of sanitizedItems) {
      if (!row.medicineId || !Number.isFinite(row.quantity) || row.quantity <= 0) {
        res.status(400).json({
          error: 'Every medicine row requires a selected inventory medicine and positive quantity.',
        });
        return;
      }
    }

    const records = await dispenseMedicineBatch(workspaceUid, {
      patientId: patientId ? Number(patientId) : null,
      visitId: visitId ? Number(visitId) : null,
      patientName: String(patientName),
      dispensedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
      items: sanitizedItems,
    });
    res.status(201).json({ records });
  } catch (error: unknown) {
    console.error('Batch dispense error:', error);
    const message = error instanceof Error ? error.message : 'Failed to dispense medicines';
    res.status(400).json({ error: message });
  }
});

// Appointment Email Reminders
app.get('/api/email-reminders/status', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const smtpConfig = await getEffectiveSmtpOverride(workspaceUid);
    res.json(getSmtpStatus(smtpConfig));
  } catch {
    res.json(getSmtpStatus());
  }
});

app.post('/api/email-reminders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const {
      patientId,
      visitId,
      recipientEmail,
      clinicLocation,
      appointmentDate,
      scheduledSendDate,
      chiefComplaints,
      doctorNote,
      status,
    } = req.body ?? {};

    if (!patientId || !recipientEmail || !appointmentDate) {
      res.status(400).json({
        error: 'Patient, recipient email address, and appointment date are required.',
      });
      return;
    }

    const emailText = String(recipientEmail).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailText)) {
      res.status(400).json({ error: 'Please enter a valid patient email address.' });
      return;
    }

    const reminder = await upsertEmailReminder(workspaceUid, {
      patientId: Number(patientId),
      visitId: visitId ? Number(visitId) : null,
      recipientEmail: emailText,
      clinicLocation,
      appointmentDate: String(appointmentDate),
      scheduledSendDate,
      chiefComplaints,
      doctorNote,
      status,
    });
    res.status(201).json({ reminder });
  } catch (error: unknown) {
    console.error('Create email reminder error:', error);
    const message = error instanceof Error ? error.message : 'Failed to schedule email reminder.';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/email-reminders/:reminderId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const reminderId = Number(req.params.reminderId);
    if (!Number.isInteger(reminderId) || reminderId <= 0) {
      res.status(400).json({ error: 'Invalid email reminder ID.' });
      return;
    }

    const { recipientEmail } = req.body ?? {};
    if (recipientEmail !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(recipientEmail).trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const reminder = await updateEmailReminder(workspaceUid, reminderId, req.body ?? {});
    res.json({ reminder });
  } catch (error: unknown) {
    console.error('Update email reminder error:', error);
    const message = error instanceof Error ? error.message : 'Failed to update email reminder.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/email-reminders/:reminderId/send', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const reminderId = Number(req.params.reminderId);
    if (!Number.isInteger(reminderId) || reminderId <= 0) {
      res.status(400).json({ error: 'Invalid email reminder ID.' });
      return;
    }
    const result = await sendEmailReminderById(workspaceUid, reminderId);
    res.json(result);
  } catch (error: unknown) {
    console.error('Send email reminder error:', error);
    const message = error instanceof Error ? error.message : 'Failed to send email reminder.';
    res.status(400).json({ error: message });
  }
});

app.delete('/api/email-reminders/:reminderId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const workspaceUid = await resolveClinicOwnerUid();
    const reminderId = Number(req.params.reminderId);
    if (!Number.isInteger(reminderId) || reminderId <= 0) {
      res.status(400).json({ error: 'Invalid email reminder ID.' });
      return;
    }
    await deleteEmailReminder(workspaceUid, reminderId);
    res.json({ deleted: true });
  } catch (error: unknown) {
    console.error('Delete email reminder error:', error);
    const message = error instanceof Error ? error.message : 'Failed to delete email reminder.';
    res.status(400).json({ error: message });
  }
});

async function startServer() {
  await ensureClinicSchema();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Doc AL Clinic EMR running on http://0.0.0.0:${PORT}`);
    setInterval(() => {
      void processDueEmailReminders().catch((err) => {
        console.error('Email reminder scheduler tick error:', err);
      });
    }, 60_000);
  });
}

startServer();
