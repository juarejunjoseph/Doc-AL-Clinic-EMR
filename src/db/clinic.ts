import crypto from 'node:crypto';
import { and, asc, desc, eq, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  clinicSettings,
  dispenseRecords,
  emailReminders,
  inventoryAudits,
  medicalCertificates,
  medicineBatches,
  medicines,
  patients,
  prescriptions,
  rxTemplates,
  scannedDocuments,
  stockReceiptItems,
  stockReceipts,
  users,
  visits,
  type ClinicBranchSetting,
  type PrescriptionLineItem,
} from './schema.ts';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import {
  buildAppointmentReminderEmail,
  buildVisitBaselineHistory,
  calculateAgeFromBirthday,
  computeDefaultReminderSendDate,
  filterExistingPatientsForFollowUp,
  formatClinicCode,
  formatPatientNumber,
  getNextPatientSequence,
  getNextVisitSequence,
  maskContactNumber,
  planFefoDeduction,
} from '../utils/clinicLogic.ts';
import { hashPassword, verifyConstantTimeText, verifyPassword } from '../lib/localAuth.ts';
import { deleteUploadedFileFromDisk, saveDataUrlToDisk } from '../lib/localFiles.ts';
import {
  getSmtpStatus,
  sendAppointmentReminderViaSmtp,
  type SmtpOverrideConfig,
} from '../lib/mailer.ts';

const DEFAULT_RX_TEMPLATES: Array<{
  name: string;
  category: string;
  diagnosis: string;
  otherInstructions: string;
  items: PrescriptionLineItem[];
}> = [
  {
    name: 'UTI',
    category: 'Infectious Disease',
    diagnosis: 'Urinary Tract Infection',
    otherInstructions: 'Repeat Urinalysis after 1 week. Increase oral fluid intake.',
    items: [
      {
        medicineName: 'Cefixime (Bacticef) 200 mg/tablet',
        frequency: '1 tablet every 12 hours for 7 days on full stomach',
        quantity: '14',
      },
    ],
  },
  {
    name: 'Pneumonia tx',
    category: 'Pulmonary',
    diagnosis: 'Community-Acquired Pneumonia',
    otherInstructions: 'Complete antibiotic course. Follow up after 5 days or earlier if dyspnea worsens.',
    items: [
      {
        medicineName: 'Acetylcysteine (EXFLEM) 600 mg/sachet',
        frequency: 'Dissolve 1 sachet in a glass of water and drink once daily for 7 days',
        quantity: '7',
      },
      {
        medicineName: 'Co-Amoxiclav (Amoclav) 625 mg/tablet',
        frequency: '1 tablet every 12 hours for 7 days with full stomach',
        quantity: '14',
      },
      {
        medicineName: 'Ascorbic Acid + Zinc (ImmunPro)',
        frequency: '1 tablet once a day',
        quantity: '30',
      },
      {
        medicineName: 'Paracetamol + Phenylpropanolamine + Chlorphenamine (SYMDEX)',
        frequency: '1 tablet every 6 hours as needed for fever/colds (3 days)',
        quantity: '9',
      },
      {
        medicineName: 'Kamillosan Plus Throat Spray',
        frequency: '2 puffs 3-4x/day as needed for throat discomfort',
        quantity: '1 bottle',
      },
    ],
  },
  {
    name: 'GERD',
    category: 'Gastroenterology',
    diagnosis: 'Gastroesophageal Reflux Disease (GERD)',
    otherInstructions: 'Avoid spicy, acidic, fatty food, coffee, and lying down within 2 hours after meals.',
    items: [
      {
        medicineName: 'Pantoprazole + Domperidone 40/30 mg (Panto-Plus)',
        frequency: '1 tablet 2x a day before meals for 1 week',
        quantity: '14',
      },
      {
        medicineName: 'Gaviscon Oral Suspension',
        frequency: '1 sachet 2x/day (after meal and at bedtime) for 1 week',
        quantity: '14',
      },
    ],
  },
  {
    name: 'Pharyngitis',
    category: 'ENT / Respiratory',
    diagnosis: 'Acute Pharyngitis',
    otherInstructions: 'Warm saline gargle 3x daily. Adequate hydration and vocal rest.',
    items: [
      {
        medicineName: 'Azithromycin 500 mg/tablet',
        frequency: '1 tablet once daily for 3 days',
        quantity: '3',
      },
      {
        medicineName: 'Benzydamine (Difflam) Lozenges',
        frequency: 'Dissolve 1 lozenge every 4 hours as needed for sore throat',
        quantity: '12',
      },
    ],
  },
  {
    name: 'HPN & Dyslipidemia',
    category: 'Cardiometabolic',
    diagnosis: 'Hypertension & Dyslipidemia',
    otherInstructions: 'Low-salt, low-fat diet. Daily home BP monitoring log.',
    items: [
      {
        medicineName: 'Losartan 50 mg/tablet',
        frequency: '1 tablet once daily in the morning',
        quantity: '30',
      },
      {
        medicineName: 'Atorvastatin 20 mg/tablet',
        frequency: '1 tablet once daily at bedtime',
        quantity: '30',
      },
    ],
  },
  {
    name: 'Gouty Arthritis',
    category: 'Rheumatology',
    diagnosis: 'Acute Gouty Arthritis / Hyperuricemia',
    otherInstructions: 'Low-purine diet (avoid organ meats, shellfish, alcohol).',
    items: [
      {
        medicineName: 'Colchicine 500 mcg/tablet',
        frequency: '1 tablet 2x a day for 5 days',
        quantity: '10',
      },
      {
        medicineName: 'Etoricoxib 90 mg/tablet',
        frequency: '1 tablet once daily after meal for 5 days',
        quantity: '5',
      },
      {
        medicineName: 'Febuxostat 40 mg/tablet',
        frequency: '1 tablet once daily maintenance',
        quantity: '30',
      },
    ],
  },
  {
    name: 'Allergic Cough',
    category: 'Pulmonary',
    diagnosis: 'Allergic Cough / Post-Nasal Drip',
    otherInstructions: 'Avoid dust, smoke, and cold triggers.',
    items: [
      {
        medicineName: 'Montelukast + Levocetirizine (Montair-LC)',
        frequency: '1 tablet once daily at bedtime for 10 days',
        quantity: '10',
      },
      {
        medicineName: 'Butamirate Citrate (Sinecod Forte) 50 mg/tablet',
        frequency: '1 tablet every 8 hours as needed for dry cough',
        quantity: '12',
      },
    ],
  },
];

const DEFAULT_MEDICINES: Array<{
  name: string;
  genericName: string;
  form: string;
  unit: string;
  defaultFrequency: string;
  reorderLevel: number;
}> = [
  {
    name: 'Cefixime (Bacticef) 200 mg/tablet',
    genericName: 'Cefixime',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet every 12 hours for 7 days on full stomach',
    reorderLevel: 20,
  },
  {
    name: 'Acetylcysteine (EXFLEM) 600 mg/sachet',
    genericName: 'Acetylcysteine',
    form: 'Sachet',
    unit: 'sachet',
    defaultFrequency: 'Dissolve 1 sachet in a glass of water and drink once daily for 7 days',
    reorderLevel: 20,
  },
  {
    name: 'Co-Amoxiclav (Amoclav) 625 mg/tablet',
    genericName: 'Amoxicillin + Clavulanic Acid',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet every 12 hours for 7 days with full stomach',
    reorderLevel: 20,
  },
  {
    name: 'Ascorbic Acid + Zinc (ImmunPro)',
    genericName: 'Ascorbic Acid + Zinc',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet once a day',
    reorderLevel: 30,
  },
  {
    name: 'Paracetamol + Phenylpropanolamine + Chlorphenamine (SYMDEX)',
    genericName: 'Paracetamol + Phenylpropanolamine + Chlorphenamine',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet every 6 hours as needed for fever/colds (3 days)',
    reorderLevel: 20,
  },
  {
    name: 'Kamillosan Plus Throat Spray',
    genericName: 'Chamomile + Essential Oils',
    form: 'Spray',
    unit: 'bottle',
    defaultFrequency: '2 puffs 3-4x/day as needed for throat discomfort',
    reorderLevel: 5,
  },
  {
    name: 'Pantoprazole + Domperidone 40/30 mg (Panto-Plus)',
    genericName: 'Pantoprazole + Domperidone',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet 2x a day before meals for 1 week',
    reorderLevel: 20,
  },
  {
    name: 'Gaviscon Oral Suspension',
    genericName: 'Sodium Alginate + Sodium Bicarbonate',
    form: 'Suspension',
    unit: 'sachet',
    defaultFrequency: '1 sachet 2x/day (after meal and at bedtime) for 1 week',
    reorderLevel: 20,
  },
  {
    name: 'Azithromycin 500 mg/tablet',
    genericName: 'Azithromycin',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet once daily for 3 days',
    reorderLevel: 15,
  },
  {
    name: 'Benzydamine (Difflam) Lozenges',
    genericName: 'Benzydamine',
    form: 'Lozenge',
    unit: 'lozenge',
    defaultFrequency: 'Dissolve 1 lozenge every 4 hours as needed for sore throat',
    reorderLevel: 20,
  },
  {
    name: 'Losartan 50 mg/tablet',
    genericName: 'Losartan Potassium',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet once daily in the morning',
    reorderLevel: 30,
  },
  {
    name: 'Atorvastatin 20 mg/tablet',
    genericName: 'Atorvastatin Calcium',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet once daily at bedtime',
    reorderLevel: 30,
  },
  {
    name: 'Colchicine 500 mcg/tablet',
    genericName: 'Colchicine',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet 2x a day for 5 days',
    reorderLevel: 20,
  },
  {
    name: 'Etoricoxib 90 mg/tablet',
    genericName: 'Etoricoxib',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet once daily after meal for 5 days',
    reorderLevel: 15,
  },
  {
    name: 'Febuxostat 40 mg/tablet',
    genericName: 'Febuxostat',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet once daily maintenance',
    reorderLevel: 20,
  },
  {
    name: 'Montelukast + Levocetirizine (Montair-LC)',
    genericName: 'Montelukast + Levocetirizine',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet once daily at bedtime for 10 days',
    reorderLevel: 20,
  },
  {
    name: 'Butamirate Citrate (Sinecod Forte) 50 mg/tablet',
    genericName: 'Butamirate Citrate',
    form: 'Tablet',
    unit: 'tablet',
    defaultFrequency: '1 tablet every 8 hours as needed for dry cough',
    reorderLevel: 20,
  },
];

