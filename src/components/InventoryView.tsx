import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type {
  InventoryAuditRecord,
  MedicineBatchRecord,
  MedicineRecord,
  StockReceiptRecord,
} from '../types/clinic.ts';
import {
  computeBatchReceiptTotalQty,
  computeInventoryCountVariance,
  getExpiryStatus,
  getStockStatus,
} from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';

export const MEDICINE_FORM_OPTIONS = [
  'Tablet',
  'Capsule',
  'Sachet',
  'Syrup',
  'Suspension',
  'Spray',
  'Patch / Pad',
  'Vial',
  'Ampule',
  'Drops',
  'Cream / Ointment',
  'Inhaler',
  'Lozenge',
  'Suppository',
];

export const QTY_TYPE_OPTIONS = [
  'tablet',
  'capsule',
  'bottle',
  'pad',
  'sachet',
  'vial',
  'ampule',
  'tube',
  'box',
  'strip',
  'lozenge',
  'inhaler',
  'dropper',
  'piece',
  'pack',
];

interface InventoryViewProps {
  medicines: MedicineRecord[];
  batches: MedicineBatchRecord[];
  audits: InventoryAuditRecord[];
  stockReceipts: StockReceiptRecord[];
  onRefresh: () => Promise<void>;
}

type InventoryTab = 'catalog' | 'receipts' | 'low' | 'expiry' | 'audits';

interface BatchLineDraft {
  medicineId: string;
  batchNumber: string;
  quantity: string;
  expiryDate: string;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  medicines,
  batches,
  audits,
  stockReceipts,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<InventoryTab>('catalog');
  const [search, setSearch] = useState('');
  const [detailMedicineId, setDetailMedicineId] = useState<number | null>(null);

