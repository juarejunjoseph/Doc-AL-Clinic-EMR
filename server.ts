import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { signSessionToken } from './src/lib/localAuth.ts';
import { resolveSafeUploadPath } from './src/lib/localFiles.ts';
import {
  authenticateLocalClinicUser,
  createClinicAccount,
  createFollowUpVisit,
  createInitialAdminAccount,
  createMedicineWithOptionalBatch,
  createRxTemplate,
  deleteClinicAccount,
  deletePatientRecord,
  deleteRxTemplate,
  deleteScannedDocumentRecord,
  dispenseMedicine,
  getClinicWorklist,
  getInventoryData,
  issueMedicalCertificate,
  listClinicAccounts,
  needsInitialAdminSetup,
  postBatchStockReceipt,
  receiveMedicineStock,
  recountBatchStock,
  registerPatientAndVisit,
  resolveClinicOwnerUid,
  savePrescription,
  saveScannedDocumentRecord,
  updatePatientDetails,
  updateRxTemplate,
  updateVisitClinicalNotes,
} from './src/db/clinic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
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
    const body = req.body;
    if (!body.firstName || !body.lastName || !body.gender || !body.birthday || !body.contactNumber || !body.address) {
      res.status(400).json({ error: 'Please complete all required patient registration fields.' });
      return;
    }

    const result = await registerPatientAndVisit(workspaceUid, {
      ...body,
      uploadedBy: req.user!.displayName || req.user!.email || 'Clinic Staff',
    });
    res.status(201).json(result);
  } catch (error: unknown) {
    console.error('Patient registration error:', error);
    const message = error instanceof Error ? error.message : 'Failed to register patient';
    res.status(500).json({ error: message });
  }
});

app.post('/api/public/register', async (req, res) => {
  try {
    const body = req.body;
    if (!body.firstName || !body.lastName || !body.gender || !body.birthday || !body.contactNumber || !body.address) {
      res.status(400).json({ error: 'Please complete all required patient registration fields.' });
      return;
    }

    const preferredClinicUid = typeof body.clinicUid === 'string' ? body.clinicUid : null;
    const ownerUid = await resolveClinicOwnerUid(preferredClinicUid);

    const result = await registerPatientAndVisit(ownerUid, {
      ...body,
      existingPatientId: null,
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
    const { name, genericName, form, unit, reorderLevel, initialBatch } = req.body;
    if (!name || !form || !unit) {
      res.status(400).json({ error: 'Medicine name, form, and unit are required.' });
      return;
    }
    const medicine = await createMedicineWithOptionalBatch(workspaceUid, {
      name,
      genericName,
      form,
      unit,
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

async function startServer() {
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
  });
}

startServer();
