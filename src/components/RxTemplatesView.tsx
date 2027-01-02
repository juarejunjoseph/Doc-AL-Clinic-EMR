import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import type { MedicineRecord, PrescriptionLineItem, RxTemplateRecord } from '../types/clinic.ts';
import {
  applyMedicineSelectionToRxRow,
  filterMedicinesForPrescription,
} from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { QTY_TYPE_OPTIONS } from './InventoryView.tsx';

interface RxTemplatesViewProps {
  templates: RxTemplateRecord[];
  medicines?: MedicineRecord[];
  onRefresh: () => Promise<void>;
}

const createEmptyTemplateRow = (): PrescriptionLineItem => ({
  medicineName: '',
  frequency: '',
  quantity: '1',
  quantityUnit: '',
  medicineId: null,
});

export const RxTemplatesView: React.FC<RxTemplatesViewProps> = ({
  templates,
  medicines = [],
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | 'new' | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('General');
  const [diagnosis, setDiagnosis] = useState('');
  const [otherInstructions, setOtherInstructions] = useState('');
  const [items, setItems] = useState<PrescriptionLineItem[]>([createEmptyTemplateRow()]);
  const [activePreviewRow, setActivePreviewRow] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredTemplates = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return templates;
    return templates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        (t.diagnosis ?? '').toLowerCase().includes(q) ||
        (t.category ?? '').toLowerCase().includes(q),
    );
  }, [templates, search]);

  const openNewTemplate = () => {
    setEditingId('new');
    setName('');
    setCategory('General');
    setDiagnosis('');
    setOtherInstructions('');
    setItems([createEmptyTemplateRow()]);
    setActivePreviewRow(null);
    setNotice(null);
    setErrorMsg(null);
  };

  const openEditTemplate = (tpl: RxTemplateRecord) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setCategory(tpl.category ?? 'General');
    setDiagnosis(tpl.diagnosis ?? '');
    setOtherInstructions(tpl.otherInstructions ?? '');
    setItems(
      tpl.items.length > 0
        ? tpl.items.map((item) => ({
            ...item,
            quantity: item.quantity || '1',
            quantityUnit: item.quantityUnit ?? '',
          }))
        : [createEmptyTemplateRow()],
    );
    setActivePreviewRow(null);
    setNotice(null);
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter((i) => i.medicineName.trim());
    if (!name.trim() || validItems.length === 0) {
      setErrorMsg('Template name and at least one medicine line are required.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const isNew = editingId === 'new';
      const url = isNew ? '/api/rx-templates' : `/api/rx-templates/${editingId}`;
      const res = await authFetch(url, {
        method: isNew ? 'POST' : 'PUT',
        body: JSON.stringify({
          name,
          category,
          diagnosis,
          otherInstructions,
          items: validItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save template.');
      await onRefresh();
      setNotice(isNew ? `Template "${name.trim()}" created.` : `Template "${name.trim()}" updated.`);
      if (isNew && data.template?.id) {
        setEditingId(data.template.id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (tpl: RxTemplateRecord) => {
    setErrorMsg(null);
    const res = await authFetch(`/api/rx-templates/${tpl.id}`, { method: 'DELETE' });
    if (res.ok) {
      if (editingId === tpl.id) {
        setEditingId(null);
      }
      setNotice(`Template "${tpl.name}" deleted.`);
      await onRefresh();
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="bg-white border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0B3B8C]">Prefilled Prescription Templates</h1>
          <p className="text-xs text-slate-600">
            Click any template row to open, edit, update, or delete.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter template..."
            className="w-48 px-3 py-1.5 text-sm border border-slate-300 bg-white"
          />
          <button
            type="button"
            onClick={openNewTemplate}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Template</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="border border-blue-200 bg-blue-50 text-[#0B3B8C] px-4 py-2 text-sm font-medium">
          {notice}
        </div>
      )}
      {errorMsg && editingId === null && (
        <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-4 py-2 text-sm font-medium">
          {errorMsg}
        </div>
      )}

      {/* Compact List Table */}
      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
              <th className="py-2.5 px-3 w-10">#</th>
              <th className="py-2.5 px-3">Template Name</th>
              <th className="py-2.5 px-3">Category</th>
              <th className="py-2.5 px-3">Default Diagnosis</th>
              <th className="py-2.5 px-3">Medicines</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredTemplates.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-500">
                  No prescription templates found.
                </td>
              </tr>
            ) : (
              filteredTemplates.map((tpl, index) => {
                const isSelected = editingId === tpl.id;
                return (
                  <tr
                    key={tpl.id}
                    onClick={() => openEditTemplate(tpl)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono-num text-slate-500">{index + 1}</td>
                    <td className="py-2.5 px-3 font-bold text-[#0B3B8C]">{tpl.name}</td>
                    <td className="py-2.5 px-3 text-slate-700">{tpl.category || 'General'}</td>
                    <td className="py-2.5 px-3 text-slate-800">{tpl.diagnosis || '—'}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-700">
                      {tpl.items.length} item{tpl.items.length === 1 ? '' : 's'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditTemplate(tpl);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-[#0B3B8C] text-[#0B3B8C] bg-white hover:bg-blue-50 mr-1.5 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${tpl.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDelete(tpl);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-red-300 text-red-700 bg-white hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Click-to-Edit / Create Pop-up Modal */}
      {editingId !== null && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white border border-slate-300 w-full max-w-4xl max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h2 className="text-base font-bold">
                {editingId === 'new' ? 'New Prefilled Prescription Template' : `Edit Template: ${name}`}
              </h2>
              <button
                type="button"
                aria-label="Close template modal"
                onClick={() => setEditingId(null)}
                className="p-1 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {errorMsg && (
                <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-sm font-medium">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 p-3">
                <div>
                  <label htmlFor="tpl-name" className="block text-xs font-bold text-slate-700 mb-1">
                    Template Name *
                  </label>
                  <input
                    id="tpl-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., UTI Standard"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="tpl-diag" className="block text-xs font-bold text-slate-700 mb-1">
                    Default Diagnosis
                  </label>
                  <input
                    id="tpl-diag"
                    type="text"
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="Urinary Tract Infection"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="tpl-cat" className="block text-xs font-bold text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    id="tpl-cat"
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
                  />
                </div>
              </div>

              {/* SAP-style Line Items Table */}
              <datalist id="tpl-qty-type-options">
                {QTY_TYPE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
              <div className="border border-slate-300 overflow-visible">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                      <th className="py-2 px-2.5 w-10">#</th>
                      <th className="py-2 px-2.5">Medicine Name &amp; Strength</th>
                      <th className="py-2 px-2.5">Sig / Frequency</th>
                      <th className="py-2 px-2.5 w-20">Qty</th>
                      <th className="py-2 px-2.5 w-28">Qty Type</th>
                      <th className="py-2 px-2.5 w-12 text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((row, idx) => {
                      const matches =
                        activePreviewRow === idx
                          ? filterMedicinesForPrescription(medicines, row.medicineName, 8)
                          : [];

                      return (
                        <tr key={idx}>
                          <td className="py-1.5 px-2.5 font-mono-num text-xs text-slate-500">{idx + 1}</td>
                          <td className="py-1.5 px-2 relative">
                            <input
                              type="text"
                              autoComplete="off"
                              placeholder="Type medicine keyword..."
                              value={row.medicineName}
                              onFocus={() => setActivePreviewRow(idx)}
                              onBlur={() => {
                                setTimeout(() => {
                                  setActivePreviewRow((curr) => (curr === idx ? null : curr));
                                }, 150);
                              }}
                              onChange={(e) => {
                                const val = e.target.value;
                                setItems((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, medicineName: val, medicineId: null } : r,
                                  ),
                                );
                                setActivePreviewRow(idx);
                              }}
                              className="w-full px-2 py-1 text-sm border border-slate-300"
                            />
                            {activePreviewRow === idx && matches.length > 0 && (
                              <div className="absolute left-2 right-2 top-full z-40 bg-white border border-[#0B3B8C] shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-200">
                                {matches.map((med) => (
                                  <button
                                    key={med.id}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      setItems((prev) =>
                                        prev.map((r, i) =>
                                          i === idx ? applyMedicineSelectionToRxRow(r, med) : r,
                                        ),
                                      );
                                      setActivePreviewRow(null);
                                    }}
                                    className="w-full text-left px-2.5 py-1.5 bg-white hover:bg-blue-50 cursor-pointer"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs font-bold text-[#0B3B8C]">{med.name}</span>
                                      <span className="text-[11px] font-semibold px-1.5 py-0.5 bg-slate-100 border border-slate-300 text-slate-700">
                                        {med.unit}
                                      </span>
                                    </div>
                                    {med.defaultFrequency && (
                                      <p className="text-[11px] text-slate-600 truncate">
                                        Sig: {med.defaultFrequency}
                                      </p>
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              placeholder="Frequency / Sig"
                              value={row.frequency}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, frequency: e.target.value } : r)),
                                )
                              }
                              className="w-full px-2 py-1 text-sm border border-slate-300"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              placeholder="1"
                              value={row.quantity}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)),
                                )
                              }
                              className="w-full px-2 py-1 text-sm border border-slate-300 font-mono-num"
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              list="tpl-qty-type-options"
                              placeholder="tablet / bottle"
                              value={row.quantityUnit ?? ''}
                              onChange={(e) =>
                                setItems((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, quantityUnit: e.target.value } : r,
                                  ),
                                )
                              }
                              className="w-full px-2 py-1 text-sm border border-slate-300"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setItems((prev) =>
                                  prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx),
                                )
                              }
                              className="p-1 text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="bg-slate-50 border-t border-slate-200 px-3 py-1.5">
                  <button
                    type="button"
                    onClick={() => setItems((prev) => [...prev, createEmptyTemplateRow()])}
                    className="text-xs font-bold text-[#0B3B8C] hover:underline cursor-pointer"
                  >
                    + Add Medicine Row
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="tpl-instr" className="block text-xs font-bold text-slate-700 mb-1">
                  Remarks / Default Instructions
                </label>
                <textarea
                  id="tpl-instr"
                  rows={2}
                  value={otherInstructions}
                  onChange={(e) => setOtherInstructions(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-slate-100 border-t border-slate-200">
              <div>
                {typeof editingId === 'number' && (
                  <button
                    type="button"
                    onClick={() => {
                      const current = templates.find((t) => t.id === editingId);
                      if (current) void handleDelete(current);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-red-300 bg-white text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Template</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {isSaving
                      ? 'Saving...'
                      : editingId === 'new'
                        ? 'Save Template'
                        : 'Update Template'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
