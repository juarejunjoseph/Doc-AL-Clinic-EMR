import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  FileUp,
  MapPin,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  BLOOD_TYPES,
  DOCTOR_PROFILE,
  DOCUMENT_TYPES,
  HMO_PROVIDERS,
} from '../constants/clinic.ts';
import type { ClinicPublicProfile, PatientRecord } from '../types/clinic.ts';
import {
  calculateAgeFromBirthday,
  calculateBmi,
  filterExistingPatientsForFollowUp,
} from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { fileToCompactDataUrl } from '../lib/fileUtils.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

interface FrontDeskKioskViewProps {
  existingPatients: PatientRecord[];
  initialShowForm?: boolean;
  isStandaloneKiosk?: boolean;
  isPublicMode?: boolean;
  clinicUid?: string | null;
  clinicProfile?: ClinicPublicProfile | null;
  onExitKiosk?: () => void;
  onRegistrationComplete?: () => Promise<void>;
}

interface PendingScan {
  id: string;
  documentName: string;
  documentType: string;
  mimeType: string;
  previewDataUrl: string | null;
}

interface FollowUpSearchCandidate {
  id: number;
  mrn: string;
  firstName: string;
  lastName: string;
  gender: string;
  ageLabel: string;
  subtitle: string;
}

const REGISTRATION_STEPS = [
  { step: 1, title: 'Purpose & Clinic' },
  { step: 2, title: 'Patient Info' },
  { step: 3, title: 'Emergency Contact' },
  { step: 4, title: 'Vitals & History' },
  { step: 5, title: 'Lab Documents' },
] as const;

