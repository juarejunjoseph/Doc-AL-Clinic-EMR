import React, { useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { PatientRecord, VisitRecord } from '../types/clinic.ts';
import {
  calculateAgeFromBirthday,
  groupPatientsWithLatestVisit,
} from '../utils/clinicLogic.ts';

interface PatientWorklistViewProps {
  patients: PatientRecord[];
  visits: VisitRecord[];
  isLoading: boolean;
  onOpenVisit: (visit: VisitRecord, patient: PatientRecord) => void;
  onOpenNewRegistration: () => void;
  onOpenKiosk: () => void;
}

export const PatientWorklistView: React.FC<PatientWorklistViewProps> = ({
  patients,
  visits,
  isLoading,
  onOpenVisit,
  onOpenNewRegistration,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [modeFilter, setModeFilter] = useState<string>('ALL');

  const uniquePatientRows = useMemo(
    () => groupPatientsWithLatestVisit(patients, visits),
    [patients, visits],
  );

  const filteredRows = useMemo(() => {
    return uniquePatientRows.filter(({ patient, latestVisit }) => {
      if (statusFilter !== 'ALL' && latestVisit.status !== statusFilter) return false;
      const isHmo = latestVisit.visitMode === 'HMO' || patient.isHmoRegistered;
      if (modeFilter === 'HMO' && !isHmo) return false;
      if (modeFilter === 'WALK_IN' && isHmo) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const fullName = `${patient.firstName} ${patient.lastName}`.toLowerCase();
        const matches =
          fullName.includes(q) ||
          patient.mrn.toLowerCase().includes(q) ||
          latestVisit.visitCode.toLowerCase().includes(q) ||
          (latestVisit.hmoProvider ?? '').toLowerCase().includes(q) ||
          (patient.hmoProvider ?? '').toLowerCase().includes(q) ||
          (latestVisit.hmoIdNumber ?? '').toLowerCase().includes(q) ||
          (patient.hmoIdNumber ?? '').toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [uniquePatientRows, statusFilter, modeFilter, searchTerm]);

  const arrivedCount = uniquePatientRows.filter(
    ({ latestVisit }) => latestVisit.status === 'Arrived' || latestVisit.status === 'Registered',
  ).length;
  const completedCount = uniquePatientRows.filter(
    ({ latestVisit }) => latestVisit.status === 'Consultation Completed',
  ).length;
  const hmoCount = uniquePatientRows.filter(
    ({ patient, latestVisit }) => latestVisit.visitMode === 'HMO' || patient.isHmoRegistered,
  ).length;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B3B8C]">Patient List</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {uniquePatientRows.length} Total · {arrivedCount} Waiting · {completedCount} Completed · {hmoCount} HMO
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenNewRegistration}
            className="min-h-[44px] flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#0B3B8C] text-white border border-[#0B3B8C] hover:bg-[#082d6b] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Register Patient</span>
          </button>
        </div>
      </div>

      {/* Compact Filters */}
      <div className="bg-white border border-slate-200 p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-6">
          <label htmlFor="worklist-search" className="block text-xs font-bold text-slate-700 mb-1">
            Search Patient / Patient No.
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="worklist-search"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Name, PN-260001, or HMO..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="status-filter" className="block text-xs font-bold text-slate-700 mb-1">
            Visit Status
          </label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
          >
            <option value="ALL">All Statuses</option>
            <option value="Arrived">Arrived</option>
            <option value="In Consultation">In Consultation</option>
            <option value="Consultation Completed">Consultation Completed</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="mode-filter" className="block text-xs font-bold text-slate-700 mb-1">
            Type
          </label>
          <select
            id="mode-filter"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#0B3B8C]"
          >
            <option value="ALL">Walk-in & HMO</option>
            <option value="WALK_IN">Walk-in</option>
            <option value="HMO">HMO Registered</option>
          </select>
        </div>
      </div>

      {/* Narrow Patient List Table */}
      <div className="bg-white border border-slate-200 overflow-x-auto">
        {isLoading ? (
          <div className="p-8 text-center text-base text-slate-600">Loading clinic patient list...</div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center">
            <UserCheck className="w-10 h-10 text-[#0077C8] mx-auto mb-3" />
            <h2 className="text-xl font-bold text-slate-900">No Patients in List</h2>
            <p className="text-base text-slate-600 mt-1 mb-5">
              Register a patient to begin creating their clinical chart.
            </p>
            <button
              type="button"
              onClick={onOpenNewRegistration}
              className="px-5 py-2.5 text-sm font-semibold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
            >
              Register First Patient
            </button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700 uppercase tracking-wide">
                <th className="py-2.5 px-2.5 lg:px-3 whitespace-nowrap">Patient No.</th>
                <th className="py-2.5 px-2.5 lg:px-3">Patient Name</th>
                <th className="py-2.5 px-2.5 lg:px-3 whitespace-nowrap">HMO</th>
                <th className="py-2.5 px-2.5 lg:px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-2.5 lg:px-3 whitespace-nowrap">Sex / Age</th>
                <th className="hidden lg:table-cell py-2.5 px-3 whitespace-nowrap">Latest Visit</th>
                <th className="py-2.5 px-2.5 lg:px-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredRows.map(({ patient, latestVisit }) => {
                const age = calculateAgeFromBirthday(patient.birthday);
                const visitDate = new Date(latestVisit.visitDate);
                const formattedTime = Number.isNaN(visitDate.getTime())
                  ? '—'
                  : visitDate.toLocaleString('en-PH', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                const isHmo = latestVisit.visitMode === 'HMO' || patient.isHmoRegistered;
                const hmoName = latestVisit.hmoProvider || patient.hmoProvider || 'HMO';

                return (
                  <tr
                    key={patient.id}
                    className="hover:bg-blue-50/50 transition-colors"
                  >
                    <td className="py-2.5 px-2.5 lg:px-3 font-mono-num text-xs font-bold text-[#0B3B8C] whitespace-nowrap">
                      {patient.mrn}
                    </td>
                    <td className="py-2.5 px-2.5 lg:px-3">
                      <button
                        type="button"
                        onClick={() => onOpenVisit(latestVisit, patient)}
                        className="text-left font-bold text-slate-900 hover:text-[#0B3B8C] hover:underline cursor-pointer"
                      >
                        {patient.lastName.toUpperCase()}, {patient.firstName}
                      </button>
                      <div className="lg:hidden font-mono-num text-[11px] text-slate-500 mt-0.5">
                        {formattedTime}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 lg:px-3">
                      {isHmo ? (
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-[#0077C8]">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>{hmoName}</span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 lg:px-3">
                      <span
                        className={`text-xs font-semibold ${
                          latestVisit.status === 'Consultation Completed'
                            ? 'text-emerald-700'
                            : latestVisit.status === 'In Consultation'
                              ? 'text-[#0077C8]'
                              : 'text-amber-700'
                        }`}
                      >
                        {latestVisit.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 lg:px-3 text-xs sm:text-sm text-slate-700 whitespace-nowrap">
                      {patient.gender} · <span className="font-mono-num">{age.label}</span>
                    </td>
                    <td className="hidden lg:table-cell py-2.5 px-3 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                      {formattedTime}
                    </td>
                    <td className="py-2.5 px-2.5 lg:px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenVisit(latestVisit, patient)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>Open Chart</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

