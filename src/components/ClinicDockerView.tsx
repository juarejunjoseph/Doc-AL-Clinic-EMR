import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Container,
  Database,
  Globe,
  HardDrive,
  Mail,
  Pencil,
  Plus,
  Save,
  Send,
  Settings,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type {
  ClinicAccountUser,
  ClinicBranchSetting,
} from '../types/clinic.ts';
import { authFetch } from '../lib/authClient.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

interface ClinicDockerViewProps {
  currentUserUid: string;
  onProfileUpdated?: () => Promise<void>;
}

export const ClinicDockerView: React.FC<ClinicDockerViewProps> = ({
  currentUserUid,
  onProfileUpdated,
}) => {
  // Clinic & Doctor Profile State
  const [clinicName, setClinicName] = useState<string>(DOCTOR_PROFILE.clinicName);
  const [doctorName, setDoctorName] = useState<string>(DOCTOR_PROFILE.name);
  const [doctorCredentials, setDoctorCredentials] = useState<string>(DOCTOR_PROFILE.credentials);
  const [doctorSpecialty, setDoctorSpecialty] = useState<string>(DOCTOR_PROFILE.specialty);
  const [doctorLicenseNumber, setDoctorLicenseNumber] = useState<string>(
    DOCTOR_PROFILE.licenseNumber,
  );
  const [clinicCity, setClinicCity] = useState<string>(DOCTOR_PROFILE.city);
  const [clinics, setClinics] = useState<ClinicBranchSetting[]>(
    DOCTOR_PROFILE.clinics.map((c) => ({ ...c })),
  );

  // SMTP Configuration State
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [clearSmtpPass, setClearSmtpPass] = useState(false);
  const [smtpFrom, setSmtpFrom] = useState('');
  const [smtpPassConfigured, setSmtpPassConfigured] = useState(false);

  const [testEmailRecipient, setTestEmailRecipient] = useState('');
  const [isTestingSmtp, setIsTestingSmtp] = useState(false);
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  // Accounts State
  const [accounts, setAccounts] = useState<ClinicAccountUser[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'doctor' | 'admin'>('doctor');
  const [isSavingAccount, setIsSavingAccount] = useState(false);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);

  // Edit Account Modal State
  const [editingAccount, setEditingAccount] = useState<ClinicAccountUser | null>(null);
  const [editEmail, setEditEmail] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editRole, setEditRole] = useState<'doctor' | 'admin'>('doctor');
  const [editPassword, setEditPassword] = useState('');
  const [isUpdatingAccount, setIsUpdatingAccount] = useState(false);

  // Local Network Info
  const [networkInfo, setNetworkInfo] = useState<{
    hostname: string;
    localDomain: string;
    port: number;
    localUrl: string;
  }>({
    hostname: 'draldin-clinic',
    localDomain: 'draldin-clinic.local',
    port: 3000,
    localUrl: 'http://draldin-clinic.local:3000',
  });

  const loadSettings = useCallback(async () => {
    setIsLoadingSettings(true);
    try {
      const res = await authFetch('/api/admin/settings');
      const data = await res.json();
      if (res.ok && data.settings) {
        const s = data.settings;
        setClinicName(s.clinicName || DOCTOR_PROFILE.clinicName);
        setDoctorName(s.doctorName || DOCTOR_PROFILE.name);
        setDoctorCredentials(s.doctorCredentials ?? DOCTOR_PROFILE.credentials);
        setDoctorSpecialty(s.doctorSpecialty || DOCTOR_PROFILE.specialty);
        setDoctorLicenseNumber(s.doctorLicenseNumber ?? '');
        setClinicCity(s.clinicCity || DOCTOR_PROFILE.city);
        setClinics(
          Array.isArray(s.clinics) && s.clinics.length > 0
            ? s.clinics
            : DOCTOR_PROFILE.clinics.map((c) => ({ ...c })),
        );
        setSmtpHost(s.smtpHost ?? '');
        setSmtpPort(String(s.smtpPort || 587));
        setSmtpSecure(Boolean(s.smtpSecure));
        setSmtpUser(s.smtpUser ?? '');
        setSmtpFrom(s.smtpFrom ?? '');
        setSmtpPassConfigured(Boolean(s.smtpPassConfigured));
        setSmtpPass('');
        setClearSmtpPass(false);
      }
    } finally {
      setIsLoadingSettings(false);
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    setIsLoadingAccounts(true);
    try {
      const res = await authFetch('/api/admin/users');
      const data = await res.json();
      if (res.ok) {
        setAccounts(data.users ?? []);
      }
    } finally {
      setIsLoadingAccounts(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
    void loadAccounts();
    fetch('/api/clinic/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.localUrl === 'string') {
          setNetworkInfo({
            hostname: data.hostname || 'draldin-clinic',
            localDomain: data.localDomain || 'draldin-clinic.local',
            port: Number(data.port) || 3000,
            localUrl: data.localUrl,
          });
        }
      })
      .catch(() => {
        // Keep defaults
      });
  }, [loadSettings, loadAccounts]);

  const handleBranchChange = (
    index: number,
    field: keyof ClinicBranchSetting,
    value: string,
  ) => {
    setClinics((prev) =>
      prev.map((branch, idx) => (idx === index ? { ...branch, [field]: value } : branch)),
    );
  };

  const handleAddBranch = () => {
    setClinics((prev) => [
      ...prev,
      {
        id: `clinic-${Date.now()}`,
        name: '',
        address: '',
        schedule: '',
      },
    ]);
  };

  const handleRemoveBranch = (index: number) => {
    setClinics((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const saveAllSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSettingsError(null);
    setSettingsNotice(null);

    const validClinics = clinics.filter((c) => c.name.trim());
    if (validClinics.length === 0) {
      setSettingsError('Please keep at least one Clinic Branch name.');
      return;
    }

    setIsSavingSettings(true);
    try {
      const payload: Record<string, unknown> = {
        clinicName: clinicName.trim(),
        doctorName: doctorName.trim(),
        doctorCredentials: doctorCredentials.trim(),
        doctorSpecialty: doctorSpecialty.trim(),
        doctorLicenseNumber: doctorLicenseNumber.trim(),
        clinicCity: clinicCity.trim(),
        clinics: validClinics,
        smtpHost: smtpHost.trim(),
        smtpPort: Number(smtpPort) || 587,
        smtpSecure,
        smtpUser: smtpUser.trim(),
        smtpFrom: smtpFrom.trim(),
      };

      if (clearSmtpPass) {
        payload.clearSmtpPass = true;
      } else if (smtpPass.trim()) {
        payload.smtpPass = smtpPass.trim();
      }

      const res = await authFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save clinic settings.');

      if (data.settings) {
        setSmtpPassConfigured(Boolean(data.settings.smtpPassConfigured));
      }
      setSmtpPass('');
      setClearSmtpPass(false);
      setSettingsNotice('Clinic profile, schedule, and SMTP settings saved.');
      if (onProfileUpdated) {
        await onProfileUpdated();
      }
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Unable to save clinic settings.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSettingsError(null);
    setSettingsNotice(null);
    if (!testEmailRecipient.trim()) {
      setSettingsError('Enter a recipient email address to send a test SMTP email.');
      return;
    }
    setIsTestingSmtp(true);
    try {
      const res = await authFetch('/api/admin/settings/test-smtp', {
        method: 'POST',
        body: JSON.stringify({ recipientEmail: testEmailRecipient.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send test email.');
      setSettingsNotice(`Test email sent successfully to ${testEmailRecipient.trim()}.`);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'SMTP test email failed.');
    } finally {
      setIsTestingSmtp(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountError(null);
    setAccountNotice(null);
    setIsSavingAccount(true);
    try {
      const res = await authFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: newEmail,
          displayName: newDisplayName,
          password: newPassword,
          role: newRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create account.');
      setNewEmail('');
      setNewDisplayName('');
      setNewPassword('');
      setNewRole('doctor');
      setAccountNotice(`Account "${data.user?.email}" created.`);
      await loadAccounts();
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setIsSavingAccount(false);
    }
  };

  const openEditModal = (acc: ClinicAccountUser) => {
    setEditingAccount(acc);
    setEditEmail(acc.email);
    setEditDisplayName(acc.displayName ?? '');
    setEditRole(acc.role === 'admin' ? 'admin' : 'doctor');
    setEditPassword('');
    setAccountError(null);
    setAccountNotice(null);
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setAccountError(null);
    setAccountNotice(null);
    setIsUpdatingAccount(true);
    try {
      const body: Record<string, unknown> = {
        email: editEmail.trim(),
        displayName: editDisplayName.trim() || null,
        role: editRole,
      };
      if (editPassword.trim()) {
        body.password = editPassword.trim();
      }
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(editingAccount.uid)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update account.');
      setEditingAccount(null);
      setAccountNotice(`Account "${data.user?.email}" updated.`);
      await loadAccounts();
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : 'Unable to update account.');
    } finally {
      setIsUpdatingAccount(false);
    }
  };

  const handleDeleteAccount = async (uid: string, email: string) => {
    setAccountError(null);
    setAccountNotice(null);
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(uid)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove account.');
      setAccountNotice(`Account "${email}" removed.`);
      await loadAccounts();
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : 'Unable to delete account.');
    }
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Settings className="w-6 h-6 text-[#0B3B8C] shrink-0" />
          <div>
            <h1 className="text-xl font-bold text-[#0B3B8C]">Clinic &amp; System Settings</h1>
            <p className="text-xs text-slate-600">
              Configure Doctor Profile, License No., Clinic Schedules, SMTP Email, and Staff Accounts.
            </p>
          </div>
        </div>
        <DocAlLogo compact />
      </div>

      {settingsNotice && (
        <div className="flex items-center gap-2 border border-emerald-300 bg-emerald-50 text-emerald-900 px-4 py-2.5 text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{settingsNotice}</span>
        </div>
      )}
      {settingsError && (
        <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-4 py-2.5 text-sm font-medium">
          {settingsError}
        </div>
      )}

      {/* 1. Doctor Details, License Number & Clinic Branches / Schedules */}
      <form onSubmit={saveAllSettings} className="bg-white border border-slate-200 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#0B3B8C]" />
            <h2 className="text-base font-bold text-[#0B3B8C]">
              Doctor Profile, License Number &amp; Clinic Schedules
            </h2>
          </div>
          <button
            type="submit"
            disabled={isSavingSettings || isLoadingSettings}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{isSavingSettings ? 'Saving...' : 'Save Clinic & SMTP Settings'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="set-clinic-name" className="block text-xs font-bold text-slate-700 mb-1">
              Clinic Name *
            </label>
            <input
              id="set-clinic-name"
              type="text"
              required
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
            />
          </div>

          <div>
            <label htmlFor="set-doc-name" className="block text-xs font-bold text-slate-700 mb-1">
              Doctor Name *
            </label>
            <input
              id="set-doc-name"
              type="text"
              required
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
            />
          </div>

          <div>
            <label htmlFor="set-doc-cred" className="block text-xs font-bold text-slate-700 mb-1">
              Credentials / Signatory Suffix (Optional)
            </label>
            <input
              id="set-doc-cred"
              type="text"
              value={doctorCredentials}
              onChange={(e) => setDoctorCredentials(e.target.value)}
              placeholder="Optional title or credentials"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
            />
          </div>

          <div>
            <label htmlFor="set-doc-spec" className="block text-xs font-bold text-slate-700 mb-1">
              Specialty *
            </label>
            <input
              id="set-doc-spec"
              type="text"
              required
              value={doctorSpecialty}
              onChange={(e) => setDoctorSpecialty(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
            />
          </div>

          <div>
            <label htmlFor="set-doc-lic" className="block text-xs font-bold text-[#0B3B8C] mb-1">
              Doctor PRC License No.
            </label>
            <input
              id="set-doc-lic"
              type="text"
              value={doctorLicenseNumber}
              onChange={(e) => setDoctorLicenseNumber(e.target.value)}
              placeholder="e.g., 0123456 (printed in signatories)"
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white font-mono-num"
            />
          </div>

          <div>
            <label htmlFor="set-city" className="block text-xs font-bold text-slate-700 mb-1">
              City / Province
            </label>
            <input
              id="set-city"
              type="text"
              value={clinicCity}
              onChange={(e) => setClinicCity(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
            />
          </div>
        </div>

        {/* Clinic Branches & Schedule Textboxes */}
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Clinic Locations &amp; Schedule Details
              </h3>
              <p className="text-xs text-slate-500">
                Displayed on the Landing Page, Email Reminders, Prescriptions, and Printed Documents.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddBranch}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-[#0B3B8C] text-[#0B3B8C] bg-white hover:bg-blue-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Clinic Branch</span>
            </button>
          </div>

          <div className="space-y-3">
            {clinics.map((branch, idx) => (
              <div
                key={branch.id || idx}
                className="border border-slate-300 bg-slate-50 p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
              >
                <div className="md:col-span-3">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Clinic Branch Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={branch.name}
                    onChange={(e) => handleBranchChange(idx, 'name', e.target.value)}
                    placeholder="e.g., Main Clinic — Doc Al Clinics"
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Clinic Address
                  </label>
                  <textarea
                    rows={4}
                    value={branch.address}
                    onChange={(e) => handleBranchChange(idx, 'address', e.target.value)}
                    placeholder="Floor, Room, Building, Street, City"
                    className="w-full min-h-[104px] px-3 py-2 text-sm border border-slate-300 bg-white leading-snug"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Schedule Details
                  </label>
                  <textarea
                    rows={4}
                    value={branch.schedule}
                    onChange={(e) => handleBranchChange(idx, 'schedule', e.target.value)}
                    placeholder="Monday to Saturday, 9:30 AM – 3:20 PM"
                    className="w-full min-h-[104px] px-3 py-2 text-sm border border-slate-300 bg-white leading-snug"
                  />
                </div>
                <div className="md:col-span-1 flex md:justify-end pt-5">
                  <button
                    type="button"
                    disabled={clinics.length <= 1}
                    aria-label={`Remove clinic branch ${idx + 1}`}
                    onClick={() => handleRemoveBranch(idx)}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center border border-red-300 bg-white text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 2. SMTP Configuration */}
        <div className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="w-5 h-5 text-[#0B3B8C]" />
              <h2 className="text-base font-bold text-[#0B3B8C]">
                SMTP Email Configuration (Appointment Reminders)
              </h2>
            </div>
            {smtpPassConfigured && (
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1">
                SMTP Password Saved
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 p-4">
            <div className="sm:col-span-2">
              <label htmlFor="smtp-host" className="block text-xs font-bold text-slate-700 mb-1">
                SMTP Host
              </label>
              <input
                id="smtp-host"
                type="text"
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.gmail.com"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white font-mono-num"
              />
            </div>

            <div>
              <label htmlFor="smtp-port" className="block text-xs font-bold text-slate-700 mb-1">
                SMTP Port
              </label>
              <input
                id="smtp-port"
                type="number"
                value={smtpPort}
                onChange={(e) => setSmtpPort(e.target.value)}
                placeholder="587"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white font-mono-num"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="min-h-[44px] inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={smtpSecure}
                  onChange={(e) => setSmtpSecure(e.target.checked)}
                  className="w-5 h-5 accent-[#0B3B8C]"
                />
                <span>Use SSL/TLS (Port 465)</span>
              </label>
            </div>

            <div>
              <label htmlFor="smtp-user" className="block text-xs font-bold text-slate-700 mb-1">
                SMTP Username / Email
              </label>
              <input
                id="smtp-user"
                type="text"
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="clinic@gmail.com"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
              />
            </div>

            <div>
              <label htmlFor="smtp-pass" className="block text-xs font-bold text-slate-700 mb-1">
                SMTP Password / App Password
              </label>
              <input
                id="smtp-pass"
                type="password"
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder={smtpPassConfigured ? 'Leave blank to keep saved password' : 'Enter password'}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
              />
              {smtpPassConfigured && (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 mt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearSmtpPass}
                    onChange={(e) => setClearSmtpPass(e.target.checked)}
                    className="accent-red-600"
                  />
                  <span>Clear saved SMTP password</span>
                </label>
              )}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="smtp-from" className="block text-xs font-bold text-slate-700 mb-1">
                Sender Display Name &amp; Email (From)
              </label>
              <input
                id="smtp-from"
                type="text"
                value={smtpFrom}
                onChange={(e) => setSmtpFrom(e.target.value)}
                placeholder="Doc AL Clinics <clinic@docal.ph>"
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 bg-white border border-slate-200 p-3.5">
            <div className="flex-1 flex flex-col sm:flex-row sm:items-end gap-2">
              <div className="flex-1">
                <label htmlFor="smtp-test-email" className="block text-xs font-bold text-slate-700 mb-1">
                  Test SMTP Delivery (Save settings first)
                </label>
                <input
                  id="smtp-test-email"
                  type="email"
                  value={testEmailRecipient}
                  onChange={(e) => setTestEmailRecipient(e.target.value)}
                  placeholder="recipient@example.com"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white"
                />
              </div>
              <button
                type="button"
                disabled={isTestingSmtp}
                onClick={handleSendTestEmail}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold border border-[#0B3B8C] text-[#0B3B8C] bg-white hover:bg-blue-50 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{isTestingSmtp ? 'Sending...' : 'Send Test Email'}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={isSavingSettings || isLoadingSettings}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingSettings ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* 3. Login Accounts Management (Add, Edit, Delete) */}
      <div className="bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#0B3B8C]" />
            <h2 className="text-base font-bold text-[#0B3B8C]">
              Clinic Staff &amp; Doctor Login Accounts
            </h2>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {accounts.length} Account{accounts.length === 1 ? '' : 's'}
          </span>
        </div>

        {accountNotice && (
          <div className="border border-blue-200 bg-blue-50 text-[#0B3B8C] px-3 py-2 text-xs font-medium">
            {accountNotice}
          </div>
        )}
        {accountError && (
          <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs font-medium">
            {accountError}
          </div>
        )}

        <form onSubmit={handleCreateAccount} className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-50 border border-slate-200 p-3.5 items-end">
          <div className="md:col-span-3">
            <label htmlFor="acc-email" className="block text-xs font-bold text-slate-700 mb-1">
              Username / Email *
            </label>
            <input
              id="acc-email"
              type="text"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="dr.aldin or staff1"
              className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="acc-name" className="block text-xs font-bold text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="acc-name"
              type="text"
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
              placeholder="Dr. Aldin Inocencio"
              className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="acc-pass" className="block text-xs font-bold text-slate-700 mb-1">
              Password *
            </label>
            <input
              id="acc-pass"
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 6 chars"
              className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="acc-role" className="block text-xs font-bold text-slate-700 mb-1">
              Role
            </label>
            <select
              id="acc-role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value === 'admin' ? 'admin' : 'doctor')}
              className="w-full min-h-[44px] px-2.5 py-2 text-sm border border-slate-300 bg-white"
            >
              <option value="doctor">Doctor / Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={isSavingAccount}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isSavingAccount ? 'Adding...' : 'Add User'}</span>
            </button>
          </div>
        </form>

        <div className="border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                <th className="py-2.5 px-3">Account Name</th>
                <th className="py-2.5 px-3">Username / Email</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoadingAccounts ? (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-slate-500">
                    Loading accounts...
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => (
                  <tr key={acc.uid}>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                      {acc.displayName || 'Clinic User'}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-700">{acc.email}</td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`text-xs font-bold uppercase px-2 py-0.5 border ${
                          acc.role === 'admin'
                            ? 'bg-blue-50 text-[#0B3B8C] border-blue-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {acc.role}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(acc)}
                        className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-[#0B3B8C] text-[#0B3B8C] hover:bg-blue-50 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      {acc.uid === currentUserUid ? (
                        <span className="text-xs text-slate-400 font-medium pl-1">Current Admin</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleDeleteAccount(acc.uid, acc.email)}
                          className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-red-300 text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Account Modal */}
      {editingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Login Account"
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleUpdateAccount}
            className="bg-white border-2 border-[#0B3B8C] w-full max-w-md flex flex-col"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B3B8C] text-white">
              <h3 className="text-base font-bold">Edit Login Account</h3>
              <button
                type="button"
                aria-label="Close edit account modal"
                onClick={() => setEditingAccount(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div>
                <label htmlFor="edit-acc-name" className="block text-xs font-bold text-slate-700 mb-1">
                  Account Name / Full Name
                </label>
                <input
                  id="edit-acc-name"
                  type="text"
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300"
                />
              </div>

              <div>
                <label htmlFor="edit-acc-email" className="block text-xs font-bold text-slate-700 mb-1">
                  Username / Email *
                </label>
                <input
                  id="edit-acc-email"
                  type="text"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300"
                />
              </div>

              <div>
                <label htmlFor="edit-acc-role" className="block text-xs font-bold text-slate-700 mb-1">
                  Role
                </label>
                <select
                  id="edit-acc-role"
                  value={editRole}
                  disabled={editingAccount.uid === currentUserUid}
                  onChange={(e) => setEditRole(e.target.value === 'admin' ? 'admin' : 'doctor')}
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 bg-white disabled:bg-slate-100"
                >
                  <option value="doctor">Doctor / Staff</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div>
                <label htmlFor="edit-acc-pass" className="block text-xs font-bold text-slate-700 mb-1">
                  Reset Password (Optional, Min 6 chars)
                </label>
                <input
                  id="edit-acc-pass"
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Leave blank to keep current password"
                  className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-100 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold border border-slate-300 bg-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdatingAccount}
                className="min-h-[44px] px-5 py-2 text-xs font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer disabled:opacity-60"
              >
                {isUpdatingAccount ? 'Updating...' : 'Save Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 4. Docker & Local Storage Architecture */}
      <div className="bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
          <Container className="w-5 h-5 text-[#0B3B8C]" />
          <h2 className="text-base font-bold text-[#0B3B8C]">
            Self-Hosted PostgreSQL, Local Image Storage &amp; Docker Deployment
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm text-slate-800">
          <div className="space-y-3">
            <div className="flex items-start gap-2">
              <Database className="w-4 h-4 text-[#0077C8] shrink-0 mt-1" />
              <div>
                <p className="font-bold text-slate-900">PostgreSQL + Local Authentication</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Runs completely independently on PostgreSQL with role-based Doctor &amp; Admin accounts.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <HardDrive className="w-4 h-4 text-[#0077C8] shrink-0 mt-1" />
              <div>
                <p className="font-bold text-slate-900">Persistent Docker Image Volume (Zero Storage Fees)</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Scanned lab photos and PDFs are saved directly to <code className="bg-slate-100 px-1">docal_uploads:/app/data/uploads</code> on your clinic server disk.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-xs text-slate-900">Run on Windows / Linux Server with Docker Compose</p>
            <pre className="bg-slate-900 text-slate-100 p-3.5 text-xs font-mono-num overflow-x-auto">
{`# 1. Copy environment template & set SQL passwords
copy .env.example .env   # (Windows) or cp .env.example .env (Mac/Linux)

# 2. Start Clinic App + PostgreSQL (auto-syncs DB schema)
docker compose up -d --build

# 3. Optional: Enable Tailscale VPN for outside-clinic access
docker compose --profile vpn up -d`}
            </pre>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 grid grid-cols-1 md:grid-cols-2 gap-5 text-sm text-slate-800">
          <div className="flex items-start gap-2">
            <Globe className="w-4 h-4 text-[#0077C8] shrink-0 mt-1" />
            <div>
              <p className="font-bold text-slate-900">
                Clinic Wi-Fi Address:{' '}
                <code className="bg-blue-50 text-[#0B3B8C] px-1.5 py-0.5 border border-blue-200 font-mono-num">
                  {networkInfo.localUrl}
                </code>
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Remote Tailscale VPN (when enabled with <code className="bg-slate-100 px-1">--profile vpn</code>):{' '}
                <code className="bg-slate-100 px-1">http://{networkInfo.hostname}:3000</code> from any iPad or laptop running Tailscale.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-xs text-slate-900">One-Time Host PC Name Setup (mDNS / Bonjour)</p>
            <pre className="bg-slate-900 text-slate-100 p-3 text-xs font-mono-num overflow-x-auto">
{`# Windows PowerShell Admin (Laptop / Desk Server):
Rename-Computer -NewName "${networkInfo.hostname}" -Restart

# macOS Terminal:
sudo scutil --set LocalHostName ${networkInfo.hostname}

# Ubuntu / Linux Terminal:
sudo hostnamectl set-hostname ${networkInfo.hostname} && sudo apt install -y avahi-daemon`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