let schemaReadyPromise: Promise<void> | null = null;

export async function ensureClinicSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const colCheck = await db.execute(sql`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_name = 'medicines' AND column_name = 'default_frequency'
      `);
      const hasCol = Array.isArray(colCheck.rows) && colCheck.rows.length > 0;
      if (!hasCol) {
        await db.execute(sql`ALTER TABLE medicines ADD COLUMN IF NOT EXISTS default_frequency text`);
        for (const med of DEFAULT_MEDICINES) {
          if (med.defaultFrequency) {
            await db
              .update(medicines)
              .set({ defaultFrequency: med.defaultFrequency })
              .where(and(eq(medicines.name, med.name), isNull(medicines.defaultFrequency)));
          }
        }
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

const PENDING_KIOSK_OWNER_UID = 'doc-al-pending';

export async function resolveClinicOwnerUid(preferredUid?: string | null): Promise<string> {
  if (preferredUid && preferredUid.trim()) {
    const matched = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.uid, preferredUid.trim()))
      .limit(1);
    if (matched.length > 0) {
      return matched[0].uid;
    }
  }

  const adminUsers = await db
    .select({ uid: users.uid })
    .from(users)
    .where(eq(users.role, 'admin'))
    .orderBy(asc(users.id))
    .limit(1);
  if (adminUsers.length > 0) {
    return adminUsers[0].uid;
  }

  const primary = await db.select({ uid: users.uid }).from(users).orderBy(asc(users.id)).limit(1);
  if (primary.length > 0) {
    return primary[0].uid;
  }

  return PENDING_KIOSK_OWNER_UID;
}

async function ensureWorkspaceSeeded(ownerUid: string): Promise<void> {
  await Promise.all([
    db.update(patients).set({ ownerUid }).where(eq(patients.ownerUid, PENDING_KIOSK_OWNER_UID)),
    db.update(visits).set({ ownerUid }).where(eq(visits.ownerUid, PENDING_KIOSK_OWNER_UID)),
    db
      .update(scannedDocuments)
      .set({ ownerUid })
      .where(eq(scannedDocuments.ownerUid, PENDING_KIOSK_OWNER_UID)),
  ]);

  const existingTemplates = await db
    .select({ id: rxTemplates.id })
    .from(rxTemplates)
    .where(eq(rxTemplates.ownerUid, ownerUid));

  if (existingTemplates.length === 0) {
    await db.insert(rxTemplates).values(
      DEFAULT_RX_TEMPLATES.map((tpl) => ({
        ownerUid,
        name: tpl.name,
        category: tpl.category,
        diagnosis: tpl.diagnosis,
        otherInstructions: tpl.otherInstructions,
        items: tpl.items,
      })),
    );
  }

  const existingMedicines = await db
    .select({ id: medicines.id })
    .from(medicines)
    .where(eq(medicines.ownerUid, ownerUid))
    .limit(1);

  if (existingMedicines.length === 0) {
    await ensureClinicSchema();
    await db.insert(medicines).values(
      DEFAULT_MEDICINES.map((med) => ({
        ownerUid,
        name: med.name,
        genericName: med.genericName,
        form: med.form,
        unit: med.unit,
        defaultFrequency: med.defaultFrequency,
        reorderLevel: med.reorderLevel,
      })),
    );
  }
}

export async function needsInitialAdminSetup(): Promise<boolean> {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    return false;
  }
  const configured = await db
    .select({ id: users.id })
    .from(users)
    .where(isNotNull(users.passwordHash))
    .limit(1);
  return configured.length === 0;
}

export async function createInitialAdminAccount(payload: {
  email: string;
  displayName: string;
  password: string;
}) {
  const email = payload.email.trim().toLowerCase();
  const displayName = payload.displayName.trim() || 'Clinic Administrator';
  const passwordHash = hashPassword(payload.password);

  return await db.transaction(async (tx) => {
    const existingWithPassword = await tx
      .select({ id: users.id })
      .from(users)
      .where(isNotNull(users.passwordHash))
      .limit(1);

    if (existingWithPassword.length > 0) {
      throw new Error('Clinic admin account is already configured.');
    }

    // If an earlier legacy user row exists without passwordHash, reuse its uid so existing clinic data remains intact
    const legacyUsers = await tx.select().from(users).orderBy(asc(users.id)).limit(1);
    let adminRecord;
    if (legacyUsers.length > 0) {
      const updated = await tx
        .update(users)
        .set({
          email,
          displayName,
          passwordHash,
          role: 'admin',
        })
        .where(eq(users.id, legacyUsers[0].id))
        .returning();
      adminRecord = updated[0];
    } else {
      const uid = `clinic-admin-${crypto.randomUUID().slice(0, 8)}`;
      const inserted = await tx
        .insert(users)
        .values({
          uid,
          email,
          displayName,
          passwordHash,
          role: 'admin',
        })
        .returning();
      adminRecord = inserted[0];
    }

    return adminRecord;
  }).then(async (adminRecord) => {
    await ensureWorkspaceSeeded(adminRecord.uid);
    return {
      uid: adminRecord.uid,
      email: adminRecord.email,
      displayName: adminRecord.displayName ?? 'Clinic Administrator',
      role: 'admin' as const,
    };
  });
}

export async function authenticateLocalClinicUser(usernameOrEmail: string, password: string) {
  const normalized = usernameOrEmail.trim().toLowerCase();
  const envAdminPasscode = process.env.ADMIN_PASSCODE?.trim();

  if (envAdminPasscode && normalized === 'admin') {
    if (!verifyConstantTimeText(password, envAdminPasscode)) {
      return null;
    }
    const existingAdmins = await db
      .select()
      .from(users)
      .where(eq(users.role, 'admin'))
      .orderBy(asc(users.id))
      .limit(1);

    let adminUser = existingAdmins[0];
    if (!adminUser) {
      const uid = `clinic-admin-${crypto.randomUUID().slice(0, 8)}`;
      const inserted = await db
        .insert(users)
        .values({
          uid,
          email: 'admin',
          displayName: 'Clinic Administrator',
          passwordHash: null,
          role: 'admin',
        })
        .returning();
      adminUser = inserted[0];
    }
    await ensureWorkspaceSeeded(adminUser.uid);
    return {
      uid: adminUser.uid,
      email: adminUser.email,
      displayName: adminUser.displayName ?? 'Clinic Administrator',
      role: 'admin' as const,
    };
  }

  const matched = await db
    .select()
    .from(users)
    .where(and(sql`lower(${users.email}) = ${normalized}`, isNotNull(users.passwordHash)))
    .limit(1);

  if (matched.length === 0) return null;
  const record = matched[0];
  if (!record.passwordHash || !verifyPassword(password, record.passwordHash)) {
    return null;
  }

  const workspaceUid = await resolveClinicOwnerUid();
  await ensureWorkspaceSeeded(workspaceUid);

  return {
    uid: record.uid,
    email: record.email,
    displayName: record.displayName ?? record.email,
    role: (record.role === 'admin' ? 'admin' : 'doctor') as 'admin' | 'doctor',
  };
}

