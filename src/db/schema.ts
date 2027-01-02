import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface PrescriptionLineItem {
  medicineName: string;
  frequency: string;
  quantity: string;
  quantityUnit?: string;
  medicineId?: number | null;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  passwordHash: text('password_hash'),
  role: text('role').default('doctor').notNull(), // 'admin' | 'doctor'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const patients = pgTable('patients', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  mrn: text('mrn').notNull(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  gender: text('gender').notNull(),
  birthday: text('birthday').notNull(),
  address: text('address').notNull(),
  contactNumber: text('contact_number').notNull(),
  email: text('email'),
  guardianName: text('guardian_name'),
  guardianContact: text('guardian_contact'),
  bloodType: text('blood_type'),
  isSmoker: boolean('is_smoker').default(false).notNull(),
  isDrinker: boolean('is_drinker').default(false).notNull(),
  hasSurgicalHistory: boolean('has_surgical_history').default(false).notNull(),
  surgicalHistoryNotes: text('surgical_history_notes'),
  hasObHistory: boolean('has_ob_history').default(false).notNull(),
  obHistoryNotes: text('ob_history_notes'),
  hasSexualHistory: boolean('has_sexual_history').default(false).notNull(),
  sexualHistoryNotes: text('sexual_history_notes'),
  isHmoRegistered: boolean('is_hmo_registered').default(false).notNull(),
  hmoProvider: text('hmo_provider'),
  hmoIdNumber: text('hmo_id_number'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const visits = pgTable('visits', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  patientId: integer('patient_id')
    .references(() => patients.id, { onDelete: 'cascade' })
    .notNull(),
  visitCode: text('visit_code').notNull(),
  clinicLocation: text('clinic_location').notNull(),
  purpose: text('purpose').notNull(), // CONSULTATION | PEME | APE | MED_CERT
  visitMode: text('visit_mode').notNull(), // WALK_IN | HMO
  hmoProvider: text('hmo_provider'),
  hmoIdNumber: text('hmo_id_number'),
  status: text('status').notNull(), // Registered | Arrived | In Consultation | Consultation Completed
  temperature: text('temperature'),
  respiratoryRate: text('respiratory_rate'),
  pulseRate: text('pulse_rate'),
  systolicBp: text('systolic_bp'),
  diastolicBp: text('diastolic_bp'),
  heightCm: text('height_cm'),
  weightKg: text('weight_kg'),
  chiefComplaints: text('chief_complaints'),
  presentIllness: text('present_illness'),
  pastMedicalHistory: text('past_medical_history'),
  familyHistory: text('family_history'),
  personalSocialHistory: text('personal_social_history'),
  physicalExamination: text('physical_examination'),
  diagnosis: text('diagnosis'),
  icd10: text('icd10'),
  doctorAdvice: text('doctor_advice'),
  nextAppointmentDate: text('next_appointment_date'),
  visitDate: timestamp('visit_date').defaultNow().notNull(),
});

export const prescriptions = pgTable('prescriptions', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  visitId: integer('visit_id')
    .references(() => visits.id, { onDelete: 'cascade' })
    .notNull(),
  patientId: integer('patient_id')
    .references(() => patients.id, { onDelete: 'cascade' })
    .notNull(),
  diagnosis: text('diagnosis'),
  otherInstructions: text('other_instructions'),
  items: jsonb('items').$type<PrescriptionLineItem[]>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rxTemplates = pgTable('rx_templates', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  name: text('name').notNull(),
  category: text('category'),
  diagnosis: text('diagnosis'),
  otherInstructions: text('other_instructions'),
  items: jsonb('items').$type<PrescriptionLineItem[]>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medicalCertificates = pgTable('medical_certificates', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  visitId: integer('visit_id')
    .references(() => visits.id, { onDelete: 'cascade' })
    .notNull(),
  patientId: integer('patient_id')
    .references(() => patients.id, { onDelete: 'cascade' })
    .notNull(),
  templateType: text('template_type').notNull(),
  diagnosis: text('diagnosis'),
  recommendation: text('recommendation'),
  bodyText: text('body_text').notNull(),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
});

export const scannedDocuments = pgTable('scanned_documents', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  patientId: integer('patient_id')
    .references(() => patients.id, { onDelete: 'cascade' })
    .notNull(),
  visitId: integer('visit_id').references(() => visits.id, { onDelete: 'set null' }),
  documentName: text('document_name').notNull(),
  documentType: text('document_type').notNull(),
  mimeType: text('mime_type').notNull(),
  driveFileId: text('drive_file_id'),
  driveWebViewLink: text('drive_web_view_link'),
  localFilePath: text('local_file_path'),
  previewDataUrl: text('preview_data_url'),
  uploadedBy: text('uploaded_by').notNull(),
  uploadedAt: timestamp('uploaded_at').defaultNow().notNull(),
});

export const medicines = pgTable('medicines', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  name: text('name').notNull(),
  genericName: text('generic_name'),
  form: text('form').notNull(),
  unit: text('unit').notNull(),
  defaultFrequency: text('default_frequency'),
  reorderLevel: integer('reorder_level').default(20).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medicineBatches = pgTable('medicine_batches', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  medicineId: integer('medicine_id')
    .references(() => medicines.id, { onDelete: 'cascade' })
    .notNull(),
  batchNumber: text('batch_number').notNull(),
  quantityInitial: integer('quantity_initial').notNull(),
  quantityRemaining: integer('quantity_remaining').notNull(),
  expiryDate: text('expiry_date').notNull(),
  supplier: text('supplier'),
  receivedAt: timestamp('received_at').defaultNow().notNull(),
});

export const inventoryAudits = pgTable('inventory_audits', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  medicineId: integer('medicine_id')
    .references(() => medicines.id, { onDelete: 'cascade' })
    .notNull(),
  batchId: integer('batch_id').references(() => medicineBatches.id, { onDelete: 'set null' }),
  actionType: text('action_type').notNull(), // RECEIVED | RECOUNT | DISPENSE | ADJUSTMENT
  quantityChange: integer('quantity_change').notNull(),
  previousQty: integer('previous_qty').notNull(),
  newQty: integer('new_qty').notNull(),
  notes: text('notes'),
  performedBy: text('performed_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dispenseRecords = pgTable('dispense_records', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  patientId: integer('patient_id').references(() => patients.id, { onDelete: 'set null' }),
  visitId: integer('visit_id').references(() => visits.id, { onDelete: 'set null' }),
  patientName: text('patient_name').notNull(),
  medicineId: integer('medicine_id')
    .references(() => medicines.id, { onDelete: 'cascade' })
    .notNull(),
  medicineName: text('medicine_name').notNull(),
  batchId: integer('batch_id').references(() => medicineBatches.id, { onDelete: 'set null' }),
  batchNumber: text('batch_number'),
  quantity: integer('quantity').notNull(),
  instructions: text('instructions'),
  dispensedBy: text('dispensed_by').notNull(),
  dispensedAt: timestamp('dispensed_at').defaultNow().notNull(),
});

export const stockReceipts = pgTable('stock_receipts', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  docNumber: text('doc_number').notNull(),
  receiptDate: text('receipt_date').notNull(),
  supplier: text('supplier'),
  referenceNo: text('reference_no'),
  status: text('status').default('Posted').notNull(),
  remarks: text('remarks'),
  receivedBy: text('received_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stockReceiptItems = pgTable('stock_receipt_items', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  receiptId: integer('receipt_id')
    .references(() => stockReceipts.id, { onDelete: 'cascade' })
    .notNull(),
  medicineId: integer('medicine_id')
    .references(() => medicines.id, { onDelete: 'cascade' })
    .notNull(),
  medicineName: text('medicine_name').notNull(),
  batchNumber: text('batch_number').notNull(),
  quantity: integer('quantity').notNull(),
  expiryDate: text('expiry_date').notNull(),
});

export const emailReminders = pgTable('email_reminders', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull(),
  patientId: integer('patient_id')
    .references(() => patients.id, { onDelete: 'cascade' })
    .notNull(),
  visitId: integer('visit_id').references(() => visits.id, { onDelete: 'set null' }),
  patientName: text('patient_name').notNull(),
  recipientEmail: text('recipient_email').notNull(),
  clinicLocation: text('clinic_location').notNull(),
  appointmentDate: text('appointment_date').notNull(),
  scheduledSendDate: text('scheduled_send_date').notNull(),
  chiefComplaints: text('chief_complaints'),
  doctorNote: text('doctor_note'),
  subject: text('subject').notNull(),
  status: text('status').default('Scheduled').notNull(), // Scheduled | Sent | Cancelled | Failed
  sentAt: timestamp('sent_at'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export interface ClinicBranchSetting {
  id: string;
  name: string;
  address: string;
  schedule: string;
}

export const clinicSettings = pgTable('clinic_settings', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid').notNull().unique(),
  clinicName: text('clinic_name').notNull(),
  doctorName: text('doctor_name').notNull(),
  doctorCredentials: text('doctor_credentials').notNull(),
  doctorSpecialty: text('doctor_specialty').notNull(),
  doctorLicenseNumber: text('doctor_license_number').default('').notNull(),
  clinicCity: text('clinic_city').notNull(),
  clinics: jsonb('clinics').$type<ClinicBranchSetting[]>().notNull(),
  smtpHost: text('smtp_host'),
  smtpPort: integer('smtp_port').default(587),
  smtpSecure: boolean('smtp_secure').default(false).notNull(),
  smtpUser: text('smtp_user'),
  smtpPass: text('smtp_pass'),
  smtpFrom: text('smtp_from'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
