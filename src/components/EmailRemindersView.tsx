import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Mail,
  Plus,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type { EmailReminderRecord, PatientRecord } from '../types/clinic.ts';
import {
  buildAppointmentReminderEmail,
  computeDefaultReminderSendDate,
} from '../utils/clinicLogic.ts';
import { authFetch } from '../lib/authClient.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

interface EmailRemindersViewProps {
  reminders: EmailReminderRecord[];
  patients: PatientRecord[];
  onRefresh: () => Promise<void>;
}

const STATUS_BADGES: Record<string, string> = {
  Scheduled: 'bg-blue-50 text-[#0B3B8C] border-blue-200',
  Sent: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Cancelled: 'bg-slate-100 text-slate-600 border-slate-300',
  Failed: 'bg-red-50 text-red-700 border-red-200',
};

export const EmailRemindersView: React.FC<EmailRemindersViewProps> = ({
  reminders,
  patients,
  onRefresh,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [smtpStatus, setSmtpStatus] = useState<{
    configured: boolean;
    fromAddress: string | null;
    host: string | null;
  } | null>(null);

  const [activeReminder, setActiveReminder] = useState<EmailReminderRecord | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);

  // Edit / Create Form State
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [editRecipientEmail, setEditRecipientEmail] = useState('');
  const [editClinicLocation, setEditClinicLocation] = useState<string>(DOCTOR_PROFILE.clinics[0].name);
  const [editAppointmentDate, setEditAppointmentDate] = useState('');
  const [editScheduledSendDate, setEditScheduledSendDate] = useState('');
  const [editChiefComplaints, setEditChiefComplaints] = useState('');
  const [editDoctorNote, setEditDoctorNote] = useState('');
  const [editStatus, setEditStatus] = useState('Scheduled');

  const [isSaving, setIsSaving] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void authFetch('/api/email-reminders/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setSmtpStatus(data);
      })
      .catch(() => {});
  }, []);

  const patientMrnMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of patients) map.set(p.id, p.mrn);
    return map;
  }, [patients]);

  const filteredReminders = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return reminders.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      const mrn = patientMrnMap.get(r.patientId) ?? '';
      return (
        r.patientName.toLowerCase().includes(q) ||
        r.recipientEmail.toLowerCase().includes(q) ||
        mrn.toLowerCase().includes(q) ||
        (r.chiefComplaints ?? '').toLowerCase().includes(q)
      );
    });
  }, [reminders, statusFilter, searchTerm, patientMrnMap]);

  const counts = useMemo(() => {
    return {
      ALL: reminders.length,
      Scheduled: reminders.filter((r) => r.status === 'Scheduled').length,
      Sent: reminders.filter((r) => r.status === 'Sent').length,
      Failed: reminders.filter((r) => r.status === 'Failed').length,
      Cancelled: reminders.filter((r) => r.status === 'Cancelled').length,
    };
  }, [reminders]);

  const openReminderModal = (rem: EmailReminderRecord) => {
    setShowNewModal(false);
    setActiveReminder(rem);
    setEditRecipientEmail(rem.recipientEmail);
    setEditClinicLocation(rem.clinicLocation || DOCTOR_PROFILE.clinics[0].name);
    setEditAppointmentDate(rem.appointmentDate);
    setEditScheduledSendDate(rem.scheduledSendDate);
    setEditChiefComplaints(rem.chiefComplaints ?? '');
    setEditDoctorNote(rem.doctorNote ?? '');
    setEditStatus(rem.status);
    setErrorMsg(null);
    setNotice(null);
  };

  const openNewReminderModal = () => {
    setActiveReminder(null);
    const firstPatient = patients[0];
    setSelectedPatientId(firstPatient ? String(firstPatient.id) : '');
    setEditRecipientEmail(firstPatient?.email ?? '');
    setEditClinicLocation(DOCTOR_PROFILE.clinics[0].name);
    setEditAppointmentDate('');
    setEditScheduledSendDate('');
    setEditChiefComplaints('Follow-up Internal Medicine Consultation');
    setEditDoctorNote('');
    setEditStatus('Scheduled');
    setErrorMsg(null);
    setNotice(null);
    setShowNewModal(true);
  };

  const previewPatientName = useMemo(() => {
    if (activeReminder) return activeReminder.patientName;
    const p = patients.find((item) => String(item.id) === selectedPatientId);
    return p ? `${p.firstName} ${p.lastName}`.trim() : 'Patient Name';
  }, [activeReminder, patients, selectedPatientId]);

  const emailPreview = useMemo(() => {
    return buildAppointmentReminderEmail({
      patientName: previewPatientName,
      appointmentDate: editAppointmentDate || '2027-01-15',
      clinicLocation: editClinicLocation,
      chiefComplaints: editChiefComplaints,
      doctorNote: editDoctorNote,
      logoUrl: '/assets/aistudio/image_0c7018f8.png',
    });
  }, [
    previewPatientName,
    editAppointmentDate,
    editClinicLocation,
    editChiefComplaints,
    editDoctorNote,
  ]);

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      if (activeReminder) {
        const res = await authFetch(`/api/email-reminders/${activeReminder.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            recipientEmail: editRecipientEmail.trim(),
            clinicLocation: editClinicLocation,
            appointmentDate: editAppointmentDate,
            scheduledSendDate:
              editScheduledSendDate || computeDefaultReminderSendDate(editAppointmentDate, 1),
            chiefComplaints: editChiefComplaints.trim() || null,
            doctorNote: editDoctorNote.trim() || null,
            status: editStatus,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update reminder.');
        await onRefresh();
        if (data.reminder) setActiveReminder(data.reminder);
        setNotice('Email reminder schedule updated.');
      } else {
        if (!selectedPatientId) throw new Error('Please select a patient.');
        const res = await authFetch('/api/email-reminders', {
          method: 'POST',
          body: JSON.stringify({
            patientId: Number(selectedPatientId),
            recipientEmail: editRecipientEmail.trim(),
            clinicLocation: editClinicLocation,
            appointmentDate: editAppointmentDate,
            scheduledSendDate:
              editScheduledSendDate || computeDefaultReminderSendDate(editAppointmentDate, 1),
            chiefComplaints: editChiefComplaints.trim() || null,
            doctorNote: editDoctorNote.trim() || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to schedule email reminder.');
        await onRefresh();
        setShowNewModal(false);
        setNotice(`Scheduled email reminder for ${data.reminder?.patientName || 'patient'}.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save reminder.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendNow = async () => {
    if (!activeReminder) return;
    setIsSending(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      // Save any pending edits first before sending
      const patchRes = await authFetch(`/api/email-reminders/${activeReminder.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          recipientEmail: editRecipientEmail.trim(),
          clinicLocation: editClinicLocation,
          appointmentDate: editAppointmentDate,
          scheduledSendDate:
            editScheduledSendDate || computeDefaultReminderSendDate(editAppointmentDate, 1),
          chiefComplaints: editChiefComplaints.trim() || null,
          doctorNote: editDoctorNote.trim() || null,
        }),
      });
      if (!patchRes.ok) {
        const patchData = await patchRes.json();
        throw new Error(patchData.error || 'Unable to save edits before sending.');
      }

      const sendRes = await authFetch(`/api/email-reminders/${activeReminder.id}/send`, {
        method: 'POST',
      });
      const sendData = await sendRes.json();
      if (!sendRes.ok) throw new Error(sendData.error || 'Failed to send email reminder.');
      await onRefresh();
      if (sendData.reminder) {
        setActiveReminder(sendData.reminder);
        setEditStatus(sendData.reminder.status);
      }
      if (sendData.sent) {
        setNotice(`Appointment reminder sent to ${editRecipientEmail.trim()}.`);
      } else {
        setErrorMsg(
          sendData.errorMessage ||
            'SMTP email delivery is not configured yet in server .env.',
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send email.');
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteReminder = async () => {
    if (!activeReminder) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await authFetch(`/api/email-reminders/${activeReminder.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete reminder.');
      await onRefresh();
      setActiveReminder(null);
      setNotice('Email reminder removed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete reminder.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Header Strip */}
      <div className="bg-white border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#0B3B8C] flex items-center gap-2">
            <Mail className="w-5 h-5 text-[#0077C8]" />
            <span>Email Reminders &amp; Follow-up Schedules</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Monitor sent and upcoming appointment reminder emails. Click any row to update dates or preview.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewReminderModal}
          disabled={patients.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer disabled:opacity-50 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Schedule Reminder</span>
        </button>
      </div>

      {smtpStatus && !smtpStatus.configured && (
        <div className="border border-amber-300 bg-amber-50 text-amber-900 px-4 py-2.5 text-xs flex items-center justify-between gap-3">
          <span>
            <strong className="font-bold">SMTP Delivery Not Configured:</strong> Reminders are safely queued and scheduled in PostgreSQL. Add{' '}
            <code className="font-mono-num font-semibold">SMTP_HOST</code>,{' '}
            <code className="font-mono-num font-semibold">SMTP_USER</code>, and{' '}
            <code className="font-mono-num font-semibold">SMTP_PASS</code> in{' '}
            <code className="font-mono-num font-semibold">.env</code> (e.g., free Gmail App Password) to enable automatic sending.
          </span>
        </div>
      )}

      {notice && !activeReminder && !showNewModal && (
        <div className="border border-emerald-300 bg-emerald-50 text-emerald-900 px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'Scheduled', 'Sent', 'Failed', 'Cancelled'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                statusFilter === tab
                  ? 'bg-[#0B3B8C] text-white border-[#0B3B8C]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab} ({counts[tab]})
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search patient, email, complaint..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 bg-white focus:outline-none focus:border-[#0B3B8C]"
          />
        </div>
      </div>

      {/* Narrow Clickable List Table */}
      <div className="bg-white border border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-200 text-[#0B3B8C] font-bold">
              <th className="py-2.5 px-3">Send Date</th>
              <th className="py-2.5 px-3">Appt Date</th>
              <th className="py-2.5 px-3">Patient</th>
              <th className="py-2.5 px-3">Email</th>
              <th className="py-2.5 px-3">Chief Complaint / Reason</th>
              <th className="py-2.5 px-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredReminders.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-500">
                  No email reminders found. Save a patient consultation chart with a Next Appointment Date or click Schedule Reminder.
                </td>
              </tr>
            ) : (
              filteredReminders.map((rem) => {
                const mrn = patientMrnMap.get(rem.patientId);
                return (
                  <tr
                    key={rem.id}
                    onClick={() => openReminderModal(rem)}
                    className="hover:bg-blue-50/60 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono-num font-bold text-[#0B3B8C] whitespace-nowrap">
                      {rem.scheduledSendDate}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                      {rem.appointmentDate}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-bold text-slate-900">{rem.patientName}</p>
                      {mrn && (
                        <p className="font-mono-num text-[11px] text-[#0077C8] font-semibold">
                          {mrn}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{rem.recipientEmail}</td>
                    <td className="py-2.5 px-3 text-slate-700 max-w-xs truncate">
                      {rem.chiefComplaints || 'Follow-up Consultation'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 text-[11px] font-bold border ${
                          STATUS_BADGES[rem.status] || 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {rem.status}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pop-up Modal: Edit / Schedule Reminder & Live Email Template Preview */}
      {(activeReminder || showNewModal) && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 md:p-5 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveReminder}
            className="bg-white border border-slate-300 w-full max-w-5xl max-h-[92vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5" />
                <div>
                  <h2 className="text-base font-bold">
                    {activeReminder
                      ? `Reminder Details — ${activeReminder.patientName}`
                      : 'Schedule New Appointment Email Reminder'}
                  </h2>
                  {activeReminder?.sentAt && (
                    <p className="text-xs text-blue-100">
                      Sent on {new Date(activeReminder.sentAt).toLocaleString('en-PH')}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close reminder modal"
                onClick={() => {
                  setActiveReminder(null);
                  setShowNewModal(false);
                }}
                className="p-1.5 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Column: Editable Schedule & Details */}
              <div className="lg:col-span-5 space-y-3">
                {notice && (
                  <div className="border border-emerald-300 bg-emerald-50 text-emerald-900 px-3 py-2 text-xs font-semibold">
                    {notice}
                  </div>
                )}
                {errorMsg && (
                  <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs">
                    {errorMsg}
                  </div>
                )}
                {activeReminder?.errorMessage && !errorMsg && (
                  <div className="border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-xs">
                    <strong>Last Delivery Note:</strong> {activeReminder.errorMessage}
                  </div>
                )}

                {showNewModal && (
                  <div>
                    <label htmlFor="rem-patient" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                      Patient *
                    </label>
                    <select
                      id="rem-patient"
                      required
                      value={selectedPatientId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        setSelectedPatientId(pid);
                        const found = patients.find((p) => String(p.id) === pid);
                        if (found?.email) setEditRecipientEmail(found.email);
                      }}
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                    >
                      {patients.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.lastName.toUpperCase()}, {p.firstName} ({p.mrn})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="rem-email" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                    Patient Email Address *
                  </label>
                  <input
                    id="rem-email"
                    type="email"
                    required
                    value={editRecipientEmail}
                    onChange={(e) => setEditRecipientEmail(e.target.value)}
                    placeholder="patient@example.com"
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="rem-appt-date" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                      Appointment Date *
                    </label>
                    <input
                      id="rem-appt-date"
                      type="date"
                      required
                      value={editAppointmentDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditAppointmentDate(val);
                        if (val) {
                          setEditScheduledSendDate(computeDefaultReminderSendDate(val, 1));
                        }
                      }}
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="rem-send-date" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                      Reminder Send Date *
                    </label>
                    <input
                      id="rem-send-date"
                      type="date"
                      required
                      value={editScheduledSendDate}
                      onChange={(e) => setEditScheduledSendDate(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white font-mono-num"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="rem-clinic" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                    Clinic Location
                  </label>
                  <select
                    id="rem-clinic"
                    value={editClinicLocation}
                    onChange={(e) => setEditClinicLocation(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  >
                    {DOCTOR_PROFILE.clinics.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="rem-cc" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                    Reason / Chief Complaint
                  </label>
                  <input
                    id="rem-cc"
                    type="text"
                    value={editChiefComplaints}
                    onChange={(e) => setEditChiefComplaints(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>

                <div>
                  <label htmlFor="rem-note" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                    Doctor&rsquo;s Preparation Note
                  </label>
                  <textarea
                    id="rem-note"
                    rows={3}
                    value={editDoctorNote}
                    onChange={(e) => setEditDoctorNote(e.target.value)}
                    placeholder="e.g., Fasting 8-10 hours before clinic visit; bring previous lab results."
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>

                {activeReminder && (
                  <div>
                    <label htmlFor="rem-status" className="block text-xs font-bold text-[#0B3B8C] mb-1">
                      Reminder Status
                    </label>
                    <select
                      id="rem-status"
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 bg-white"
                    >
                      <option value="Scheduled">Scheduled (Auto-send on Send Date)</option>
                      <option value="Cancelled">Cancelled</option>
                      {activeReminder.status === 'Sent' && <option value="Sent">Sent</option>}
                      {activeReminder.status === 'Failed' && <option value="Failed">Failed</option>}
                    </select>
                  </div>
                )}
              </div>

              {/* Right Column: Safe JSX Email Template Preview */}
              <div className="lg:col-span-7 border border-slate-300 bg-slate-100 p-4 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                  Patient Email Template Preview
                </p>
                <div className="bg-white border border-slate-300 text-xs">
                  <div className="px-4 py-2 border-b border-slate-200 bg-slate-50 text-slate-700">
                    <span className="font-bold">Subject: </span>
                    <span>{emailPreview.subject}</span>
                  </div>

                  {/* Logo Header */}
                  <div className="py-4 px-5 text-center border-b-2 border-[#0B3B8C] bg-white">
                    <DocAlLogo compact />
                  </div>

                  {/* Email Body */}
                  <div className="p-5 space-y-3 text-slate-800">
                    <p className="text-sm font-bold text-[#0B3B8C]">
                      Greetings, {previewPatientName}!
                    </p>
                    <p className="leading-relaxed text-slate-700">
                      This is a friendly medical reminder from the clinic of{' '}
                      <strong>{DOCTOR_PROFILE.name}</strong> ({DOCTOR_PROFILE.specialty}) regarding your upcoming follow-up consultation. Please visit our clinic on your scheduled date below:
                    </p>

                    <div className="border border-blue-200 bg-slate-50 divide-y divide-slate-200">
                      <div className="p-3">
                        <p className="text-[10px] font-bold uppercase text-[#0077C8]">
                          Scheduled Appointment Date
                        </p>
                        <p className="text-sm font-bold text-[#0B3B8C] mt-0.5">
                          {emailPreview.humanAppointmentDate}
                        </p>
                      </div>
                      <div className="p-3">
                        <p className="text-[10px] font-bold uppercase text-slate-500">
                          Clinic Location &amp; Hours
                        </p>
                        <p className="font-bold text-slate-900 mt-0.5">{emailPreview.clinicName}</p>
                        <p className="text-slate-600">{emailPreview.clinicAddress}</p>
                        <p className="text-[#0077C8] font-semibold">{emailPreview.clinicSchedule}</p>
                      </div>
                      <div className="p-3">
                        <p className="text-[10px] font-bold uppercase text-slate-500">
                          Reason for Follow-up / Chief Complaint
                        </p>
                        <p className="font-semibold text-slate-900 mt-0.5">
                          {emailPreview.reasonText}
                        </p>
                      </div>
                    </div>

                    <div className="border-l-4 border-[#0B3B8C] bg-blue-50 p-3">
                      <p className="font-bold text-[#0B3B8C] mb-0.5">Doctor&rsquo;s Preparation Note</p>
                      <p className="text-slate-800 leading-relaxed">{emailPreview.doctorGuidance}</p>
                    </div>

                    <div className="pt-1">
                      <p className="font-bold text-[#0B3B8C]">{DOCTOR_PROFILE.name}</p>
                      <p className="text-[11px] font-semibold text-[#0077C8]">
                        {DOCTOR_PROFILE.specialty} · {DOCTOR_PROFILE.city}
                      </p>
                    </div>
                  </div>

                  {/* Landing-Page-Style Clinic Footer */}
                  <div className="p-4 bg-slate-50 border-t-2 border-slate-200 space-y-2.5">
                    <div>
                      <p className="text-xs font-bold text-[#0B3B8C]">{DOCTOR_PROFILE.name}</p>
                      <p className="text-[11px] font-semibold text-[#0077C8]">
                        {DOCTOR_PROFILE.specialty}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase text-slate-500">
                        Clinic Locations &amp; Schedules
                      </p>
                      {DOCTOR_PROFILE.clinics.map((c) => (
                        <div key={c.id} className="bg-white border border-slate-200 p-2">
                          <p className="font-bold text-[#0B3B8C]">{c.name}</p>
                          <p className="text-[11px] text-slate-600">{c.address}</p>
                          <p className="text-[11px] font-semibold text-[#0077C8]">{c.schedule}</p>
                        </div>
                      ))}
                    </div>

                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Available Services
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {DOCTOR_PROFILE.services.map((s) => (
                          <span
                            key={s.code}
                            className="px-2 py-0.5 bg-blue-50 border border-blue-200 text-[#0B3B8C] text-[10px] font-bold"
                          >
                            {s.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              {activeReminder ? (
                <button
                  type="button"
                  disabled={isSaving || isSending}
                  onClick={handleDeleteReminder}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border border-red-300 bg-white text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveReminder(null);
                    setShowNewModal(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                {activeReminder && (
                  <button
                    type="button"
                    disabled={isSending || isSaving}
                    onClick={handleSendNow}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#0077C8] hover:bg-[#0B3B8C] text-white cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSending ? 'Sending...' : 'Send Email Now'}</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSaving || isSending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {isSaving
                      ? 'Saving...'
                      : activeReminder
                        ? 'Save / Reschedule'
                        : 'Schedule Reminder'}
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