export async function listClinicAccounts() {
  return await db
    .select({
      uid: users.uid,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(asc(users.id));
}

export async function createClinicAccount(payload: {
  email: string;
  displayName: string;
  password: string;
  role: 'admin' | 'doctor';
}) {
  const email = payload.email.trim().toLowerCase();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);

  if (existing.length > 0) {
    throw new Error('An account with that username or email already exists.');
  }

  const uid = `clinic-${payload.role}-${crypto.randomUUID().slice(0, 8)}`;
  const inserted = await db
    .insert(users)
    .values({
      uid,
      email,
      displayName: payload.displayName.trim() || email,
      passwordHash: hashPassword(payload.password),
      role: payload.role,
    })
    .returning({
      uid: users.uid,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      createdAt: users.createdAt,
    });

  return inserted[0];
}

export async function updateClinicAccount(
  targetUid: string,
  actingUid: string,
  updates: {
    email?: string;
    displayName?: string;
    role?: 'admin' | 'doctor';
    password?: string;
  },
) {
  const existingRows = await db
    .select()
    .from(users)
    .where(eq(users.uid, targetUid))
    .limit(1);
  if (existingRows.length === 0) {
    throw new Error('Clinic account not found.');
  }
  const current = existingRows[0];

  const nextEmail = updates.email ? updates.email.trim().toLowerCase() : current.email;
  if (!nextEmail) {
    throw new Error('Username or email cannot be empty.');
  }

  if (nextEmail !== current.email.toLowerCase()) {
    const dup = await db
      .select({ uid: users.uid })
      .from(users)
      .where(sql`lower(${users.email}) = ${nextEmail}`)
      .limit(1);
    if (dup.length > 0 && dup[0].uid !== targetUid) {
      throw new Error('Another account already uses that username or email.');
    }
  }

  const nextRole = updates.role
    ? updates.role === 'admin'
      ? 'admin'
      : 'doctor'
    : current.role;

  if (targetUid === actingUid && current.role === 'admin' && nextRole !== 'admin') {
    throw new Error('You cannot change your own active Admin account to Doctor.');
  }

  const patch: Partial<typeof users.$inferInsert> = {
    email: nextEmail,
    displayName:
      updates.displayName !== undefined
        ? updates.displayName.trim() || nextEmail
        : current.displayName,
    role: nextRole,
  };

  if (updates.password && updates.password.trim().length > 0) {
    if (updates.password.trim().length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    patch.passwordHash = hashPassword(updates.password);
  }

  const updated = await db
    .update(users)
    .set(patch)
    .where(eq(users.uid, targetUid))
    .returning({
      uid: users.uid,
      email: users.email,
      displayName: users.displayName,
      role: users.role,
      createdAt: users.createdAt,
    });

  return updated[0];
}

export async function deleteClinicAccount(targetUid: string, actingUid: string) {
  if (targetUid === actingUid) {
    throw new Error('You cannot delete the currently signed-in admin account.');
  }
  await db.delete(users).where(eq(users.uid, targetUid));
}

function defaultBranches(): ClinicBranchSetting[] {
  return DOCTOR_PROFILE.clinics.map((c) => ({
    id: c.id,
    name: c.name,
    address: c.address,
    schedule: c.schedule,
  }));
}

async function getRawClinicSettingsRow(ownerUid: string) {
  const rows = await db
    .select()
    .from(clinicSettings)
    .where(eq(clinicSettings.ownerUid, ownerUid))
    .limit(1);
  return rows[0] ?? null;
}

export async function getPublicClinicProfile(ownerUid: string) {
  const row = await getRawClinicSettingsRow(ownerUid);
  if (!row) {
    return {
      clinicName: DOCTOR_PROFILE.clinicName,
      doctorName: DOCTOR_PROFILE.name,
      doctorCredentials: DOCTOR_PROFILE.credentials,
      doctorSpecialty: DOCTOR_PROFILE.specialty,
      doctorLicenseNumber: DOCTOR_PROFILE.licenseNumber,
      clinicCity: DOCTOR_PROFILE.city,
      clinics: defaultBranches(),
    };
  }
  return {
    clinicName: row.clinicName || DOCTOR_PROFILE.clinicName,
    doctorName: row.doctorName || DOCTOR_PROFILE.name,
    doctorCredentials: row.doctorCredentials ?? DOCTOR_PROFILE.credentials,
    doctorSpecialty: row.doctorSpecialty || DOCTOR_PROFILE.specialty,
    doctorLicenseNumber: row.doctorLicenseNumber || '',
    clinicCity: row.clinicCity || DOCTOR_PROFILE.city,
    clinics: Array.isArray(row.clinics) && row.clinics.length > 0 ? row.clinics : defaultBranches(),
  };
}

export async function getAdminClinicSettings(ownerUid: string) {
  const profile = await getPublicClinicProfile(ownerUid);
  const row = await getRawClinicSettingsRow(ownerUid);
  return {
    ...profile,
    smtpHost: row?.smtpHost ?? process.env.SMTP_HOST?.trim() ?? '',
    smtpPort: row?.smtpPort ?? (Number(process.env.SMTP_PORT) || 587),
    smtpSecure:
      row !== null ? row.smtpSecure : process.env.SMTP_SECURE === 'true',
    smtpUser: row?.smtpUser ?? process.env.SMTP_USER?.trim() ?? '',
    smtpFrom: row?.smtpFrom ?? process.env.SMTP_FROM?.trim() ?? '',
    smtpPassConfigured: Boolean(row?.smtpPass?.trim() || process.env.SMTP_PASS?.trim()),
  };
}

export async function getEffectiveSmtpOverride(ownerUid: string): Promise<SmtpOverrideConfig | null> {
  const row = await getRawClinicSettingsRow(ownerUid);
  if (!row) return null;
  return {
    smtpHost: row.smtpHost,
    smtpPort: row.smtpPort,
    smtpSecure: row.smtpSecure,
    smtpUser: row.smtpUser,
    smtpPass: row.smtpPass,
    smtpFrom: row.smtpFrom,
  };
}

export async function updateAdminClinicSettings(
  ownerUid: string,
  payload: {
    clinicName: string;
    doctorName: string;
    doctorCredentials: string;
    doctorSpecialty: string;
    doctorLicenseNumber: string;
    clinicCity: string;
    clinics: ClinicBranchSetting[];
    smtpHost?: string;
    smtpPort?: number;
    smtpSecure?: boolean;
    smtpUser?: string;
    smtpPass?: string;
    clearSmtpPass?: boolean;
    smtpFrom?: string;
  },
) {
  const existing = await getRawClinicSettingsRow(ownerUid);
  const sanitizedClinics = (Array.isArray(payload.clinics) ? payload.clinics : [])
    .map((c, idx) => ({
      id: (c.id || `clinic-${idx + 1}`).trim(),
      name: (c.name || '').trim(),
      address: (c.address || '').trim(),
      schedule: (c.schedule || '').trim(),
    }))
    .filter((c) => c.name.length > 0);

  const finalClinics = sanitizedClinics.length > 0 ? sanitizedClinics : defaultBranches();
  const nextSmtpPass = payload.clearSmtpPass
    ? null
    : payload.smtpPass && payload.smtpPass.trim().length > 0
      ? payload.smtpPass.trim()
      : (existing?.smtpPass ?? null);

  const values = {
    ownerUid,
    clinicName: payload.clinicName.trim() || DOCTOR_PROFILE.clinicName,
    doctorName: payload.doctorName.trim() || DOCTOR_PROFILE.name,
    doctorCredentials: payload.doctorCredentials.trim(),
    doctorSpecialty: payload.doctorSpecialty.trim() || DOCTOR_PROFILE.specialty,
    doctorLicenseNumber: payload.doctorLicenseNumber.trim(),
    clinicCity: payload.clinicCity.trim() || DOCTOR_PROFILE.city,
    clinics: finalClinics,
    smtpHost: payload.smtpHost?.trim() || null,
    smtpPort: Number(payload.smtpPort) || 587,
    smtpSecure: Boolean(payload.smtpSecure),
    smtpUser: payload.smtpUser?.trim() || null,
    smtpPass: nextSmtpPass,
    smtpFrom: payload.smtpFrom?.trim() || null,
    updatedAt: new Date(),
  };

  if (existing) {
    await db.update(clinicSettings).set(values).where(eq(clinicSettings.id, existing.id));
  } else {
    await db.insert(clinicSettings).values(values);
  }

  return await getAdminClinicSettings(ownerUid);
}

export async function getClinicWorklist(ownerUid: string) {
  try {
    const [patientRows, visitRows, rxRows, certRows, docRows, templateRows, reminderRows] =
      await Promise.all([
        db.select().from(patients).where(eq(patients.ownerUid, ownerUid)).orderBy(desc(patients.createdAt)),
        db.select().from(visits).where(eq(visits.ownerUid, ownerUid)).orderBy(desc(visits.visitDate)),
        db.select().from(prescriptions).where(eq(prescriptions.ownerUid, ownerUid)).orderBy(desc(prescriptions.createdAt)),
        db
          .select()
          .from(medicalCertificates)
          .where(eq(medicalCertificates.ownerUid, ownerUid))
          .orderBy(desc(medicalCertificates.issuedAt)),
        db
          .select()
          .from(scannedDocuments)
          .where(eq(scannedDocuments.ownerUid, ownerUid))
          .orderBy(desc(scannedDocuments.uploadedAt)),
        db.select().from(rxTemplates).where(eq(rxTemplates.ownerUid, ownerUid)).orderBy(rxTemplates.name),
        db
          .select()
          .from(emailReminders)
          .where(eq(emailReminders.ownerUid, ownerUid))
          .orderBy(asc(emailReminders.scheduledSendDate), desc(emailReminders.id)),
      ]);

    return {
      patients: patientRows,
      visits: visitRows,
      prescriptions: rxRows,
      certificates: certRows,
      documents: docRows,
      rxTemplates: templateRows,
      emailReminders: reminderRows,
    };
  } catch (error) {
    console.error('Failed to load clinic worklist:', error);
    throw new Error('Failed to load clinic records.', { cause: error });
  }
}

export interface PublicFollowUpSearchMatch {
  id: number;
  mrn: string;
  firstName: string;
  lastName: string;
  gender: string;
  ageLabel: string;
  maskedContact: string;
}

export async function searchPublicPatientsForFollowUp(
  ownerUid: string,
  rawQuery: string,
): Promise<PublicFollowUpSearchMatch[]> {
  const cleanQuery = rawQuery.trim();
  if (cleanQuery.length < 2) {
    return [];
  }

  const rows = await db
    .select({
      id: patients.id,
      mrn: patients.mrn,
      firstName: patients.firstName,
      lastName: patients.lastName,
      gender: patients.gender,
      birthday: patients.birthday,
      contactNumber: patients.contactNumber,
    })
    .from(patients)
    .where(eq(patients.ownerUid, ownerUid));

  const matched = filterExistingPatientsForFollowUp(
    rows.map((r) => ({ ...r, address: null })),
    cleanQuery,
    10,
  );

  return matched.map((p) => ({
    id: p.id,
    mrn: p.mrn,
    firstName: p.firstName,
    lastName: p.lastName,
    gender: p.gender,
    ageLabel: calculateAgeFromBirthday(p.birthday).label,
    maskedContact: maskContactNumber(p.contactNumber),
  }));
}

export interface RegisterPatientPayload {
  existingPatientId?: number | null;
  preserveExistingProfile?: boolean;
  firstName: string;
  lastName: string;
  gender: string;
  birthday: string;
  address: string;
  contactNumber: string;
  email?: string;
  guardianName?: string;
  guardianContact?: string;
  bloodType?: string;
  isSmoker: boolean;
  isDrinker: boolean;
  hasSurgicalHistory: boolean;
  surgicalHistoryNotes?: string;
  hasObHistory: boolean;
  obHistoryNotes?: string;
  hasSexualHistory: boolean;
  sexualHistoryNotes?: string;
  isHmoRegistered: boolean;
  hmoProvider?: string;
  hmoIdNumber?: string;
  clinicLocation: string;
  purpose: string;
  visitMode: string;
  temperature?: string;
  respiratoryRate?: string;
  pulseRate?: string;
  systolicBp?: string;
  diastolicBp?: string;
  heightCm?: string;
  weightKg?: string;
  chiefComplaints?: string;
  initialDocuments?: Array<{
    documentName: string;
    documentType: string;
    mimeType: string;
    driveFileId?: string | null;
    driveWebViewLink?: string | null;
    previewDataUrl?: string | null;
  }>;
  uploadedBy: string;
}

export async function registerPatientAndVisit(ownerUid: string, payload: RegisterPatientPayload) {
  try {
    return await db.transaction(async (tx) => {
      let patientRecord;

      if (payload.existingPatientId) {
        const found = await tx
          .select()
          .from(patients)
          .where(and(eq(patients.id, payload.existingPatientId), eq(patients.ownerUid, ownerUid)));
        if (found.length > 0) {
          if (payload.preserveExistingProfile) {
            patientRecord = found[0];
          } else {
            const updated = await tx
              .update(patients)
              .set({
                address: payload.address,
                contactNumber: payload.contactNumber,
                email: payload.email || null,
                guardianName: payload.guardianName || null,
                guardianContact: payload.guardianContact || null,
                bloodType: payload.bloodType || null,
                isSmoker: payload.isSmoker,
                isDrinker: payload.isDrinker,
                hasSurgicalHistory: payload.hasSurgicalHistory,
                surgicalHistoryNotes: payload.surgicalHistoryNotes || null,
                hasObHistory: payload.hasObHistory,
                obHistoryNotes: payload.obHistoryNotes || null,
                hasSexualHistory: payload.hasSexualHistory,
                sexualHistoryNotes: payload.sexualHistoryNotes || null,
                isHmoRegistered: payload.isHmoRegistered,
                hmoProvider: payload.hmoProvider || null,
                hmoIdNumber: payload.hmoIdNumber?.trim() || null,
              })
              .where(and(eq(patients.id, payload.existingPatientId), eq(patients.ownerUid, ownerUid)))
              .returning();
            patientRecord = updated[0];
          }
        } else if (payload.preserveExistingProfile) {
          throw new Error('Selected returning patient record was not found.');
        }
      }

      if (!patientRecord) {
        const existingPatients = await tx
          .select({ mrn: patients.mrn })
          .from(patients)
          .where(eq(patients.ownerUid, ownerUid));

        const nextSeq = getNextPatientSequence(existingPatients.map((p) => p.mrn));
        const mrn = formatPatientNumber(nextSeq);
        const insertedPatient = await tx
          .insert(patients)
          .values({
            ownerUid,
            mrn,
            firstName: payload.firstName.trim(),
            lastName: payload.lastName.trim(),
            gender: payload.gender,
            birthday: payload.birthday,
            address: payload.address.trim(),
            contactNumber: payload.contactNumber.trim(),
            email: payload.email?.trim() || null,
            guardianName: payload.guardianName?.trim() || null,
            guardianContact: payload.guardianContact?.trim() || null,
            bloodType: payload.bloodType || null,
            isSmoker: payload.isSmoker,
            isDrinker: payload.isDrinker,
            hasSurgicalHistory: payload.hasSurgicalHistory,
            surgicalHistoryNotes: payload.surgicalHistoryNotes?.trim() || null,
            hasObHistory: payload.hasObHistory,
            obHistoryNotes: payload.obHistoryNotes?.trim() || null,
            hasSexualHistory: payload.hasSexualHistory,
            sexualHistoryNotes: payload.sexualHistoryNotes?.trim() || null,
            isHmoRegistered: payload.isHmoRegistered,
            hmoProvider: payload.hmoProvider?.trim() || null,
            hmoIdNumber: payload.hmoIdNumber?.trim() || null,
          })
          .returning();
        patientRecord = insertedPatient[0];
      }

      const existingVisits = await tx
        .select({ visitCode: visits.visitCode })
        .from(visits)
        .where(eq(visits.ownerUid, ownerUid));
      const nextVisitSeq = getNextVisitSequence(existingVisits.map((v) => v.visitCode));
      const visitCode = formatClinicCode('OPD', nextVisitSeq);

      const historySource = payload.preserveExistingProfile ? patientRecord : payload;
      const { pastMedicalHistory, personalSocialHistory } = buildVisitBaselineHistory(historySource);

      const effectiveVisitMode = payload.preserveExistingProfile
        ? patientRecord.isHmoRegistered
          ? 'HMO'
          : 'WALK_IN'
        : payload.visitMode;
      const effectiveHmoProvider =
        effectiveVisitMode === 'HMO'
          ? payload.preserveExistingProfile
            ? patientRecord.hmoProvider || 'HMO Registered'
            : payload.hmoProvider?.trim() || 'HMO Registered'
          : null;
      const effectiveHmoIdNumber =
        effectiveVisitMode === 'HMO'
          ? payload.preserveExistingProfile
            ? patientRecord.hmoIdNumber || null
            : payload.hmoIdNumber?.trim() || null
          : null;

      const insertedVisit = await tx
        .insert(visits)
        .values({
          ownerUid,
          patientId: patientRecord.id,
          visitCode,
          clinicLocation: payload.clinicLocation,
          purpose: payload.purpose,
          visitMode: effectiveVisitMode,
          hmoProvider: effectiveHmoProvider,
          hmoIdNumber: effectiveHmoIdNumber,
          status: 'Arrived',
          temperature: payload.temperature || null,
          respiratoryRate: payload.respiratoryRate || null,
          pulseRate: payload.pulseRate || null,
          systolicBp: payload.systolicBp || null,
          diastolicBp: payload.diastolicBp || null,
          heightCm: payload.heightCm || null,
          weightKg: payload.weightKg || null,
          chiefComplaints:
            payload.chiefComplaints?.trim() ||
            (payload.preserveExistingProfile
              ? 'Follow-up Check-up'
              : payload.purpose === 'APE'
                ? 'For Annual Physical Examination'
                : payload.purpose === 'PEME'
                  ? 'For Pre-Employment Medical Examination'
                  : payload.purpose === 'MED_CERT'
                    ? 'For Medical Certificate Request'
                    : 'For Internal Medicine Consultation'),
          pastMedicalHistory,
          personalSocialHistory,
        })
        .returning();

      const visitRecord = insertedVisit[0];

      if (payload.initialDocuments && payload.initialDocuments.length > 0) {
        const docsToInsert = [];
        for (const doc of payload.initialDocuments) {
          let localFilePath: string | null = null;
          let mimeType = doc.mimeType || 'image/jpeg';
          let previewDataUrl: string | null = null;

          if (doc.previewDataUrl) {
            const saved = await saveDataUrlToDisk(doc.previewDataUrl, mimeType);
            if (saved) {
              localFilePath = saved.localFilePath;
              mimeType = saved.mimeType;
            } else {
              previewDataUrl = doc.previewDataUrl;
            }
          }

          docsToInsert.push({
            ownerUid,
            patientId: patientRecord.id,
            visitId: visitRecord.id,
            documentName: doc.documentName,
            documentType: doc.documentType,
            mimeType,
            driveFileId: null,
            driveWebViewLink: null,
            localFilePath,
            previewDataUrl,
            uploadedBy: payload.uploadedBy,
          });
        }
        await tx.insert(scannedDocuments).values(docsToInsert);
      }

      return { patient: patientRecord, visit: visitRecord };
    });
  } catch (error) {
    console.error('Failed to register patient and visit:', error);
    throw new Error('Failed to save patient registration.', { cause: error });
  }
}

export async function createFollowUpVisit(
  ownerUid: string,
  patientId: number,
  payload: {
    clinicLocation?: string;
    purpose?: string;
    chiefComplaints?: string;
    temperature?: string | null;
    respiratoryRate?: string | null;
    pulseRate?: string | null;
    systolicBp?: string | null;
    diastolicBp?: string | null;
    heightCm?: string | null;
    weightKg?: string | null;
  },
) {
  const foundPatients = await db
    .select()
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.ownerUid, ownerUid)))
    .limit(1);

  if (foundPatients.length === 0) {
    throw new Error('Patient not found.');
  }

  const patient = foundPatients[0];
  const existingVisits = await db
    .select({ visitCode: visits.visitCode })
    .from(visits)
    .where(eq(visits.ownerUid, ownerUid));

  const nextVisitSeq = getNextVisitSequence(existingVisits.map((v) => v.visitCode));
  const visitCode = formatClinicCode('OPD', nextVisitSeq);
  const inserted = await db
    .insert(visits)
    .values({
      ownerUid,
      patientId: patient.id,
      visitCode,
      clinicLocation: payload.clinicLocation || 'Main Clinic — Doc Al Clinics',
      purpose: payload.purpose || 'CONSULTATION',
      visitMode: patient.isHmoRegistered ? 'HMO' : 'WALK_IN',
      hmoProvider: patient.isHmoRegistered ? patient.hmoProvider : null,
      hmoIdNumber: patient.isHmoRegistered ? patient.hmoIdNumber : null,
      status: 'In Consultation',
      temperature: payload.temperature || null,
      respiratoryRate: payload.respiratoryRate || null,
      pulseRate: payload.pulseRate || null,
      systolicBp: payload.systolicBp || null,
      diastolicBp: payload.diastolicBp || null,
      heightCm: payload.heightCm || null,
      weightKg: payload.weightKg || null,
      chiefComplaints: payload.chiefComplaints?.trim() || 'Follow-up Check-up',
    })
    .returning();

  return inserted[0];
}