  // Add Medicine form
  const [showAddMed, setShowAddMed] = useState(false);
  const [medName, setMedName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [medForm, setMedForm] = useState('Tablet');
  const [medUnit, setMedUnit] = useState('tablet');
  const [medDefaultFreq, setMedDefaultFreq] = useState('');
  const [reorderLevel, setReorderLevel] = useState('20');
  const [initBatchNum, setInitBatchNum] = useState('');
  const [initQty, setInitQty] = useState('');
  const [initExpiry, setInitExpiry] = useState('');
  const [initSupplier, setInitSupplier] = useState('');

  // Edit Medicine form
  const [editingMed, setEditingMed] = useState<MedicineRecord | null>(null);
  const [editMedName, setEditMedName] = useState('');
  const [editGenericName, setEditGenericName] = useState('');
  const [editMedForm, setEditMedForm] = useState('Tablet');
  const [editMedUnit, setEditMedUnit] = useState('tablet');
  const [editMedDefaultFreq, setEditMedDefaultFreq] = useState('');
  const [editReorderLevel, setEditReorderLevel] = useState('20');
  const [confirmDeleteMed, setConfirmDeleteMed] = useState(false);
  const [showDeleteMedModal, setShowDeleteMedModal] = useState(false);

  // SAP B1-Inspired Batch Stock-In Form & Preview
  const [showBatchStockIn, setShowBatchStockIn] = useState(false);
  const [selectedReceiptId, setSelectedReceiptId] = useState<number | null>(null);
  const [receiptDocNum, setReceiptDocNum] = useState('');
  const [receiptDate, setReceiptDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [receiptSupplier, setReceiptSupplier] = useState('');
  const [receiptRefNo, setReceiptRefNo] = useState('');
  const [receiptRemarks, setReceiptRemarks] = useState('');
  const [receiptLines, setReceiptLines] = useState<BatchLineDraft[]>([
    { medicineId: '', batchNumber: '', quantity: '', expiryDate: '' },
  ]);

  // SAP B1-Inspired Inventory Counting / Recount Panel
  const [recountBatch, setRecountBatch] = useState<MedicineBatchRecord | null>(null);
  const [countedQty, setCountedQty] = useState('');
  const [recountNotes, setRecountNotes] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const medicineMap = useMemo(() => {
    const map = new Map<number, MedicineRecord>();
    for (const m of medicines) map.set(m.id, m);
    return map;
  }, [medicines]);

  const batchesByMedicine = useMemo(() => {
    const map = new Map<number, MedicineBatchRecord[]>();
    for (const b of batches) {
      const list = map.get(b.medicineId) ?? [];
      list.push(b);
      map.set(b.medicineId, list);
    }
    return map;
  }, [batches]);

  const medicineSummaries = useMemo(() => {
    return medicines.map((m) => {
      const medBatches = batchesByMedicine.get(m.id) ?? [];
      const nonExpiredRemaining = medBatches
        .filter((b) => getExpiryStatus(b.expiryDate) !== 'EXPIRED')
        .reduce((acc, b) => acc + b.quantityRemaining, 0);
      const status = getStockStatus(nonExpiredRemaining, m.reorderLevel);
      const nearExpiryCount = medBatches.filter(
        (b) => b.quantityRemaining > 0 && getExpiryStatus(b.expiryDate) === 'NEAR_EXPIRY',
      ).length;
      const expiredCount = medBatches.filter(
        (b) => b.quantityRemaining > 0 && getExpiryStatus(b.expiryDate) === 'EXPIRED',
      ).length;
      return {
        medicine: m,
        batches: medBatches,
        nonExpiredRemaining,
        status,
        nearExpiryCount,
        expiredCount,
      };
    });
  }, [medicines, batchesByMedicine]);

  const lowOrOutCount = medicineSummaries.filter((s) => s.status !== 'IN_STOCK').length;
  const expiryAlertBatches = batches.filter(
    (b) => b.quantityRemaining > 0 && getExpiryStatus(b.expiryDate) !== 'VALID',
  );

  const filteredSummaries = useMemo(() => {
    const q = search.toLowerCase().trim();
    return medicineSummaries.filter((s) => {
      if (activeTab === 'low' && s.status === 'IN_STOCK') return false;
      if (q) {
        const hit =
          s.medicine.name.toLowerCase().includes(q) ||
          (s.medicine.genericName ?? '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [medicineSummaries, activeTab, search]);

  const selectedReceipt = useMemo(
    () => stockReceipts.find((r) => r.id === selectedReceiptId) ?? null,
    [stockReceipts, selectedReceiptId],
  );

  const detailMedicineSummary = useMemo(
    () => medicineSummaries.find((s) => s.medicine.id === detailMedicineId) ?? null,
    [medicineSummaries, detailMedicineId],
  );

  const draftTotalQty = useMemo(
    () =>
      computeBatchReceiptTotalQty(
        receiptLines.map((l) => ({ quantity: Number(l.quantity) || 0 })),
      ),
    [receiptLines],
  );

  const openBatchStockInWithMedicine = (medicineId?: number) => {
    if (detailMedicineId === null) {
      setActiveTab('receipts');
    }
    setShowBatchStockIn(true);
    setSelectedReceiptId(null);
    setShowAddMed(false);
    setReceiptDocNum('');
    setReceiptDate(new Date().toISOString().slice(0, 10));
    setReceiptSupplier('');
    setReceiptRefNo('');
    setReceiptRemarks('');
    setReceiptLines([
      {
        medicineId: medicineId ? String(medicineId) : medicines[0] ? String(medicines[0].id) : '',
        batchNumber: '',
        quantity: '',
        expiryDate: '',
      },
    ]);
    setErrorMsg(null);
    setNotice(null);
  };

  const openEditMedicineModal = (med: MedicineRecord) => {
    setErrorMsg(null);
    setNotice(null);
    setShowAddMed(false);
    setShowBatchStockIn(false);
    setEditingMed(med);
    setEditMedName(med.name);
    setEditGenericName(med.genericName ?? '');
    setEditMedForm(med.form || 'Tablet');
    setEditMedUnit(med.unit || 'tablet');
    setEditMedDefaultFreq(med.defaultFrequency ?? '');
    setEditReorderLevel(String(med.reorderLevel || 20));
    setConfirmDeleteMed(false);
  };

  const handleAddMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/medicines', {
        method: 'POST',
        body: JSON.stringify({
          name: medName,
          genericName,
          form: medForm,
          unit: medUnit,
          defaultFrequency: medDefaultFreq,
          reorderLevel: Number(reorderLevel) || 20,
          initialBatch:
            initBatchNum && initQty && initExpiry
              ? {
                  batchNumber: initBatchNum,
                  quantity: Number(initQty),
                  expiryDate: initExpiry,
                  supplier: initSupplier,
                }
              : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add medicine.');
      await onRefresh();
      setShowAddMed(false);
      setMedName('');
      setGenericName('');
      setMedForm('Tablet');
      setMedUnit('tablet');
      setMedDefaultFreq('');
      setReorderLevel('20');
      setInitBatchNum('');
      setInitQty('');
      setInitExpiry('');
      setInitSupplier('');
      setNotice('Medicine added to catalog.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add medicine.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMed) return;
    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/medicines/${editingMed.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editMedName,
          genericName: editGenericName,
          form: editMedForm,
          unit: editMedUnit,
          defaultFrequency: editMedDefaultFreq,
          reorderLevel: Number(editReorderLevel) || 20,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update medicine.');
      await onRefresh();
      setEditingMed(null);
      setNotice(`Updated "${editMedName.trim()}" setup.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update medicine.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteMedicine = async (targetMed?: MedicineRecord) => {
    const medToDelete = targetMed ?? editingMed;
    if (!medToDelete) return;
    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/medicines/${medToDelete.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete medicine.');
      const deletedId = medToDelete.id;
      const deletedName = medToDelete.name;
      setEditingMed(null);
      setShowDeleteMedModal(false);
      if (detailMedicineId === deletedId) setDetailMedicineId(null);
      await onRefresh();
      setNotice(`Removed "${deletedName}" from medicine catalog.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete medicine.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePostBatchStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const validRows = receiptLines.filter(
      (r) => r.medicineId && r.batchNumber.trim() && Number(r.quantity) > 0 && r.expiryDate,
    );
    if (validRows.length === 0) {
      setErrorMsg('Enter at least one complete medicine line with batch #, positive qty, and expiry date.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/inventory/stock-receipts', {
        method: 'POST',
        body: JSON.stringify({
          docNumber: receiptDocNum.trim() || undefined,
          receiptDate,
          supplier: receiptSupplier,
          referenceNo: receiptRefNo,
          remarks: receiptRemarks,
          items: validRows.map((r) => ({
            medicineId: Number(r.medicineId),
            batchNumber: r.batchNumber.trim(),
            quantity: Number(r.quantity),
            expiryDate: r.expiryDate,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to post batch stock-in.');
      await onRefresh();
      setShowBatchStockIn(false);
      if (data.receipt?.id) {
        setSelectedReceiptId(data.receipt.id);
      }
      setNotice(`Batch Stock-In ${data.receipt?.docNumber ?? ''} posted and stock updated.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to post batch stock-in.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRecountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recountBatch) return;
    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/inventory/recount', {
        method: 'POST',
        body: JSON.stringify({
          batchId: recountBatch.id,
          countedQty: Number(countedQty),
          notes: recountNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save recount.');
      await onRefresh();
      setRecountBatch(null);
      setCountedQty('');
      setRecountNotes('');
      setNotice('Physical stock recount posted.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save recount.');
    } finally {
      setIsSaving(false);
    }
  };

  const recountVariance = recountBatch
    ? computeInventoryCountVariance(recountBatch.quantityRemaining, Number(countedQty || 0))
    : 0;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Compact Header (hidden when inside Patient-style Medicine Details view) */}
      {!detailMedicineSummary && (
        <div className="bg-white border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#0B3B8C]">Medicine Stock & Batch Stock-In</h1>
            <p className="text-xs text-slate-600">
              {medicines.length} Medicines · {stockReceipts.length} Stock-In Docs · {lowOrOutCount} Low/Out ·{' '}
              {expiryAlertBatches.length} Expiry Alerts
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openBatchStockInWithMedicine()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-bold bg-[#0077C8] text-white hover:bg-[#0B3B8C] cursor-pointer"
            >
              <PackagePlus className="w-4 h-4" />
              <span>Batch Stock-In</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setShowAddMed(true);
                setShowBatchStockIn(false);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Medicine</span>
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="border border-blue-200 bg-blue-50 text-[#0B3B8C] px-4 py-2 text-sm font-medium">
          {notice}
        </div>
      )}
      {errorMsg && !showAddMed && !editingMed && !showDeleteMedModal && !showBatchStockIn && !recountBatch && (
        <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-4 py-2 text-sm font-medium">
          {errorMsg}
        </div>
      )}

      <datalist id="med-form-options">
        {MEDICINE_FORM_OPTIONS.map((opt) => (
          <option key={opt} value={opt} />
        ))}
      </datalist>
      <datalist id="med-unit-options">
        {QTY_TYPE_OPTIONS.map((opt) => (
          <option key={opt} value={opt} />
        ))}
      </datalist>

      {/* Add Medicine Pop-up Modal */}
      {showAddMed && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleAddMedicine}
            className="bg-white border border-slate-300 w-full max-w-4xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-base font-bold">New Medicine Catalog Entry</h2>
              <button
                type="button"
                aria-label="Close add medicine modal"
                onClick={() => setShowAddMed(false)}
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
              <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                <div className="md:col-span-2">
                  <label htmlFor="med-name" className="block text-xs font-bold text-slate-700 mb-1">
                    Brand / Display Name *
                  </label>
                  <input
                    id="med-name"
                    type="text"
                    required
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    placeholder="e.g., Cefixime (Bacticef) 200mg"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300"
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="med-generic" className="block text-xs font-bold text-slate-700 mb-1">
                    Generic Name
                  </label>
                  <input
                    id="med-generic"
                    type="text"
                    value={genericName}
                    onChange={(e) => setGenericName(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="med-form" className="block text-xs font-bold text-slate-700 mb-1">
                    Form *
                  </label>
                  <input
                    id="med-form"
                    type="text"
                    list="med-form-options"
                    required
                    value={medForm}
                    onChange={(e) => setMedForm(e.target.value)}
                    placeholder="Tablet / Spray / Pad"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="med-unit" className="block text-xs font-bold text-slate-700 mb-1">
                    Qty Type (Unit) *
                  </label>
                  <input
                    id="med-unit"
                    type="text"
                    list="med-unit-options"
                    required
                    value={medUnit}
                    onChange={(e) => setMedUnit(e.target.value)}
                    placeholder="tablet / bottle / pad"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                <div className="md:col-span-5">
                  <label htmlFor="med-default-freq" className="block text-xs font-bold text-slate-700 mb-1">
                    Default Frequency / Sig
                  </label>
                  <input
                    id="med-default-freq"
                    type="text"
                    value={medDefaultFreq}
                    onChange={(e) => setMedDefaultFreq(e.target.value)}
                    placeholder="e.g., 1 tablet every 12 hours for 7 days"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300"
                  />
                </div>
                <div>
                  <label htmlFor="med-reorder" className="block text-xs font-bold text-slate-700 mb-1">
                    Low Stock Alert At
                  </label>
                  <input
                    id="med-reorder"
                    type="number"
                    min={1}
                    value={reorderLevel}
                    onChange={(e) => setReorderLevel(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 font-mono-num"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="init-batch" className="block text-xs font-bold text-slate-700 mb-1">
                    Initial Batch # (Opt.)
                  </label>
                  <input
                    id="init-batch"
                    type="text"
                    value={initBatchNum}
                    onChange={(e) => setInitBatchNum(e.target.value)}
                    placeholder="LOT-2026-01"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="init-qty" className="block text-xs font-bold text-slate-700 mb-1">
                    Initial Qty
                  </label>
                  <input
                    id="init-qty"
                    type="number"
                    min={1}
                    value={initQty}
                    onChange={(e) => setInitQty(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="init-exp" className="block text-xs font-bold text-slate-700 mb-1">
                    Expiry Date
                  </label>
                  <input
                    id="init-exp"
                    type="date"
                    value={initExpiry}
                    onChange={(e) => setInitExpiry(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="init-sup" className="block text-xs font-bold text-slate-700 mb-1">
                    Supplier
                  </label>
                  <input
                    id="init-sup"
                    type="text"
                    value={initSupplier}
                    onChange={(e) => setInitSupplier(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowAddMed(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 text-xs font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
              >
                {isSaving ? 'Saving...' : 'Save Medicine'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Medicine Pop-up Modal */}
      {editingMed && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] bg-slate-900/65 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleUpdateMedicine}
            className="bg-white border border-slate-300 w-full max-w-3xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-base font-bold">Edit Medicine Setup</h2>
              <button
                type="button"
                aria-label="Close edit medicine modal"
                onClick={() => setEditingMed(null)}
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
                  <label htmlFor="edit-med-name" className="block text-xs font-bold text-slate-700 mb-1">
                    Brand / Display Name *
                  </label>
                  <input
                    id="edit-med-name"
                    type="text"
                    required
                    value={editMedName}
                    onChange={(e) => setEditMedName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="edit-med-generic" className="block text-xs font-bold text-slate-700 mb-1">
                    Generic Name
                  </label>
                  <input
                    id="edit-med-generic"
                    type="text"
                    value={editGenericName}
                    onChange={(e) => setEditGenericName(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="edit-med-form" className="block text-xs font-bold text-slate-700 mb-1">
                    Form *
                  </label>
                  <input
                    id="edit-med-form"
                    type="text"
                    list="med-form-options"
                    required
                    value={editMedForm}
                    onChange={(e) => setEditMedForm(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="edit-med-unit" className="block text-xs font-bold text-slate-700 mb-1">
                    Qty Type (Unit) *
                  </label>
                  <input
                    id="edit-med-unit"
                    type="text"
                    list="med-unit-options"
                    required
                    value={editMedUnit}
                    onChange={(e) => setEditMedUnit(e.target.value)}
                    placeholder="tablet / bottle / pad / box"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="edit-med-reorder" className="block text-xs font-bold text-slate-700 mb-1">
                    Low Stock Alert At
                  </label>
                  <input
                    id="edit-med-reorder"
                    type="number"
                    min={1}
                    value={editReorderLevel}
                    onChange={(e) => setEditReorderLevel(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-med-freq" className="block text-xs font-bold text-slate-700 mb-1">
                  Default Frequency / Sig
                </label>
                <input
                  id="edit-med-freq"
                  type="text"
                  value={editMedDefaultFreq}
                  onChange={(e) => setEditMedDefaultFreq(e.target.value)}
                  placeholder="e.g., 1 tablet every 12 hours for 7 days"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
                />
              </div>

              {confirmDeleteMed && (
                <div className="border border-red-300 bg-red-50 p-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-red-800">
                    Delete &ldquo;{editingMed.name}&rdquo; and its batch records from the catalog?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMed(false)}
                      className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleDeleteMedicine(editingMed)}
                      className="px-3 py-1.5 text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setConfirmDeleteMed((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border border-red-300 bg-white text-red-700 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Medicine</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMed(null)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Medicine Setup'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Patient-Style Medicine Details View */}
      {detailMedicineSummary && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-300">
            <div className="px-4 py-2.5 bg-[#0B3B8C] text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDetailMedicineId(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Medicine List</span>
                </button>
                <span className="font-mono-num text-sm font-bold text-blue-100">
                  MED-{String(detailMedicineSummary.medicine.id).padStart(3, '0')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditMedicineModal(detailMedicineSummary.medicine)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold bg-white text-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Medicine</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setShowDeleteMedModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Medicine</span>
                </button>
              </div>
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-7 space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold text-slate-900">
                    {detailMedicineSummary.medicine.name}
                  </h1>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 text-xs font-bold border ${
                      detailMedicineSummary.status === 'OUT_OF_STOCK'
                        ? 'text-red-700 bg-red-50 border-red-200'
                        : detailMedicineSummary.status === 'LOW_STOCK'
                          ? 'text-amber-700 bg-amber-50 border-amber-200'
                          : 'text-emerald-700 bg-emerald-50 border-emerald-200'
                    }`}
                  >
                    {detailMedicineSummary.status === 'OUT_OF_STOCK'
                      ? 'Out of Stock'
                      : detailMedicineSummary.status === 'LOW_STOCK'
                        ? 'Low Stock'
                        : 'In Stock'}
                  </span>
                </div>

                <p className="text-sm text-slate-700">
                  {detailMedicineSummary.medicine.genericName && (
                    <>
                      <span>Generic: <strong className="text-slate-900">{detailMedicineSummary.medicine.genericName}</strong></span>
                      <span className="mx-1.5">·</span>
                    </>
                  )}
                  <span>Form: <strong className="text-slate-900">{detailMedicineSummary.medicine.form}</strong></span>
                  <span className="mx-1.5">·</span>
                  <span>Qty Type: <strong className="text-slate-900">{detailMedicineSummary.medicine.unit}</strong></span>
                </p>

                <div className="pt-1 text-sm text-slate-700">
                  <span className="font-semibold text-slate-500">Default Frequency / Sig: </span>
                  <span className="font-semibold text-[#0B3B8C]">
                    {detailMedicineSummary.medicine.defaultFrequency || 'Not configured'}
                  </span>
                </div>
              </div>

              <div className="md:col-span-5 bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
                <div>
                  <span className="font-semibold text-slate-500">Available Stock: </span>
                  <span className="font-mono-num font-bold text-[#0B3B8C]">
                    {detailMedicineSummary.nonExpiredRemaining} {detailMedicineSummary.medicine.unit}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Low Stock Alert At: </span>
                  <span className="font-mono-num font-bold text-slate-900">
                    {detailMedicineSummary.medicine.reorderLevel} {detailMedicineSummary.medicine.unit}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Stock Batches: </span>
                  <span className="font-mono-num font-bold text-slate-900">
                    {detailMedicineSummary.batches.length}
                  </span>
                </div>
                {(detailMedicineSummary.nearExpiryCount > 0 || detailMedicineSummary.expiredCount > 0) && (
                  <div className="pt-1 border-t border-slate-200 text-amber-700 font-semibold">
                    {detailMedicineSummary.expiredCount > 0 && `${detailMedicineSummary.expiredCount} expired`}
                    {detailMedicineSummary.expiredCount > 0 && detailMedicineSummary.nearExpiryCount > 0 && ' · '}
                    {detailMedicineSummary.nearExpiryCount > 0 && `${detailMedicineSummary.nearExpiryCount} near expiry`}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#0B3B8C]">
                Stock Batches ({detailMedicineSummary.batches.length})
              </h2>
              {detailMedicineSummary.batches.length > 0 && (
                <button
                  type="button"
                  onClick={() => openBatchStockInWithMedicine(detailMedicineSummary.medicine.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>Stock In Batch</span>
                </button>
              )}
            </div>

            {detailMedicineSummary.batches.length === 0 ? (
              <div className="p-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openBatchStockInWithMedicine(detailMedicineSummary.medicine.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#0077C8] text-white hover:bg-[#0B3B8C] cursor-pointer"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>Stock In Batch</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEditMedicineModal(detailMedicineSummary.medicine)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold border border-[#0B3B8C] bg-white text-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Medicine Setup</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                      <th className="py-2.5 px-3">Batch #</th>
                      <th className="py-2.5 px-3">Remaining / Initial</th>
                      <th className="py-2.5 px-3">Expiry Date</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Supplier</th>
                      <th className="py-2.5 px-3 text-right">Recount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {detailMedicineSummary.batches.map((b) => {
                      const expStatus = getExpiryStatus(b.expiryDate);
                      return (
                        <tr key={b.id}>
                          <td className="py-2.5 px-3 font-mono-num font-bold text-slate-900">
                            {b.batchNumber}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num">
                            <span className="font-bold">{b.quantityRemaining}</span> /{' '}
                            {b.quantityInitial}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num">{b.expiryDate}</td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`text-xs font-semibold ${
                                expStatus === 'EXPIRED'
                                  ? 'text-red-700'
                                  : expStatus === 'NEAR_EXPIRY'
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {expStatus === 'EXPIRED'
                                ? 'Expired'
                                : expStatus === 'NEAR_EXPIRY'
                                  ? 'Near Expiry (≤90d)'
                                  : 'Valid'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{b.supplier || '—'}</td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setErrorMsg(null);
                                setRecountBatch(b);
                                setCountedQty(String(b.quantityRemaining));
                                setRecountNotes('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Recount</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Medicine Confirmation Modal */}
      {showDeleteMedModal && detailMedicineSummary && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-red-600 w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-red-700">Delete Medicine Record</h2>
              <button
                type="button"
                aria-label="Close delete medicine confirmation"
                onClick={() => setShowDeleteMedModal(false)}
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
                {detailMedicineSummary.medicine.name}
              </span>{' '}
              and all associated batch records from the medicine catalog?
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteMedModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleDeleteMedicine(detailMedicineSummary.medicine)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SAP B1-Inspired Inventory Counting / Recount Pop-up Modal */}
      {recountBatch && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] bg-slate-900/65 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleRecountSubmit}
            className="bg-white border border-slate-300 w-full max-w-3xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-base font-bold">
                Inventory Counting — {medicineMap.get(recountBatch.medicineId)?.name}
              </h2>
              <button
                type="button"
                aria-label="Close recount modal"
                onClick={() => setRecountBatch(null)}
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

              <div className="border border-slate-300 overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                      <th className="py-2 px-3">Batch #</th>
                      <th className="py-2 px-3">Expiry</th>
                      <th className="py-2 px-3 text-right">In-Stock Qty</th>
                      <th className="py-2 px-3 w-40">Counted Qty *</th>
                      <th className="py-2 px-3 text-right">Variance</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="py-2 px-3 font-mono-num font-bold text-slate-900">
                        {recountBatch.batchNumber}
                      </td>
                      <td className="py-2 px-3 font-mono-num text-slate-700">
                        {recountBatch.expiryDate}
                      </td>
                      <td className="py-2 px-3 font-mono-num text-right font-bold">
                        {recountBatch.quantityRemaining}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          id="counted-qty"
                          aria-label="Actual Counted Quantity"
                          type="number"
                          min={0}
                          required
                          value={countedQty}
                          onChange={(e) => setCountedQty(e.target.value)}
                          className="w-full px-2.5 py-1 text-sm border border-slate-300 font-mono-num"
                        />
                      </td>
                      <td
                        className={`py-2 px-3 font-mono-num text-right font-bold ${
                          recountVariance < 0
                            ? 'text-red-700'
                            : recountVariance > 0
                              ? 'text-emerald-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {recountVariance > 0 ? `+${recountVariance}` : recountVariance}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div>
                <label htmlFor="recount-notes" className="block text-xs font-bold text-slate-700 mb-1">
                  Remarks
                </label>
                <textarea
                  id="recount-notes"
                  rows={2}
                  value={recountNotes}
                  onChange={(e) => setRecountNotes(e.target.value)}
                  placeholder="e.g., Monthly physical inventory count"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setRecountBatch(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 text-xs font-bold bg-[#0B3B8C] text-white cursor-pointer"
              >
                {isSaving ? 'Updating...' : 'Adjust Counted Quantity'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Compact Filter Tabs & Search (only when browsing list, not inside Medicine Details) */}
      {!detailMedicineSummary && (
        <div className="bg-white border border-slate-200 px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              All Medicines ({medicines.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('receipts')}
              className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                activeTab === 'receipts'
                  ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Batch Stock-In ({stockReceipts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('low')}
              className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                activeTab === 'low'
                  ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Low / Out ({lowOrOutCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('expiry')}
              className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                activeTab === 'expiry'
                  ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Near Expiry / Expired ({expiryAlertBatches.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audits')}
              className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                activeTab === 'audits'
                  ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              Stock Audits ({audits.length})
            </button>
          </div>

          {(activeTab === 'catalog' || activeTab === 'low') && (
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter medicine..."
              className="w-full md:w-64 px-3 py-1.5 text-sm border border-slate-300"
            />
          )}
        </div>
      )}

      {/* TAB 1: Compact List View of Medicines (Click Row -> Patient-style Medicine Details View) */}
      {!detailMedicineSummary && (activeTab === 'catalog' || activeTab === 'low') && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          {filteredSummaries.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-600">
              No medicines match this view. Click "Add Medicine" to start tracking stock.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                  <th className="py-2.5 px-3">Medicine Name</th>
                  <th className="py-2.5 px-3">Form / Qty Type</th>
                  <th className="py-2.5 px-3 text-right">Available Qty</th>
                  <th className="py-2.5 px-3 text-right">Reorder At</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Batches</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredSummaries.map(
                  ({ medicine, batches: medBatches, nonExpiredRemaining, status, nearExpiryCount, expiredCount }) => {
                    return (
                      <tr
                        key={medicine.id}
                        onClick={() => setDetailMedicineId(medicine.id)}
                        className="cursor-pointer hover:bg-blue-50/50 transition-colors"
                      >
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-[#0B3B8C] hover:underline">
                            {medicine.name}
                          </span>
                          {medicine.genericName && (
                            <span className="text-xs text-slate-500 ml-1.5">
                              ({medicine.genericName})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          <span className="font-medium">{medicine.form}</span>
                          <span className="ml-1.5 px-1.5 py-0.5 text-[11px] font-semibold bg-slate-100 border border-slate-300 text-slate-700">
                            {medicine.unit}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#0B3B8C] whitespace-nowrap">
                          {nonExpiredRemaining} {medicine.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-slate-600 whitespace-nowrap">
                          {medicine.reorderLevel}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-bold ${
                              status === 'OUT_OF_STOCK'
                                ? 'text-red-700'
                                : status === 'LOW_STOCK'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {status === 'OUT_OF_STOCK'
                              ? 'Out of Stock'
                              : status === 'LOW_STOCK'
                                ? 'Low Stock'
                                : 'In Stock'}
                          </span>
                          {(nearExpiryCount > 0 || expiredCount > 0) && (
                            <span className="ml-2 text-xs font-semibold text-amber-700">
                              ({expiredCount > 0 ? `${expiredCount} exp` : `${nearExpiryCount} near exp`})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                          {medBatches.length} batch{medBatches.length === 1 ? '' : 'es'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            aria-label={`Open ${medicine.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDetailMedicineId(medicine.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[#0B3B8C] text-white hover:bg-[#082d6b] mr-1.5 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Open</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openBatchStockInWithMedicine(medicine.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-[#0077C8] text-white hover:bg-[#0B3B8C] cursor-pointer"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            <span>Stock In</span>
                          </button>
                        </td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 2: SAP B1-Inspired Batch Stock-In List + Pop-up Modals */}
      {!detailMedicineSummary && activeTab === 'receipts' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          {stockReceipts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-600">
              No Batch Stock-In documents recorded yet. Click "Batch Stock-In" above to record a delivery.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                  <th className="py-2.5 px-3">Doc #</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3">Ref #</th>
                  <th className="py-2.5 px-3 text-right">Lines</th>
                  <th className="py-2.5 px-3 text-right">Total Qty</th>
                  <th className="py-2.5 px-3">Remarks</th>
                  <th className="py-2.5 px-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {stockReceipts.map((rec) => {
                  const totalQty = computeBatchReceiptTotalQty(rec.items);
                  const isSelected = selectedReceiptId === rec.id;
                  return (
                    <tr
                      key={rec.id}
                      onClick={() => setSelectedReceiptId(rec.id)}
                      className={`cursor-pointer ${isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-2.5 px-3 font-mono-num font-bold text-[#0B3B8C]">
                        {rec.docNumber}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-700">
                        {rec.receiptDate}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{rec.supplier || '—'}</td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600">
                        {rec.referenceNo || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">{rec.items.length}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold">{totalQty}</td>
                      <td className="py-2.5 px-3 text-slate-700 truncate max-w-xs">
                        {rec.remarks || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600">{rec.receivedBy}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Batch Stock-In Creation Pop-up Modal */}
      {showBatchStockIn && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handlePostBatchStockIn}
            className="bg-white border border-slate-300 w-full max-w-5xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5" />
                <h2 className="text-base font-bold">
                  Goods Receipt / Batch Stock-In Document
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close batch stock-in modal"
                onClick={() => setShowBatchStockIn(false)}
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

              {/* SAP Header Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 p-3">
                <div>
                  <label htmlFor="gr-date" className="block text-xs font-bold text-slate-700 mb-1">
                    Receipt Date *
                  </label>
                  <input
                    id="gr-date"
                    type="date"
                    required
                    value={receiptDate}
                    onChange={(e) => setReceiptDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="gr-docnum" className="block text-xs font-bold text-slate-700 mb-1">
                    Doc No. (Auto if blank)
                  </label>
                  <input
                    id="gr-docnum"
                    type="text"
                    value={receiptDocNum}
                    onChange={(e) => setReceiptDocNum(e.target.value)}
                    placeholder="GR-2026-0001"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="gr-supplier" className="block text-xs font-bold text-slate-700 mb-1">
                    Supplier / Distributor
                  </label>
                  <input
                    id="gr-supplier"
                    type="text"
                    value={receiptSupplier}
                    onChange={(e) => setReceiptSupplier(e.target.value)}
                    placeholder="e.g., Zuellig / Unilab"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="gr-refno" className="block text-xs font-bold text-slate-700 mb-1">
                    Ref. / Invoice No.
                  </label>
                  <input
                    id="gr-refno"
                    type="text"
                    value={receiptRefNo}
                    onChange={(e) => setReceiptRefNo(e.target.value)}
                    placeholder="INV-00123"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white font-mono-num"
                  />
                </div>
              </div>

              {/* Line Items Table */}
              <div className="border border-slate-300 overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                      <th className="py-2 px-2.5 w-10">#</th>
                      <th className="py-2 px-2.5">Medicine *</th>
                      <th className="py-2 px-2.5 w-40">Batch / Lot # *</th>
                      <th className="py-2 px-2.5 w-28">Qty *</th>
                      <th className="py-2 px-2.5 w-40">Expiry Date *</th>
                      <th className="py-2 px-2.5 w-12 text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {receiptLines.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 px-2.5 font-mono-num text-xs text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            aria-label={`Medicine row ${idx + 1}`}
                            value={row.medicineId}
                            onChange={(e) =>
                              setReceiptLines((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, medicineId: e.target.value } : r,
                                ),
                              )
                            }
                            className="w-full px-2 py-1 text-sm border border-slate-300 bg-white"
                          >
                            <option value="">Select medicine...</option>
                            {medicines.map((m) => (
                              <option key={m.id} value={String(m.id)}>
                                {m.name} ({m.unit})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            aria-label={`Batch number row ${idx + 1}`}
                            type="text"
                            value={row.batchNumber}
                            onChange={(e) =>
                              setReceiptLines((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, batchNumber: e.target.value } : r,
                                ),
                              )
                            }
                            placeholder="LOT-2026"
                            className="w-full px-2 py-1 text-sm border border-slate-300 font-mono-num"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            aria-label={`Quantity row ${idx + 1}`}
                            type="number"
                            min={1}
                            value={row.quantity}
                            onChange={(e) =>
                              setReceiptLines((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, quantity: e.target.value } : r,
                                ),
                              )
                            }
                            className="w-full px-2 py-1 text-sm border border-slate-300 font-mono-num"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            aria-label={`Expiry date row ${idx + 1}`}
                            type="date"
                            value={row.expiryDate}
                            onChange={(e) =>
                              setReceiptLines((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, expiryDate: e.target.value } : r,
                                ),
                              )
                            }
                            className="w-full px-2 py-1 text-sm border border-slate-300 font-mono-num"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setReceiptLines((prev) =>
                                prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="p-1 text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t border-slate-300 text-xs font-bold text-slate-800">
                      <td colSpan={3} className="py-2 px-3">
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptLines((prev) => [
                              ...prev,
                              { medicineId: '', batchNumber: '', quantity: '', expiryDate: '' },
                            ])
                          }
                          className="text-[#0B3B8C] hover:underline cursor-pointer"
                        >
                          + Add Medicine Row
                        </button>
                      </td>
                      <td className="py-2 px-3 font-mono-num text-[#0B3B8C]">
                        Total: {draftTotalQty}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* SAP Remarks Box */}
              <div>
                <label htmlFor="gr-remarks" className="block text-xs font-bold text-slate-700 mb-1">
                  Remarks
                </label>
                <textarea
                  id="gr-remarks"
                  rows={2}
                  value={receiptRemarks}
                  onChange={(e) => setReceiptRemarks(e.target.value)}
                  placeholder="Delivery condition, DR reference, or receiving notes..."
                  className="w-full px-3 py-2 text-sm border border-slate-300"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowBatchStockIn(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 text-xs font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
              >
                {isSaving ? 'Posting...' : 'Post Batch Stock-In'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Click-to-Preview Selected Batch Stock-In Pop-up Modal */}
      {selectedReceipt && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-300 w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-base font-bold">
                Stock-In Preview — {selectedReceipt.docNumber}
              </h2>
              <button
                type="button"
                aria-label="Close stock-in preview modal"
                onClick={() => setSelectedReceiptId(null)}
                className="p-1 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 border border-slate-200 p-3 text-xs">
                <div>
                  <span className="block font-semibold text-slate-500">Doc #</span>
                  <span className="font-mono-num font-bold text-[#0B3B8C]">{selectedReceipt.docNumber}</span>
                </div>
                <div>
                  <span className="block font-semibold text-slate-500">Date</span>
                  <span className="font-mono-num font-bold text-slate-900">{selectedReceipt.receiptDate}</span>
                </div>
                <div>
                  <span className="block font-semibold text-slate-500">Supplier</span>
                  <span className="font-semibold text-slate-900">{selectedReceipt.supplier || '—'}</span>
                </div>
                <div>
                  <span className="block font-semibold text-slate-500">Ref #</span>
                  <span className="font-mono-num text-slate-900">{selectedReceipt.referenceNo || '—'}</span>
                </div>
                <div>
                  <span className="block font-semibold text-slate-500">Status / By</span>
                  <span className="font-semibold text-emerald-700">
                    {selectedReceipt.status} · {selectedReceipt.receivedBy}
                  </span>
                </div>
              </div>

              <div className="border border-slate-300 overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                      <th className="py-2 px-3 w-10">#</th>
                      <th className="py-2 px-3">Medicine Name</th>
                      <th className="py-2 px-3">Batch #</th>
                      <th className="py-2 px-3 text-right">Quantity</th>
                      <th className="py-2 px-3">Expiry Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {selectedReceipt.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="py-2 px-3 font-mono-num text-xs text-slate-500">{idx + 1}</td>
                        <td className="py-2 px-3 font-bold text-slate-900">{item.medicineName}</td>
                        <td className="py-2 px-3 font-mono-num text-[#0B3B8C]">{item.batchNumber}</td>
                        <td className="py-2 px-3 font-mono-num text-right font-bold">{item.quantity}</td>
                        <td className="py-2 px-3 font-mono-num text-slate-700">{item.expiryDate}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t border-slate-300 text-xs font-bold text-slate-800">
                      <td colSpan={3} className="py-2 px-3 text-right">
                        Total Quantity Received:
                      </td>
                      <td className="py-2 px-3 font-mono-num text-right text-[#0B3B8C]">
                        {computeBatchReceiptTotalQty(selectedReceipt.items)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="bg-slate-50 border border-slate-200 p-3">
                <span className="block text-xs font-bold text-slate-600 mb-1">Remarks</span>
                <p className="text-sm text-slate-900">{selectedReceipt.remarks || 'No remarks recorded.'}</p>
              </div>
            </div>

            <div className="flex justify-end px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedReceiptId(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Expiry Alerts */}
      {!detailMedicineSummary && activeTab === 'expiry' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          {expiryAlertBatches.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-600">
              No expired or near-expiry batches within the next 90 days.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                  <th className="py-2.5 px-3">Medicine</th>
                  <th className="py-2.5 px-3">Batch #</th>
                  <th className="py-2.5 px-3 text-right">Remaining Qty</th>
                  <th className="py-2.5 px-3">Expiry Date</th>
                  <th className="py-2.5 px-3">Alert</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {expiryAlertBatches.map((b) => {
                  const expStatus = getExpiryStatus(b.expiryDate);
                  return (
                    <tr key={b.id}>
                      <td className="py-2.5 px-3 font-bold text-slate-900">
                        {medicineMap.get(b.medicineId)?.name ?? 'Medicine'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num">{b.batchNumber}</td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold">{b.quantityRemaining}</td>
                      <td className="py-2.5 px-3 font-mono-num">{b.expiryDate}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 font-bold text-xs ${
                            expStatus === 'EXPIRED' ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{expStatus === 'EXPIRED' ? 'Expired' : 'Near Expiry (≤90d)'}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 4: Stock Audits */}
      {!detailMedicineSummary && activeTab === 'audits' && (
        <div className="bg-white border border-slate-200 overflow-x-auto">
          {audits.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-600">
              <ClipboardCheck className="w-7 h-7 text-[#0077C8] mx-auto mb-1.5" />
              No stock movements logged yet.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                  <th className="py-2.5 px-3">Date & Time</th>
                  <th className="py-2.5 px-3">Medicine</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3 text-right">Change</th>
                  <th className="py-2.5 px-3 text-right">New Qty</th>
                  <th className="py-2.5 px-3">Remarks / Notes</th>
                  <th className="py-2.5 px-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {audits.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 px-3 font-mono-num text-xs text-slate-600">
                      {new Date(a.createdAt).toLocaleString('en-PH')}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {medicineMap.get(a.medicineId)?.name ?? 'Medicine'}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-bold text-[#0B3B8C]">{a.actionType}</td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono-num font-bold ${
                        a.quantityChange >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {a.quantityChange >= 0 ? `+${a.quantityChange}` : a.quantityChange}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold">{a.newQty}</td>
                    <td className="py-2.5 px-3 text-slate-700">{a.notes || '—'}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">{a.performedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
