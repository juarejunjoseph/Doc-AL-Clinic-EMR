import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type {
  ClinicPublicProfile,
  MedicineRecord,
  PatientRecord,
  PrescriptionLineItem,
  PrescriptionRecord,
  RxTemplateRecord,
  VisitRecord,
} from '../types/clinic.ts';
import {
  applyMedicineSelectionToRxRow,
  calculateAgeFromBirthday,
  filterMedicinesForPrescription,
  findClinicBranchDetails,
  formatPrescriptionQtyDisplay,
} from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { DocAlLogo } from './DocAlLogo.tsx';
import { QTY_TYPE_OPTIONS } from './InventoryView.tsx';

interface PrescriptionModalProps {
  patient: PatientRecord;
  visit: VisitRecord;
  templates: RxTemplateRecord[];
  medicines?: MedicineRecord[];
  clinicProfile?: ClinicPublicProfile | null;
  existingPrescription?: PrescriptionRecord | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const createEmptyRxRow = (): PrescriptionLineItem => ({
  medicineName: '',
  frequency: '',
  quantity: '1',
  quantityUnit: '',
  medicineId: null,
});

export const PrescriptionModal: React.FC<PrescriptionModalProps> = ({
  patient,
  visit,
  templates,
  medicines = [],
  clinicProfile = null,
  existingPrescription,
  onClose,
  onSaved,
}) => {
  const [savedPrescriptionId, setSavedPrescriptionId] = useState<number | null>(
    existingPrescription?.id ?? null,
  );
  const [isPrintPreview, setIsPrintPreview] = useState<boolean>(Boolean(existingPrescription));
  const [templateSearch, setTemplateSearch] = useState('');
  const [diagnosis, setDiagnosis] = useState(
    existingPrescription?.diagnosis ?? visit.diagnosis ?? '',
  );
  const [otherInstructions, setOtherInstructions] = useState(
    existingPrescription?.otherInstructions ?? visit.doctorAdvice ?? '',
  );
  const [items, setItems] = useState<PrescriptionLineItem[]>(
    existingPrescription?.items && existingPrescription.items.length > 0
      ? existingPrescription.items.map((item) => ({
          ...item,
          quantity: item.quantity || '1',
          quantityUnit: item.quantityUnit ?? '',
        }))
      : [createEmptyRxRow()],
  );
  const [activePreviewRow, setActivePreviewRow] = useState<number | null>(null);
  const [highlightedMatchIdx, setHighlightedMatchIdx] = useState<number>(0);

  const [showSaveTemplateBox, setShowSaveTemplateBox] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [isSavingRx, setIsSavingRx] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    existingPrescription ? 'Saved Prescription — Print Preview ready.' : null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const doctorName = clinicProfile?.doctorName || DOCTOR_PROFILE.name;
  const doctorCredentials = clinicProfile?.doctorCredentials ?? DOCTOR_PROFILE.credentials;
  const doctorSpecialty = clinicProfile?.doctorSpecialty || DOCTOR_PROFILE.specialty;
  const doctorLicense = clinicProfile?.doctorLicenseNumber || DOCTOR_PROFILE.licenseNumber;
  const clinicBranch = useMemo(
    () => findClinicBranchDetails(visit.clinicLocation, clinicProfile?.clinics),
    [visit.clinicLocation, clinicProfile?.clinics],
  );

  const age = useMemo(() => calculateAgeFromBirthday(patient.birthday), [patient.birthday]);
  const validItems = useMemo(() => items.filter((i) => i.medicineName.trim()), [items]);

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
    setItems(
      tpl.items.map((item) => ({
        ...item,
        quantity: item.quantity || '1',
        quantityUnit: item.quantityUnit ?? '',
      })),
    );
    if (tpl.diagnosis) setDiagnosis(tpl.diagnosis);
    if (tpl.otherInstructions) setOtherInstructions(tpl.otherInstructions);
    setActivePreviewRow(null);
    setNotice(`Loaded prefilled prescription: "${tpl.name}". You can edit items below.`);
    setErrorMsg(null);
  };

