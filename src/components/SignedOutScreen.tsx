import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import type { ClinicAccountUser, ClinicPublicProfile } from '../types/clinic.ts';
import { FrontDeskKioskView } from './FrontDeskKioskView.tsx';

interface SignedOutScreenProps {
  onLoginSuccess: (token: string, user: ClinicAccountUser) => void;
  notice: string | null;
  initialShowForm?: boolean;
  clinicUid?: string | null;
  clinicProfile?: ClinicPublicProfile | null;
}

export const SignedOutScreen: React.FC<SignedOutScreenProps> = ({
  onLoginSuccess,
  notice,
  initialShowForm = false,
  clinicUid = null,
  clinicProfile = null,
}) => {
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('Dr. Aldin L. Inocencio');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!showLoginModal) return;
    let active = true;
    setIsCheckingStatus(true);
    setFormError(null);
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setNeedsSetup(Boolean(data.needsInitialAdminSetup));
      })
      .catch(() => {
        if (!active) return;
        setNeedsSetup(false);
      })
      .finally(() => {
        if (active) setIsCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [showLoginModal]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (needsSetup) {
      if (password.length < 6) {
        setFormError('Admin password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setFormError('Passwords do not match.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const body = needsSetup
        ? { email, displayName, password }
        : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to sign in.');
      }
      setShowLoginModal(false);
      setPassword('');
      setConfirmPassword('');
      onLoginSuccess(data.token, data.user);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col border-t-4 border-[#0B3B8C]">
      <header className="px-4 sm:px-6 pt-3 pb-1">
        <div className="max-w-4xl mx-auto flex items-center justify-end">
          <button
            type="button"
            onClick={() => setShowLoginModal(true)}
            title="Staff & Doctor Clinic Login"
            aria-label="Doctor and Admin Clinic Login"
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-[#0B3B8C] bg-white text-[#0B3B8C] hover:bg-blue-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Doctor / Staff Login</span>
          </button>
        </div>
      </header>

      <main className="flex-1 px-3 sm:px-6 pb-8 pt-2">
        <div className="max-w-4xl mx-auto">
          {notice && (
            <div
              role="alert"
              className="mb-5 border border-red-300 bg-red-50 text-red-800 px-4 py-3 text-sm font-medium"
            >
              {notice}
            </div>
          )}

          <FrontDeskKioskView
            existingPatients={[]}
            initialShowForm={initialShowForm}
            isPublicMode
            clinicUid={clinicUid}
            clinicProfile={clinicProfile}
          />
        </div>
      </main>

      {/* Local Clinic Login / First-Time Admin Setup Modal */}
      {showLoginModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={needsSetup ? 'Create Clinic Admin Account' : 'Clinic Staff Sign In'}
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border-2 border-[#0B3B8C] w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-[#0B3B8C]">
                <ShieldCheck className="w-5 h-5" />
                <h2 className="text-lg font-bold">
                  {needsSetup ? 'First-Time Admin Setup' : `${clinicProfile?.clinicName || 'Doc AL'} Login`}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close login modal"
                onClick={() => setShowLoginModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isCheckingStatus ? (
              <p className="text-sm text-slate-600 py-4 text-center">Checking clinic account status...</p>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {needsSetup && (
                  <div className="bg-blue-50 border border-blue-200 p-3 text-xs text-[#0B3B8C] font-medium">
                    No admin password is set yet. Create the clinic administrator login to manage doctors, clinic settings, and patient records.
                  </div>
                )}

                {formError && (
                  <div role="alert" className="border border-red-300 bg-red-50 text-red-800 px-3 py-2 text-sm font-medium">
                    {formError}
                  </div>
                )}

                <div>
                  <label htmlFor="login-email" className="block text-sm font-semibold text-slate-700 mb-1">
                    Username or Email *
                  </label>
                  <input
                    id="login-email"
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={needsSetup ? 'admin or dr.aldin@docal.ph' : 'Enter username or email'}
                    className="w-full px-3 py-2.5 text-base border border-slate-300 focus:outline-none focus:border-[#0B3B8C]"
                  />
                </div>

                {needsSetup && (
                  <div>
                    <label htmlFor="login-name" className="block text-sm font-semibold text-slate-700 mb-1">
                      Display Name
                    </label>
                    <input
                      id="login-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3 py-2.5 text-base border border-slate-300 focus:outline-none focus:border-[#0B3B8C]"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="login-password" className="block text-sm font-semibold text-slate-700 mb-1">
                    Password *
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={needsSetup ? 'Minimum 6 characters' : 'Enter password'}
                    className="w-full px-3 py-2.5 text-base border border-slate-300 focus:outline-none focus:border-[#0B3B8C]"
                  />
                </div>

                {needsSetup && (
                  <div>
                    <label htmlFor="login-confirm" className="block text-sm font-semibold text-slate-700 mb-1">
                      Confirm Password *
                    </label>
                    <input
                      id="login-confirm"
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3 py-2.5 text-base border border-slate-300 focus:outline-none focus:border-[#0B3B8C]"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowLoginModal(false)}
                    className="min-h-[44px] px-4 py-2 text-sm font-semibold border border-slate-300 bg-white text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[44px] px-6 py-2 text-sm font-bold bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer disabled:opacity-60"
                  >
                    {isSubmitting
                      ? 'Please wait...'
                      : needsSetup
                        ? 'Create Admin & Sign In'
                        : 'Sign In'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
