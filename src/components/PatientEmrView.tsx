import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Camera,
  Eye,
  FileBadge2,
  FilePlus2,
  FolderOpen,
  Mail,
  Pencil,
  Pill,
  Plus,
  Printer,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { BLOOD_TYPES, DOCUMENT_TYPES, DOCTOR_PROFILE, HMO_PROVIDERS } from '../constants/clinic.ts';
import type {
  ActiveDispenseTarget,
  ClinicPublicProfile,
  MedicalCertificateRecord,
  PatientRecord,
  PrescriptionRecord,
  RxTemplateRecord,
  ScannedDocumentRecord,
  VisitRecord,
} from '../types/clinic.ts';
import {
  calculateAgeFromBirthday,
  calculateBmi,
  computeDefaultReminderSendDate,
  findClinicBranchDetails,
  formatAppointmentDateHuman,
  formatVisitFolderType,
  formatVisitOrdinal,
} from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { fileToCompactDataUrl } from '../lib/fileUtils.ts';
import { DocAlLogo } from './DocAlLogo.tsx';
import { PrescriptionModal } from './PrescriptionModal.tsx';
import { MedCertModal } from './MedCertModal.tsx';
import { DocumentViewerModal } from './DocumentViewerModal.tsx';

interface PatientEmrViewProps {
  patient: PatientRecord;
  visit: VisitRecord;
  allPatientVisits: VisitRecord[];
  prescriptions: PrescriptionRecord[];
  certificates: MedicalCertificateRecord[];
  documents: ScannedDocumentRecord[];
  rxTemplates: RxTemplateRecord[];
  clinicProfile?: ClinicPublicProfile | null;
  onSelectVisit: (visitId: number) => void;
  onOpenDispense: (target: ActiveDispenseTarget) => void;
  onBack: () => void;
  onRefresh: () => Promise<void>;
}