export async function updateVisitClinicalNotes(
  ownerUid: string,
  visitId: number,
  updates: Partial<{
    status: string;
    temperature: string | null;
    respiratoryRate: string | null;
    pulseRate: string | null;
    systolicBp: string | null;
    diastolicBp: string | null;
    heightCm: string | null;
    weightKg: string | null;
    chiefComplaints: string | null;
    presentIllness: string | null;
    pastMedicalHistory: string | null;
    familyHistory: string | null;
    personalSocialHistory: string | null;
    physicalExamination: string | null;
    diagnosis: string | null;
    icd10: string | null;
    doctorAdvice: string | null;
    nextAppointmentDate: string | null;
  }>,
) {
  try {
    const updated = await db
      .update(visits)
      .set(updates)
      .where(and(eq(visits.id, visitId), eq(visits.ownerUid, ownerUid)))
      .returning();

    if (updated.length === 0) {
      throw new Error('Visit not found.');
    }
    return updated[0];
  } catch (error) {
    console.error('Failed to update visit notes:', error);
    throw new Error('Failed to update clinical chart.', { cause: error });
  }
}

export async function updatePatientDetails(
  ownerUid: string,
  patientId: number,
  updates: {
    firstName: string;
    lastName: string;
    gender: string;
    birthday: string;
    address: string;
    contactNumber: string;
    email?: string | null;
    guardianName?: string | null;
    guardianContact?: string | null;
    bloodType?: string | null;
    isSmoker: boolean;
    isDrinker: boolean;
    hasSurgicalHistory: boolean;
    surgicalHistoryNotes?: string | null;
    hasObHistory: boolean;
    obHistoryNotes?: string | null;
    hasSexualHistory: boolean;
    sexualHistoryNotes?: string | null;
    isHmoRegistered: boolean;
    hmoProvider?: string | null;
    hmoIdNumber?: string | null;
  },
) {
  const updated = await db
    .update(patients)
    .set({
      firstName: updates.firstName.trim(),
      lastName: updates.lastName.trim(),
      gender: updates.gender,
      birthday: updates.birthday,
      address: updates.address.trim(),
      contactNumber: updates.contactNumber.trim(),
      email: updates.email?.trim() || null,
      guardianName: updates.guardianName?.trim() || null,
      guardianContact: updates.guardianContact?.trim() || null,
      bloodType: updates.bloodType || null,
      isSmoker: updates.isSmoker,
      isDrinker: updates.isDrinker,
      hasSurgicalHistory: updates.hasSurgicalHistory,
      surgicalHistoryNotes: updates.hasSurgicalHistory ? updates.surgicalHistoryNotes?.trim() || null : null,
      hasObHistory: updates.hasObHistory,
      obHistoryNotes: updates.hasObHistory ? updates.obHistoryNotes?.trim() || null : null,
      hasSexualHistory: updates.hasSexualHistory,
      sexualHistoryNotes: updates.hasSexualHistory ? updates.sexualHistoryNotes?.trim() || null : null,
      isHmoRegistered: updates.isHmoRegistered,
      hmoProvider: updates.isHmoRegistered ? updates.hmoProvider?.trim() || 'HMO Registered' : null,
      hmoIdNumber: updates.isHmoRegistered ? updates.hmoIdNumber?.trim() || null : null,
    })
    .where(and(eq(patients.id, patientId), eq(patients.ownerUid, ownerUid)))
    .returning();

  if (updated.length === 0) {
    throw new Error('Patient record not found.');
  }
  return updated[0];
}

