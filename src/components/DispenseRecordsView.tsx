import React, { useMemo, useState } from 'react';
import { Pill, Plus, X } from 'lucide-react';
import type {
  DispenseRecordItem,
  MedicineBatchRecord,
  MedicineRecord,
  PatientRecord,
} from '../types/clinic.ts';
import { getExpiryStatus } from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';

interface DispenseRecordsViewProps {
  dispenseRecords: DispenseRecordItem[];
  medicines: MedicineRecord[];
  batches: MedicineBatchRecord[];
  patients: PatientRecord[];
  onRefresh: () => Promise<void>;
}

export const DispenseRecordsView: React.FC<DispenseRecordsViewProps> = ({
  dispenseRecords,
  medicines,
  batches,
  patients,
  onRefresh,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [medicineId, setMedicineId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [instructions, setInstructions] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const availableMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const b of batches) {
      if (getExpiryStatus(b.expiryDate) !== 'EXPIRED') {
        map.set(b.medicineId, (map.get(b.medicineId) ?? 0) + b.quantityRemaining);
      }
    }
    return map;
  }, [batches]);

  const handlePatientSelect = (pid: string) => {
    setSelectedPatientId(pid);
    const found = patients.find((p) => String(p.id) === pid);
    if (found) {
      setPatientName(`${found.firstName} ${found.lastName}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await authFetch('/api/inventory/dispense', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatientId ? Number(selectedPatientId) : null,
          patientName,
          medicineId: Number(medicineId),
          quantity: Number(quantity),
          instructions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to dispense medicine.');
      await onRefresh();
      setShowForm(false);
      setPatientName('');
      setSelectedPatientId('');
      setMedicineId('');
      setQuantity('1');
      setInstructions('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to dispense medicine.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="bg-white border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B3B8C]">Medicine Dispense Log</h1>
          <p className="text-xs text-slate-600">
            FEFO automatic batch deduction (First Expired, First Out)
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setShowForm(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Dispense Medicine</span>
        </button>
      </div>

      {showForm && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-300 w-full max-w-3xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-base font-bold">Counter Dispense</h2>
              <button
                type="button"
                aria-label="Close dispense modal"
                onClick={() => setShowForm(false)}
                className="p-1 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {errorMsg && (
                <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-sm">
                  {errorMsg}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="disp-patient-sel" className="block text-xs font-bold text-slate-700 mb-1">
                    Registered Patient (Optional)
                  </label>
                  <select
                    id="disp-patient-sel"
                    value={selectedPatientId}
                    onChange={(e) => handlePatientSelect(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  >
                    <option value="">Walk-in / Manual Entry</option>
                    {patients.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.lastName}, {p.firstName} ({p.mrn})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="disp-patient-name" className="block text-xs font-bold text-slate-700 mb-1">
                    Patient Name *
                  </label>
                  <input
                    id="disp-patient-name"
                    type="text"
                    required
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300"
                  />
                </div>

                <div>
                  <label htmlFor="disp-med" className="block text-xs font-bold text-slate-700 mb-1">
                    Medicine *
                  </label>
                  <select
                    id="disp-med"
                    required
                    value={medicineId}
                    onChange={(e) => setMedicineId(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  >
                    <option value="">Select medicine...</option>
                    {medicines.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.name} ({availableMap.get(m.id) ?? 0} {m.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="disp-qty" className="block text-xs font-bold text-slate-700 mb-1">
                    Quantity *
                  </label>
                  <input
                    id="disp-qty"
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="disp-instr" className="block text-xs font-bold text-slate-700 mb-1">
                  Dosage / Instructions
                </label>
                <input
                  id="disp-instr"
                  type="text"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="e.g., 1 tablet every 12 hours for 7 days"
                  className="w-full px-2.5 py-2 text-sm border border-slate-300"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 text-xs font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
              >
                {isSaving ? 'Dispensing...' : 'Confirm Dispense'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white border border-slate-200 overflow-x-auto">
        {dispenseRecords.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            <Pill className="w-7 h-7 text-[#0077C8] mx-auto mb-2" />
            No medicines dispensed yet.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                <th className="py-2.5 px-3">Date & Time</th>
                <th className="py-2.5 px-3">Patient</th>
                <th className="py-2.5 px-3">Medicine</th>
                <th className="py-2.5 px-3">Batch #</th>
                <th className="py-2.5 px-3 text-right">Qty</th>
                <th className="py-2.5 px-3">Instructions</th>
                <th className="py-2.5 px-3">Dispensed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {dispenseRecords.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono-num text-xs text-slate-600">
                    {new Date(rec.dispensedAt).toLocaleString('en-PH')}
                  </td>
                  <td className="py-2 px-3 font-bold text-slate-900">{rec.patientName}</td>
                  <td className="py-2 px-3 font-semibold text-slate-900">{rec.medicineName}</td>
                  <td className="py-2 px-3 font-mono-num text-[#0B3B8C]">{rec.batchNumber || '—'}</td>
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
  );
};