export const PatientEmrView: React.FC<PatientEmrViewProps> = ({
  patient,
  visit,
  allPatientVisits,
  prescriptions,
  certificates,
  documents,
  rxTemplates,
  clinicProfile = null,
  onSelectVisit,
  onOpenDispense,
  onBack,
  onRefresh,
}) => {
  // Currently opened Visit Folder modal (null = showing organized Patient Profile & Visits Folder list)
  const [openFolderVisitId, setOpenFolderVisitId] = useState<number | null>(null);
  const [showNotesPrintPreview, setShowNotesPrintPreview] = useState(false);

  const activeClinics =
    clinicProfile?.clinics && clinicProfile.clinics.length > 0
      ? clinicProfile.clinics
      : DOCTOR_PROFILE.clinics;
  const doctorName = clinicProfile?.doctorName || DOCTOR_PROFILE.name;
  const doctorCredentials = clinicProfile?.doctorCredentials || DOCTOR_PROFILE.credentials;
  const doctorSpecialty = clinicProfile?.doctorSpecialty || DOCTOR_PROFILE.specialty;
  const doctorLicense = clinicProfile?.doctorLicenseNumber || DOCTOR_PROFILE.licenseNumber;

  // Edit / Delete Patient Pop-up Modals
  const [showEditPatientModal, setShowEditPatientModal] = useState(false);
  const [editFirstName, setEditFirstName] = useState(patient.firstName);
  const [editLastName, setEditLastName] = useState(patient.lastName);
  const [editGender, setEditGender] = useState(patient.gender);
  const [editBirthday, setEditBirthday] = useState(patient.birthday);
  const [editAddress, setEditAddress] = useState(patient.address);
  const [editContact, setEditContact] = useState(patient.contactNumber);
  const [editEmail, setEditEmail] = useState(patient.email ?? '');
  const [editGuardianName, setEditGuardianName] = useState(patient.guardianName ?? '');
  const [editGuardianContact, setEditGuardianContact] = useState(patient.guardianContact ?? '');
  const [editBloodType, setEditBloodType] = useState(patient.bloodType ?? 'Unknown');
  const [editIsHmo, setEditIsHmo] = useState(patient.isHmoRegistered);
  const [editHmoProvider, setEditHmoProvider] = useState(patient.hmoProvider ?? HMO_PROVIDERS[0]);
  const [editHmoIdNumber, setEditHmoIdNumber] = useState(patient.hmoIdNumber ?? '');
  const [editIsSmoker, setEditIsSmoker] = useState(patient.isSmoker);
  const [editIsDrinker, setEditIsDrinker] = useState(patient.isDrinker);
  const [editHasSurgical, setEditHasSurgical] = useState(patient.hasSurgicalHistory);
  const [editSurgicalNotes, setEditSurgicalNotes] = useState(patient.surgicalHistoryNotes ?? '');
  const [editHasOb, setEditHasOb] = useState(patient.hasObHistory);
  const [editObNotes, setEditObNotes] = useState(patient.obHistoryNotes ?? '');
  const [editHasSexual, setEditHasSexual] = useState(patient.hasSexualHistory);
  const [editSexualNotes, setEditSexualNotes] = useState(patient.sexualHistoryNotes ?? '');
  const [isSavingPatient, setIsSavingPatient] = useState(false);

  const [showDeletePatientModal, setShowDeletePatientModal] = useState(false);
  const [isDeletingPatient, setIsDeletingPatient] = useState(false);

  // Follow-up Check-up Pop-up Form state
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [fuClinicLocation, setFuClinicLocation] = useState<string>(
    visit.clinicLocation || activeClinics[0]?.name || DOCTOR_PROFILE.clinics[0].name,
  );
  const [fuChiefComplaints, setFuChiefComplaints] = useState('Follow-up Check-up');
  const [fuTemp, setFuTemp] = useState('');
  const [fuSystolic, setFuSystolic] = useState('');
  const [fuDiastolic, setFuDiastolic] = useState('');
  const [fuPulse, setFuPulse] = useState('');
  const [fuRr, setFuRr] = useState('');
  const [fuHeight, setFuHeight] = useState('');
  const [fuWeight, setFuWeight] = useState('');

  // Active Visit Notes inside Visit Folder Modal
  const [status, setStatus] = useState(visit.status);
  const [chiefComplaints, setChiefComplaints] = useState(visit.chiefComplaints ?? '');
  const [presentIllness, setPresentIllness] = useState(visit.presentIllness ?? '');
  const [pastMedicalHistory, setPastMedicalHistory] = useState(visit.pastMedicalHistory ?? '');
  const [familyHistory, setFamilyHistory] = useState(visit.familyHistory ?? '');
  const [personalSocialHistory, setPersonalSocialHistory] = useState(
    visit.personalSocialHistory ?? '',
  );
  const [physicalExamination, setPhysicalExamination] = useState(
    visit.physicalExamination ?? '',
  );
  const [diagnosis, setDiagnosis] = useState(visit.diagnosis ?? '');
  const [doctorAdvice, setDoctorAdvice] = useState(visit.doctorAdvice ?? '');
  const [nextAppointmentDate, setNextAppointmentDate] = useState(visit.nextAppointmentDate ?? '');

  // Next Appointment & Email Reminder Pop-up Prompt (triggered on Save Chart)
  const [showApptReminderModal, setShowApptReminderModal] = useState(false);
  const [promptApptDate, setPromptApptDate] = useState('');
  const [promptReminderEnabled, setPromptReminderEnabled] = useState(true);
  const [promptSendDate, setPromptSendDate] = useState('');
  const [promptRecipientEmail, setPromptRecipientEmail] = useState(patient.email ?? '');
  const [promptChiefComplaints, setPromptChiefComplaints] = useState('');
  const [promptDoctorNote, setPromptDoctorNote] = useState('');
  const [isSavingReminder, setIsSavingReminder] = useState(false);

  // Sort visits oldest -> newest so Initial Visit is 1st Visit, Follow-up Check-up is 2nd Visit, etc.
  const chronologicalVisits = useMemo(() => {
    return [...allPatientVisits].sort(
      (a, b) => new Date(a.visitDate).getTime() - new Date(b.visitDate).getTime() || a.id - b.id,
    );
  }, [allPatientVisits]);

  const folderVisit = useMemo(
    () =>
      openFolderVisitId !== null
        ? chronologicalVisits.find((v) => v.id === openFolderVisitId) ?? null
        : null,
    [chronologicalVisits, openFolderVisitId],
  );

  const activeVisit = folderVisit ?? visit;

  useEffect(() => {
    setStatus(activeVisit.status);
    setChiefComplaints(activeVisit.chiefComplaints ?? '');
    setPresentIllness(activeVisit.presentIllness ?? '');
    setPastMedicalHistory(activeVisit.pastMedicalHistory ?? '');
    setFamilyHistory(activeVisit.familyHistory ?? '');
    setPersonalSocialHistory(activeVisit.personalSocialHistory ?? '');
    setPhysicalExamination(activeVisit.physicalExamination ?? '');
    setDiagnosis(activeVisit.diagnosis ?? '');
    setDoctorAdvice(activeVisit.doctorAdvice ?? '');
    setNextAppointmentDate(activeVisit.nextAppointmentDate ?? '');
    setSaveNotice(null);
    setErrorMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVisit.id]);

  const [isSavingNotes, setIsSavingNotes] = useState(false);
  const [isCreatingFollowUp, setIsCreatingFollowUp] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showRxModal, setShowRxModal] = useState(false);
  const [activeRx, setActiveRx] = useState<PrescriptionRecord | null>(null);
  const [showCertModal, setShowCertModal] = useState(false);
  const [activeCert, setActiveCert] = useState<MedicalCertificateRecord | null>(null);
  const [confirmDeleteIssued, setConfirmDeleteIssued] = useState<{
    kind: 'rx' | 'cert';
    id: number;
    label: string;
  } | null>(null);
  const [isDeletingIssued, setIsDeletingIssued] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<ScannedDocumentRecord | null>(null);

  const [uploadDocType, setUploadDocType] = useState<string>(DOCUMENT_TYPES[0]);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [docScope, setDocScope] = useState<'visit' | 'all'>('visit');

  const age = useMemo(() => calculateAgeFromBirthday(patient.birthday), [patient.birthday]);
  const bmi = useMemo(
    () => calculateBmi(activeVisit.heightCm, activeVisit.weightKg),
    [activeVisit.heightCm, activeVisit.weightKg],
  );
  const activeClinicBranch = useMemo(
    () => findClinicBranchDetails(activeVisit.clinicLocation, clinicProfile?.clinics),
    [activeVisit.clinicLocation, clinicProfile?.clinics],
  );

  const activeVisitIndex = chronologicalVisits.findIndex((v) => v.id === activeVisit.id);
  const activeVisitLabel = formatVisitOrdinal(activeVisitIndex >= 0 ? activeVisitIndex : 0);
  const nextVisitLabel = formatVisitOrdinal(chronologicalVisits.length);

  const visitPrescriptions = useMemo(
    () => prescriptions.filter((p) => p.visitId === activeVisit.id),
    [prescriptions, activeVisit.id],
  );

  const visitCertificates = useMemo(
    () => certificates.filter((c) => c.visitId === activeVisit.id),
    [certificates, activeVisit.id],
  );

  const displayedDocuments = useMemo(() => {
    if (docScope === 'all') return documents;
    return documents.filter((d) => d.visitId === activeVisit.id || d.visitId === null);
  }, [documents, docScope, activeVisit.id]);

  const openVisitFolder = (visitId: number) => {
    onSelectVisit(visitId);
    setOpenFolderVisitId(visitId);
    setDocScope('visit');
    setSaveNotice(null);
    setErrorMsg(null);
  };

  const openEditPatientModal = () => {
    setEditFirstName(patient.firstName);
    setEditLastName(patient.lastName);
    setEditGender(patient.gender);
    setEditBirthday(patient.birthday);
    setEditAddress(patient.address);
    setEditContact(patient.contactNumber);
    setEditEmail(patient.email ?? '');
    setEditGuardianName(patient.guardianName ?? '');
    setEditGuardianContact(patient.guardianContact ?? '');
    setEditBloodType(patient.bloodType ?? 'Unknown');
    setEditIsHmo(patient.isHmoRegistered);
    setEditHmoProvider(patient.hmoProvider || HMO_PROVIDERS[0]);
    setEditHmoIdNumber(patient.hmoIdNumber ?? '');
    setEditIsSmoker(patient.isSmoker);
    setEditIsDrinker(patient.isDrinker);
    setEditHasSurgical(patient.hasSurgicalHistory);
    setEditSurgicalNotes(patient.surgicalHistoryNotes ?? '');
    setEditHasOb(patient.hasObHistory);
    setEditObNotes(patient.obHistoryNotes ?? '');
    setEditHasSexual(patient.hasSexualHistory);
    setEditSexualNotes(patient.sexualHistoryNotes ?? '');
    setErrorMsg(null);
    setSaveNotice(null);
    setShowEditPatientModal(true);
  };

  const handleSavePatientDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPatient(true);
    setErrorMsg(null);
    setSaveNotice(null);
    try {
      const res = await authFetch(`/api/patients/${patient.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: editFirstName,
          lastName: editLastName,
          gender: editGender,
          birthday: editBirthday,
          address: editAddress,
          contactNumber: editContact,
          email: editEmail || null,
          guardianName: editGuardianName || null,
          guardianContact: editGuardianContact || null,
          bloodType: editBloodType || null,
          isSmoker: editIsSmoker,
          isDrinker: editIsDrinker,
          hasSurgicalHistory: editHasSurgical,
          surgicalHistoryNotes: editHasSurgical ? editSurgicalNotes : null,
          hasObHistory: editHasOb,
          obHistoryNotes: editHasOb ? editObNotes : null,
          hasSexualHistory: editHasSexual,
          sexualHistoryNotes: editHasSexual ? editSexualNotes : null,
          isHmoRegistered: editIsHmo,
          hmoProvider: editIsHmo ? editHmoProvider : null,
          hmoIdNumber: editIsHmo ? editHmoIdNumber : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update patient details.');
      await onRefresh();
      setShowEditPatientModal(false);
      setSaveNotice('Patient details updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update patient details.');
    } finally {
      setIsSavingPatient(false);
    }
  };

  const handleConfirmDeletePatient = async () => {
    setIsDeletingPatient(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/patients/${patient.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete patient.');
      await onRefresh();
      setShowDeletePatientModal(false);
      onBack();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete patient.');
    } finally {
      setIsDeletingPatient(false);
    }
  };

  const openNewFollowUpForm = () => {
    setFuClinicLocation(visit.clinicLocation || activeClinics[0]?.name || DOCTOR_PROFILE.clinics[0].name);
    setFuChiefComplaints('Follow-up Check-up');
    setFuTemp('');
    setFuSystolic('');
    setFuDiastolic('');
    setFuPulse('');
    setFuRr('');
    setFuHeight('');
    setFuWeight('');
    setErrorMsg(null);
    setShowFollowUpModal(true);
  };

  const openAppointmentReminderPrompt = () => {
    const initialApptDate = nextAppointmentDate.trim();
    setPromptApptDate(initialApptDate);
    setPromptSendDate(
      initialApptDate ? computeDefaultReminderSendDate(initialApptDate, 1) : '',
    );
    setPromptRecipientEmail(patient.email ?? '');
    setPromptChiefComplaints(chiefComplaints.trim() || 'Follow-up Internal Medicine Consultation');
    setPromptDoctorNote(doctorAdvice.trim());
    setPromptReminderEnabled(Boolean(patient.email?.trim() || initialApptDate));
    setShowApptReminderModal(true);
  };

  const handleSaveNotes = async (nextStatus?: string, openReminderPrompt: boolean = false) => {
    setIsSavingNotes(true);
    setSaveNotice(null);
    setErrorMsg(null);
    try {
      const targetStatus = nextStatus ?? status;
      const res = await authFetch(`/api/visits/${activeVisit.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: targetStatus,
          chiefComplaints,
          presentIllness,
          pastMedicalHistory,
          familyHistory,
          personalSocialHistory,
          physicalExamination,
          diagnosis,
          doctorAdvice,
          nextAppointmentDate: nextAppointmentDate.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save chart.');
      setStatus(targetStatus);
      await onRefresh();
      setSaveNotice('Clinical chart saved.');
      if (openReminderPrompt) {
        openAppointmentReminderPrompt();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save clinical notes.');
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleConfirmAppointmentReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSavingReminder(true);
    try {
      const cleanApptDate = promptApptDate.trim();
      if (cleanApptDate !== nextAppointmentDate.trim()) {
        const visitRes = await authFetch(`/api/visits/${activeVisit.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nextAppointmentDate: cleanApptDate || null,
          }),
        });
        if (!visitRes.ok) {
          const visitData = await visitRes.json();
          throw new Error(visitData.error || 'Failed to update next appointment date.');
        }
        setNextAppointmentDate(cleanApptDate);
      }

      if (promptReminderEnabled) {
        if (!cleanApptDate) {
          throw new Error('Please choose the Next Appointment Date.');
        }
        if (!promptRecipientEmail.trim()) {
          throw new Error('Please enter the patient email address for the reminder.');
        }
        const remRes = await authFetch('/api/email-reminders', {
          method: 'POST',
          body: JSON.stringify({
            patientId: patient.id,
            visitId: activeVisit.id,
            recipientEmail: promptRecipientEmail.trim(),
            clinicLocation: activeVisit.clinicLocation,
            appointmentDate: cleanApptDate,
            scheduledSendDate:
              promptSendDate.trim() || computeDefaultReminderSendDate(cleanApptDate, 1),
            chiefComplaints: promptChiefComplaints.trim() || null,
            doctorNote: promptDoctorNote.trim() || null,
          }),
        });
        const remData = await remRes.json();
        if (!remRes.ok) throw new Error(remData.error || 'Failed to schedule email reminder.');
        await onRefresh();
        setSaveNotice(
          `Clinical chart saved & email reminder scheduled for ${remData.reminder?.scheduledSendDate || promptSendDate}.`,
        );
      } else {
        await onRefresh();
        setSaveNotice(
          cleanApptDate
            ? `Next appointment saved for ${formatAppointmentDateHuman(cleanApptDate)}.`
            : 'Clinical chart saved.',
        );
      }

      setShowApptReminderModal(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save appointment reminder.');
    } finally {
      setIsSavingReminder(false);
    }
  };

  const handleConfirmDeleteIssued = async () => {
    if (!confirmDeleteIssued) return;
    setIsDeletingIssued(true);
    setErrorMsg(null);
    try {
      const url =
        confirmDeleteIssued.kind === 'rx'
          ? `/api/prescriptions/${confirmDeleteIssued.id}`
          : `/api/certificates/${confirmDeleteIssued.id}`;
      const res = await authFetch(url, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete document.');
      await onRefresh();
      setConfirmDeleteIssued(null);
      setSaveNotice(`${confirmDeleteIssued.label} deleted.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete document.');
    } finally {
      setIsDeletingIssued(false);
    }
  };

  const handleCreateFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingFollowUp(true);
    setErrorMsg(null);
    setSaveNotice(null);
    try {
      const res = await authFetch(`/api/patients/${patient.id}/follow-up`, {
        method: 'POST',
        body: JSON.stringify({
          clinicLocation: fuClinicLocation,
          purpose: 'CONSULTATION',
          chiefComplaints: fuChiefComplaints.trim() || 'Follow-up Check-up',
          temperature: fuTemp.trim() || null,
          systolicBp: fuSystolic.trim() || null,
          diastolicBp: fuDiastolic.trim() || null,
          pulseRate: fuPulse.trim() || null,
          respiratoryRate: fuRr.trim() || null,
          heightCm: fuHeight.trim() || null,
          weightKg: fuWeight.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create follow-up check-up.');
      await onRefresh();
      setShowFollowUpModal(false);
      if (data.visit?.id) {
        onSelectVisit(data.visit.id);
        setOpenFolderVisitId(data.visit.id);
        setDocScope('visit');
      }
      setSaveNotice(`${nextVisitLabel} created and opened.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create follow-up visit.');
    } finally {
      setIsCreatingFollowUp(false);
    }
  };

  const handleUploadScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingDoc(true);
    setErrorMsg(null);
    setSaveNotice(null);

    try {
      const previewDataUrl = await fileToCompactDataUrl(file);
      const res = await authFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          patientId: patient.id,
          visitId: activeVisit.id,
          documentName: file.name,
          documentType: uploadDocType,
          mimeType: file.type || 'image/jpeg',
          previewDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save document.');
      await onRefresh();
      setSaveNotice(`Scanned document "${file.name}" saved inside ${activeVisitLabel}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setIsUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleDeleteDocument = async (doc: ScannedDocumentRecord) => {
    const res = await authFetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Failed to delete document record.');
    }
    await onRefresh();
  };

  const screeningFlags: string[] = [];
  if (patient.bloodType && patient.bloodType !== 'Unknown') screeningFlags.push(`Blood: ${patient.bloodType}`);
  if (patient.isSmoker) screeningFlags.push('Smoker');
  if (patient.isDrinker) screeningFlags.push('Alcohol Drinker');
  if (patient.hasSurgicalHistory) {
    screeningFlags.push(`Surgical: ${patient.surgicalHistoryNotes || 'Yes'}`);
  }
  if (patient.hasObHistory) screeningFlags.push(`OB: ${patient.obHistoryNotes || 'Yes'}`);
  if (patient.hasSexualHistory) screeningFlags.push(`Sexual: ${patient.sexualHistoryNotes || 'Yes'}`);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Clean Patient Profile Folder Header */}
      <div className="bg-white border border-slate-300">
        <div className="px-4 py-2.5 bg-[#0B3B8C] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Patient List</span>
            </button>
            <span className="font-mono-num text-sm font-bold text-blue-100">{patient.mrn}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openEditPatientModal}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold bg-white text-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Patient</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setShowDeletePatientModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Patient</span>
            </button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-7 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">
                {patient.lastName.toUpperCase()}, {patient.firstName}
              </h1>
              {(visit.visitMode === 'HMO' || patient.isHmoRegistered) && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0077C8] bg-blue-50 border border-blue-200 px-2.5 py-0.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {visit.hmoProvider || patient.hmoProvider || 'HMO Registered'}
                    {visit.hmoIdNumber || patient.hmoIdNumber
                      ? ` · ID: ${visit.hmoIdNumber || patient.hmoIdNumber}`
                      : ''}
                  </span>
                </span>
              )}
            </div>

            <p className="text-sm text-slate-700">
              <span>{patient.gender}</span>
              <span className="mx-1.5">·</span>
              <span className="font-mono-num">{patient.birthday}</span>
              <span className="font-bold text-[#0B3B8C]"> ({age.label})</span>
            </p>
            <p className="text-sm text-slate-700">{patient.address}</p>
          </div>

          <div className="md:col-span-5 bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
            <div>
              <span className="font-semibold text-slate-500">Contact No.: </span>
              <span className="font-mono-num font-bold text-slate-900">{patient.contactNumber}</span>
            </div>
            {patient.email && (
              <div>
                <span className="font-semibold text-slate-500">Email: </span>
                <span className="text-slate-800">{patient.email}</span>
              </div>
            )}
            <div>
              <span className="font-semibold text-slate-500">Emergency Contact: </span>
              <span className="text-slate-900 font-semibold">
                {patient.guardianName
                  ? `${patient.guardianName} (${patient.guardianContact || '—'})`
                  : '—'}
              </span>
            </div>
            {screeningFlags.length > 0 && (
              <div className="pt-1 border-t border-slate-200 text-slate-700">
                <span className="font-semibold text-slate-500">Screening: </span>
                <span>{screeningFlags.join(' · ')}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {saveNotice && !folderVisit && !showFollowUpModal && (
        <div className="border border-blue-200 bg-blue-50 text-[#0B3B8C] px-4 py-2 text-sm font-medium">
          {saveNotice}
        </div>
      )}
      {errorMsg && !folderVisit && !showFollowUpModal && (
        <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-4 py-2 text-sm font-medium">
          {errorMsg}
        </div>
      )}

      {/* Clinical Folder — Visits List */}
      <div className="bg-white border border-slate-200">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0B3B8C]">
              Clinical Folder — Visit Records ({chronologicalVisits.length})
            </h2>
            <p className="text-xs text-slate-600">
              Click any visit record to open its notes, Prescription, Medical Certificate, Dispense Medicine, and scanned documents.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewFollowUpForm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Follow-up Check-up</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3 text-center">#</th>
                <th className="py-2.5 px-3">Visit</th>
                <th className="py-2.5 px-3">Visit Code</th>
                <th className="py-2.5 px-3">Diagnosis / Chief Complaint</th>
                <th className="py-2.5 px-3 text-center">Rx</th>
                <th className="py-2.5 px-3 text-center">Certs</th>
                <th className="py-2.5 px-3 text-center">Scans</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {chronologicalVisits.map((v, idx) => {
                const rxCount = prescriptions.filter((p) => p.visitId === v.id).length;
                const certCount = certificates.filter((c) => c.visitId === v.id).length;
                const scanCount = documents.filter((d) => d.visitId === v.id).length;
                return (
                  <tr
                    key={v.id}
                    onClick={() => openVisitFolder(v.id)}
                    className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono-num text-xs text-slate-700 whitespace-nowrap">
                      {new Date(v.visitDate).toLocaleDateString('en-PH')}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-num font-bold text-[#0B3B8C] whitespace-nowrap">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-[#0B3B8C] whitespace-nowrap">
                      {formatVisitFolderType(idx)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-xs text-slate-700 whitespace-nowrap">
                      {v.visitCode}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 truncate max-w-xs">
                      {v.diagnosis || v.chiefComplaints || 'Pending'}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-num">{rxCount}</td>
                    <td className="py-2.5 px-3 text-center font-mono-num">{certCount}</td>
                    <td className="py-2.5 px-3 text-center font-mono-num">{scanCount}</td>
                    <td className="py-2.5 px-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {v.status}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openVisitFolder(v.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
                      >
                        <span>Open Folder</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pop-up Modal: New Follow-up Check-up Recording Form */}
      {showFollowUpModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateFollowUpSubmit}
            className="bg-white border border-slate-300 w-full max-w-3xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0077C8] text-white">
              <div>
                <h2 className="text-base font-bold">
                  New {nextVisitLabel}
                </h2>
                <p className="text-xs text-blue-100">
                  {patient.lastName.toUpperCase()}, {patient.firstName} · {patient.mrn}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close follow-up form"
                onClick={() => setShowFollowUpModal(false)}
                className="p-1 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {errorMsg && (
                <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-sm">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fu-clinic" className="block text-xs font-bold text-slate-700 mb-1">
                    Clinic Branch
                  </label>
                  <select
                    id="fu-clinic"
                    value={fuClinicLocation}
                    onChange={(e) => setFuClinicLocation(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  >
                    {activeClinics.map((loc) => (
                      <option key={loc.id} value={loc.name}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="fu-cc" className="block text-xs font-bold text-slate-700 mb-1">
                    Follow-up Reason / Chief Complaint *
                  </label>
                  <input
                    id="fu-cc"
                    type="text"
                    required
                    value={fuChiefComplaints}
                    onChange={(e) => setFuChiefComplaints(e.target.value)}
                    placeholder="e.g., Follow-up BP check & lab review"
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3">
                <p className="text-xs font-bold text-[#0B3B8C] mb-2">
                  Follow-up Vital Signs (Optional)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
                  <div>
                    <label htmlFor="fu-temp" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Temp (°C)
                    </label>
                    <input
                      id="fu-temp"
                      type="text"
                      value={fuTemp}
                      onChange={(e) => setFuTemp(e.target.value)}
                      placeholder="36.6"
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="fu-sys" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Sys BP
                    </label>
                    <input
                      id="fu-sys"
                      type="text"
                      value={fuSystolic}
                      onChange={(e) => setFuSystolic(e.target.value)}
                      placeholder="120"
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="fu-dia" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Dia BP
                    </label>
                    <input
                      id="fu-dia"
                      type="text"
                      value={fuDiastolic}
                      onChange={(e) => setFuDiastolic(e.target.value)}
                      placeholder="80"
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="fu-pulse" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Pulse
                    </label>
                    <input
                      id="fu-pulse"
                      type="text"
                      value={fuPulse}
                      onChange={(e) => setFuPulse(e.target.value)}
                      placeholder="76"
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="fu-rr" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      RR
                    </label>
                    <input
                      id="fu-rr"
                      type="text"
                      value={fuRr}
                      onChange={(e) => setFuRr(e.target.value)}
                      placeholder="18"
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="fu-ht" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Ht (cm)
                    </label>
                    <input
                      id="fu-ht"
                      type="text"
                      value={fuHeight}
                      onChange={(e) => setFuHeight(e.target.value)}
                      placeholder="168"
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="fu-wt" className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Wt (kg)
                    </label>
                    <input
                      id="fu-wt"
                      type="text"
                      value={fuWeight}
                      onChange={(e) => setFuWeight(e.target.value)}
                      placeholder="65"
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 font-mono-num"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowFollowUpModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingFollowUp}
                className="px-5 py-2 text-xs font-bold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer"
              >
                {isCreatingFollowUp ? 'Creating...' : `Create ${nextVisitLabel}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pop-up Visit Folder Modal (Organized Inside Each Clicked Visit Record) */}
      {folderVisit && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 md:p-5 overflow-y-auto">
          <div className="bg-white border border-slate-300 w-full max-w-6xl max-h-[92vh] flex flex-col">
            {/* Folder Header */}
            <div className="px-5 py-3.5 bg-[#0B3B8C] text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <FolderOpen className="w-5 h-5 text-blue-200 shrink-0" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold">{activeVisitLabel}</h2>
                    <span className="font-mono-num text-xs bg-[#0077C8] px-2 py-0.5 font-bold">
                      {folderVisit.visitCode}
                    </span>
                  </div>
                  <p className="text-xs text-blue-100">
                    {patient.lastName.toUpperCase()}, {patient.firstName} · {patient.mrn} ·{' '}
                    {new Date(folderVisit.visitDate).toLocaleString('en-PH')} · {folderVisit.clinicLocation}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <label htmlFor="visit-status-select" className="text-xs font-semibold text-blue-100">
                    Status:
                  </label>
                  <select
                    id="visit-status-select"
                    value={status}
                    onChange={(e) => handleSaveNotes(e.target.value)}
                    className="px-2.5 py-1 text-xs font-bold bg-white text-slate-900 border border-slate-300"
                  >
                    <option value="Arrived">Arrived</option>
                    <option value="In Consultation">In Consultation</option>
                    <option value="Consultation Completed">Consultation Completed</option>
                  </select>
                </div>
                <button
                  type="button"
                  aria-label="Close visit folder modal"
                  onClick={() => setOpenFolderVisitId(null)}
                  className="p-1.5 hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Per-Visit Action Bar & Vitals Inside the Record */}
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveRx(null);
                    setShowRxModal(true);
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer"
                >
                  <FilePlus2 className="w-4 h-4" />
                  <span>New Prescription</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveCert(null);
                    setShowCertModal(true);
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer"
                >
                  <FileBadge2 className="w-4 h-4" />
                  <span>Medical Certificate</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOpenFolderVisitId(null);
                    onOpenDispense({
                      patientId: patient.id,
                      visitId: activeVisit.id,
                      patientName: `${patient.firstName} ${patient.lastName}`,
                      mrn: patient.mrn,
                      visitCode: activeVisit.visitCode,
                      clinicLocation: activeVisit.clinicLocation,
                      prescriptions: visitPrescriptions,
                    });
                  }}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-white text-[#0B3B8C] border border-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
                >
                  <Pill className="w-4 h-4" />
                  <span>Dispense Medicine</span>
                </button>
              </div>

              {/* Compact Visit Vitals Strip */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center">
                <div className="bg-white border border-slate-200 px-2.5 py-1">
                  <p className="text-[10px] font-semibold text-slate-500">Temp</p>
                  <p className="font-mono-num text-xs font-bold text-slate-900">
                    {folderVisit.temperature ? `${folderVisit.temperature}°C` : '—'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 px-2.5 py-1">
                  <p className="text-[10px] font-semibold text-slate-500">BP</p>
                  <p className="font-mono-num text-xs font-bold text-slate-900">
                    {folderVisit.systolicBp && folderVisit.diastolicBp
                      ? `${folderVisit.systolicBp}/${folderVisit.diastolicBp}`
                      : '—'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 px-2.5 py-1">
                  <p className="text-[10px] font-semibold text-slate-500">Pulse</p>
                  <p className="font-mono-num text-xs font-bold text-slate-900">
                    {folderVisit.pulseRate || '—'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 px-2.5 py-1">
                  <p className="text-[10px] font-semibold text-slate-500">RR</p>
                  <p className="font-mono-num text-xs font-bold text-slate-900">
                    {folderVisit.respiratoryRate || '—'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 px-2.5 py-1">
                  <p className="text-[10px] font-semibold text-slate-500">Ht / Wt</p>
                  <p className="font-mono-num text-xs font-bold text-slate-900">
                    {folderVisit.heightCm || '—'}/{folderVisit.weightKg || '—'}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 px-2.5 py-1">
                  <p className="text-[10px] font-semibold text-slate-500">BMI</p>
                  <p className="font-mono-num text-xs font-bold text-slate-900">{bmi}</p>
                </div>
              </div>
            </div>

            {/* Scrollable Folder Contents */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {saveNotice && (
                <div className="border border-blue-200 bg-blue-50 text-[#0B3B8C] px-4 py-2 text-sm font-medium">
                  {saveNotice}
                </div>
              )}
              {errorMsg && (
                <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-4 py-2 text-sm font-medium">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Left: Visit Clinical Notes */}
                <div className="lg:col-span-6 border border-slate-200 p-4 space-y-3 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <h3 className="text-sm font-bold text-[#0B3B8C]">
                      Clinical Consultation Notes
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowNotesPrintPreview(true)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-[#0B3B8C] bg-white text-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print Notes</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSavingNotes}
                        onClick={() => handleSaveNotes(undefined, true)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{isSavingNotes ? 'Saving...' : 'Save Chart'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label htmlFor="emr-cc" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                        Chief Complaints
                      </label>
                      <textarea
                        id="emr-cc"
                        rows={2}
                        value={chiefComplaints}
                        onChange={(e) => setChiefComplaints(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                      />
                    </div>

                    <div>
                      <label htmlFor="emr-hpi" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                        Present Illness
                      </label>
                      <textarea
                        id="emr-hpi"
                        rows={2}
                        value={presentIllness}
                        onChange={(e) => setPresentIllness(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="emr-pmh" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                          Past Medical / Surgical History
                        </label>
                        <textarea
                          id="emr-pmh"
                          rows={2}
                          value={pastMedicalHistory}
                          onChange={(e) => setPastMedicalHistory(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label htmlFor="emr-fh" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                          Family History
                        </label>
                        <textarea
                          id="emr-fh"
                          rows={2}
                          value={familyHistory}
                          onChange={(e) => setFamilyHistory(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="emr-psh" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                        Personal / Social / OB / Sexual History
                      </label>
                      <input
                        id="emr-psh"
                        type="text"
                        value={personalSocialHistory}
                        onChange={(e) => setPersonalSocialHistory(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 bg-white"
                      />
                    </div>

                    <div>
                      <label htmlFor="emr-pe" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                        Physical Examination
                      </label>
                      <textarea
                        id="emr-pe"
                        rows={2}
                        value={physicalExamination}
                        onChange={(e) => setPhysicalExamination(e.target.value)}
                        placeholder="Unremarkable / Pertinent PE findings..."
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                      />
                    </div>

                    <div>
                      <label htmlFor="emr-diag" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                        Diagnosis
                      </label>
                      <textarea
                        id="emr-diag"
                        rows={2}
                        value={diagnosis}
                        onChange={(e) => setDiagnosis(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                      />
                    </div>

                    <div>
                      <label htmlFor="emr-advice" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                        Remarks / Doctor Advice
                      </label>
                      <textarea
                        id="emr-advice"
                        rows={2}
                        value={doctorAdvice}
                        onChange={(e) => setDoctorAdvice(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                      />
                    </div>

                    <div className="border-t border-slate-200 pt-2.5">
                      <label htmlFor="emr-next-appt" className="flex items-center gap-1.5 text-xs font-bold text-[#0B3B8C] mb-1">
                        <CalendarClock className="w-3.5 h-3.5" />
                        <span>Next Appointment Date (Follow-up Check-up)</span>
                      </label>
                      <input
                        id="emr-next-appt"
                        type="date"
                        value={nextAppointmentDate}
                        onChange={(e) => setNextAppointmentDate(e.target.value)}
                        className="w-full sm:w-64 px-2.5 py-1.5 text-sm border border-slate-300 bg-white font-mono-num"
                      />
                    </div>
                  </div>
                </div>

                {/* Right: Prescriptions, Certificates & Scanned Documents Inside This Visit */}
                <div className="lg:col-span-6 space-y-4">
                  <div className="border border-slate-200 p-4 space-y-3 bg-white">
                    <h3 className="text-sm font-bold text-[#0B3B8C] border-b border-slate-200 pb-2">
                      Prescriptions & Certificates ({visitPrescriptions.length + visitCertificates.length})
                    </h3>

                    {visitPrescriptions.length === 0 && visitCertificates.length === 0 ? (
                      <p className="text-xs text-slate-600">
                        No prescription or medical certificate issued inside {activeVisitLabel.toLowerCase()} yet.
                      </p>
                    ) : (
                      <div className="border border-slate-200 overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-200 font-bold text-slate-700">
                              <th className="py-1.5 px-2.5">Document</th>
                              <th className="py-1.5 px-2.5">Details / Diagnosis</th>
                              <th className="py-1.5 px-2.5">Issued</th>
                              <th className="py-1.5 px-2.5 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {visitPrescriptions.map((rx) => (
                              <tr key={`rx-${rx.id}`}>
                                <td className="py-2 px-2.5 font-bold text-[#0B3B8C]">
                                  Prescription ({rx.items.length} meds)
                                </td>
                                <td className="py-2 px-2.5 text-slate-700">
                                  {rx.diagnosis || 'General Prescription'}
                                </td>
                                <td className="py-2 px-2.5 font-mono-num text-slate-600">
                                  {new Date(rx.createdAt).toLocaleTimeString('en-PH')}
                                </td>
                                <td className="py-2 px-2.5 text-right whitespace-nowrap space-x-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveRx(rx);
                                      setShowRxModal(true);
                                    }}
                                    className="px-2.5 py-1 text-xs font-bold bg-[#0B3B8C] text-white cursor-pointer"
                                  >
                                    Open / Print
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete Prescription ${rx.id}`}
                                    onClick={() =>
                                      setConfirmDeleteIssued({
                                        kind: 'rx',
                                        id: rx.id,
                                        label: `Prescription (${rx.items.length} meds)`,
                                      })
                                    }
                                    className="px-2 py-1 text-xs font-bold border border-red-300 text-red-700 hover:bg-red-50 cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {visitCertificates.map((cert) => (
                              <tr key={`cert-${cert.id}`}>
                                <td className="py-2 px-2.5 font-bold text-[#0077C8]">
                                  {cert.templateType}
                                </td>
                                <td className="py-2 px-2.5 text-slate-700">{cert.diagnosis || 'Issued'}</td>
                                <td className="py-2 px-2.5 font-mono-num text-slate-600">
                                  {new Date(cert.issuedAt).toLocaleDateString('en-PH')}
                                </td>
                                <td className="py-2 px-2.5 text-right whitespace-nowrap space-x-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveCert(cert);
                                      setShowCertModal(true);
                                    }}
                                    className="px-2.5 py-1 text-xs font-bold bg-[#0077C8] text-white cursor-pointer"
                                  >
                                    Open / Print
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Delete ${cert.templateType} ${cert.id}`}
                                    onClick={() =>
                                      setConfirmDeleteIssued({
                                        kind: 'cert',
                                        id: cert.id,
                                        label: cert.templateType,
                                      })
                                    }
                                    className="px-2 py-1 text-xs font-bold border border-red-300 text-red-700 hover:bg-red-50 cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Scanned Documents Inside This Visit Folder */}
                  <div className="border border-slate-200 p-4 space-y-3 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-[#0B3B8C]">
                          Scanned Documents ({displayedDocuments.length})
                        </h3>
                        <div className="flex border border-slate-300 text-xs">
                          <button
                            type="button"
                            onClick={() => setDocScope('visit')}
                            className={`px-2 py-0.5 font-semibold cursor-pointer ${
                              docScope === 'visit' ? 'bg-[#0B3B8C] text-white' : 'bg-white text-slate-700'
                            }`}
                          >
                            This Visit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDocScope('all')}
                            className={`px-2 py-0.5 font-semibold cursor-pointer ${
                              docScope === 'all' ? 'bg-[#0B3B8C] text-white' : 'bg-white text-slate-700'
                            }`}
                          >
                            All ({documents.length})
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="Document type"
                          value={uploadDocType}
                          onChange={(e) => setUploadDocType(e.target.value)}
                          className="px-2 py-1 text-xs border border-slate-300 bg-white"
                        >
                          {DOCUMENT_TYPES.map((dt) => (
                            <option key={dt} value={dt}>
                              {dt}
                            </option>
                          ))}
                        </select>
                        <label className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer">
                          <Camera className="w-3.5 h-3.5" />
                          <span>{isUploadingDoc ? 'Saving...' : 'Upload Scan'}</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            capture="environment"
                            disabled={isUploadingDoc}
                            onChange={handleUploadScan}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {displayedDocuments.length === 0 ? (
                      <p className="text-xs text-slate-600">
                        No laboratory or radiology scans attached inside this visit yet.
                      </p>
                    ) : (
                      <div className="border border-slate-200 overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-200 font-bold text-slate-700">
                              <th className="py-2 px-2.5">Document Name</th>
                              <th className="py-2 px-2.5">Category</th>
                              <th className="py-2 px-2.5">Storage</th>
                              <th className="py-2 px-2.5 text-right">View</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {displayedDocuments.map((doc) => (
                              <tr key={doc.id} className="hover:bg-blue-50/40">
                                <td className="py-2 px-2.5 font-semibold text-slate-900">
                                  {doc.documentName}
                                </td>
                                <td className="py-2 px-2.5 text-slate-700">{doc.documentType}</td>
                                <td className="py-2 px-2.5 font-semibold text-[#0077C8]">
                                  {doc.localFilePath ? 'Clinic Server' : 'Chart Attachment'}
                                </td>
                                <td className="py-2 px-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setViewingDoc(doc)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>View</span>
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-100 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setOpenFolderVisitId(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Close Folder
              </button>
            </div>
          </div>
        </div>
      )}

      {showRxModal && (
        <PrescriptionModal
          patient={patient}
          visit={activeVisit}
          templates={rxTemplates}
          clinicProfile={clinicProfile}
          existingPrescription={activeRx}
          onClose={() => setShowRxModal(false)}
          onSaved={onRefresh}
        />
      )}

      {showCertModal && (
        <MedCertModal
          patient={patient}
          visit={activeVisit}
          clinicProfile={clinicProfile}
          existingCertificate={activeCert}
          onClose={() => {
            setShowCertModal(false);
            setActiveCert(null);
          }}
          onIssued={onRefresh}
        />
      )}

      {/* Printable Clinical Consultation Notes Modal */}
      {showNotesPrintPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Clinical Consultation Notes Print Preview"
          className="fixed inset-0 z-[65] bg-slate-900/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        >
          <div className="bg-white border border-slate-300 w-full max-w-4xl max-h-[92vh] flex flex-col">
            <div className="no-print flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-lg font-bold">Clinical Consultation Notes — Print Preview</h2>
              <button
                type="button"
                aria-label="Close consultation notes preview"
                onClick={() => setShowNotesPrintPreview(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100">
              <div className="print-sheet max-w-3xl mx-auto bg-white border border-slate-300 p-6 sm:p-8 shadow-sm space-y-5">
                <div className="border-b-2 border-[#0B3B8C] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <DocAlLogo compact />
                  <div className="sm:text-right max-w-sm">
                    <p className="font-bold text-[#0B3B8C] text-base">
                      {doctorName}{doctorCredentials ? `, ${doctorCredentials}` : ''}
                    </p>
                    <p className="text-[#0077C8] font-semibold text-sm">{doctorSpecialty}</p>
                    <p className="text-[11px] font-semibold text-slate-700 mt-1">
                      {activeClinicBranch.name}
                    </p>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      {activeClinicBranch.address}
                    </p>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      Schedule: {activeClinicBranch.schedule}
                    </p>
                  </div>
                </div>

                <h3 className="text-center text-lg font-bold text-slate-900 uppercase tracking-wide">
                  Clinical Consultation Notes
                </h3>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 p-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Patient Name</span>
                    <span className="font-bold text-slate-900">
                      {patient.firstName} {patient.lastName}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Age / Gender</span>
                    <span className="font-semibold text-slate-900">
                      {age.label} / {patient.gender}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Patient No. / Visit</span>
                    <span className="font-mono-num font-bold text-[#0B3B8C]">
                      {patient.mrn} · {activeVisit.visitCode}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Consultation Date</span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {new Date(activeVisit.visitDate).toLocaleDateString('en-PH', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>
                  </div>
                </div>

                {/* Vitals Summary */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center border border-slate-200 p-2 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Temp</span>
                    <span className="font-mono-num font-bold">
                      {activeVisit.temperature ? `${activeVisit.temperature}°C` : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">BP</span>
                    <span className="font-mono-num font-bold">
                      {activeVisit.systolicBp && activeVisit.diastolicBp
                        ? `${activeVisit.systolicBp}/${activeVisit.diastolicBp}`
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Pulse</span>
                    <span className="font-mono-num font-bold">{activeVisit.pulseRate || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">RR</span>
                    <span className="font-mono-num font-bold">{activeVisit.respiratoryRate || '—'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Ht / Wt</span>
                    <span className="font-mono-num font-bold">
                      {activeVisit.heightCm || '—'}/{activeVisit.weightKg || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">BMI</span>
                    <span className="font-mono-num font-bold">{bmi}</span>
                  </div>
                </div>

                <div className="space-y-3 text-sm text-slate-900">
                  <div>
                    <p className="text-xs font-bold uppercase text-[#0B3B8C]">Chief Complaints</p>
                    <p className="whitespace-pre-wrap mt-0.5">{chiefComplaints || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase text-[#0B3B8C]">History of Present Illness</p>
                    <p className="whitespace-pre-wrap mt-0.5">{presentIllness || '—'}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase text-[#0B3B8C]">Past Medical / Surgical History</p>
                      <p className="whitespace-pre-wrap mt-0.5">{pastMedicalHistory || '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase text-[#0B3B8C]">Family History</p>
                      <p className="whitespace-pre-wrap mt-0.5">{familyHistory || '—'}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase text-[#0B3B8C]">Personal / Social / OB / Sexual History</p>
                    <p className="whitespace-pre-wrap mt-0.5">{personalSocialHistory || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase text-[#0B3B8C]">Physical Examination</p>
                    <p className="whitespace-pre-wrap mt-0.5">{physicalExamination || '—'}</p>
                  </div>
                  <div className="border-t border-slate-200 pt-2">
                    <p className="text-xs font-bold uppercase text-[#0B3B8C]">Diagnosis / Assessment</p>
                    <p className="whitespace-pre-wrap font-semibold mt-0.5">{diagnosis || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase text-[#0B3B8C]">Remarks / Plan &amp; Advice</p>
                    <p className="whitespace-pre-wrap mt-0.5">{doctorAdvice || '—'}</p>
                  </div>
                  {nextAppointmentDate && (
                    <div>
                      <p className="text-xs font-bold uppercase text-[#0B3B8C]">Next Appointment</p>
                      <p className="font-semibold mt-0.5">{formatAppointmentDateHuman(nextAppointmentDate)}</p>
                    </div>
                  )}
                </div>

                {/* Signatory Block with License Number */}
                <div className="pt-8 flex justify-end">
                  <div className="text-right border-t border-slate-400 pt-2 min-w-60">
                    <p className="font-bold text-slate-900">
                      {doctorName}{doctorCredentials ? `, ${doctorCredentials}` : ''}
                    </p>
                    <p className="text-xs text-slate-600">Attending Physician · {doctorSpecialty}</p>
                    <p className="font-mono-num text-xs text-slate-700 mt-0.5">
                      License No.: {doctorLicense || '________________'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="no-print px-5 py-3.5 bg-slate-100 border-t border-slate-300 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowNotesPrintPreview(false)}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold border border-slate-300 bg-white text-slate-700 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Consultation Notes</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up Modal: Confirm Delete Issued Prescription / Certificate */}
      {confirmDeleteIssued && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border-2 border-red-600 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-red-700">Delete Issued Document</h2>
              <button
                type="button"
                aria-label="Close delete confirmation"
                onClick={() => setConfirmDeleteIssued(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-700">
              Remove <span className="font-bold text-slate-900">{confirmDeleteIssued.label}</span> from this visit record?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteIssued(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingIssued}
                onClick={handleConfirmDeleteIssued}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingIssued ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up Alert Modal: Set Next Appointment Date & Schedule Email Reminder */}
      {showApptReminderModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleConfirmAppointmentReminder}
            className="bg-white border-2 border-[#0B3B8C] w-full max-w-xl flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5" />
                <h2 className="text-base font-bold">
                  Next Appointment Schedule &amp; Email Reminder
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close appointment reminder prompt"
                onClick={() => setShowApptReminderModal(false)}
                className="p-1 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-700 bg-blue-50 border border-blue-200 px-3 py-2">
                Clinical chart for{' '}
                <span className="font-bold text-[#0B3B8C]">
                  {patient.firstName} {patient.lastName}
                </span>{' '}
                was saved. Enter the next check-up date below to schedule an automatic email reminder before their visit.
              </p>

              {errorMsg && (
                <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="prompt-appt-date" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                    Next Appointment Date
                  </label>
                  <input
                    id="prompt-appt-date"
                    type="date"
                    value={promptApptDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPromptApptDate(val);
                      if (val) {
                        setPromptSendDate(computeDefaultReminderSendDate(val, 1));
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 bg-white font-mono-num"
                  />
                </div>

                <div className="flex items-end pb-1.5">
                  <label className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={promptReminderEnabled}
                      onChange={(e) => setPromptReminderEnabled(e.target.checked)}
                      className="w-4 h-4 accent-[#0B3B8C]"
                    />
                    <Mail className="w-4 h-4 text-[#0077C8]" />
                    <span>Enable Email Reminder</span>
                  </label>
                </div>
              </div>

              {promptReminderEnabled && (
                <div className="border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="prompt-send-date" className="block text-xs font-bold text-slate-700 mb-1">
                        Scheduled Email Send Date (Before Check-up)
                      </label>
                      <input
                        id="prompt-send-date"
                        type="date"
                        required
                        value={promptSendDate}
                        onChange={(e) => setPromptSendDate(e.target.value)}
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white font-mono-num"
                      />
                    </div>
                    <div>
                      <label htmlFor="prompt-email" className="block text-xs font-bold text-slate-700 mb-1">
                        Patient Email Address *
                      </label>
                      <input
                        id="prompt-email"
                        type="email"
                        required
                        value={promptRecipientEmail}
                        onChange={(e) => setPromptRecipientEmail(e.target.value)}
                        placeholder="patient@example.com"
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="prompt-cc" className="block text-xs font-bold text-slate-700 mb-1">
                      Reason / Chief Complaint (Included in Email)
                    </label>
                    <input
                      id="prompt-cc"
                      type="text"
                      value={promptChiefComplaints}
                      onChange={(e) => setPromptChiefComplaints(e.target.value)}
                      placeholder="e.g., Follow-up check-up for BP & laboratory review"
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                    />
                  </div>

                  <div>
                    <label htmlFor="prompt-note" className="block text-xs font-bold text-slate-700 mb-1">
                      Doctor&rsquo;s Reminder / Preparation Advice
                    </label>
                    <textarea
                      id="prompt-note"
                      rows={2}
                      value={promptDoctorNote}
                      onChange={(e) => setPromptDoctorNote(e.target.value)}
                      placeholder="e.g., Please fast for 8–10 hours and bring your home BP monitoring log."
                      className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowApptReminderModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 cursor-pointer"
              >
                Skip / Close
              </button>
              <button
                type="submit"
                disabled={isSavingReminder}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer disabled:opacity-60"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>
                  {isSavingReminder
                    ? 'Saving...'
                    : promptReminderEnabled
                      ? 'Save & Schedule Email Reminder'
                      : 'Save Appointment Date'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {viewingDoc && (
        <DocumentViewerModal
          document={viewingDoc}
          onClose={() => setViewingDoc(null)}
          onConfirmDelete={handleDeleteDocument}
        />
      )}

      {/* Pop-up Modal: Edit Patient Details */}
      {showEditPatientModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePatientDetails}
            className="bg-white border border-slate-300 w-full max-w-4xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-base font-bold">
                Edit Patient Details — {patient.mrn}
              </h2>
              <button
                type="button"
                aria-label="Close edit patient modal"
                onClick={() => setShowEditPatientModal(false)}
                className="p-1 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {errorMsg && (
                <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-sm">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="edit-fn" className="block text-xs font-bold text-slate-700 mb-1">
                    First Name *
                  </label>
                  <input
                    id="edit-fn"
                    type="text"
                    required
                    value={editFirstName}
                    onChange={(e) => setEditFirstName(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="edit-ln" className="block text-xs font-bold text-slate-700 mb-1">
                    Last Name *
                  </label>
                  <input
                    id="edit-ln"
                    type="text"
                    required
                    value={editLastName}
                    onChange={(e) => setEditLastName(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="edit-gender" className="block text-xs font-bold text-slate-700 mb-1">
                    Gender *
                  </label>
                  <select
                    id="edit-gender"
                    value={editGender}
                    onChange={(e) => setEditGender(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="edit-bday" className="block text-xs font-bold text-slate-700 mb-1">
                    Birthday *
                  </label>
                  <input
                    id="edit-bday"
                    type="date"
                    required
                    value={editBirthday}
                    onChange={(e) => setEditBirthday(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="edit-contact" className="block text-xs font-bold text-slate-700 mb-1">
                    Contact Number *
                  </label>
                  <input
                    id="edit-contact"
                    type="text"
                    required
                    value={editContact}
                    onChange={(e) => setEditContact(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="edit-email" className="block text-xs font-bold text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    id="edit-email"
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-addr" className="block text-xs font-bold text-slate-700 mb-1">
                  Address *
                </label>
                <input
                  id="edit-addr"
                  type="text"
                  required
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-slate-200 pt-3">
                <div>
                  <label htmlFor="edit-guardian" className="block text-xs font-bold text-slate-700 mb-1">
                    Emergency Guardian Name
                  </label>
                  <input
                    id="edit-guardian"
                    type="text"
                    value={editGuardianName}
                    onChange={(e) => setEditGuardianName(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="edit-guardian-contact" className="block text-xs font-bold text-slate-700 mb-1">
                    Emergency Contact Number
                  </label>
                  <input
                    id="edit-guardian-contact"
                    type="text"
                    value={editGuardianContact}
                    onChange={(e) => setEditGuardianContact(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="edit-blood" className="block text-xs font-bold text-slate-700 mb-1">
                    Blood Type
                  </label>
                  <select
                    id="edit-blood"
                    value={editBloodType}
                    onChange={(e) => setEditBloodType(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  >
                    {BLOOD_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        {bt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3 space-y-2.5">
                <label className="inline-flex items-center gap-2 text-sm font-bold text-[#0B3B8C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsHmo}
                    onChange={(e) => setEditIsHmo(e.target.checked)}
                    className="w-4 h-4 accent-[#0B3B8C]"
                  />
                  <span>HMO Registered</span>
                </label>

                {editIsHmo && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-blue-50/50 border border-blue-200 p-3">
                    <div>
                      <label htmlFor="edit-hmo-provider" className="block text-xs font-bold text-slate-700 mb-1">
                        HMO Provider
                      </label>
                      <select
                        id="edit-hmo-provider"
                        value={editHmoProvider}
                        onChange={(e) => setEditHmoProvider(e.target.value)}
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                      >
                        {HMO_PROVIDERS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="edit-hmo-id" className="block text-xs font-bold text-slate-700 mb-1">
                        HMO ID / Registration No.
                      </label>
                      <input
                        id="edit-hmo-id"
                        type="text"
                        value={editHmoIdNumber}
                        onChange={(e) => setEditHmoIdNumber(e.target.value)}
                        placeholder="e.g., MAX-8899-1122"
                        className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-200 pt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editIsSmoker}
                      onChange={(e) => setEditIsSmoker(e.target.checked)}
                      className="w-4 h-4 accent-[#0B3B8C]"
                    />
                    <span>Smoker</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editIsDrinker}
                      onChange={(e) => setEditIsDrinker(e.target.checked)}
                      className="w-4 h-4 accent-[#0B3B8C]"
                    />
                    <span>Alcohol Drinker</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editHasSurgical}
                      onChange={(e) => setEditHasSurgical(e.target.checked)}
                      className="w-4 h-4 accent-[#0B3B8C]"
                    />
                    <span>Surgical History</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editHasOb}
                      onChange={(e) => setEditHasOb(e.target.checked)}
                      className="w-4 h-4 accent-[#0B3B8C]"
                    />
                    <span>OB History</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editHasSexual}
                      onChange={(e) => setEditHasSexual(e.target.checked)}
                      className="w-4 h-4 accent-[#0B3B8C]"
                    />
                    <span>Sexual History</span>
                  </label>
                </div>

                <div className="space-y-2">
                  {editHasSurgical && (
                    <input
                      type="text"
                      value={editSurgicalNotes}
                      onChange={(e) => setEditSurgicalNotes(e.target.value)}
                      placeholder="Surgical history details..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300"
                    />
                  )}
                  {editHasOb && (
                    <input
                      type="text"
                      value={editObNotes}
                      onChange={(e) => setEditObNotes(e.target.value)}
                      placeholder="OB history details..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300"
                    />
                  )}
                  {editHasSexual && (
                    <input
                      type="text"
                      value={editSexualNotes}
                      onChange={(e) => setEditSexualNotes(e.target.value)}
                      placeholder="Sexual history details..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300"
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowEditPatientModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingPatient}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingPatient ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pop-up Modal: Delete Patient Confirmation */}
      {showDeletePatientModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-red-600 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-red-700">Delete Patient Record</h2>
              <button
                type="button"
                aria-label="Close delete confirmation"
                onClick={() => setShowDeletePatientModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-sm">
                {errorMsg}
              </div>
            )}

            <p className="text-sm text-slate-700">
              Permanently delete{' '}
              <span className="font-bold text-slate-900">
                {patient.lastName.toUpperCase()}, {patient.firstName} ({patient.mrn})
              </span>{' '}
              and all associated visits, prescriptions, certificates, and scanned documents?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeletePatientModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingPatient}
                onClick={handleConfirmDeletePatient}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingPatient ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