export async function deletePatientRecord(ownerUid: string, patientId: number): Promise<void> {
  const docs = await db
    .select({ localFilePath: scannedDocuments.localFilePath })
    .from(scannedDocuments)
    .where(and(eq(scannedDocuments.patientId, patientId), eq(scannedDocuments.ownerUid, ownerUid)));

  for (const doc of docs) {
    if (doc.localFilePath) {
      await deleteUploadedFileFromDisk(doc.localFilePath);
    }
  }

  const deleted = await db
    .delete(patients)
    .where(and(eq(patients.id, patientId), eq(patients.ownerUid, ownerUid)))
    .returning({ id: patients.id });

  if (deleted.length === 0) {
    throw new Error('Patient record not found.');
  }
}

export async function savePrescription(
  ownerUid: string,
  payload: {
    visitId: number;
    patientId: number;
    diagnosis?: string;
    otherInstructions?: string;
    items: PrescriptionLineItem[];
  },
) {
  try {
    const inserted = await db
      .insert(prescriptions)
      .values({
        ownerUid,
        visitId: payload.visitId,
        patientId: payload.patientId,
        diagnosis: payload.diagnosis || null,
        otherInstructions: payload.otherInstructions || null,
        items: payload.items,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to save prescription:', error);
    throw new Error('Failed to save prescription.', { cause: error });
  }
}

export async function updatePrescription(
  ownerUid: string,
  prescriptionId: number,
  payload: {
    diagnosis?: string;
    otherInstructions?: string;
    items: PrescriptionLineItem[];
  },
) {
  try {
    const updated = await db
      .update(prescriptions)
      .set({
        diagnosis: payload.diagnosis || null,
        otherInstructions: payload.otherInstructions || null,
        items: payload.items,
      })
      .where(and(eq(prescriptions.id, prescriptionId), eq(prescriptions.ownerUid, ownerUid)))
      .returning();
    if (updated.length === 0) {
      throw new Error('Prescription not found.');
    }
    return updated[0];
  } catch (error) {
    console.error('Failed to update prescription:', error);
    throw new Error('Failed to update prescription.', { cause: error });
  }
}

export async function deletePrescription(ownerUid: string, prescriptionId: number) {
  const deleted = await db
    .delete(prescriptions)
    .where(and(eq(prescriptions.id, prescriptionId), eq(prescriptions.ownerUid, ownerUid)))
    .returning({ id: prescriptions.id });
  if (deleted.length === 0) {
    throw new Error('Prescription not found.');
  }
}

export async function createRxTemplate(
  ownerUid: string,
  payload: {
    name: string;
    category?: string;
    diagnosis?: string;
    otherInstructions?: string;
    items: PrescriptionLineItem[];
  },
) {
  try {
    const inserted = await db
      .insert(rxTemplates)
      .values({
        ownerUid,
        name: payload.name.trim(),
        category: payload.category?.trim() || 'General',
        diagnosis: payload.diagnosis?.trim() || null,
        otherInstructions: payload.otherInstructions?.trim() || null,
        items: payload.items,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to save prefilled template:', error);
    throw new Error('Failed to save prefilled prescription template.', { cause: error });
  }
}

export async function updateRxTemplate(
  ownerUid: string,
  templateId: number,
  payload: {
    name: string;
    category?: string;
    diagnosis?: string;
    otherInstructions?: string;
    items: PrescriptionLineItem[];
  },
) {
  try {
    const updated = await db
      .update(rxTemplates)
      .set({
        name: payload.name.trim(),
        category: payload.category?.trim() || 'General',
        diagnosis: payload.diagnosis?.trim() || null,
        otherInstructions: payload.otherInstructions?.trim() || null,
        items: payload.items,
      })
      .where(and(eq(rxTemplates.id, templateId), eq(rxTemplates.ownerUid, ownerUid)))
      .returning();

    if (updated.length === 0) {
      throw new Error('Template not found.');
    }
    return updated[0];
  } catch (error) {
    console.error('Failed to update Rx template:', error);
    throw new Error('Failed to update prefilled prescription template.', { cause: error });
  }
}

export async function deleteRxTemplate(ownerUid: string, templateId: number) {
  try {
    await db
      .delete(rxTemplates)
      .where(and(eq(rxTemplates.id, templateId), eq(rxTemplates.ownerUid, ownerUid)));
  } catch (error) {
    console.error('Failed to delete Rx template:', error);
    throw new Error('Failed to delete template.', { cause: error });
  }
}

export async function issueMedicalCertificate(
  ownerUid: string,
  payload: {
    visitId: number;
    patientId: number;
    templateType: string;
    diagnosis?: string;
    recommendation?: string;
    bodyText: string;
  },
) {
  try {
    const inserted = await db
      .insert(medicalCertificates)
      .values({
        ownerUid,
        visitId: payload.visitId,
        patientId: payload.patientId,
        templateType: payload.templateType,
        diagnosis: payload.diagnosis || null,
        recommendation: payload.recommendation || null,
        bodyText: payload.bodyText,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to issue medical certificate:', error);
    throw new Error('Failed to issue medical certificate.', { cause: error });
  }
}

export async function updateMedicalCertificate(
  ownerUid: string,
  certificateId: number,
  payload: {
    templateType: string;
    diagnosis?: string;
    recommendation?: string;
    bodyText: string;
  },
) {
  try {
    const updated = await db
      .update(medicalCertificates)
      .set({
        templateType: payload.templateType,
        diagnosis: payload.diagnosis || null,
        recommendation: payload.recommendation || null,
        bodyText: payload.bodyText,
      })
      .where(
        and(eq(medicalCertificates.id, certificateId), eq(medicalCertificates.ownerUid, ownerUid)),
      )
      .returning();
    if (updated.length === 0) {
      throw new Error('Medical certificate not found.');
    }
    return updated[0];
  } catch (error) {
    console.error('Failed to update medical certificate:', error);
    throw new Error('Failed to update medical certificate.', { cause: error });
  }
}

export async function deleteMedicalCertificate(ownerUid: string, certificateId: number) {
  const deleted = await db
    .delete(medicalCertificates)
    .where(
      and(eq(medicalCertificates.id, certificateId), eq(medicalCertificates.ownerUid, ownerUid)),
    )
    .returning({ id: medicalCertificates.id });
  if (deleted.length === 0) {
    throw new Error('Medical certificate not found.');
  }
}

export async function saveScannedDocumentRecord(
  ownerUid: string,
  payload: {
    patientId: number;
    visitId?: number | null;
    documentName: string;
    documentType: string;
    mimeType: string;
    driveFileId?: string | null;
    driveWebViewLink?: string | null;
    previewDataUrl?: string | null;
    uploadedBy: string;
  },
) {
  try {
    let localFilePath: string | null = null;
    let mimeType = payload.mimeType || 'image/jpeg';
    let previewDataUrl: string | null = null;

    if (payload.previewDataUrl) {
      const saved = await saveDataUrlToDisk(payload.previewDataUrl, mimeType);
      if (saved) {
        localFilePath = saved.localFilePath;
        mimeType = saved.mimeType;
      } else {
        previewDataUrl = payload.previewDataUrl;
      }
    }

    const inserted = await db
      .insert(scannedDocuments)
      .values({
        ownerUid,
        patientId: payload.patientId,
        visitId: payload.visitId ?? null,
        documentName: payload.documentName,
        documentType: payload.documentType,
        mimeType,
        driveFileId: null,
        driveWebViewLink: null,
        localFilePath,
        previewDataUrl,
        uploadedBy: payload.uploadedBy,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Failed to save scanned document record:', error);
    throw new Error('Failed to record scanned document.', { cause: error });
  }
}

export async function deleteScannedDocumentRecord(ownerUid: string, documentId: number) {
  try {
    const deleted = await db
      .delete(scannedDocuments)
      .where(and(eq(scannedDocuments.id, documentId), eq(scannedDocuments.ownerUid, ownerUid)))
      .returning();
    if (deleted[0]?.localFilePath) {
      await deleteUploadedFileFromDisk(deleted[0].localFilePath);
    }
    return deleted[0] ?? null;
  } catch (error) {
    console.error('Failed to delete scanned document record:', error);
    throw new Error('Failed to delete scanned document.', { cause: error });
  }
}

export async function getInventoryData(ownerUid: string) {
  try {
    await ensureClinicSchema();
    let medRows = await db
      .select()
      .from(medicines)
      .where(eq(medicines.ownerUid, ownerUid))
      .orderBy(medicines.name);

    const [batchRows, auditRows, dispenseRows, receiptRows, receiptItemRows] = await Promise.all([
      db
        .select()
        .from(medicineBatches)
        .where(eq(medicineBatches.ownerUid, ownerUid))
        .orderBy(medicineBatches.expiryDate),
      db
        .select()
        .from(inventoryAudits)
        .where(eq(inventoryAudits.ownerUid, ownerUid))
        .orderBy(desc(inventoryAudits.createdAt)),
      db
        .select()
        .from(dispenseRecords)
        .where(eq(dispenseRecords.ownerUid, ownerUid))
        .orderBy(desc(dispenseRecords.dispensedAt)),
      db
        .select()
        .from(stockReceipts)
        .where(eq(stockReceipts.ownerUid, ownerUid))
        .orderBy(desc(stockReceipts.createdAt)),
      db
        .select()
        .from(stockReceiptItems)
        .where(eq(stockReceiptItems.ownerUid, ownerUid))
        .orderBy(asc(stockReceiptItems.id)),
    ]);

    if (medRows.length === 0 && receiptRows.length === 0 && dispenseRows.length === 0) {
      medRows = await db
        .insert(medicines)
        .values(
          DEFAULT_MEDICINES.map((med) => ({
            ownerUid,
            name: med.name,
            genericName: med.genericName,
            form: med.form,
            unit: med.unit,
            defaultFrequency: med.defaultFrequency,
            reorderLevel: med.reorderLevel,
          })),
        )
        .returning();
      medRows.sort((a, b) => a.name.localeCompare(b.name));
    }

    const itemsByReceipt = new Map<number, typeof receiptItemRows>();
    for (const item of receiptItemRows) {
      const list = itemsByReceipt.get(item.receiptId) ?? [];
      list.push(item);
      itemsByReceipt.set(item.receiptId, list);
    }

    const enrichedReceipts = receiptRows.map((rec) => ({
      ...rec,
      items: itemsByReceipt.get(rec.id) ?? [],
    }));

    return {
      medicines: medRows,
      batches: batchRows,
      audits: auditRows,
      dispenseRecords: dispenseRows,
      stockReceipts: enrichedReceipts,
    };
  } catch (error) {
    console.error('Failed to fetch medicine inventory:', error);
    throw new Error('Failed to load medicine inventory.', { cause: error });
  }
}

export async function postBatchStockReceipt(
  ownerUid: string,
  payload: {
    docNumber?: string;
    receiptDate: string;
    supplier?: string;
    referenceNo?: string;
    remarks?: string;
    receivedBy: string;
    items: Array<{
      medicineId: number;
      batchNumber: string;
      quantity: number;
      expiryDate: string;
    }>;
  },
) {
  try {
    return await db.transaction(async (tx) => {
      const existingReceipts = await tx
        .select({ id: stockReceipts.id })
        .from(stockReceipts)
        .where(eq(stockReceipts.ownerUid, ownerUid));

      const year = new Date().getFullYear();
      const docNumber =
        payload.docNumber?.trim() ||
        `GR-${year}-${String(existingReceipts.length + 1).padStart(4, '0')}`;

      const insertedReceipt = await tx
        .insert(stockReceipts)
        .values({
          ownerUid,
          docNumber,
          receiptDate: payload.receiptDate,
          supplier: payload.supplier?.trim() || null,
          referenceNo: payload.referenceNo?.trim() || null,
          status: 'Posted',
          remarks: payload.remarks?.trim() || null,
          receivedBy: payload.receivedBy,
        })
        .returning();

      const receipt = insertedReceipt[0];
      const createdItems = [];

      for (const item of payload.items) {
        const medRows = await tx
          .select()
          .from(medicines)
          .where(and(eq(medicines.id, item.medicineId), eq(medicines.ownerUid, ownerUid)))
          .limit(1);

        if (medRows.length === 0) {
          throw new Error(`Medicine #${item.medicineId} not found.`);
        }
        const med = medRows[0];

        const batch = await tx
          .insert(medicineBatches)
          .values({
            ownerUid,
            medicineId: med.id,
            batchNumber: item.batchNumber.trim(),
            quantityInitial: item.quantity,
            quantityRemaining: item.quantity,
            expiryDate: item.expiryDate,
            supplier: payload.supplier?.trim() || null,
          })
          .returning();

        const recItem = await tx
          .insert(stockReceiptItems)
          .values({
            ownerUid,
            receiptId: receipt.id,
            medicineId: med.id,
            medicineName: med.name,
            batchNumber: item.batchNumber.trim(),
            quantity: item.quantity,
            expiryDate: item.expiryDate,
          })
          .returning();

        createdItems.push(recItem[0]);

        await tx.insert(inventoryAudits).values({
          ownerUid,
          medicineId: med.id,
          batchId: batch[0].id,
          actionType: 'RECEIVED',
          quantityChange: item.quantity,
          previousQty: 0,
          newQty: item.quantity,
          notes: `${docNumber}${payload.remarks ? ` — ${payload.remarks.trim()}` : ''}`,
          performedBy: payload.receivedBy,
        });
      }

      return { ...receipt, items: createdItems };
    });
  } catch (error) {
    console.error('Failed to post batch stock-in receipt:', error);
    const msg = error instanceof Error ? error.message : 'Failed to post batch stock-in.';
    throw new Error(msg, { cause: error });
  }
}

export async function createMedicineWithOptionalBatch(
  ownerUid: string,
  payload: {
    name: string;
    genericName?: string;
    form: string;
    unit: string;
    defaultFrequency?: string | null;
    reorderLevel: number;
    initialBatch?: {
      batchNumber: string;
      quantity: number;
      expiryDate: string;
      supplier?: string;
    } | null;
    performedBy: string;
  },
) {
  try {
    await ensureClinicSchema();
    return await db.transaction(async (tx) => {
      const insertedMed = await tx
        .insert(medicines)
        .values({
          ownerUid,
          name: payload.name.trim(),
          genericName: payload.genericName?.trim() || null,
          form: payload.form.trim(),
          unit: payload.unit.trim(),
          defaultFrequency: payload.defaultFrequency?.trim() || null,
          reorderLevel: payload.reorderLevel,
        })
        .returning();

      const med = insertedMed[0];

      if (payload.initialBatch && payload.initialBatch.quantity > 0) {
        const insertedBatch = await tx
          .insert(medicineBatches)
          .values({
            ownerUid,
            medicineId: med.id,
            batchNumber: payload.initialBatch.batchNumber.trim(),
            quantityInitial: payload.initialBatch.quantity,
            quantityRemaining: payload.initialBatch.quantity,
            expiryDate: payload.initialBatch.expiryDate,
            supplier: payload.initialBatch.supplier?.trim() || null,
          })
          .returning();

        await tx.insert(inventoryAudits).values({
          ownerUid,
          medicineId: med.id,
          batchId: insertedBatch[0].id,
          actionType: 'RECEIVED',
          quantityChange: payload.initialBatch.quantity,
          previousQty: 0,
          newQty: payload.initialBatch.quantity,
          notes: `Initial stock received (${payload.initialBatch.batchNumber})`,
          performedBy: payload.performedBy,
        });
      }

      return med;
    });
  } catch (error) {
    console.error('Failed to create medicine:', error);
    throw new Error('Failed to add medicine to inventory.', { cause: error });
  }
}

export async function updateMedicineDetails(
  ownerUid: string,
  medicineId: number,
  payload: {
    name: string;
    genericName?: string | null;
    form: string;
    unit: string;
    defaultFrequency?: string | null;
    reorderLevel: number;
  },
) {
  try {
    await ensureClinicSchema();
    const updated = await db
      .update(medicines)
      .set({
        name: payload.name.trim(),
        genericName: payload.genericName?.trim() || null,
        form: payload.form.trim(),
        unit: payload.unit.trim(),
        defaultFrequency: payload.defaultFrequency?.trim() || null,
        reorderLevel: Math.max(1, Number(payload.reorderLevel) || 20),
      })
      .where(and(eq(medicines.id, medicineId), eq(medicines.ownerUid, ownerUid)))
      .returning();

    if (updated.length === 0) {
      throw new Error('Medicine not found.');
    }
    return updated[0];
  } catch (error) {
    console.error('Failed to update medicine:', error);
    const msg = error instanceof Error ? error.message : 'Failed to update medicine.';
    throw new Error(msg, { cause: error });
  }
}

export async function deleteMedicineRecord(ownerUid: string, medicineId: number) {
  try {
    await ensureClinicSchema();
    const deleted = await db
      .delete(medicines)
      .where(and(eq(medicines.id, medicineId), eq(medicines.ownerUid, ownerUid)))
      .returning({ id: medicines.id });

    if (deleted.length === 0) {
      throw new Error('Medicine not found.');
    }
    return deleted[0];
  } catch (error) {
    console.error('Failed to delete medicine:', error);
    const msg = error instanceof Error ? error.message : 'Failed to delete medicine.';
    throw new Error(msg, { cause: error });
  }
}

export async function receiveMedicineStock(
  ownerUid: string,
  payload: {
    medicineId: number;
    batchNumber: string;
    quantity: number;
    expiryDate: string;
    supplier?: string;
    notes?: string;
    performedBy: string;
  },
) {
  try {
    return await db.transaction(async (tx) => {
      const batch = await tx
        .insert(medicineBatches)
        .values({
          ownerUid,
          medicineId: payload.medicineId,
          batchNumber: payload.batchNumber.trim(),
          quantityInitial: payload.quantity,
          quantityRemaining: payload.quantity,
          expiryDate: payload.expiryDate,
          supplier: payload.supplier?.trim() || null,
        })
        .returning();

      await tx.insert(inventoryAudits).values({
        ownerUid,
        medicineId: payload.medicineId,
        batchId: batch[0].id,
        actionType: 'RECEIVED',
        quantityChange: payload.quantity,
        previousQty: 0,
        newQty: payload.quantity,
        notes: payload.notes?.trim() || `Received batch ${payload.batchNumber}`,
        performedBy: payload.performedBy,
      });

      return batch[0];
    });
  } catch (error) {
    console.error('Failed to receive stock:', error);
    throw new Error('Failed to record received stock.', { cause: error });
  }
}

export async function recountBatchStock(
  ownerUid: string,
  payload: {
    batchId: number;
    countedQty: number;
    notes?: string;
    performedBy: string;
  },
) {
  try {
    return await db.transaction(async (tx) => {
      const found = await tx
        .select()
        .from(medicineBatches)
        .where(and(eq(medicineBatches.id, payload.batchId), eq(medicineBatches.ownerUid, ownerUid)));

      if (found.length === 0) {
        throw new Error('Batch not found.');
      }

      const batch = found[0];
      const previousQty = batch.quantityRemaining;
      const newQty = Math.max(0, payload.countedQty);

      const updated = await tx
        .update(medicineBatches)
        .set({ quantityRemaining: newQty })
        .where(and(eq(medicineBatches.id, batch.id), eq(medicineBatches.ownerUid, ownerUid)))
        .returning();

      await tx.insert(inventoryAudits).values({
        ownerUid,
        medicineId: batch.medicineId,
        batchId: batch.id,
        actionType: 'RECOUNT',
        quantityChange: newQty - previousQty,
        previousQty,
        newQty,
        notes: payload.notes?.trim() || `Physical recount on batch ${batch.batchNumber}`,
        performedBy: payload.performedBy,
      });

      return updated[0];
    });
  } catch (error) {
    console.error('Failed to recount stock:', error);
    throw new Error('Failed to record stock recount.', { cause: error });
  }
}

export async function dispenseMedicine(
  ownerUid: string,
  payload: {
    patientId?: number | null;
    visitId?: number | null;
    patientName: string;
    medicineId: number;
    quantity: number;
    instructions?: string;
    dispensedBy: string;
  },
) {
  try {
    return await db.transaction(async (tx) => {
      const medRows = await tx
        .select()
        .from(medicines)
        .where(and(eq(medicines.id, payload.medicineId), eq(medicines.ownerUid, ownerUid)));

      if (medRows.length === 0) {
        throw new Error('Medicine not found.');
      }
      const med = medRows[0];

      const batches = await tx
        .select()
        .from(medicineBatches)
        .where(and(eq(medicineBatches.medicineId, med.id), eq(medicineBatches.ownerUid, ownerUid)));

      const plan = planFefoDeduction(
        batches.map((b) => ({
          id: b.id,
          batchNumber: b.batchNumber,
          quantityRemaining: b.quantityRemaining,
          expiryDate: b.expiryDate,
        })),
        payload.quantity,
      );

      if (plan.shortfall > 0) {
        throw new Error(`Insufficient non-expired stock for ${med.name}. Available: ${plan.totalDeducted}.`);
      }

      const createdRecords = [];
      for (const step of plan.deductions) {
        await tx
          .update(medicineBatches)
          .set({ quantityRemaining: step.remainingAfter })
          .where(and(eq(medicineBatches.id, step.batchId), eq(medicineBatches.ownerUid, ownerUid)));

        const rec = await tx
          .insert(dispenseRecords)
          .values({
            ownerUid,
            patientId: payload.patientId ?? null,
            visitId: payload.visitId ?? null,
            patientName: payload.patientName.trim(),
            medicineId: med.id,
            medicineName: med.name,
            batchId: step.batchId,
            batchNumber: step.batchNumber,
            quantity: step.deductedQty,
            instructions: payload.instructions?.trim() || null,
            dispensedBy: payload.dispensedBy,
          })
          .returning();

        createdRecords.push(rec[0]);

        await tx.insert(inventoryAudits).values({
          ownerUid,
          medicineId: med.id,
          batchId: step.batchId,
          actionType: 'DISPENSE',
          quantityChange: -step.deductedQty,
          previousQty: step.remainingAfter + step.deductedQty,
          newQty: step.remainingAfter,
          notes: `Dispensed to ${payload.patientName}`,
          performedBy: payload.dispensedBy,
        });
      }

      return createdRecords;
    });
  } catch (error) {
    console.error('Failed to dispense medicine:', error);
    const msg = error instanceof Error ? error.message : 'Failed to dispense medicine.';
    throw new Error(msg, { cause: error });
  }
}

export async function dispenseMedicineBatch(
  ownerUid: string,
  payload: {
    patientId?: number | null;
    visitId?: number | null;
    patientName: string;
    dispensedBy: string;
    items: Array<{
      medicineId: number;
      quantity: number;
      instructions?: string;
    }>;
  },
) {
  try {
    return await db.transaction(async (tx) => {
      const createdRecords = [];

      for (const item of payload.items) {
        const medRows = await tx
          .select()
          .from(medicines)
          .where(and(eq(medicines.id, item.medicineId), eq(medicines.ownerUid, ownerUid)));

        if (medRows.length === 0) {
          throw new Error(`Medicine #${item.medicineId} not found.`);
        }
        const med = medRows[0];

        const batches = await tx
          .select()
          .from(medicineBatches)
          .where(and(eq(medicineBatches.medicineId, med.id), eq(medicineBatches.ownerUid, ownerUid)));

        const plan = planFefoDeduction(
          batches.map((b) => ({
            id: b.id,
            batchNumber: b.batchNumber,
            quantityRemaining: b.quantityRemaining,
            expiryDate: b.expiryDate,
          })),
          item.quantity,
        );

        if (plan.shortfall > 0) {
          throw new Error(
            `Insufficient non-expired stock for ${med.name}. Available: ${plan.totalDeducted}.`,
          );
        }

        for (const step of plan.deductions) {
          await tx
            .update(medicineBatches)
            .set({ quantityRemaining: step.remainingAfter })
            .where(and(eq(medicineBatches.id, step.batchId), eq(medicineBatches.ownerUid, ownerUid)));

          const rec = await tx
            .insert(dispenseRecords)
            .values({
              ownerUid,
              patientId: payload.patientId ?? null,
              visitId: payload.visitId ?? null,
              patientName: payload.patientName.trim(),
              medicineId: med.id,
              medicineName: med.name,
              batchId: step.batchId,
              batchNumber: step.batchNumber,
              quantity: step.deductedQty,
              instructions: item.instructions?.trim() || null,
              dispensedBy: payload.dispensedBy,
            })
            .returning();

          createdRecords.push(rec[0]);

          await tx.insert(inventoryAudits).values({
            ownerUid,
            medicineId: med.id,
            batchId: step.batchId,
            actionType: 'DISPENSE',
            quantityChange: -step.deductedQty,
            previousQty: step.remainingAfter + step.deductedQty,
            newQty: step.remainingAfter,
            notes: `Dispensed to ${payload.patientName.trim()}`,
            performedBy: payload.dispensedBy,
          });
        }
      }

      return createdRecords;
    });
  } catch (error) {
    console.error('Failed to batch dispense medicine:', error);
    const msg = error instanceof Error ? error.message : 'Failed to dispense medicines.';
    throw new Error(msg, { cause: error });
  }
}

export async function upsertEmailReminder(
  ownerUid: string,
  payload: {
    patientId: number;
    visitId?: number | null;
    recipientEmail: string;
    clinicLocation?: string | null;
    appointmentDate: string;
    scheduledSendDate?: string | null;
    chiefComplaints?: string | null;
    doctorNote?: string | null;
    status?: string;
  },
) {
  const foundPatients = await db
    .select()
    .from(patients)
    .where(and(eq(patients.id, payload.patientId), eq(patients.ownerUid, ownerUid)))
    .limit(1);

  if (foundPatients.length === 0) {
    throw new Error('Patient record not found.');
  }

  const patient = foundPatients[0];
  const patientName = `${patient.firstName} ${patient.lastName}`.trim();
  const recipientEmail = payload.recipientEmail.trim();
  const appointmentDate = payload.appointmentDate.trim();
  const scheduledSendDate =
    payload.scheduledSendDate?.trim() || computeDefaultReminderSendDate(appointmentDate, 1) || appointmentDate;
  const clinicLocation = payload.clinicLocation?.trim() || 'Main Clinic — Doc Al Clinics';
  const chiefComplaints = payload.chiefComplaints?.trim() || null;
  const doctorNote = payload.doctorNote?.trim() || null;

  const clinicProfile = await getPublicClinicProfile(ownerUid);
  const built = buildAppointmentReminderEmail({
    patientName,
    appointmentDate,
    clinicLocation,
    chiefComplaints,
    doctorNote,
    clinicProfile,
  });

  if (payload.visitId) {
    await db
      .update(visits)
      .set({ nextAppointmentDate: appointmentDate })
      .where(and(eq(visits.id, payload.visitId), eq(visits.ownerUid, ownerUid)));
  }

  if (!patient.email && recipientEmail) {
    await db
      .update(patients)
      .set({ email: recipientEmail })
      .where(and(eq(patients.id, patient.id), eq(patients.ownerUid, ownerUid)));
  }

  if (payload.visitId) {
    const existing = await db
      .select()
      .from(emailReminders)
      .where(
        and(
          eq(emailReminders.ownerUid, ownerUid),
          eq(emailReminders.visitId, payload.visitId),
        ),
      )
      .limit(1);

    if (existing.length > 0 && existing[0].status !== 'Sent') {
      const updated = await db
        .update(emailReminders)
        .set({
          patientName,
          recipientEmail,
          clinicLocation,
          appointmentDate,
          scheduledSendDate,
          chiefComplaints,
          doctorNote,
          subject: built.subject,
          status: payload.status || 'Scheduled',
          errorMessage: null,
          updatedAt: new Date(),
        })
        .where(eq(emailReminders.id, existing[0].id))
        .returning();
      return updated[0];
    }
  }

  const inserted = await db
    .insert(emailReminders)
    .values({
      ownerUid,
      patientId: patient.id,
      visitId: payload.visitId ?? null,
      patientName,
      recipientEmail,
      clinicLocation,
      appointmentDate,
      scheduledSendDate,
      chiefComplaints,
      doctorNote,
      subject: built.subject,
      status: payload.status || 'Scheduled',
    })
    .returning();

  return inserted[0];
}

export async function updateEmailReminder(
  ownerUid: string,
  reminderId: number,
  updates: {
    recipientEmail?: string;
    clinicLocation?: string;
    appointmentDate?: string;
    scheduledSendDate?: string;
    chiefComplaints?: string | null;
    doctorNote?: string | null;
    status?: string;
  },
) {
  const existingRows = await db
    .select()
    .from(emailReminders)
    .where(and(eq(emailReminders.id, reminderId), eq(emailReminders.ownerUid, ownerUid)))
    .limit(1);

  if (existingRows.length === 0) {
    throw new Error('Email reminder not found.');
  }
  const current = existingRows[0];

  const appointmentDate = updates.appointmentDate?.trim() || current.appointmentDate;
  const scheduledSendDate =
    updates.scheduledSendDate?.trim() ||
    current.scheduledSendDate ||
    computeDefaultReminderSendDate(appointmentDate, 1);
  const clinicLocation = updates.clinicLocation?.trim() || current.clinicLocation;
  const chiefComplaints =
    updates.chiefComplaints !== undefined
      ? updates.chiefComplaints?.trim() || null
      : current.chiefComplaints;
  const doctorNote =
    updates.doctorNote !== undefined ? updates.doctorNote?.trim() || null : current.doctorNote;
  const recipientEmail = updates.recipientEmail?.trim() || current.recipientEmail;
  const status = updates.status?.trim() || current.status;

  const clinicProfile = await getPublicClinicProfile(ownerUid);
  const built = buildAppointmentReminderEmail({
    patientName: current.patientName,
    appointmentDate,
    clinicLocation,
    chiefComplaints,
    doctorNote,
    clinicProfile,
  });

  if (current.visitId && updates.appointmentDate) {
    await db
      .update(visits)
      .set({ nextAppointmentDate: appointmentDate })
      .where(and(eq(visits.id, current.visitId), eq(visits.ownerUid, ownerUid)));
  }

  const updated = await db
    .update(emailReminders)
    .set({
      recipientEmail,
      clinicLocation,
      appointmentDate,
      scheduledSendDate,
      chiefComplaints,
      doctorNote,
      subject: built.subject,
      status,
      errorMessage: status === 'Scheduled' ? null : current.errorMessage,
      updatedAt: new Date(),
    })
    .where(and(eq(emailReminders.id, reminderId), eq(emailReminders.ownerUid, ownerUid)))
    .returning();

  return updated[0];
}

export async function sendEmailReminderById(ownerUid: string, reminderId: number) {
  const existingRows = await db
    .select()
    .from(emailReminders)
    .where(and(eq(emailReminders.id, reminderId), eq(emailReminders.ownerUid, ownerUid)))
    .limit(1);

  if (existingRows.length === 0) {
    throw new Error('Email reminder not found.');
  }

  const reminder = existingRows[0];
  const [smtpConfig, clinicProfile] = await Promise.all([
    getEffectiveSmtpOverride(ownerUid),
    getPublicClinicProfile(ownerUid),
  ]);
  const delivery = await sendAppointmentReminderViaSmtp({
    recipientEmail: reminder.recipientEmail,
    patientName: reminder.patientName,
    appointmentDate: reminder.appointmentDate,
    clinicLocation: reminder.clinicLocation,
    chiefComplaints: reminder.chiefComplaints,
    doctorNote: reminder.doctorNote,
    smtpConfig,
    clinicProfile,
  });

  const nextStatus = delivery.sent ? 'Sent' : 'Failed';
  const updated = await db
    .update(emailReminders)
    .set({
      subject: delivery.subject,
      status: nextStatus,
      sentAt: delivery.sent ? new Date() : reminder.sentAt,
      errorMessage: delivery.sent ? null : delivery.errorMessage || 'Email delivery failed.',
      updatedAt: new Date(),
    })
    .where(eq(emailReminders.id, reminder.id))
    .returning();

  return {
    reminder: updated[0],
    sent: delivery.sent,
    configured: delivery.configured,
    errorMessage: delivery.errorMessage ?? null,
  };
}

export async function deleteEmailReminder(ownerUid: string, reminderId: number) {
  const deleted = await db
    .delete(emailReminders)
    .where(and(eq(emailReminders.id, reminderId), eq(emailReminders.ownerUid, ownerUid)))
    .returning({ id: emailReminders.id });

  if (deleted.length === 0) {
    throw new Error('Email reminder not found.');
  }
}

export async function processDueEmailReminders(): Promise<number> {
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
  }).format(new Date());

  const dueRows = await db
    .select()
    .from(emailReminders)
    .where(
      and(
        eq(emailReminders.status, 'Scheduled'),
        lte(emailReminders.scheduledSendDate, todayStr),
      ),
    );

  let sentCount = 0;
  for (const row of dueRows) {
    const smtpConfig = await getEffectiveSmtpOverride(row.ownerUid);
    if (!getSmtpStatus(smtpConfig).configured) continue;
    const res = await sendEmailReminderById(row.ownerUid, row.id);
    if (res.sent) sentCount += 1;
  }
  return sentCount;
}

