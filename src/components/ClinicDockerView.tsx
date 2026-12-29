import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Container,
  Database,
  HardDrive,
  MapPin,
  Stethoscope,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import type { ClinicAccountUser } from '../types/clinic.ts';
import { authFetch } from '../lib/authClient.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

interface ClinicDockerViewProps {
  currentUserUid: string;
}

export const ClinicDockerView: React.FC<ClinicDockerViewProps> = ({ currentUserUid }) => {
  const [accounts, setAccounts] = useState<ClinicAccountUser[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'doctor' | 'admin'>('doctor');
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    void loadAccounts();
  }, [loadAccounts]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);
    setIsSaving(true);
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
      setNotice(`Account "${data.user?.email}" created.`);
      await loadAccounts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAccount = async (uid: string, email: string) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(uid)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove account.');
      setNotice(`Account "${email}" removed.`);
      await loadAccounts();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete account.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <DocAlLogo compact />
        <div className="text-left md:text-right">
          <h1 className="text-xl font-bold text-[#0B3B8C]">{DOCTOR_PROFILE.name}</h1>
          <p className="text-sm font-semibold text-[#0077C8] flex items-center md:justify-end gap-1.5 mt-0.5">
            <Stethoscope className="w-4 h-4" />
            <span>{DOCTOR_PROFILE.specialty}</span>
          </p>
          <p className="text-xs text-slate-600 flex items-center md:justify-end gap-1 mt-0.5">
            <MapPin className="w-3.5 h-3.5" />
            <span>{DOCTOR_PROFILE.city}</span>
          </p>
        </div>
      </div>

      {/* Admin-Only Clinic Accounts */}
      <div className="bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#0B3B8C]" />
            <h2 className="text-base font-bold text-[#0B3B8C]">
              Clinic Staff & Doctor Accounts (Admin Only)
            </h2>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            {accounts.length} Account{accounts.length === 1 ? '' : 's'}
          </span>
        </div>

        {notice && (
          <div className="border border-blue-200 bg-blue-50 text-[#0B3B8C] px-3 py-2 text-xs font-medium">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-xs font-medium">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleCreateAccount} className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-50 border border-slate-200 p-3 items-end">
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
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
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
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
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
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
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
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 bg-white"
            >
              <option value="doctor">Doctor / Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={isSaving}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-bold bg-[#0B3B8C] text-white hover:bg-[#082d6b] cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isSaving ? 'Adding...' : 'Add User'}</span>
            </button>
          </div>
        </form>

        <div className="border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-xs font-bold text-slate-700">
                <th className="py-2 px-3">Name</th>
                <th className="py-2 px-3">Username / Email</th>
                <th className="py-2 px-3">Role</th>
                <th className="py-2 px-3 text-right">Action</th>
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
                    <td className="py-2 px-3 font-semibold text-slate-900">
                      {acc.displayName || 'Clinic User'}
                    </td>
                    <td className="py-2 px-3 font-mono-num text-slate-700">{acc.email}</td>
                    <td className="py-2 px-3">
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
                    <td className="py-2 px-3 text-right">
                      {acc.uid === currentUserUid ? (
                        <span className="text-xs text-slate-400 font-medium">Current Admin</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleDeleteAccount(acc.uid, acc.email)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-red-300 text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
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

      {/* Clinic Schedules */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {DOCTOR_PROFILE.clinics.map((clinic) => (
          <div key={clinic.id} className="bg-white border border-slate-200 p-4 space-y-1.5">
            <h2 className="text-base font-bold text-[#0B3B8C]">{clinic.name}</h2>
            <p className="text-sm text-slate-800">{clinic.address}</p>
            <p className="text-xs text-slate-700 flex items-start gap-1.5 pt-1">
              <Clock className="w-4 h-4 text-[#0077C8] shrink-0 mt-0.5" />
              <span>{clinic.schedule}</span>
            </p>
          </div>
        ))}
      </div>

      {/* Docker & Local Storage Architecture */}
      <div className="bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
          <Container className="w-5 h-5 text-[#0B3B8C]" />
          <h2 className="text-base font-bold text-[#0B3B8C]">
            Self-Hosted PostgreSQL, Local Image Storage & Docker Deployment
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm text-slate-800">
          <div className="space-y-3">
            <div className="flex items-start gap-2">
              <Database className="w-4 h-4 text-[#0077C8] shrink-0 mt-1" />
              <div>
                <p className="font-bold text-slate-900">PostgreSQL + Local Authentication</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Runs completely independently on PostgreSQL with role-based Doctor & Admin accounts—no Google Sign-In or third-party cloud lock-in required.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <HardDrive className="w-4 h-4 text-[#0077C8] shrink-0 mt-1" />
              <div>
                <p className="font-bold text-slate-900">Persistent Docker Image Volume (Zero Storage Fees)</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Scanned lab photos and PDFs are saved directly to <code className="bg-slate-100 px-1">docal_uploads:/app/data/uploads</code> on your clinic server disk and served online through authenticated clinic routes. Hosting on your own local clinic server/PC incurs zero monthly software or cloud storage fees.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-xs text-slate-900">Run with Docker Compose</p>
            <pre className="bg-slate-900 text-slate-100 p-3.5 text-xs font-mono-num overflow-x-auto">
{`# 1. Copy environment template & set passwords
cp .env.example .env

# 2. Build & start App + PostgreSQL + Upload Volume
docker compose up -d --build

# 3. Push Drizzle schema to PostgreSQL
docker compose exec app npx drizzle-kit push --config=src/db/drizzle.config.ts`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
