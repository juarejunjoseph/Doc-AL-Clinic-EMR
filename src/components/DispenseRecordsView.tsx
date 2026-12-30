import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Pill,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type {
  ActiveDispenseTarget,
  ClinicPublicProfile,
  DispenseRecordItem,
  MedicineBatchRecord,
  MedicineRecord,
  PatientRecord,
  PrescriptionRecord,
} from '../types/clinic.ts';
import {
  findClinicBranchDetails,
  getExpiryStatus,
  matchPrescriptionItemsToInventory,
  type DispenseDraftRow,
} from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

interface DispenseRecordsViewProps {
  dispenseRecords: DispenseRecordItem[];
  medicines: MedicineRecord[];
  batches: MedicineBatchRecord[];
  patients: PatientRecord[];
  prescriptions: PrescriptionRecord[];
  clinicProfile?: ClinicPublicProfile | null;
  activeTarget?: ActiveDispenseTarget | null;
  onBackToPatient?: () => void;
  onClearTarget?: () => void;
  onRefresh: () => Promise<void>;
}

const createEmptyRow = (): DispenseDraftRow => ({
  medicineId: '',
  prescribedName: '',
  quantity: '1',
  instructions: '',
});

export const DispenseRecordsView: React.FC<DispenseRecordsViewProps> = ({
  dispenseRecords,
  medicines,
  batches,
  patients,
  prescriptions,
  clinicProfile = null,
  activeTarget = null,
  onBackToPatient,
  onClearTarget,
  onRefresh,
}) => {
  const [showWorkspaceForm, setShowWorkspaceForm] = useState<boolean>(Boolean(activeTarget));
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    activeTarget ? String(activeTarget.patientId) : '',
  );
  const [patientName, setPatientName] = useState<string>(activeTarget?.patientName ?? '');
  const [selectedRxId, setSelectedRxId] = useState<string>('');
  const [rows, setRows] = useState<DispenseDraftRow[]>([createEmptyRow()]);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [printPatientFilter, setPrintPatientFilter] = useState<'ALL' | 'PATIENT'>(
    activeTarget ? 'PATIENT' : 'ALL',
  );

  const doctorName = clinicProfile?.doctorName || DOCTOR_PROFILE.name;
  const doctorCredentials = clinicProfile?.doctorCredentials || DOCTOR_PROFILE.credentials;
  const doctorSpecialty = clinicProfile?.doctorSpecialty || DOCTOR_PROFILE.specialty;
  const doctorLicense = clinicProfile?.doctorLicenseNumber || DOCTOR_PROFILE.licenseNumber;
  const clinicBranch = useMemo(
    () => findClinicBranchDetails(activeTarget?.clinicLocation, clinicProfile?.clinics),
    [activeTarget?.clinicLocation, clinicProfile?.clinics],
  );

  const availableMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const b of batches) {
      if (getExpiryStatus(b.expiryDate) !== 'EXPIRED') {
        map.set(b.medicineId, (map.get(b.medicineId) ?? 0) + b.quantityRemaining);
      }
    }
    return map;
  }, [batches]);

  const medById = useMemo(() => {
    const map = new Map<number, MedicineRecord>();
    for (const m of medicines) {
      map.set(m.id, m);
    }
    return map;
  }, [medicines]);

  // Sync whenever Patient Chart transfers a target patient + visit
  useEffect(() => {
    if (!activeTarget) return;
    setShowWorkspaceForm(true);
    setSelectedPatientId(String(activeTarget.patientId));
    setPatientName(activeTarget.patientName);
    setPrintPatientFilter('PATIENT');
    setErrorMsg(null);
    setNotice(null);

    if (activeTarget.prescriptions.length > 0) {
      const latestRx = activeTarget.prescriptions[0];
      setSelectedRxId(String(latestRx.id));
      const matched = matchPrescriptionItemsToInventory(latestRx.items, medicines);
      setRows(matched.length > 0 ? matched : [createEmptyRow()]);
    } else {
      setSelectedRxId('');
      setRows([createEmptyRow()]);
    }
  }, [activeTarget, medicines]);

  const patientPrescriptions = useMemo(() => {
    if (activeTarget) {
      const fromWorklist = prescriptions.filter((p) => p.visitId === activeTarget.visitId);
      if (fromWorklist.length > 0) return fromWorklist;
      return activeTarget.prescriptions;
    }
    if (!selectedPatientId) return [];
    const pid = Number(selectedPatientId);
    return prescriptions.filter((p) => p.patientId === pid);
  }, [activeTarget, prescriptions, selectedPatientId]);

  const handlePatientSelect = (pid: string) => {
    setSelectedPatientId(pid);
    setSelectedRxId('');
    const found = patients.find((p) => String(p.id) === pid);
    if (found) {
      setPatientName(`${found.firstName} ${found.lastName}`);
    }
  };

  const handleLoadPrescription = (rxIdStr: string) => {
    setSelectedRxId(rxIdStr);
    if (!rxIdStr) return;
    const rx = patientPrescriptions.find((p) => String(p.id) === rxIdStr);
    if (!rx) return;
    const draftRows = matchPrescriptionItemsToInventory(rx.items, medicines);
    setRows(draftRows.length > 0 ? draftRows : [createEmptyRow()]);
    setNotice(`Loaded ${draftRows.length} medicine(s) from prescription. Adjust Qty if needed.`);
    setErrorMsg(null);
  };

  const handleRowChange = (index: number, field: keyof DispenseDraftRow, value: string) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, createEmptyRow()]);
  };

  const handleRemoveRow = (index: number) => {
    setRows((prev) => (prev.length <= 1 ? [createEmptyRow()] : prev.filter((_, idx) => idx !== index)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setErrorMsg(null);
    setNotice(null);

    const activeRows = rows.filter((r) => r.medicineId || r.prescribedName.trim());
    if (activeRows.length === 0) {
      setErrorMsg('Please select at least one medicine to dispense.');
      return;
    }

    for (let i = 0; i < activeRows.length; i += 1) {
      const r = activeRows[i];
      if (!r.medicineId) {
        setErrorMsg(
          `Row #${i + 1}${r.prescribedName ? ` ("${r.prescribedName}")` : ''} is not matched to a clinic stock item yet. Please select a medicine from the dropdown.`,
        );
        return;
      }
      const qtyNum = Number(r.quantity);
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        setErrorMsg(`Row #${i + 1} quantity must be a positive number.`);
        return;
      }
      const stock = availableMap.get(Number(r.medicineId)) ?? 0;
      if (qtyNum > stock) {
        const med = medById.get(Number(r.medicineId));
        setErrorMsg(`Insufficient stock for ${med?.name || 'medicine'} (Available: ${stock}).`);
        return;
      }
    }

    setIsSaving(true);
    try {
      const res = await authFetch('/api/inventory/dispense-batch', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatientId ? Number(selectedPatientId) : null,
          visitId: activeTarget?.visitId ?? null,
          patientName: patientName.trim(),
          items: activeRows.map((r) => ({
            medicineId: Number(r.medicineId),
            quantity: Number(r.quantity),
            instructions: r.instructions.trim() || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to dispense medicines.');

      await onRefresh();
      setNotice(
        `Dispensed ${activeRows.length} medicine line(s) for ${patientName.trim()}. Stock and Dispense Log updated.`,
      );
      setRows([createEmptyRow()]);
      setSelectedRxId('');
      if (!activeTarget) {
        setShowWorkspaceForm(false);
        setPatientName('');
        setSelectedPatientId('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to dispense medicine.');
    } finally {
      setIsSaving(false);
    }
  };

  const displayedLogRecords = useMemo(() => {
    if (activeTarget && printPatientFilter === 'PATIENT') {
      return dispenseRecords.filter((r) => r.patientId === activeTarget.patientId);
    }
    if (selectedPatientId && printPatientFilter === 'PATIENT') {
      return dispenseRecords.filter((r) => r.patientId === Number(selectedPatientId));
    }
    return dispenseRecords;
  }, [dispenseRecords, activeTarget, selectedPatientId, printPatientFilter]);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Top Action Header */}
      <div className="bg-white border border-slate-200 px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          {activeTarget && onBackToPatient && (
            <button
              type="button"
              onClick={onBackToPatient}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[#0B3B8C] bg-white text-[#0B3B8C] hover:bg-blue-50 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Patient Chart</span>
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold text-[#0B3B8C]">Dispense Medicine</h1>
            <p className="text-xs text-slate-600">
              {activeTarget
                ? `Focused Dispensing for ${activeTarget.patientName} (${activeTarget.mrn} · ${activeTarget.visitCode})`
                : 'Prescription & counter dispensing with FEFO stock deduction'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrintPreview(true)}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold border border-[#0B3B8C] bg-white text-[#0B3B8C] hover:bg-blue-50 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>Print Dispense Log</span>
          </button>

          {!showWorkspaceForm && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setNotice(null);
                setShowWorkspaceForm(true);
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Dispense</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 border border-emerald-300 bg-emerald-50 text-emerald-900 px-4 py-2.5 text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Focused SAP B1 Multi-Row Dispensing Table */}
      {showWorkspaceForm && (
        <form onSubmit={handleSubmit} className="bg-white border-2 border-[#0B3B8C] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Pill className="w-5 h-5 text-[#0B3B8C]" />
              <h2 className="text-base font-bold text-[#0B3B8C]">
                {activeTarget ? 'Dispense Patient Prescription / Medicines' : 'Counter & Prescription Dispense'}
              </h2>
            </div>

            {!activeTarget && (
              <button
                type="button"
                onClick={() => {
                  setShowWorkspaceForm(false);
                  if (onClearTarget) onClearTarget();
                }}
                className="min-h-[44px] px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close Form
              </button>
            )}
          </div>

          {errorMsg && (
            <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-sm font-medium">
              {errorMsg}
            </div>
          )}

          {/* Patient & Load Doctor's Prescription Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-50 border border-slate-200 p-3.5 items-end">
            <div className="md:col-span-4">
              <label htmlFor="disp-patient-sel" className="block text-xs font-bold text-slate-700 mb-1">
                Registered Patient
              </label>
              <select
                id="disp-patient-sel"
                value={selectedPatientId}
                disabled={Boolean(activeTarget)}
                onChange={(e) => handlePatientSelect(e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white disabled:bg-slate-100"
              >
                <option value="">Walk-in / Manual Entry</option>
                {patients.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.lastName}, {p.firstName} ({p.mrn})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4">
              <label htmlFor="disp-patient-name" className="block text-xs font-bold text-slate-700 mb-1">
                Patient Name *
              </label>
              <input
                id="disp-patient-name"
                type="text"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Enter patient name"
                className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white"
              />
            </div>

            <div className="md:col-span-4">
              <label htmlFor="disp-load-rx" className="flex items-center gap-1.5 text-xs font-bold text-[#0B3B8C] mb-1">
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Load from Doctor&rsquo;s Prescription</span>
              </label>
              <select
                id="disp-load-rx"
                value={selectedRxId}
                disabled={patientPrescriptions.length === 0}
                onChange={(e) => handleLoadPrescription(e.target.value)}
                className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-[#0B3B8C] bg-white disabled:bg-slate-100 disabled:border-slate-300"
              >
                <option value="">
                  {patientPrescriptions.length === 0
                    ? 'No prescription available'
                    : 'Select saved prescription...'}
                </option>
                {patientPrescriptions.map((rx, idx) => (
                  <option key={rx.id} value={String(rx.id)}>
                    Rx #{idx + 1} — {rx.diagnosis || 'General'} ({rx.items.length} med
                    {rx.items.length === 1 ? '' : 's'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* SAP B1 Multi-Row Dispensing Table: Medicine | Stock | Qty | Dosage/Instructions */}
          <div className="border border-slate-300 overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm min-w-[680px]">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase">
                  <th className="py-2.5 px-3 w-[34%]">Medicine</th>
                  <th className="py-2.5 px-3 w-[14%] text-right whitespace-nowrap">Stock</th>
                  <th className="py-2.5 px-3 w-[14%] whitespace-nowrap">Qty</th>
                  <th className="py-2.5 px-3 w-[32%]">Dosage / Instructions</th>
                  <th className="py-2.5 px-2 w-[6%] text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((row, idx) => {
                  const selectedMed = row.medicineId ? medById.get(Number(row.medicineId)) : undefined;
                  const stockQty = selectedMed ? availableMap.get(selectedMed.id) ?? 0 : null;
                  const qtyNum = Number(row.quantity) || 0;
                  const isOverStock = stockQty !== null && qtyNum > stockQty;

                  return (
                    <tr key={idx} className="align-top bg-white">
                      <td className="py-2 px-2.5">
                        <select
                          aria-label={`Medicine row ${idx + 1}`}
                          value={row.medicineId}
                          onChange={(e) => handleRowChange(idx, 'medicineId', e.target.value)}
                          className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white"
                        >
                          <option value="">Select medicine from stock...</option>
                          {medicines.map((m) => (
                            <option key={m.id} value={String(m.id)}>
                              {m.name} ({availableMap.get(m.id) ?? 0} {m.unit})
                            </option>
                          ))}
                        </select>
                        {row.prescribedName && !row.medicineId && (
                          <p className="text-[11px] text-amber-700 font-medium mt-1">
                            Prescribed: {row.prescribedName} (match to stock item)
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right font-mono-num whitespace-nowrap">
                        {selectedMed ? (
                          <span
                            className={`text-sm font-bold ${
                              (stockQty ?? 0) <= 0 || isOverStock
                                ? 'text-red-700'
                                : (stockQty ?? 0) <= selectedMed.reorderLevel
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {stockQty} {selectedMed.unit}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2 px-2.5">
                        <input
                          type="number"
                          aria-label={`Quantity row ${idx + 1}`}
                          min={1}
                          required
                          value={row.quantity}
                          onChange={(e) => handleRowChange(idx, 'quantity', e.target.value)}
                          className={`w-full min-h-[44px] px-2.5 py-2 text-sm border font-mono-num ${
                            isOverStock ? 'border-red-500 bg-red-50 text-red-800' : 'border-slate-300 bg-white'
                          }`}
                        />
                      </td>

                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          aria-label={`Dosage and instructions row ${idx + 1}`}
                          value={row.instructions}
                          onChange={(e) => handleRowChange(idx, 'instructions', e.target.value)}
                          placeholder="e.g., 1 tab every 12 hours for 7 days"
                          className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white"
                        />
                      </td>

                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          aria-label={`Remove medicine row ${idx + 1}`}
                          onClick={() => handleRemoveRow(idx)}
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-red-600 hover:bg-red-50 border border-slate-200 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="bg-slate-50 border-t border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleAddRow}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0B3B8C] hover:underline cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Medicine Row</span>
              </button>
              <span className="text-xs text-slate-500">
                {rows.filter((r) => r.medicineId).length} stock item(s) selected
              </span>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            {activeTarget && onBackToPatient && (
              <button
                type="button"
                onClick={onBackToPatient}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Back to Patient Chart
              </button>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-6 py-2.5 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer disabled:opacity-60"
            >
              {isSaving ? 'Dispensing...' : 'Confirm Dispense & Record'}
            </button>
          </div>
        </form>
      )}

      {/* Dispense Medicine Records Log Table */}
      <div className="bg-white border border-slate-200">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0B3B8C]">
            Dispense Log ({displayedLogRecords.length})
          </h2>
          {(activeTarget || selectedPatientId) && (
            <div className="flex border border-slate-300 text-xs">
              <button
                type="button"
                onClick={() => setPrintPatientFilter('PATIENT')}
                className={`min-h-[44px] px-3 py-1 font-semibold cursor-pointer ${
                  printPatientFilter === 'PATIENT'
                    ? 'bg-[#0B3B8C] text-white'
                    : 'bg-white text-slate-700'
                }`}
              >
                Current Patient
              </button>
              <button
                type="button"
                onClick={() => setPrintPatientFilter('ALL')}
                className={`min-h-[44px] px-3 py-1 font-semibold cursor-pointer ${
                  printPatientFilter === 'ALL' ? 'bg-[#0B3B8C] text-white' : 'bg-white text-slate-700'
                }`}
              >
                All Records
              </button>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          {displayedLogRecords.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-600">
              <Pill className="w-7 h-7 text-[#0077C8] mx-auto mb-2" />
              No medicines dispensed yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                  <th className="py-2.5 px-3 whitespace-nowrap">Date &amp; Time</th>
                  <th className="py-2.5 px-3">Patient</th>
                  <th className="py-2.5 px-3">Medicine</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Batch #</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3">Dosage / Instructions</th>
                  <th className="py-2.5 px-3">Dispensed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {displayedLogRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                      {new Date(rec.dispensedAt).toLocaleString('en-PH')}
                    </td>
                    <td className="py-2 px-3 font-bold text-slate-900">{rec.patientName}</td>
                    <td className="py-2 px-3 font-semibold text-slate-900">{rec.medicineName}</td>
                    <td className="py-2 px-3 font-mono-num text-[#0B3B8C] whitespace-nowrap">
                      {rec.batchNumber || '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num font-bold">{rec.quantity}</td>
                    <td className="py-2 px-3 text-slate-700">{rec.instructions || '—'}</td>
                    <td className="py-2 px-3 text-xs text-slate-600">{rec.dispensedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Printable Dispense Log Preview Modal */}
      {showPrintPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Dispense Medicine Log Print Preview"
          className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        >
          <div className="bg-white border border-slate-300 w-full max-w-5xl max-h-[92vh] flex flex-col">
            <div className="no-print flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-lg font-bold">Dispense Medicine Log — Print Preview</h2>
              <button
                type="button"
                aria-label="Close dispense print preview"
                onClick={() => setShowPrintPreview(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100">
              <div className="print-sheet max-w-4xl mx-auto bg-white border border-slate-300 p-6 sm:p-8 shadow-sm space-y-5">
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

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-slate-900 uppercase tracking-wide">
                    Medicine Dispense Record
                  </h3>
                  <span className="font-mono-num text-xs text-slate-600">
                    Printed: {new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}
                  </span>
                </div>

                {activeTarget && printPatientFilter === 'PATIENT' && (
                  <div className="bg-slate-50 border border-slate-200 p-3 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 block">Patient</span>
                      <span className="font-bold text-slate-900">{activeTarget.patientName}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Patient No.</span>
                      <span className="font-mono-num font-bold text-[#0B3B8C]">{activeTarget.mrn}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Visit Code</span>
                      <span className="font-mono-num font-bold text-slate-900">{activeTarget.visitCode}</span>
                    </div>
                  </div>
                )}

                <table className="w-full text-left border-collapse text-xs border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 font-bold text-slate-800">
                      <th className="py-2 px-2.5 border-r border-slate-200">Date</th>
                      <th className="py-2 px-2.5 border-r border-slate-200">Patient</th>
                      <th className="py-2 px-2.5 border-r border-slate-200">Medicine</th>
                      <th className="py-2 px-2.5 border-r border-slate-200">Batch #</th>
                      <th className="py-2 px-2.5 border-r border-slate-200 text-right">Qty</th>
                      <th className="py-2 px-2.5">Dosage / Instructions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {displayedLogRecords.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-4 text-center text-slate-500">
                          No dispensed items in selected view.
                        </td>
                      </tr>
                    ) : (
                      displayedLogRecords.map((rec) => (
                        <tr key={rec.id}>
                          <td className="py-2 px-2.5 font-mono-num border-r border-slate-200 whitespace-nowrap">
                            {new Date(rec.dispensedAt).toLocaleDateString('en-PH')}
                          </td>
                          <td className="py-2 px-2.5 font-semibold border-r border-slate-200">
                            {rec.patientName}
                          </td>
                          <td className="py-2 px-2.5 font-bold border-r border-slate-200">
                            {rec.medicineName}
                          </td>
                          <td className="py-2 px-2.5 font-mono-num border-r border-slate-200">
                            {rec.batchNumber || '—'}
                          </td>
                          <td className="py-2 px-2.5 font-mono-num font-bold text-right border-r border-slate-200">
                            {rec.quantity}
                          </td>
                          <td className="py-2 px-2.5">{rec.instructions || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>

                {/* Signatory Block with License Number */}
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

            <div className="no-print px-5 py-3.5 bg-slate-100 border-t border-slate-300 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowPrintPreview(false)}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold border border-slate-300 bg-white text-slate-700 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>Print Dispense Log</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
