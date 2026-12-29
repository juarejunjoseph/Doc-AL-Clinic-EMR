import React, { useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type { PatientRecord, VisitRecord } from '../types/clinic.ts';
import { calculateAgeFromBirthday } from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

interface MedCertModalProps {
  patient: PatientRecord;
  visit: VisitRecord;
  onClose: () => void;
  onIssued: () => Promise<void>;
}

const CERT_TEMPLATES = ['Medical Certificate', 'Clearance Form', 'Clinic Form'] as const;

export const MedCertModal: React.FC<MedCertModalProps> = ({
  patient,
  visit,
  onClose,
  onIssued,
}) => {
  const age = useMemo(() => calculateAgeFromBirthday(patient.birthday), [patient.birthday]);
  const [templateType, setTemplateType] = useState<string>('Medical Certificate');
  const [diagnosis, setDiagnosis] = useState(visit.diagnosis ?? 'Physically Fit to Work');
  const [recommendation, setRecommendation] = useState(
    visit.doctorAdvice ?? 'Fit to resume work / regular activities.',
  );

  const buildDefaultBody = (type: string, diag: string, rec: string) => {
    const todayStr = new Date().toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    return `To Whom It May Concern:\n\nThis is to certify that ${patient.firstName.toUpperCase()} ${patient.lastName.toUpperCase()}, ${age.years} years old, ${patient.gender}, residing at ${patient.address}, was examined on ${todayStr} under the care of ${DOCTOR_PROFILE.name}, MD.\n\nIMPRESSION / DIAGNOSIS:\n${diag || 'For Medical Evaluation'}\n\nRECOMMENDATION:\n${rec || 'Rest / Fit to work as advised.'}\n\nThis ${type.toLowerCase()} is issued upon the request of the patient for whatever legal or employment purpose it may serve.`;
  };

  const [bodyText, setBodyText] = useState(() =>
    buildDefaultBody('Medical Certificate', diagnosis, recommendation),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleTemplateSelect = (type: string) => {
    setTemplateType(type);
    setBodyText(buildDefaultBody(type, diagnosis, recommendation));
  };

  const handleIssue = async (shouldPrint: boolean) => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/certificates', {
        method: 'POST',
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
      await onIssued();
      if (shouldPrint) {
        setTimeout(() => window.print(), 150);
      } else {
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save certificate.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-300 w-full max-w-4xl max-h-[92vh] flex flex-col">
        <div className="no-print flex items-center justify-between px-6 py-4 bg-[#0B3B8C] text-white">
          <h2 className="text-xl font-bold">Medical Document / Certificate</h2>
          <button
            type="button"
            aria-label="Close medical certificate modal"
            onClick={onClose}
            className="p-2 hover:bg-white/15 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="no-print flex flex-wrap gap-2 pb-4 border-b border-slate-200">
            {CERT_TEMPLATES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTemplateSelect(t)}
                className={`px-4 py-2 text-sm font-bold border cursor-pointer ${
                  templateType === t
                    ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="border-b-2 border-[#0B3B8C] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <DocAlLogo compact />
            <div className="text-sm sm:text-right">
              <p className="font-bold text-[#0B3B8C] text-base">{DOCTOR_PROFILE.name}, MD</p>
              <p className="text-slate-700">{DOCTOR_PROFILE.specialty}</p>
              <p className="text-xs text-slate-600">{visit.clinicLocation}</p>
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
                className="w-full px-3 py-2 text-sm border border-slate-300"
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
                className="w-full px-3 py-2 text-sm border border-slate-300"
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
            <p className="font-bold text-slate-900">{DOCTOR_PROFILE.name}, MD</p>
            <p className="text-sm text-slate-600">Attending Physician · Internal Medicine</p>
          </div>
        </div>

        <div className="no-print px-6 py-4 bg-slate-100 border-t border-slate-300 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-semibold bg-white border border-slate-300 text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleIssue(false)}
            className="px-5 py-2.5 text-sm font-bold bg-[#0077C8] text-white hover:bg-[#0B3B8C] cursor-pointer"
          >
            Save Certificate
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleIssue(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Save & Print</span>
          </button>
        </div>
      </div>
    </div>
  );
};
