import React, { useMemo, useState } from 'react';
import { BookmarkPlus, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type {
  PatientRecord,
  PrescriptionLineItem,
  PrescriptionRecord,
  RxTemplateRecord,
  VisitRecord,
} from '../types/clinic.ts';
import { calculateAgeFromBirthday } from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

interface PrescriptionModalProps {
  patient: PatientRecord;
  visit: VisitRecord;
  templates: RxTemplateRecord[];
  existingPrescription?: PrescriptionRecord | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const PrescriptionModal: React.FC<PrescriptionModalProps> = ({
  patient,
  visit,
  templates,
  existingPrescription,
  onClose,
  onSaved,
}) => {
  const [templateSearch, setTemplateSearch] = useState('');
  const [diagnosis, setDiagnosis] = useState(
    existingPrescription?.diagnosis ?? visit.diagnosis ?? '',
  );
  const [otherInstructions, setOtherInstructions] = useState(
    existingPrescription?.otherInstructions ?? visit.doctorAdvice ?? '',
  );
  const [items, setItems] = useState<PrescriptionLineItem[]>(
    existingPrescription?.items && existingPrescription.items.length > 0
      ? existingPrescription.items
      : [{ medicineName: '', frequency: '', quantity: '' }],
  );

  const [showSaveTemplateBox, setShowSaveTemplateBox] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [isSavingRx, setIsSavingRx] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const age = useMemo(() => calculateAgeFromBirthday(patient.birthday), [patient.birthday]);

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.toLowerCase().trim();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.diagnosis ?? '').toLowerCase().includes(q),
    );
  }, [templates, templateSearch]);

  const handleLoadTemplate = (tpl: RxTemplateRecord) => {
    setItems(tpl.items.map((item) => ({ ...item })));
    if (tpl.diagnosis) setDiagnosis(tpl.diagnosis);
    if (tpl.otherInstructions) setOtherInstructions(tpl.otherInstructions);
    setNotice(`Loaded prefilled Reseta: "${tpl.name}". You can edit items below.`);
    setErrorMsg(null);
  };

  const handleItemChange = (
    idx: number,
    field: keyof PrescriptionLineItem,
    value: string,
  ) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    );
  };

  const handleAddRow = () => {
    setItems((prev) => [...prev, { medicineName: '', frequency: '', quantity: '' }]);
  };

  const handleRemoveRow = (idx: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleSaveAsPrefilledTemplate = async () => {
    const validItems = items.filter((i) => i.medicineName.trim());
    if (!newTemplateName.trim() || validItems.length === 0) {
      setErrorMsg('Enter a template name and at least one medicine.');
      return;
    }
    setIsSavingTemplate(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/rx-templates', {
        method: 'POST',
        body: JSON.stringify({
          name: newTemplateName.trim(),
          diagnosis,
          otherInstructions,
          items: validItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save template.');
      await onSaved();
      setNotice(`Saved "${newTemplateName.trim()}" to Prefilled Forms.`);
      setNewTemplateName('');
      setShowSaveTemplateBox(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleSavePrescription = async (shouldPrint: boolean) => {
    const validItems = items.filter((i) => i.medicineName.trim());
    if (validItems.length === 0) {
      setErrorMsg('Please add at least one medicine order.');
      return;
    }
    setIsSavingRx(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          visitId: visit.id,
          patientId: patient.id,
          diagnosis,
          otherInstructions,
          items: validItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save prescription.');
      await onSaved();
      setNotice('Prescription saved to patient record.');
      if (shouldPrint) {
        setTimeout(() => window.print(), 150);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save prescription.');
    } finally {
      setIsSavingRx(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-3 md:p-6 overflow-y-auto">
      <div className="bg-white border border-slate-300 w-full max-w-6xl max-h-[92vh] flex flex-col">
        {/* Top Modal Header */}
        <div className="no-print flex items-center justify-between px-6 py-4 bg-[#0B3B8C] text-white border-b border-[#082d6b]">
          <div>
            <h2 className="text-xl font-bold">Prescription (Reseta) & Prefilled Forms</h2>
            <p className="text-sm text-blue-100">
              {patient.lastName.toUpperCase()}, {patient.firstName} · {patient.mrn}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close prescription modal"
            onClick={onClose}
            className="p-2 hover:bg-white/15 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Body: Left Prefilled Forms Sidebar + Right Rx Form */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Left Panel: Prefilled Forms */}
          <div className="no-print lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50 p-4 flex flex-col">
            <h3 className="text-sm font-bold text-[#0B3B8C] mb-2">FORMS PREFILLED</h3>
            <div className="relative mb-3">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={templateSearch}
                onChange={(e) => setTemplateSearch(e.target.value)}
                placeholder="Search template (e.g. UTI)..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 bg-white focus:outline-none focus:border-[#0B3B8C]"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1 max-h-80 lg:max-h-[52vh]">
              {filteredTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleLoadTemplate(tpl)}
                  className="w-full text-left px-3 py-2.5 bg-white border border-slate-200 hover:border-[#0B3B8C] hover:bg-blue-50 transition-colors cursor-pointer"
                >
                  <p className="text-sm font-bold text-slate-900">{tpl.name}</p>
                  <p className="text-xs text-slate-600 truncate">
                    {tpl.items.length} medicine(s){tpl.diagnosis ? ` · ${tpl.diagnosis}` : ''}
                  </p>
                </button>
              ))}
              {filteredTemplates.length === 0 && (
                <p className="text-sm text-slate-500 py-4 text-center">No matching template.</p>
              )}
            </div>
          </div>

          {/* Right Panel: Prescription Form */}
          <div className="lg:col-span-8 p-6 space-y-5 bg-white">
            {/* Printable Clinic Header */}
            <div className="border-b-2 border-[#0B3B8C] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <DocAlLogo compact />
              <div className="text-sm text-slate-700 sm:text-right">
                <p className="font-bold text-[#0B3B8C] text-base">{DOCTOR_PROFILE.name}, MD</p>
                <p>{DOCTOR_PROFILE.specialty}</p>
                <p className="text-xs text-slate-600">{visit.clinicLocation}</p>
              </div>
            </div>

            {/* Patient Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 p-3 text-sm">
              <div>
                <span className="text-xs text-slate-500 block">Patient Name</span>
                <span className="font-bold text-slate-900">
                  {patient.firstName} {patient.lastName}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Age / Gender</span>
                <span className="font-semibold text-slate-900">
                  {age.years} yrs / {patient.gender}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Patient No.</span>
                <span className="font-mono-num font-semibold text-[#0B3B8C]">{patient.mrn}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Date</span>
                <span className="font-mono-num font-semibold text-slate-900">
                  {new Date().toLocaleDateString('en-PH')}
                </span>
              </div>
            </div>

            {notice && (
              <div className="no-print border border-blue-200 bg-blue-50 text-[#0B3B8C] px-3.5 py-2.5 text-sm font-medium">
                {notice}
              </div>
            )}
            {errorMsg && (
              <div role="alert" className="no-print border border-red-300 bg-red-50 text-red-800 px-3.5 py-2.5 text-sm font-medium">
                {errorMsg}
              </div>
            )}

            {/* Medicine Orders */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#0B3B8C]">MEDICINE ORDERS (Rx)</h3>
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold bg-white border border-[#0B3B8C] text-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Medicine</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start border border-slate-200 p-3 bg-white"
                  >
                    <div className="md:col-span-5">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Medicine Name & Strength
                      </label>
                      <input
                        type="text"
                        value={item.medicineName}
                        onChange={(e) => handleItemChange(idx, 'medicineName', e.target.value)}
                        placeholder="e.g., Cefixime 200mg/tab"
                        className="w-full px-3 py-2 text-sm border border-slate-300 bg-white text-slate-900"
                      />
                    </div>
                    <div className="md:col-span-5">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Frequency / Sig
                      </label>
                      <input
                        type="text"
                        value={item.frequency}
                        onChange={(e) => handleItemChange(idx, 'frequency', e.target.value)}
                        placeholder="e.g., 1 tab every 12 hrs for 7 days"
                        className="w-full px-3 py-2 text-sm border border-slate-300 bg-white text-slate-900"
                      />
                    </div>
                    <div className="md:col-span-2 flex items-end gap-1.5">
                      <div className="flex-1">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Qty</label>
                        <input
                          type="text"
                          value={item.quantity}
                          onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                          placeholder="14"
                          className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white text-slate-900 font-mono-num"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove medicine row ${idx + 1}`}
                        onClick={() => handleRemoveRow(idx)}
                        className="no-print p-2 text-red-600 hover:bg-red-50 border border-slate-200 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="rx-diagnosis" className="block text-sm font-semibold text-slate-700 mb-1">
                  Diagnosis
                </label>
                <input
                  id="rx-diagnosis"
                  type="text"
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label htmlFor="rx-instructions" className="block text-sm font-semibold text-slate-700 mb-1">
                  Other Instructions
                </label>
                <input
                  id="rx-instructions"
                  type="text"
                  value={otherInstructions}
                  onChange={(e) => setOtherInstructions(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 bg-white"
                />
              </div>
            </div>

            {/* Save as Prefilled Form Inline Dialog */}
            {showSaveTemplateBox && (
              <div className="no-print border border-[#0B3B8C] bg-blue-50 p-4 flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <label htmlFor="new-tpl-name" className="block text-sm font-bold text-[#0B3B8C] mb-1">
                    Prefilled Form Name (e.g., for uti)
                  </label>
                  <input
                    id="new-tpl-name"
                    type="text"
                    value={newTemplateName}
                    onChange={(e) => setNewTemplateName(e.target.value)}
                    placeholder="Enter template name..."
                    className="w-full px-3 py-2 text-base border border-slate-300 bg-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={isSavingTemplate}
                  onClick={handleSaveAsPrefilledTemplate}
                  className="px-4 py-2 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
                >
                  {isSavingTemplate ? 'Saving...' : 'Confirm Save Template'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSaveTemplateBox(false)}
                  className="px-3 py-2 text-sm font-semibold border border-slate-300 bg-white text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="no-print px-6 py-4 bg-slate-100 border-t border-slate-300 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowSaveTemplateBox((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold bg-white text-[#0B3B8C] border border-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>Save as Prefilled Form</span>
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isSavingRx}
              onClick={() => handleSavePrescription(false)}
              className="px-5 py-2.5 text-sm font-bold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer disabled:opacity-60"
            >
              {isSavingRx ? 'Saving...' : 'Save Prescription'}
            </button>
            <button
              type="button"
              disabled={isSavingRx}
              onClick={() => handleSavePrescription(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer disabled:opacity-60"
            >
              <Printer className="w-4 h-4" />
              <span>Save & Print</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
