export interface PrescriptionLineItem {
  medicineName: string;
  frequency: string;
  quantity: string;
  quantityUnit?: string;
  medicineId?: number | null;
}

export interface PatientRecord {
  id: number;
  ownerUid: string;
  mrn: string;
  firstName: string;
  lastName: string;
  gender: 'Male' | 'Female' | string;
  birthday: string;
  address: string;
  contactNumber: string;
  email: string | null;
  guardianName: string | null;
  guardianContact: string | null;
  bloodType: string | null;
  isSmoker: boolean;
  isDrinker: boolean;
  hasSurgicalHistory: boolean;
  surgicalHistoryNotes: string | null;
  hasObHistory: boolean;
  obHistoryNotes: string | null;
  hasSexualHistory: boolean;
  sexualHistoryNotes: string | null;
  isHmoRegistered: boolean;
  hmoProvider: string | null;
  hmoIdNumber: string | null;
  createdAt: string;
}

export interface ClinicAccountUser {
  uid: string;
  email: string;
  displayName: string | null;
  role: 'admin' | 'doctor' | string;
  createdAt?: string;
}

export interface VisitRecord {
  id: number;
  ownerUid: string;
  patientId: number;
  visitCode: string;
  clinicLocation: string;
  purpose: 'CONSULTATION' | 'PEME' | 'APE' | 'MED_CERT' | string;
  visitMode: 'WALK_IN' | 'HMO' | string;
  hmoProvider: string | null;
  hmoIdNumber: string | null;
  status: 'Registered' | 'Arrived' | 'In Consultation' | 'Consultation Completed' | string;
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
  visitDate: string;
}

export interface PrescriptionRecord {
  id: number;
  ownerUid: string;
  visitId: number;
  patientId: number;
  diagnosis: string | null;
  otherInstructions: string | null;
  items: PrescriptionLineItem[];
  createdAt: string;
}

export interface RxTemplateRecord {
  id: number;
  ownerUid: string;
  name: string;
  category: string | null;
  diagnosis: string | null;
  otherInstructions: string | null;
  items: PrescriptionLineItem[];
  createdAt: string;
}

export interface MedicalCertificateRecord {
  id: number;
  ownerUid: string;
  visitId: number;
  patientId: number;
  templateType: string;
  diagnosis: string | null;
  recommendation: string | null;
  bodyText: string;
  issuedAt: string;
}

export interface ScannedDocumentRecord {
  id: number;
  ownerUid: string;
  patientId: number;
  visitId: number | null;
  documentName: string;
  documentType: string;
  mimeType: string;
  driveFileId: string | null;
  driveWebViewLink: string | null;
  localFilePath: string | null;
  previewDataUrl: string | null;
  uploadedBy: string;
  uploadedAt: string;
}

export interface MedicineRecord {
  id: number;
  ownerUid: string;
  name: string;
  genericName: string | null;
  form: string;
  unit: string;
  defaultFrequency: string | null;
  reorderLevel: number;
  createdAt: string;
}

export interface MedicineBatchRecord {
  id: number;
  ownerUid: string;
  medicineId: number;
  batchNumber: string;
  quantityInitial: number;
  quantityRemaining: number;
  expiryDate: string;
  supplier: string | null;
  receivedAt: string;
}

export interface InventoryAuditRecord {
  id: number;
  ownerUid: string;
  medicineId: number;
  batchId: number | null;
  actionType: string;
  quantityChange: number;
  previousQty: number;
  newQty: number;
  notes: string | null;
  performedBy: string;
  createdAt: string;
}

export interface DispenseRecordItem {
  id: number;
  ownerUid: string;
  patientId: number | null;
  visitId: number | null;
  patientName: string;
  medicineId: number;
  medicineName: string;
  batchId: number | null;
  batchNumber: string | null;
  quantity: number;
  instructions: string | null;
  dispensedBy: string;
  dispensedAt: string;
}

export interface StockReceiptItemRecord {
  id: number;
  ownerUid: string;
  receiptId: number;
  medicineId: number;
  medicineName: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string;
}

export interface StockReceiptRecord {
  id: number;
  ownerUid: string;
  docNumber: string;
  receiptDate: string;
  supplier: string | null;
  referenceNo: string | null;
  status: string;
  remarks: string | null;
  receivedBy: string;
  createdAt: string;
  items: StockReceiptItemRecord[];
}

export interface EmailReminderRecord {
  id: number;
  ownerUid: string;
  patientId: number;
  visitId: number | null;
  patientName: string;
  recipientEmail: string;
  clinicLocation: string;
  appointmentDate: string;
  scheduledSendDate: string;
  chiefComplaints: string | null;
  doctorNote: string | null;
  subject: string;
  status: 'Scheduled' | 'Sent' | 'Cancelled' | 'Failed' | string;
  sentAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClinicBranchSetting {
  id: string;
  name: string;
  address: string;
  schedule: string;
}

export interface ClinicPublicProfile {
  clinicName: string;
  doctorName: string;
  doctorCredentials: string;
  doctorSpecialty: string;
  doctorLicenseNumber: string;
  clinicCity: string;
  clinics: ClinicBranchSetting[];
}

export interface ClinicAdminSettings extends ClinicPublicProfile {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpFrom: string;
  smtpPassConfigured: boolean;
}

export interface ActiveDispenseTarget {
  patientId: number;
  visitId: number;
  patientName: string;
  mrn: string;
  visitCode: string;
  clinicLocation: string;
  prescriptions: PrescriptionRecord[];
}

export interface WorklistPayload {
  patients: PatientRecord[];
  visits: VisitRecord[];
  prescriptions: PrescriptionRecord[];
  certificates: MedicalCertificateRecord[];
  documents: ScannedDocumentRecord[];
  rxTemplates: RxTemplateRecord[];
  emailReminders: EmailReminderRecord[];
}

export interface InventoryPayload {
  medicines: MedicineRecord[];
  batches: MedicineBatchRecord[];
  audits: InventoryAuditRecord[];
  dispenseRecords: DispenseRecordItem[];
  stockReceipts: StockReceiptRecord[];
}