export const FrontDeskKioskView: React.FC<FrontDeskKioskViewProps> = ({
  existingPatients,
  initialShowForm = false,
  isStandaloneKiosk = false,
  isPublicMode = false,
  clinicUid = null,
  clinicProfile = null,
  onExitKiosk,
  onRegistrationComplete,
}) => {
  const activeDoctorName = clinicProfile?.doctorName || DOCTOR_PROFILE.name;
  const activeDoctorCredentials = clinicProfile?.doctorCredentials ?? DOCTOR_PROFILE.credentials;
  const activeDoctorSpecialty = clinicProfile?.doctorSpecialty || DOCTOR_PROFILE.specialty;
  const activeDoctorLicense = clinicProfile?.doctorLicenseNumber || DOCTOR_PROFILE.licenseNumber;
  const activeCity = clinicProfile?.clinicCity || DOCTOR_PROFILE.city;
  const activeClinics =
    clinicProfile?.clinics && clinicProfile.clinics.length > 0
      ? clinicProfile.clinics
      : DOCTOR_PROFILE.clinics;

  const [showForm, setShowForm] = useState(initialShowForm);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [maxVisitedStep, setMaxVisitedStep] = useState<number>(1);
  const [isFollowUpMode, setIsFollowUpMode] = useState<boolean>(false);
  const [isFollowUpModalOpen, setIsFollowUpModalOpen] = useState<boolean>(false);
  const [followUpSearchQuery, setFollowUpSearchQuery] = useState<string>('');
  const [pendingFollowUpPatientId, setPendingFollowUpPatientId] = useState<string>('');
  const [selectedFollowUpCandidate, setSelectedFollowUpCandidate] = useState<FollowUpSearchCandidate | null>(null);
  const [publicSearchResults, setPublicSearchResults] = useState<FollowUpSearchCandidate[]>([]);
  const [isSearchingPublic, setIsSearchingPublic] = useState<boolean>(false);

  useEffect(() => {
    setShowForm(initialShowForm);
    if (initialShowForm) {
      setCurrentStep(1);
      setMaxVisitedStep(1);
      setIsFollowUpMode(false);
      setIsFollowUpModalOpen(false);
      setFollowUpSearchQuery('');
      setPendingFollowUpPatientId('');
      setSelectedFollowUpCandidate(null);
      setPublicSearchResults([]);
    }
  }, [initialShowForm]);

  const [selectedExistingId, setSelectedExistingId] = useState<string>('');
  const [clinicLocation, setClinicLocation] = useState<string>(activeClinics[0]?.name || DOCTOR_PROFILE.clinics[0].name);
  const [purpose, setPurpose] = useState<string>('CONSULTATION');
  const [visitMode, setVisitMode] = useState<'WALK_IN' | 'HMO'>('WALK_IN');
  const [hmoProvider, setHmoProvider] = useState<string>('Maxicare');
  const [hmoIdNumber, setHmoIdNumber] = useState<string>('');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female'>('Male');
  const [address, setAddress] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [birthday, setBirthday] = useState('');

  const [guardianName, setGuardianName] = useState('');
  const [guardianContact, setGuardianContact] = useState('');

  const [temperature, setTemperature] = useState('');
  const [respiratoryRate, setRespiratoryRate] = useState('');
  const [pulseRate, setPulseRate] = useState('');
  const [systolicBp, setSystolicBp] = useState('');
  const [diastolicBp, setDiastolicBp] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [bloodType, setBloodType] = useState('Unknown');

  const [isSmoker, setIsSmoker] = useState(false);
  const [isDrinker, setIsDrinker] = useState(false);
  const [hasSurgicalHistory, setHasSurgicalHistory] = useState(false);
  const [surgicalHistoryNotes, setSurgicalHistoryNotes] = useState('');
  const [hasObHistory, setHasObHistory] = useState(false);
  const [obHistoryNotes, setObHistoryNotes] = useState('');
  const [hasSexualHistory, setHasSexualHistory] = useState(false);
  const [sexualHistoryNotes, setSexualHistoryNotes] = useState('');
  const [chiefComplaints, setChiefComplaints] = useState('');

  const [scanDocType, setScanDocType] = useState<string>(DOCUMENT_TYPES[0]);
  const [pendingScans, setPendingScans] = useState<PendingScan[]>([]);
  const [isUploadingScan, setIsUploadingScan] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<{
    patientName: string;
    mrn: string;
    visitCode: string;
  } | null>(null);

  useEffect(() => {
    if (activeClinics.length > 0 && !activeClinics.some((c) => c.name === clinicLocation)) {
      setClinicLocation(activeClinics[0].name);
    }
  }, [activeClinics, clinicLocation]);

  const computedAge = useMemo(() => calculateAgeFromBirthday(birthday), [birthday]);
  const computedBmi = useMemo(() => calculateBmi(heightCm, weightKg), [heightCm, weightKg]);

  useEffect(() => {
    if (!isFollowUpModalOpen || !isPublicMode) {
      return;
    }

    const trimmed = followUpSearchQuery.trim();
    if (trimmed.length < 2) {
      setPublicSearchResults([]);
      setIsSearchingPublic(false);
      return;
    }

    const controller = new AbortController();
    setIsSearchingPublic(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: trimmed });
        if (clinicUid) params.set('clinic', clinicUid);
        const res = await fetch(`/api/public/patients/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          setPublicSearchResults([]);
          return;
        }
        const data = await res.json();
        const rows = Array.isArray(data.patients) ? data.patients : [];
        setPublicSearchResults(
          rows.map(
            (p: {
              id: number;
              mrn: string;
              firstName: string;
              lastName: string;
              gender: string;
              ageLabel: string;
              maskedContact: string;
            }) => ({
              id: Number(p.id),
              mrn: String(p.mrn),
              firstName: String(p.firstName),
              lastName: String(p.lastName),
              gender: String(p.gender),
              ageLabel: String(p.ageLabel || '—'),
              subtitle: `${p.ageLabel || '—'} · ${p.gender} · ${p.maskedContact}`,
            }),
          ),
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setPublicSearchResults([]);
      } finally {
        setIsSearchingPublic(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isFollowUpModalOpen, isPublicMode, followUpSearchQuery, clinicUid]);

  const followUpSearchResults: FollowUpSearchCandidate[] = useMemo(() => {
    if (isPublicMode) {
      return publicSearchResults;
    }
    return filterExistingPatientsForFollowUp(existingPatients, followUpSearchQuery, 12).map((p) => {
      const ageLabel = calculateAgeFromBirthday(p.birthday).label;
      return {
        id: p.id,
        mrn: p.mrn,
        firstName: p.firstName,
        lastName: p.lastName,
        gender: p.gender,
        ageLabel,
        subtitle: `${ageLabel} · ${p.gender} · ${p.contactNumber} · ${p.address}`,
      };
    });
  }, [isPublicMode, publicSearchResults, existingPatients, followUpSearchQuery]);

  const pendingFollowUpPatient = useMemo(
    () =>
      followUpSearchResults.find((p) => String(p.id) === pendingFollowUpPatientId) ??
      (selectedFollowUpCandidate && String(selectedFollowUpCandidate.id) === pendingFollowUpPatientId
        ? selectedFollowUpCandidate
        : null),
    [followUpSearchResults, pendingFollowUpPatientId, selectedFollowUpCandidate],
  );

  const activeFollowUpPatient: FollowUpSearchCandidate | null = useMemo(() => {
    if (selectedFollowUpCandidate && String(selectedFollowUpCandidate.id) === selectedExistingId) {
      return selectedFollowUpCandidate;
    }
    const found = existingPatients.find((p) => String(p.id) === selectedExistingId);
    if (!found) return null;
    const ageLabel = calculateAgeFromBirthday(found.birthday).label;
    return {
      id: found.id,
      mrn: found.mrn,
      firstName: found.firstName,
      lastName: found.lastName,
      gender: found.gender,
      ageLabel,
      subtitle: `${ageLabel} · ${found.gender} · ${found.contactNumber}`,
    };
  }, [selectedFollowUpCandidate, existingPatients, selectedExistingId]);

  const handleSelectReturningPatient = (patientIdStr: string) => {
    setSelectedExistingId(patientIdStr);
    if (!patientIdStr) return;
    const found = existingPatients.find((p) => String(p.id) === patientIdStr);
    if (!found) return;
    setFirstName(found.firstName);
    setLastName(found.lastName);
    setGender(found.gender === 'Female' ? 'Female' : 'Male');
    setBirthday(found.birthday);
    setAddress(found.address);
    setContactNumber(found.contactNumber);
    setEmail(found.email ?? '');
    setGuardianName(found.guardianName ?? '');
    setGuardianContact(found.guardianContact ?? '');
    setBloodType(found.bloodType ?? 'Unknown');
    setIsSmoker(found.isSmoker);
    setIsDrinker(found.isDrinker);
    setHasSurgicalHistory(found.hasSurgicalHistory);
    setSurgicalHistoryNotes(found.surgicalHistoryNotes ?? '');
    setHasObHistory(found.hasObHistory);
    setObHistoryNotes(found.obHistoryNotes ?? '');
    setHasSexualHistory(found.hasSexualHistory);
    setSexualHistoryNotes(found.sexualHistoryNotes ?? '');
    if (found.isHmoRegistered) {
      setVisitMode('HMO');
      if (found.hmoProvider) setHmoProvider(found.hmoProvider);
      setHmoIdNumber(found.hmoIdNumber ?? '');
    } else {
      setVisitMode('WALK_IN');
      setHmoIdNumber('');
    }
  };

  const resetForm = () => {
    setSelectedExistingId('');
    setIsFollowUpMode(false);
    setIsFollowUpModalOpen(false);
    setFollowUpSearchQuery('');
    setPendingFollowUpPatientId('');
    setSelectedFollowUpCandidate(null);
    setPublicSearchResults([]);
    setHmoIdNumber('');
    setFirstName('');
    setLastName('');
    setGender('Male');
    setAddress('');
    setContactNumber('');
    setEmail('');
    setBirthday('');
    setGuardianName('');
    setGuardianContact('');
    setTemperature('');
    setRespiratoryRate('');
    setPulseRate('');
    setSystolicBp('');
    setDiastolicBp('');
    setHeightCm('');
    setWeightKg('');
    setBloodType('Unknown');
    setIsSmoker(false);
    setIsDrinker(false);
    setHasSurgicalHistory(false);
    setSurgicalHistoryNotes('');
    setHasObHistory(false);
    setObHistoryNotes('');
    setHasSexualHistory(false);
    setSexualHistoryNotes('');
    setChiefComplaints('');
    setPendingScans([]);
    setScanNotice(null);
    setErrorMsg(null);
    setCurrentStep(1);
    setMaxVisitedStep(1);
  };

  const openFollowUpModal = () => {
    setFollowUpSearchQuery('');
    setPublicSearchResults([]);
    setPendingFollowUpPatientId(selectedExistingId || '');
    setIsFollowUpModalOpen(true);
  };

  const handleConfirmFollowUp = () => {
    if (!pendingFollowUpPatient) return;
    setSelectedFollowUpCandidate(pendingFollowUpPatient);
    if (isPublicMode) {
      setSelectedExistingId(String(pendingFollowUpPatient.id));
    } else {
      handleSelectReturningPatient(String(pendingFollowUpPatient.id));
    }
    setPurpose('CONSULTATION');
    setIsFollowUpMode(true);
    setIsFollowUpModalOpen(false);
    setErrorMsg(null);
    setShowForm(true);
    setCurrentStep(4);
    setMaxVisitedStep(5);
  };

  const handleClearFollowUp = () => {
    resetForm();
  };

  const handleScanFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingScan(true);
    setScanNotice(null);

    try {
      const previewDataUrl = await fileToCompactDataUrl(file);
      setScanNotice(`Attached "${file.name}" for clinic server upload.`);

      setPendingScans((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          documentName: file.name,
          documentType: scanDocType,
          mimeType: file.type || 'image/jpeg',
          previewDataUrl,
        },
      ]);
    } finally {
      setIsUploadingScan(false);
      e.target.value = '';
    }
  };

  const validateStep2 = (): boolean => {
    if (!firstName.trim() || !lastName.trim() || !birthday || !contactNumber.trim() || !address.trim()) {
      setErrorMsg('Please fill in First Name, Last Name, Birthday, Contact Number, and Address.');
      return false;
    }
    setErrorMsg(null);
    return true;
  };

  const handleNextStep = () => {
    if (currentStep === 2 && !validateStep2()) {
      return;
    }
    setErrorMsg(null);
    const next = Math.min(5, currentStep + 1);
    setCurrentStep(next);
    setMaxVisitedStep((prev) => Math.max(prev, next));
  };

  const handlePrevStep = () => {
    setErrorMsg(null);
    const minStep = isFollowUpMode ? 4 : 1;
    setCurrentStep((prev) => Math.max(minStep, prev - 1));
  };

  const handleStepCircleClick = (targetStep: number) => {
    if (isFollowUpMode && targetStep < 4) return;
    if (targetStep > currentStep && currentStep === 2 && !validateStep2()) {
      return;
    }
    if (targetStep <= maxVisitedStep || targetStep === currentStep + 1) {
      setErrorMsg(null);
      setCurrentStep(targetStep);
      setMaxVisitedStep((prev) => Math.max(prev, targetStep));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentStep < 5) {
      handleNextStep();
      return;
    }
    setErrorMsg(null);

    if (!(isFollowUpMode && selectedExistingId) && !validateStep2()) {
      setCurrentStep(2);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        existingPatientId: selectedExistingId ? Number(selectedExistingId) : null,
        preserveExistingProfile: isFollowUpMode && Boolean(selectedExistingId),
        clinicUid: isPublicMode ? clinicUid : undefined,
        firstName,
        lastName,
        gender,
        birthday,
        address,
        contactNumber,
        email,
        guardianName,
        guardianContact,
        bloodType,
        isSmoker,
        isDrinker,
        hasSurgicalHistory,
        surgicalHistoryNotes,
        hasObHistory,
        obHistoryNotes,
        hasSexualHistory,
        sexualHistoryNotes,
        isHmoRegistered: visitMode === 'HMO',
        hmoProvider: visitMode === 'HMO' ? hmoProvider : null,
        hmoIdNumber: visitMode === 'HMO' ? hmoIdNumber : null,
        clinicLocation,
        purpose,
        visitMode,
        temperature,
        respiratoryRate,
        pulseRate,
        systolicBp,
        diastolicBp,
        heightCm,
        weightKg,
        chiefComplaints,
        initialDocuments: pendingScans.map((s) => ({
          documentName: s.documentName,
          documentType: s.documentType,
          mimeType: s.mimeType,
          previewDataUrl: s.previewDataUrl,
        })),
      };

      const res = isPublicMode
        ? await fetch('/api/public/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/patients/register', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Registration failed.');
      }

      if (!isPublicMode && onRegistrationComplete) {
        await onRegistrationComplete();
      }
      setCompletedReceipt({
        patientName: `${data.patient.firstName} ${data.patient.lastName}`,
        mrn: data.patient.mrn,
        visitCode: data.visit.visitCode,
      });
      resetForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit registration.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (completedReceipt) {
    return (
      <div className="bg-white border border-slate-200 p-6 sm:p-10 max-w-2xl mx-auto my-6 text-center">
        <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto mb-3" />
        <h2 className="text-2xl sm:text-3xl font-bold text-[#0B3B8C]">
          {isPublicMode ? 'Check-In Complete' : 'Patient Registered in Queue'}
        </h2>
        <p className="text-lg sm:text-xl text-slate-800 font-semibold mt-2">
          {completedReceipt.patientName}
        </p>

        {isPublicMode ? (
          <div className="mt-6 max-w-md mx-auto border-2 border-[#0B3B8C] bg-blue-50/50 px-6 py-6">
            <p className="text-sm font-bold uppercase tracking-wide text-slate-600">
              Patient Number
            </p>
            <p className="font-mono-num text-4xl sm:text-5xl font-extrabold text-[#0B3B8C] tracking-wider mt-1.5">
              {completedReceipt.mrn}
            </p>
          </div>
        ) : (
          <div className="mt-5 inline-grid grid-cols-1 sm:grid-cols-2 gap-5 border-2 border-[#0B3B8C]/30 bg-slate-50 px-7 py-5 text-left">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Patient Number</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-extrabold text-[#0B3B8C] mt-0.5">
                {completedReceipt.mrn}
              </p>
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Queue / Visit Code</p>
              <p className="font-mono-num text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
                {completedReceipt.visitCode}
              </p>
            </div>
          </div>
        )}

        <p className="mt-5 text-base sm:text-lg font-medium text-slate-700 max-w-md mx-auto">
          Please take a seat and wait for your number to be called.
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <button
            type="button"
            onClick={() => {
              setCompletedReceipt(null);
              setIsFollowUpMode(false);
              setCurrentStep(1);
              setMaxVisitedStep(1);
              setShowForm(true);
            }}
            className="min-h-[44px] px-6 py-3 text-base font-semibold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
          >
            {isPublicMode ? 'New Registration' : 'Register Next Patient'}
          </button>
          <button
            type="button"
            onClick={() => {
              setCompletedReceipt(null);
              setShowForm(false);
              if (!isPublicMode && onExitKiosk) onExitKiosk();
            }}
            className="min-h-[44px] px-6 py-3 text-base font-semibold bg-white text-[#0B3B8C] border border-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
          >
            {isPublicMode ? 'Back to Clinic Home' : 'Back to Patient List'}
          </button>
        </div>
      </div>
    );
  }

  const followUpSearchModal = isFollowUpModalOpen ? (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="followup-search-title"
    >
      <div className="bg-white border border-slate-300 shadow-2xl w-full max-w-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <h2 id="followup-search-title" className="text-lg font-bold text-[#0B3B8C]">
            Returning Patient Search
          </h2>
          <button
            type="button"
            aria-label="Close Follow-up Search"
            onClick={() => setIsFollowUpModalOpen(false)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-2.5">
          {/* Search Bar + Google-style Instant Suggestions List */}
          <div>
            <label htmlFor="followup-search-input" className="sr-only">
              Search returning patient by name or patient number
            </label>
            <div className="flex items-center gap-3 px-3.5 min-h-[48px] border-2 border-slate-300 bg-white focus-within:border-[#0B3B8C] transition-colors">
              <Search className="w-5 h-5 text-slate-400 shrink-0" />
              <input
                id="followup-search-input"
                type="text"
                inputMode="search"
                autoFocus
                value={followUpSearchQuery}
                onChange={(e) => setFollowUpSearchQuery(e.target.value)}
                placeholder="Search name or Patient No. (PN-...)..."
                className="w-full py-2.5 text-base text-slate-900 bg-transparent focus:outline-none"
              />
              {followUpSearchQuery && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => setFollowUpSearchQuery('')}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {((isPublicMode && isSearchingPublic) ||
              followUpSearchResults.length > 0 ||
              (isPublicMode ? followUpSearchQuery.trim().length >= 2 : followUpSearchQuery.trim().length > 0)) && (
              <div className="mt-2 border border-slate-200 bg-white overflow-hidden">
                {isPublicMode && isSearchingPublic ? (
                  <div className="px-4 py-5 text-center text-sm text-slate-600">
                    Searching...
                  </div>
                ) : followUpSearchResults.length === 0 ? (
                  <div className="px-4 py-5 text-center text-sm text-slate-600">
                    No matching patient found.
                  </div>
                ) : (
                  <ul role="listbox" aria-label="Matching returning patients" className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {followUpSearchResults.map((p) => {
                      const isPicked = String(p.id) === pendingFollowUpPatientId;
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={isPicked}
                            onClick={() => setPendingFollowUpPatientId(String(p.id))}
                            className={`w-full min-h-[56px] px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                              isPicked
                                ? 'bg-blue-50 border-l-4 border-l-[#0B3B8C]'
                                : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <span
                                className={`mt-0.5 w-7 h-7 flex items-center justify-center shrink-0 ${
                                  isPicked ? 'bg-[#0B3B8C] text-white' : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {isPicked ? <Check className="w-4 h-4" /> : <Search className="w-3.5 h-3.5" />}
                              </span>
                              <div className="min-w-0">
                                <p className={`text-sm sm:text-base truncate ${isPicked ? 'font-bold text-[#0B3B8C]' : 'font-semibold text-slate-900'}`}>
                                  {p.lastName}, {p.firstName}
                                </p>
                                <p className="text-xs text-slate-600 truncate">
                                  {p.subtitle}
                                </p>
                              </div>
                            </div>

                            <span className="font-mono-num text-xs font-bold px-2.5 py-1 border border-slate-200 bg-slate-50 text-[#0B3B8C] shrink-0">
                              {p.mrn}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-slate-700 min-w-0">
            {pendingFollowUpPatient && (
              <span className="font-semibold text-[#0B3B8C] block truncate">
                {pendingFollowUpPatient.lastName}, {pendingFollowUpPatient.firstName} ({pendingFollowUpPatient.mrn})
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsFollowUpModalOpen(false)}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!pendingFollowUpPatient}
              onClick={handleConfirmFollowUp}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm sm:text-base font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white border border-[#0B3B8C] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <UserCheck className="w-4 h-4" />
              <span>Follow-up Check-Up</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  /* =====================================================================
   * LANDING PAGE (iPad Portrait First · No QR Code · Register CTA Row 1)
   * ===================================================================== */
  if (!showForm) {
    return (
      <div className="bg-white border border-slate-200 p-5 sm:p-8 space-y-7">
        {isStandaloneKiosk && onExitKiosk && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onExitKiosk}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
            >
              Return to Staff Portal
            </button>
          </div>
        )}

        {/* FIRST ROW: Register & Follow-up Check-Up CTAs */}
        <section className="border-2 border-[#0B3B8C] bg-blue-50/40 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-5">
          <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
            <DocAlLogo compact />
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#0B3B8C]">Self Check-in</h2>
              <p className="text-sm sm:text-base text-slate-600 mt-0.5">
                Tap Register for new check-ins or Follow-up Check-Up for returning patients.
              </p>
            </div>
          </div>

          <div className="w-full sm:w-auto flex flex-col gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsFollowUpMode(false);
                setSelectedExistingId('');
                setSelectedFollowUpCandidate(null);
                setCurrentStep(1);
                setMaxVisitedStep(1);
                setShowForm(true);
              }}
              className="w-full sm:w-auto min-h-[52px] py-3.5 px-7 text-lg font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white border border-[#0B3B8C] flex items-center justify-center gap-3 transition-colors cursor-pointer"
            >
              <UserPlus className="w-6 h-6" />
              <span>Register</span>
            </button>

            <button
              type="button"
              onClick={openFollowUpModal}
              className="w-full sm:w-auto min-h-[48px] py-3 px-6 text-base font-bold bg-white hover:bg-[#0B3B8C] text-[#0B3B8C] hover:text-white border-2 border-[#0B3B8C] flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
            >
              <Search className="w-5 h-5 shrink-0" />
              <span>Follow-up Check-Up</span>
            </button>
          </div>
        </section>

        {/* SECOND ROW: Doctor Name & Details (Left) <-> Doctor Portrait (Right) */}
        <section className="flex flex-row items-center justify-between gap-5 border-b border-slate-200 pb-6">
          <div className="space-y-1.5 min-w-0 flex-1">
            <p className="text-sm sm:text-base font-semibold text-[#0077C8] flex items-center gap-2">
              <Stethoscope className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span>{activeDoctorSpecialty}</span>
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0B3B8C] leading-tight">
              {activeDoctorName}
              {activeDoctorCredentials ? `, ${activeDoctorCredentials}` : ''}
            </h1>
            <p className="text-sm text-slate-600 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#0077C8] shrink-0" />
              <span>{activeCity}</span>
            </p>
            {activeDoctorLicense && (
              <p className="font-mono-num text-xs text-slate-500">
                PRC License No.: {activeDoctorLicense}
              </p>
            )}
          </div>

          <div className="w-28 h-28 sm:w-36 sm:h-36 shrink-0 border-2 border-[#0B3B8C] bg-white overflow-hidden">
            <img
              src={DOCTOR_PROFILE.portraitUrl}
              alt={activeDoctorName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          </div>
        </section>

        {/* THIRD ROW: Clinic Schedules */}
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">Clinic Locations &amp; Schedules</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeClinics.map((c) => (
              <div key={c.id} className="border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-base font-bold text-[#0B3B8C]">{c.name}</h3>
                <p className="text-sm text-slate-700 mt-1">{c.address}</p>
                <p className="text-sm text-slate-700 mt-2 flex items-start gap-2">
                  <Clock className="w-4 h-4 text-[#0077C8] shrink-0 mt-0.5" />
                  <span>{c.schedule}</span>
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* FOURTH ROW: Available Services */}
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">Available Services</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {DOCTOR_PROFILE.services.map((srv) => (
              <div
                key={srv.code}
                className="border border-slate-200 bg-white px-4 py-3 flex items-center justify-between"
              >
                <div>
                  <p className="text-base font-bold text-slate-900">{srv.label}</p>
                  <p className="text-sm text-slate-600">{srv.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {followUpSearchModal}
      </div>
    );
  }

  /* =====================================================================
   * INTERACTIVE PATIENT REGISTRATION PROCESS FLOW
   * ===================================================================== */
  const displayedSteps = isFollowUpMode
    ? REGISTRATION_STEPS.filter((s) => s.step >= 4).map((s, idx) => ({
        ...s,
        title: s.step === 4 ? 'Vitals & Chief Complaint' : s.title,
        displayIndex: idx + 1,
      }))
    : REGISTRATION_STEPS.map((s) => ({
        ...s,
        displayIndex: s.step,
      }));

  const activeStepEntry =
    displayedSteps.find((s) => s.step === currentStep) ?? displayedSteps[0];
  const totalDisplayedSteps = displayedSteps.length;
  const activeDisplayIndex = activeStepEntry.displayIndex;

  return (
    <div className="bg-white border border-slate-200 p-5 sm:p-8 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 mb-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowForm(false)}
            className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 text-base font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
            <span>Back</span>
          </button>
          <h1 className="text-2xl font-bold text-[#0B3B8C]">
            {isFollowUpMode ? 'Follow-up Check-Up' : 'Patient Registration'}
          </h1>
        </div>

        {(isPublicMode || existingPatients.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openFollowUpModal}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm sm:text-base font-bold border-2 border-[#0B3B8C] bg-blue-50/70 text-[#0B3B8C] hover:bg-[#0B3B8C] hover:text-white transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>{isFollowUpMode ? 'Change Patient' : 'Follow-up Check-Up'}</span>
            </button>
            {isFollowUpMode && (
              <button
                type="button"
                onClick={handleClearFollowUp}
                className="min-h-[44px] px-3.5 py-2 text-sm font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                New Patient
              </button>
            )}
          </div>
        )}
      </div>

      {isFollowUpMode && activeFollowUpPatient && (
        <div className="mb-5 border border-[#0077C8]/40 bg-blue-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-[#0077C8]">
              Follow-up Patient Selected
            </p>
            <p className="text-lg font-bold text-[#0B3B8C] truncate">
              {activeFollowUpPatient.lastName}, {activeFollowUpPatient.firstName}
            </p>
            <p className="text-xs sm:text-sm text-slate-700 font-mono-num">
              {activeFollowUpPatient.mrn} · {activeFollowUpPatient.subtitle}
            </p>
          </div>
          <div className="sm:w-64 shrink-0">
            <label htmlFor="followup-clinic-location" className="block text-xs font-semibold text-slate-700 mb-1">
              Clinic Branch for Follow-up
            </label>
            <select
              id="followup-clinic-location"
              value={clinicLocation}
              onChange={(e) => setClinicLocation(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white text-slate-900"
            >
              {activeClinics.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Interactive Visual Step Indicator */}
      <nav aria-label="Registration Steps" className="mb-6 border border-slate-200 bg-slate-50 p-3.5 sm:p-5 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono-num font-bold text-[#0B3B8C] shrink-0">
                Step {activeDisplayIndex} of {totalDisplayedSteps}
              </span>
              <span className="text-slate-400 shrink-0" aria-hidden="true">·</span>
              <span className="font-bold text-slate-900 truncate">
                {activeStepEntry.title}
              </span>
            </div>
            <span className="font-mono-num text-xs font-semibold text-slate-600 tabular-nums shrink-0">
              {Math.round((activeDisplayIndex / totalDisplayedSteps) * 100)}%
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={activeDisplayIndex}
            aria-valuemin={1}
            aria-valuemax={totalDisplayedSteps}
            aria-label={`Registration progress: Step ${activeDisplayIndex} of ${totalDisplayedSteps}`}
            className="w-full h-2 bg-slate-200 overflow-hidden"
          >
            <div
              className="h-full bg-[#0B3B8C] transition-all duration-200"
              style={{ width: `${(activeDisplayIndex / totalDisplayedSteps) * 100}%` }}
            />
          </div>
        </div>

        <ol className={`grid gap-1.5 sm:gap-2.5 ${isFollowUpMode ? 'grid-cols-2' : 'grid-cols-5'}`}>
          {displayedSteps.map((item, idx) => {
            const isActive = currentStep === item.step;
            const isCompleted = currentStep > item.step;
            const isReachable = item.step <= maxVisitedStep || item.step === currentStep + 1;
            const hasNext = idx < displayedSteps.length - 1;
            const nextDone = currentStep > item.step;

            return (
              <li key={item.step} className="relative flex flex-col items-stretch text-center">
                {hasNext && (
                  <span
                    aria-hidden="true"
                    className={`hidden sm:block absolute top-[27px] left-[calc(50%+18px)] right-[calc(-50%+10px)] h-0.5 pointer-events-none z-0 ${
                      nextDone ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  />
                )}
                <button
                  type="button"
                  disabled={!isReachable}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={`Step ${item.displayIndex}: ${item.title}${isActive ? ' (Current step)' : isCompleted ? ' (Completed)' : ''}`}
                  onClick={() => handleStepCircleClick(item.step)}
                  className={`relative z-10 w-full h-full min-h-[56px] sm:min-h-[82px] px-1.5 pt-3 pb-2 sm:pt-3.5 sm:pb-2.5 flex flex-col items-center justify-start gap-1.5 border transition-colors ${
                    isActive
                      ? 'bg-[#0B3B8C] text-white border-2 border-[#0B3B8C] ring-2 ring-[#0077C8]/30 ring-offset-1 cursor-pointer'
                      : isCompleted
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-400 hover:bg-emerald-100 cursor-pointer'
                        : isReachable
                          ? 'bg-white text-[#0B3B8C] border-[#0077C8]/60 hover:border-[#0B3B8C] hover:bg-blue-50/40 cursor-pointer'
                          : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full font-mono-num text-xs font-bold flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-white text-[#0B3B8C] ring-2 ring-white/40'
                        : isCompleted
                          ? 'bg-emerald-600 text-white'
                          : isReachable
                            ? 'bg-blue-100 text-[#0B3B8C]'
                            : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    {isCompleted ? <Check className="w-4 h-4 stroke-[2.5]" /> : item.displayIndex}
                  </span>
                  <span
                    className={`text-[11px] leading-tight ${
                      isFollowUpMode ? 'block' : 'hidden sm:block'
                    } ${isActive ? 'font-bold text-white' : 'font-semibold'}`}
                  >
                    {item.title}
                  </span>
                  {!isFollowUpMode && (
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wide sm:hidden ${
                        isActive ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {isActive ? 'Active' : isCompleted ? 'Done' : `S${item.displayIndex}`}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {errorMsg && (
        <div role="alert" className="mb-5 border border-red-300 bg-red-50 text-red-800 px-4 py-3 text-base font-medium">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Purpose of Visit & Clinic */}
        {currentStep === 1 && (
          <section className="space-y-5">
            <h2 className="text-lg font-bold text-[#0B3B8C] border-b border-slate-200 pb-2">
              1. Purpose of Visit &amp; Clinic
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DOCTOR_PROFILE.services.map((srv) => (
                <button
                  key={srv.code}
                  type="button"
                  onClick={() => setPurpose(srv.code)}
                  className={`min-h-[56px] p-3.5 text-left border-2 transition-colors cursor-pointer ${
                    purpose === srv.code
                      ? 'border-[#0B3B8C] bg-blue-50 text-[#0B3B8C]'
                      : 'border-slate-300 bg-white text-slate-800 hover:border-slate-400'
                  }`}
                >
                  <p className="text-base font-bold">{srv.label}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{srv.detail}</p>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Walk-in or HMO
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVisitMode('WALK_IN')}
                    className={`min-h-[44px] py-3 px-3 text-base font-semibold border cursor-pointer ${
                      visitMode === 'WALK_IN'
                        ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                        : 'bg-white text-slate-800 border-slate-300'
                    }`}
                  >
                    Walk-in
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisitMode('HMO')}
                    className={`min-h-[44px] py-3 px-3 text-base font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                      visitMode === 'HMO'
                        ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                        : 'bg-white text-slate-800 border-slate-300'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>HMO</span>
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="clinic-location" className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Clinic Branch
                </label>
                <select
                  id="clinic-location"
                  value={clinicLocation}
                  onChange={(e) => setClinicLocation(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900"
                >
                  {activeClinics.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {visitMode === 'HMO' && (
                <>
                  <div>
                    <label htmlFor="hmo-provider" className="block text-sm font-semibold text-slate-700 mb-1.5">
                      HMO Provider
                    </label>
                    <select
                      id="hmo-provider"
                      value={hmoProvider}
                      onChange={(e) => setHmoProvider(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900"
                    >
                      {HMO_PROVIDERS.map((hmo) => (
                        <option key={hmo} value={hmo}>
                          {hmo}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="hmo-id-number" className="block text-sm font-semibold text-slate-700 mb-1.5">
                      HMO ID / Registration No.
                    </label>
                    <input
                      id="hmo-id-number"
                      type="text"
                      value={hmoIdNumber}
                      onChange={(e) => setHmoIdNumber(e.target.value)}
                      placeholder="Enter HMO ID or Reg. No."
                      className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num focus:outline-none focus:border-[#0B3B8C]"
                    />
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {/* Step 2: Patient Information */}
        {currentStep === 2 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-[#0B3B8C] border-b border-slate-200 pb-2">
              2. Patient Information
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="first-name" className="block text-sm font-semibold text-slate-700 mb-1">
                  First Name *
                </label>
                <input
                  id="first-name"
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>

              <div>
                <label htmlFor="last-name" className="block text-sm font-semibold text-slate-700 mb-1">
                  Last Name *
                </label>
                <input
                  id="last-name"
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>

              <div>
                <label htmlFor="gender" className="block text-sm font-semibold text-slate-700 mb-1">
                  Gender *
                </label>
                <select
                  id="gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value === 'Female' ? 'Female' : 'Male')}
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>

              <div>
                <label htmlFor="birthday" className="block text-sm font-semibold text-slate-700 mb-1">
                  Birthday *
                </label>
                <input
                  id="birthday"
                  type="date"
                  required
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  Age
                </label>
                <div className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-200 bg-slate-100 text-slate-900 font-mono-num font-bold">
                  {computedAge.label}
                </div>
              </div>

              <div>
                <label htmlFor="contact-number" className="block text-sm font-semibold text-slate-700 mb-1">
                  Contact Number *
                </label>
                <input
                  id="contact-number"
                  type="tel"
                  required
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  placeholder="09XX-XXX-XXXX"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="address" className="block text-sm font-semibold text-slate-700 mb-1">
                  Address *
                </label>
                <input
                  id="address"
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Barangay, Municipality / City, Province"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-semibold text-slate-700 mb-1">
                  Email (For Appointment Reminders)
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="patient@example.com"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>
            </div>
          </section>
        )}

        {/* Step 3: Contact Person in Case of Emergency */}
        {currentStep === 3 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-[#0B3B8C] border-b border-slate-200 pb-2">
              3. Contact Person in Case of Emergency
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="guardian-name" className="block text-sm font-semibold text-slate-700 mb-1">
                  Guardian / Emergency Contact Name
                </label>
                <input
                  id="guardian-name"
                  type="text"
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>
              <div>
                <label htmlFor="guardian-contact" className="block text-sm font-semibold text-slate-700 mb-1">
                  Emergency Contact Number
                </label>
                <input
                  id="guardian-contact"
                  type="tel"
                  value={guardianContact}
                  onChange={(e) => setGuardianContact(e.target.value)}
                  placeholder="09XX-XXX-XXXX"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>
            </div>
          </section>
        )}

        {/* Step 4: Vital Signs & Screening History (or Vital Signs & Chief Complaint for Follow-up) */}
        {currentStep === 4 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-[#0B3B8C] border-b border-slate-200 pb-2">
              {isFollowUpMode ? '1. Vital Signs & Chief Complaint' : '4. Vital Signs & Screening History'}
            </h2>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label htmlFor="temp" className="block text-sm font-semibold text-slate-700 mb-1">
                  Temperature (°C)
                </label>
                <input
                  id="temp"
                  type="text"
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  placeholder="36.5"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="resp-rate" className="block text-sm font-semibold text-slate-700 mb-1">
                  Respiratory Rate
                </label>
                <input
                  id="resp-rate"
                  type="text"
                  value={respiratoryRate}
                  onChange={(e) => setRespiratoryRate(e.target.value)}
                  placeholder="18 cpm"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="pulse-rate" className="block text-sm font-semibold text-slate-700 mb-1">
                  Pulse Rate (bpm)
                </label>
                <input
                  id="pulse-rate"
                  type="text"
                  value={pulseRate}
                  onChange={(e) => setPulseRate(e.target.value)}
                  placeholder="76"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num"
                />
              </div>
              {!isFollowUpMode && (
                <div>
                  <label htmlFor="blood-type" className="block text-sm font-semibold text-slate-700 mb-1">
                    Blood Type
                  </label>
                  <select
                    id="blood-type"
                    value={bloodType}
                    onChange={(e) => setBloodType(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900"
                  >
                    {BLOOD_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        {bt}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="bp-sys" className="block text-sm font-semibold text-slate-700 mb-1">
                  BP Systolic
                </label>
                <input
                  id="bp-sys"
                  type="text"
                  value={systolicBp}
                  onChange={(e) => setSystolicBp(e.target.value)}
                  placeholder="120"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="bp-dia" className="block text-sm font-semibold text-slate-700 mb-1">
                  BP Diastolic
                </label>
                <input
                  id="bp-dia"
                  type="text"
                  value={diastolicBp}
                  onChange={(e) => setDiastolicBp(e.target.value)}
                  placeholder="80"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="height-cm" className="block text-sm font-semibold text-slate-700 mb-1">
                  Height (cm)
                </label>
                <input
                  id="height-cm"
                  type="text"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  placeholder="165"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="weight-kg" className="block text-sm font-semibold text-slate-700 mb-1">
                  Weight (kg) · BMI {computedBmi}
                </label>
                <input
                  id="weight-kg"
                  type="text"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="65"
                  className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900 font-mono-num"
                />
              </div>
            </div>

            {!isFollowUpMode && (
              <div className="pt-2">
                <p className="text-sm font-semibold text-slate-700 mb-2">
                  Screening Checklist (Tap to check &amp; enter details)
                </p>
                <div className="grid grid-cols-1 divide-y divide-slate-200 border border-slate-300 bg-white">
                  <label className="min-h-[48px] flex items-center gap-3 px-4 py-3 bg-slate-50/70 hover:bg-blue-50/40 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSmoker}
                      onChange={(e) => setIsSmoker(e.target.checked)}
                      className="w-5 h-5 accent-[#0B3B8C]"
                    />
                    <span className="text-base font-semibold text-slate-900">Smoker</span>
                  </label>

                  <label className="min-h-[48px] flex items-center gap-3 px-4 py-3 bg-slate-50/70 hover:bg-blue-50/40 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isDrinker}
                      onChange={(e) => setIsDrinker(e.target.checked)}
                      className="w-5 h-5 accent-[#0B3B8C]"
                    />
                    <span className="text-base font-semibold text-slate-900">Drinker</span>
                  </label>

                  <div className="bg-slate-50/70">
                    <label className="min-h-[48px] flex items-center gap-3 px-4 py-3 hover:bg-blue-50/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasSurgicalHistory}
                        onChange={(e) => setHasSurgicalHistory(e.target.checked)}
                        className="w-5 h-5 accent-[#0B3B8C]"
                      />
                      <span className="text-base font-semibold text-slate-900">Surgical History</span>
                    </label>
                    {hasSurgicalHistory && (
                      <div className="px-4 pb-3.5 pt-1 pl-12 bg-white border-t border-slate-200">
                        <label htmlFor="surgical-notes" className="block text-xs font-semibold text-[#0B3B8C] mb-1">
                          Surgical History Details
                        </label>
                        <input
                          id="surgical-notes"
                          type="text"
                          value={surgicalHistoryNotes}
                          onChange={(e) => setSurgicalHistoryNotes(e.target.value)}
                          placeholder="Procedure / Year (e.g., Appendectomy 2018)"
                          className="w-full px-3.5 py-2.5 text-base border border-slate-300 bg-white focus:outline-none focus:border-[#0B3B8C]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="bg-slate-50/70">
                    <label className="min-h-[48px] flex items-center gap-3 px-4 py-3 hover:bg-blue-50/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasObHistory}
                        onChange={(e) => setHasObHistory(e.target.checked)}
                        className="w-5 h-5 accent-[#0B3B8C]"
                      />
                      <span className="text-base font-semibold text-slate-900">OB History</span>
                    </label>
                    {hasObHistory && (
                      <div className="px-4 pb-3.5 pt-1 pl-12 bg-white border-t border-slate-200">
                        <label htmlFor="ob-notes" className="block text-xs font-semibold text-[#0B3B8C] mb-1">
                          OB History Details
                        </label>
                        <input
                          id="ob-notes"
                          type="text"
                          value={obHistoryNotes}
                          onChange={(e) => setObHistoryNotes(e.target.value)}
                          placeholder="e.g., G2P2, LMP, Cesarean"
                          className="w-full px-3.5 py-2.5 text-base border border-slate-300 bg-white focus:outline-none focus:border-[#0B3B8C]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="bg-slate-50/70">
                    <label className="min-h-[48px] flex items-center gap-3 px-4 py-3 hover:bg-blue-50/40 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasSexualHistory}
                        onChange={(e) => setHasSexualHistory(e.target.checked)}
                        className="w-5 h-5 accent-[#0B3B8C]"
                      />
                      <span className="text-base font-semibold text-slate-900">Sexual History</span>
                    </label>
                    {hasSexualHistory && (
                      <div className="px-4 pb-3.5 pt-1 pl-12 bg-white border-t border-slate-200">
                        <label htmlFor="sexual-notes" className="block text-xs font-semibold text-[#0B3B8C] mb-1">
                          Sexual History Details
                        </label>
                        <input
                          id="sexual-notes"
                          type="text"
                          value={sexualHistoryNotes}
                          onChange={(e) => setSexualHistoryNotes(e.target.value)}
                          placeholder="Relevant clinical notes"
                          className="w-full px-3.5 py-2.5 text-base border border-slate-300 bg-white focus:outline-none focus:border-[#0B3B8C]"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="chief-complaint" className="block text-sm font-semibold text-slate-700 mb-1">
                Reason for Visit / Chief Complaint
              </label>
              <input
                id="chief-complaint"
                type="text"
                value={chiefComplaints}
                onChange={(e) => setChiefComplaints(e.target.value)}
                placeholder={
                  isFollowUpMode
                    ? 'e.g., Follow-up check-up, Review of lab results, BP monitoring...'
                    : 'e.g., Fever and cough for 3 days, Follow-up labs, APE...'
                }
                className="w-full min-h-[44px] px-3.5 py-3 text-base border border-slate-300 bg-white text-slate-900"
              />
            </div>
          </section>
        )}

        {/* Step 5: Lab Requirements */}
        {currentStep === 5 && (
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-[#0B3B8C] border-b border-slate-200 pb-2">
              {isFollowUpMode ? '2.' : '5.'} Lab Requirements (Scan / Attach Document)
            </h2>

            <div className="border border-slate-300 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="sm:w-64">
                <label htmlFor="scan-doc-type" className="block text-sm font-semibold text-slate-700 mb-1">
                  Document Category
                </label>
                <select
                  id="scan-doc-type"
                  value={scanDocType}
                  onChange={(e) => setScanDocType(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2.5 text-base border border-slate-300 bg-white"
                >
                  {DOCUMENT_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
              </div>

              <label className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-base font-semibold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer">
                <Camera className="w-5 h-5" />
                <span>{isUploadingScan ? 'Attaching...' : 'Scan / Attach Document'}</span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  capture="environment"
                  onChange={handleScanFileChange}
                  disabled={isUploadingScan}
                  className="hidden"
                />
              </label>
            </div>

            {scanNotice && (
              <p className="text-sm font-medium text-[#0B3B8C] flex items-center gap-2">
                <FileUp className="w-4 h-4" />
                <span>{scanNotice}</span>
              </p>
            )}

            {pendingScans.length > 0 && (
              <div className="space-y-2">
                {pendingScans.map((scan) => (
                  <div
                    key={scan.id}
                    className="flex items-center justify-between border border-slate-200 bg-white px-4 py-2.5"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 text-base">{scan.documentName}</p>
                      <p className="text-xs text-slate-600">
                        {scan.documentType} · Ready to save to Clinic Storage
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${scan.documentName}`}
                      onClick={() => setPendingScans((prev) => prev.filter((item) => item.id !== scan.id))}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Interactive Stepper Footer Navigation */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            {isFollowUpMode && currentStep === 4 ? (
              <button
                type="button"
                onClick={openFollowUpModal}
                className="min-h-[48px] inline-flex items-center gap-2 px-5 py-3 text-base font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Change Patient</span>
              </button>
            ) : currentStep > 1 ? (
              <button
                type="button"
                onClick={handlePrevStep}
                className="min-h-[48px] inline-flex items-center gap-2 px-5 py-3 text-base font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="min-h-[48px] px-5 py-3 text-base font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {currentStep < 5 ? (
              <button
                key="reg-next-btn"
                type="button"
                onClick={handleNextStep}
                className="min-h-[48px] inline-flex items-center gap-2 px-7 py-3 text-base font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white border border-[#0B3B8C] cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                key="reg-submit-btn"
                type="submit"
                disabled={isSubmitting}
                className="min-h-[48px] px-7 py-3 text-base font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white border border-[#0B3B8C] cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? 'Saving Registration...' : 'Complete Check-In & Save'}
              </button>
            )}
          </div>
        </div>
      </form>

      {followUpSearchModal}
    </div>
  );
};

