import React, { useMemo, useState } from 'react';
import { CheckCircle2, Pencil, Printer, X } from 'lucide-react';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type {
  ClinicPublicProfile,
  MedicalCertificateRecord,
  PatientRecord,
  VisitRecord,
} from '../types/clinic.ts';
import {
  calculateAgeFromBirthday,
  findClinicBranchDetails,
} from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

interface MedCertModalProps {
  patient: PatientRecord;
  visit: VisitRecord;
  clinicProfile?: ClinicPublicProfile | null;
  existingCertificate?: MedicalCertificateRecord | null;
  onClose: () => void;
  onIssued: () => Promise<void>;
}

const CERT_TEMPLATES = ['Medical Certificate', 'Clearance Form', 'Clinic Form'] as const;

export const MedCertModal: React.FC<MedCertModalProps> = ({
  patient,
  visit,
  clinicProfile = null,
  existingCertificate,
  onClose,
  onIssued,
}) => {
  const doctorName = clinicProfile?.doctorName || DOCTOR_PROFILE.name;
  const doctorCredentials = clinicProfile?.doctorCredentials || DOCTOR_PROFILE.credentials;
  const doctorSpecialty = clinicProfile?.doctorSpecialty || DOCTOR_PROFILE.specialty;
  const doctorLicense = clinicProfile?.doctorLicenseNumber || DOCTOR_PROFILE.licenseNumber;
  const clinicBranch = useMemo(
    () => findClinicBranchDetails(visit.clinicLocation, clinicProfile?.clinics),
    [visit.clinicLocation, clinicProfile?.clinics],
  );

  const age = useMemo(() => calculateAgeFromBirthday(patient.birthday), [patient.birthday]);
  const [savedCertId, setSavedCertId] = useState<number | null>(
    existingCertificate?.id ?? null,
  );
  const [isPrintPreview, setIsPrintPreview] = useState<boolean>(Boolean(existingCertificate));
  const [templateType, setTemplateType] = useState<string>(
    existingCertificate?.templateType ?? 'Medical Certificate',
  );
  const [diagnosis, setDiagnosis] = useState(
    existingCertificate?.diagnosis ?? visit.diagnosis ?? 'Physically Fit to Work',
  );
  const [recommendation, setRecommendation] = useState(
    existingCertificate?.recommendation ??
      visit.doctorAdvice ??
      'Fit to resume work / regular activities.',
  );

  const buildDefaultBody = (type: string, diag: string, rec: string) => {
    const todayStr = new Date().toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    return `To Whom It May Concern:\n\nThis is to certify that ${patient.firstName.toUpperCase()} ${patient.lastName.toUpperCase()}, ${age.label}, ${patient.gender}, residing at ${patient.address}, was examined on ${todayStr} under the care of ${doctorName}${doctorCredentials ? `, ${doctorCredentials}` : ''}.\n\nIMPRESSION / DIAGNOSIS:\n${diag || 'For Medical Evaluation'}\n\nRECOMMENDATION:\n${rec || 'Rest / Fit to work as advised.'}\n\nThis ${type.toLowerCase()} is issued upon the request of the patient for whatever legal or employment purpose it may serve.`;
  };

  const [bodyText, setBodyText] = useState(
    () =>
      existingCertificate?.bodyText ??
      buildDefaultBody(
        existingCertificate?.templateType ?? 'Medical Certificate',
        existingCertificate?.diagnosis ?? visit.diagnosis ?? 'Physically Fit to Work',
        existingCertificate?.recommendation ??
          visit.doctorAdvice ??
          'Fit to resume work / regular activities.',
      ),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    existingCertificate ? 'Saved Medical Document — Print Preview ready.' : null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleTemplateSelect = (type: string) => {
    setTemplateType(type);
    setBodyText(buildDefaultBody(type, diagnosis, recommendation));
  };

  const handleIssue = async (openPreview: boolean) => {
    if (isSaving) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const endpoint = savedCertId
        ? `/api/certificates/${savedCertId}`
        : '/api/certificates';
      const method = savedCertId ? 'PUT' : 'POST';

      const res = await authFetch(endpoint, {
        method,
        body: JSON.stringify({
          visitId: visit.id,
          patientId: patient.id,
          templateType,
          diagnosis,
          recommendation,
          bodyText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to issue certificate.');
      setSavedCertId(data.certificate?.id ?? savedCertId);
      await onIssued();
      if (openPreview) {
        setIsPrintPreview(true);
        setNotice('Certificate saved. Review Print Preview below or click Print / Reprint.');
      } else {
        setIsPrintPreview(true);
        setNotice('Medical certificate saved to patient record.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save certificate.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-300 w-full max-w-4xl max-h-[92vh] flex flex-col">
        <div className="no-print flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
          <div>
            <h2 className="text-lg sm:text-xl font-bold">
              {isPrintPreview
                ? `${templateType} — Print Preview`
                : 'Medical Document / Certificate'}
            </h2>
            {savedCertId && (
              <p className="text-xs text-blue-100">Saved to Patient Record</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close medical certificate modal"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-white/15 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {isPrintPreview ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100">
            {notice && (
              <div className="no-print max-w-3xl mx-auto mb-4 flex items-center gap-2 border border-emerald-300 bg-emerald-50 text-emerald-900 px-4 py-2.5 text-sm font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            <div className="print-sheet max-w-3xl mx-auto bg-white border border-slate-300 p-6 sm:p-8 shadow-sm space-y-6">
              <div className="border-b-2 border-[#0B3B8C] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <DocAlLogo compact />
                <div className="sm:text-right max-w-sm">
                  <p className="font-bold text-[#0B3B8C] text-base">
                    {doctorName}{doctorCredentials ? `, ${doctorCredentials}` : ''}
                  </p>
                  <p className="text-[#0077C8] font-semibold text-sm">{doctorSpecialty}</p>
                  <p className="text-[11px] font-semibold text-slate-700 mt-1">{clinicBranch.name}</p>
                  <p className="text-[10px] text-slate-600 leading-snug">{clinicBranch.address}</p>
                  <p className="text-[10px] text-slate-600 leading-snug">
                    Schedule: {clinicBranch.schedule}
                  </p>
                </div>
              </div>

              <h3 className="text-center text-xl font-bold text-slate-900 tracking-wide uppercase">
                {templateType}
              </h3>

              <div className="whitespace-pre-wrap text-base text-slate-900 leading-relaxed font-normal">
                {bodyText}
              </div>

              <div className="pt-10 flex justify-end">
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
        ) : (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="no-print flex flex-wrap gap-2 pb-4 border-b border-slate-200">
              {CERT_TEMPLATES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTemplateSelect(t)}
                  className={`min-h-[44px] px-4 py-2 text-sm font-bold border cursor-pointer ${
                    templateType === t
                      ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="border-b-2 border-[#0B3B8C] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <DocAlLogo compact />
              <div className="sm:text-right max-w-sm">
                <p className="font-bold text-[#0B3B8C] text-base">
                  {doctorName}{doctorCredentials ? `, ${doctorCredentials}` : ''}
                </p>
                <p className="text-slate-700 text-sm">{doctorSpecialty}</p>
                <p className="text-[11px] font-semibold text-slate-700 mt-1">{clinicBranch.name}</p>
                <p className="text-[10px] text-slate-600 leading-snug">{clinicBranch.address}</p>
                <p className="text-[10px] text-slate-600 leading-snug">
                  Schedule: {clinicBranch.schedule}
                </p>
              </div>
            </div>

            <h3 className="text-center text-xl font-bold text-slate-900 tracking-wide uppercase">
              {templateType}
            </h3>

            {errorMsg && (
              <div role="alert" className="no-print border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-sm">
                {errorMsg}
              </div>
            )}

            <div className="no-print grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cert-diag" className="block text-sm font-semibold text-slate-700 mb-1">
                  Diagnosis / Impression
                </label>
                <input
                  id="cert-diag"
                  type="text"
                  value={diagnosis}
                  onChange={(e) => {
                    setDiagnosis(e.target.value);
                    setBodyText(buildDefaultBody(templateType, e.target.value, recommendation));
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300"
                />
              </div>
              <div>
                <label htmlFor="cert-rec" className="block text-sm font-semibold text-slate-700 mb-1">
                  Recommendation
                </label>
                <input
                  id="cert-rec"
                  type="text"
                  value={recommendation}
                  onChange={(e) => {
                    setRecommendation(e.target.value);
                    setBodyText(buildDefaultBody(templateType, diagnosis, e.target.value));
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cert-body" className="no-print block text-sm font-semibold text-slate-700 mb-1">
                Certificate Content (Editable)
              </label>
              <textarea
                id="cert-body"
                rows={10}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="w-full p-4 text-base border border-slate-300 bg-white text-slate-900 leading-relaxed"
              />
            </div>

            <div className="pt-6 text-right">
              <p className="font-bold text-slate-900">
                {doctorName}{doctorCredentials ? `, ${doctorCredentials}` : ''}
              </p>
              <p className="text-xs text-slate-600">Attending Physician · {doctorSpecialty}</p>
              <p className="font-mono-num text-xs text-slate-700 mt-0.5">
                License No.: {doctorLicense || '________________'}
              </p>
            </div>
          </div>
        )}

        <div className="no-print px-5 py-3.5 bg-slate-100 border-t border-slate-300 flex flex-wrap justify-between items-center gap-3">
          {isPrintPreview ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsPrintPreview(false);
                  setNotice(null);
                }}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold bg-white text-[#0B3B8C] border border-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                <span>Edit Document</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2.5 text-sm font-semibold bg-white border border-slate-300 text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print / Reprint</span>
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 text-sm font-semibold bg-white border border-slate-300 text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleIssue(false)}
                className="min-h-[44px] px-5 py-2.5 text-sm font-bold bg-[#0077C8] text-white hover:bg-[#0B3B8C] cursor-pointer disabled:opacity-60"
              >
                {isSaving
                  ? 'Saving...'
                  : savedCertId
                    ? 'Update Certificate'
                    : 'Save Certificate'}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleIssue(true)}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer disabled:opacity-60"
              >
                <Printer className="w-4 h-4" />
                <span>
                  {isSaving
                    ? 'Saving...'
                    : savedCertId
                      ? 'Update & Print Preview'
                      : 'Save & Print Preview'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