  const handleItemChange = (
    idx: number,
    field: 'medicineName' | 'frequency' | 'quantity' | 'quantityUnit',
    value: string,
  ) => {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'medicineName') {
          return { ...row, medicineName: value, medicineId: null };
        }
        return { ...row, [field]: value };
      }),
    );
    if (field === 'medicineName') {
      setActivePreviewRow(idx);
      setHighlightedMatchIdx(0);
    }
  };

  const handleSelectMedicine = (idx: number, med: MedicineRecord) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? applyMedicineSelectionToRxRow(row, med) : row)),
    );
    setActivePreviewRow(null);
    setHighlightedMatchIdx(0);
  };

  const handleAddRow = () => {
    setItems((prev) => [...prev, createEmptyRxRow()]);
  };

  const handleRemoveRow = (idx: number) => {
    setActivePreviewRow((prev) => (prev === idx ? null : prev));
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleSaveAsPrefilledTemplate = async () => {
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

  const handleSavePrescription = async (openPreviewAfterSave: boolean) => {
    if (isSavingRx) return;
    if (validItems.length === 0) {
      setErrorMsg('Please add at least one medicine order.');
      return;
    }
    setIsSavingRx(true);
    setErrorMsg(null);
    try {
      const endpoint = savedPrescriptionId
        ? `/api/prescriptions/${savedPrescriptionId}`
        : '/api/prescriptions';
      const method = savedPrescriptionId ? 'PUT' : 'POST';

      const res = await authFetch(endpoint, {
        method,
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

      const persistedId = data.prescription?.id ?? savedPrescriptionId;
      setSavedPrescriptionId(persistedId);
      await onSaved();

      if (openPreviewAfterSave) {
        setIsPrintPreview(true);
        setNotice('Prescription saved. Review the Print Preview below or click Print / Reprint.');
      } else {
        setIsPrintPreview(true);
        setNotice('Prescription saved to patient record.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save prescription.');
    } finally {
      setIsSavingRx(false);
    }
  };

  const issuedDateStr = existingPrescription?.createdAt
    ? new Date(existingPrescription.createdAt).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : new Date().toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-3 md:p-6 overflow-y-auto"
    >
      <div className="bg-white border border-slate-300 w-full max-w-6xl max-h-[92vh] flex flex-col">
        {/* Top Modal Header */}
        <div className="no-print flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white border-b border-[#082d6b]">
          <div>
            <h2 className="text-lg sm:text-xl font-bold">
              {isPrintPreview
                ? 'Prescription — Print Preview'
                : 'Prescription & Prefilled Forms'}
            </h2>
            <p className="text-xs sm:text-sm text-blue-100">
              {patient.lastName.toUpperCase()}, {patient.firstName} · {patient.mrn}
              {savedPrescriptionId ? ' · Saved to Patient Record' : ''}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close prescription modal"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-white/15 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Body */}
        {isPrintPreview ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100">
            {notice && (
              <div className="no-print max-w-3xl mx-auto mb-4 flex items-center gap-2 border border-emerald-300 bg-emerald-50 text-emerald-900 px-4 py-2.5 text-sm font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            {/* Printable Prescription Sheet */}
            <div className="print-sheet max-w-3xl mx-auto bg-white border border-slate-300 p-6 sm:p-8 shadow-sm space-y-5">
              {/* Printable Clinic Header with Clinic & Schedule in small text */}
              <div className="border-b-2 border-[#0B3B8C] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <DocAlLogo compact />
                <div className="text-slate-700 sm:text-right max-w-sm">
                  <p className="font-bold text-[#0B3B8C] text-base">
                    {doctorName}{doctorCredentials ? `, ${doctorCredentials}` : ''}
                  </p>
                  <p className="font-semibold text-[#0077C8] text-sm">{doctorSpecialty}</p>
                  <p className="text-[11px] font-semibold text-slate-700 mt-1">{clinicBranch.name}</p>
                  <p className="text-[10px] text-slate-600 leading-snug">{clinicBranch.address}</p>
                  <p className="text-[10px] text-slate-600 leading-snug">
                    Schedule: {clinicBranch.schedule}
                  </p>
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
                    {age.label} / {patient.gender}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Patient No.</span>
                  <span className="font-mono-num font-semibold text-[#0B3B8C]">{patient.mrn}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Date</span>
                  <span className="font-mono-num font-semibold text-slate-900">{issuedDateStr}</span>
                </div>
              </div>

              {/* Rx Symbol & Medicine Orders */}
              <div className="space-y-4 py-2">
                <div className="text-3xl font-serif font-bold text-[#0B3B8C] leading-none">
                  &#8478;
                </div>
                <ol className="space-y-3 pl-1">
                  {validItems.map((item, idx) => (
                    <li
                      key={idx}
                      className="border-b border-slate-200 pb-2.5 flex items-baseline justify-between gap-4"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {idx + 1}. {item.medicineName}
                        </p>
                        {item.frequency && (
                          <p className="text-sm text-slate-700 pl-4 mt-0.5">
                            Sig: {item.frequency}
                          </p>
                        )}
                      </div>
                      {item.quantity && (
                        <span className="font-mono-num text-sm font-bold text-slate-900 shrink-0">
                          {formatPrescriptionQtyDisplay(item.quantity, item.quantityUnit)}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>

              {/* Diagnosis & Instructions */}
              {(diagnosis.trim() || otherInstructions.trim()) && (
                <div className="border-t border-slate-200 pt-3 space-y-1.5 text-sm">
                  {diagnosis.trim() && (
                    <p>
                      <span className="font-bold text-slate-700">Diagnosis: </span>
                      <span className="text-slate-900">{diagnosis}</span>
                    </p>
                  )}
                  {otherInstructions.trim() && (
                    <p>
                      <span className="font-bold text-slate-700">Instructions: </span>
                      <span className="text-slate-900">{otherInstructions}</span>
                    </p>
                  )}
                </div>
              )}

              {/* Doctor Signature Block with License Number */}
              <div className="pt-8 flex justify-end">
                <div className="text-right border-t border-slate-400 pt-2 min-w-60">
                  <p className="font-bold text-slate-900">
                    {doctorName}{doctorCredentials ? `, ${doctorCredentials}` : ''}
                  </p>
                  <p className="text-xs text-slate-600">{doctorSpecialty}</p>
                  <p className="font-mono-num text-xs text-slate-700 mt-0.5">
                    License No.: {doctorLicense || '________________'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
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
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 bg-white focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 max-h-60 lg:max-h-[52vh]">
                {filteredTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleLoadTemplate(tpl)}
                    className="w-full min-h-[44px] text-left px-3 py-2.5 bg-white border border-slate-200 hover:border-[#0B3B8C] hover:bg-blue-50 transition-colors cursor-pointer"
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
            <div className="lg:col-span-8 p-5 sm:p-6 space-y-5 bg-white">
              <div className="border-b-2 border-[#0B3B8C] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <DocAlLogo compact />
                <div className="text-slate-700 sm:text-right max-w-sm">
                  <p className="font-bold text-[#0B3B8C] text-base">
                    {doctorName}{doctorCredentials ? `, ${doctorCredentials}` : ''}
                  </p>
                  <p className="text-sm font-semibold text-[#0077C8]">{doctorSpecialty}</p>
                  <p className="text-[11px] font-semibold text-slate-700 mt-1">{clinicBranch.name}</p>
                  <p className="text-[10px] text-slate-600 leading-snug">{clinicBranch.address}</p>
                  <p className="text-[10px] text-slate-600 leading-snug">
                    Schedule: {clinicBranch.schedule}
                  </p>
                </div>
              </div>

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
                    {age.label} / {patient.gender}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Patient No.</span>
                  <span className="font-mono-num font-semibold text-[#0B3B8C]">{patient.mrn}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Date</span>
                  <span className="font-mono-num font-semibold text-slate-900">{issuedDateStr}</span>
                </div>
              </div>

              {notice && (
                <div className="no-print border border-blue-200 bg-blue-50 text-[#0B3B8C] px-3.5 py-2.5 text-sm font-medium">
                  {notice}
                </div>
              )}
              {errorMsg && (
                <div
                  role="alert"
                  className="no-print border border-red-300 bg-red-50 text-red-800 px-3.5 py-2.5 text-sm font-medium"
                >
                  {errorMsg}
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#0B3B8C]">MEDICINE ORDERS (Rx)</h3>
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="no-print min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold bg-white border border-[#0B3B8C] text-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Medicine</span>
                  </button>
                </div>

                <datalist id="rx-qty-type-options">
                  {QTY_TYPE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>

                <div className="space-y-2.5">
                  {items.map((item, idx) => {
                    const previewMatches =
                      activePreviewRow === idx
                        ? filterMedicinesForPrescription(medicines, item.medicineName, 8)
                        : [];

                    return (
                      <div
                        key={idx}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start border border-slate-200 p-3 bg-white"
                      >
                        <div className="md:col-span-4 relative">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Medicine Name &amp; Strength
                          </label>
                          <input
                            type="text"
                            autoComplete="off"
                            value={item.medicineName}
                            onFocus={() => {
                              setActivePreviewRow(idx);
                              setHighlightedMatchIdx(0);
                            }}
                            onBlur={() => {
                              setTimeout(() => {
                                setActivePreviewRow((curr) => (curr === idx ? null : curr));
                              }, 150);
                            }}
                            onChange={(e) => handleItemChange(idx, 'medicineName', e.target.value)}
                            onKeyDown={(e) => {
                              if (previewMatches.length === 0) return;
                              if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                setHighlightedMatchIdx((prev) =>
                                  Math.min(previewMatches.length - 1, prev + 1),
                                );
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                setHighlightedMatchIdx((prev) => Math.max(0, prev - 1));
                              } else if (e.key === 'Enter') {
                                const selected = previewMatches[highlightedMatchIdx];
                                if (selected) {
                                  e.preventDefault();
                                  handleSelectMedicine(idx, selected);
                                }
                              } else if (e.key === 'Escape') {
                                setActivePreviewRow(null);
                              }
                            }}
                            placeholder="Type keyword (e.g., Cefixime)"
                            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
                          />

                          {activePreviewRow === idx && previewMatches.length > 0 && (
                            <div
                              role="listbox"
                              aria-label={`Medicine suggestions for row ${idx + 1}`}
                              className="absolute left-0 right-0 top-full z-40 mt-0.5 bg-white border border-[#0B3B8C] shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-200"
                            >
                              {previewMatches.map((med, matchIdx) => {
                                const isActive = matchIdx === highlightedMatchIdx;
                                return (
                                  <button
                                    key={med.id}
                                    type="button"
                                    role="option"
                                    aria-selected={isActive}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      handleSelectMedicine(idx, med);
                                    }}
                                    className={`w-full text-left px-3 py-2 cursor-pointer transition-colors ${
                                      isActive ? 'bg-blue-50' : 'bg-white hover:bg-slate-50'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-[#0B3B8C]">
                                        {med.name}
                                      </span>
                                      <span className="text-[11px] font-semibold px-1.5 py-0.5 bg-slate-100 border border-slate-300 text-slate-700 shrink-0">
                                        {med.unit}
                                      </span>
                                    </div>
                                    {med.genericName && (
                                      <p className="text-[11px] text-slate-500">
                                        {med.genericName} · {med.form}
                                      </p>
                                    )}
                                    {med.defaultFrequency && (
                                      <p className="text-[11px] text-slate-700 mt-0.5 truncate">
                                        Sig: {med.defaultFrequency}
                                      </p>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <div className="md:col-span-4">
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Frequency / Sig
                          </label>
                          <input
                            type="text"
                            value={item.frequency}
                            onChange={(e) => handleItemChange(idx, 'frequency', e.target.value)}
                            placeholder="e.g., 1 tab every 12 hrs for 7 days"
                            className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white text-slate-900"
                          />
                        </div>

                        <div className="md:col-span-4 flex items-end gap-1.5">
                          <div className="w-16 shrink-0">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              Qty
                            </label>
                            <input
                              type="text"
                              value={item.quantity}
                              onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                              placeholder="1"
                              className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white text-slate-900 font-mono-num"
                            />
                          </div>
                          <div className="flex-1 min-w-[88px]">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              Qty Type
                            </label>
                            <input
                              type="text"
                              list="rx-qty-type-options"
                              value={item.quantityUnit ?? ''}
                              onChange={(e) => handleItemChange(idx, 'quantityUnit', e.target.value)}
                              placeholder="tab / bottle / pad"
                              className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white text-slate-900"
                            />
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove medicine row ${idx + 1}`}
                            onClick={() => handleRemoveRow(idx)}
                            className="no-print min-h-[44px] min-w-[44px] flex items-center justify-center text-red-600 hover:bg-red-50 border border-slate-200 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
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
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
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
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>
              </div>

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
                      className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isSavingTemplate}
                    onClick={handleSaveAsPrefilledTemplate}
                    className="min-h-[44px] px-4 py-2 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
                  >
                    {isSavingTemplate ? 'Saving...' : 'Confirm Save Template'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSaveTemplateBox(false)}
                    className="min-h-[44px] px-3 py-2 text-sm font-semibold border border-slate-300 bg-white text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="no-print px-5 py-3.5 bg-slate-100 border-t border-slate-300 flex flex-wrap items-center justify-between gap-3">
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
                <span>Edit Prescription</span>
              </button>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2.5 text-sm font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print / Reprint</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setShowSaveTemplateBox((v) => !v)}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold bg-white text-[#0B3B8C] border border-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
              >
                <BookmarkPlus className="w-4 h-4" />
                <span>Save as Prefilled Form</span>
              </button>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2.5 text-sm font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={isSavingRx}
                  onClick={() => handleSavePrescription(false)}
                  className="min-h-[44px] px-5 py-2.5 text-sm font-bold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer disabled:opacity-60"
                >
                  {isSavingRx
                    ? 'Saving...'
                    : savedPrescriptionId
                      ? 'Update Prescription'
                      : 'Save Prescription'}
                </button>
                <button
                  type="button"
                  disabled={isSavingRx}
                  onClick={() => handleSavePrescription(true)}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer disabled:opacity-60"
                >
                  <Printer className="w-4 h-4" />
                  <span>
                    {isSavingRx
                      ? 'Saving...'
                      : savedPrescriptionId
                        ? 'Update & Print Preview'
                        : 'Save & Print Preview'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
