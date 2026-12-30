import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, RefreshCw } from 'lucide-react';
import { DOCTOR_PROFILE } from './constants/clinic.ts';
import {
  authFetch,
  clearClinicSession,
  getClinicSessionToken,
  setClinicSession,
} from './lib/authClient.ts';
import type {
  ActiveDispenseTarget,
  ClinicAccountUser,
  ClinicPublicProfile,
  InventoryPayload,
  PatientRecord,
  VisitRecord,
  WorklistPayload,
} from './types/clinic.ts';
import {
  getExpiryStatus,
  getKioskModeFromSearch,
  getStockStatus,
  groupPatientsWithLatestVisit,
} from './utils/clinicLogic.ts';
import { SignedOutScreen } from './components/SignedOutScreen.tsx';
import { Sidebar, type NavSection } from './components/Sidebar.tsx';
import { PatientWorklistView } from './components/PatientWorklistView.tsx';
import { FrontDeskKioskView } from './components/FrontDeskKioskView.tsx';
import { PatientEmrView } from './components/PatientEmrView.tsx';
import { RxTemplatesView } from './components/RxTemplatesView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { DispenseRecordsView } from './components/DispenseRecordsView.tsx';
import { ClinicDockerView } from './components/ClinicDockerView.tsx';
import { EmailRemindersView } from './components/EmailRemindersView.tsx';

export default function App() {
  const [user, setUser] = useState<ClinicAccountUser | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const initialKioskState = useMemo(() => {
    if (typeof window !== 'undefined') {
      return getKioskModeFromSearch(window.location.search);
    }
    return { isKioskUrl: false, openRegistrationForm: false, clinicUid: null };
  }, []);

  const [activeSection, setActiveSection] = useState<NavSection>(
    initialKioskState.isKioskUrl ? 'kiosk' : 'worklist',
  );
  const [isStandaloneKiosk, setIsStandaloneKiosk] = useState(initialKioskState.isKioskUrl);
  const [kioskInitialForm, setKioskInitialForm] = useState(initialKioskState.openRegistrationForm);
  const [selectedVisitId, setSelectedVisitId] = useState<number | null>(null);
  const [activeDispenseTarget, setActiveDispenseTarget] = useState<ActiveDispenseTarget | null>(null);

  const [clinicProfile, setClinicProfile] = useState<ClinicPublicProfile>({
    clinicName: DOCTOR_PROFILE.clinicName,
    doctorName: DOCTOR_PROFILE.name,
    doctorCredentials: DOCTOR_PROFILE.credentials,
    doctorSpecialty: DOCTOR_PROFILE.specialty,
    doctorLicenseNumber: DOCTOR_PROFILE.licenseNumber,
    clinicCity: DOCTOR_PROFILE.city,
    clinics: DOCTOR_PROFILE.clinics.map((c) => ({ ...c })),
  });

  const [worklist, setWorklist] = useState<WorklistPayload>({
    patients: [],
    visits: [],
    prescriptions: [],
    certificates: [],
    documents: [],
    rxTemplates: [],
    emailReminders: [],
  });
  const [inventory, setInventory] = useState<InventoryPayload>({
    medicines: [],
    batches: [],
    audits: [],
    dispenseRecords: [],
    stockReceipts: [],
  });
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const loadClinicProfile = useCallback(async () => {
    try {
      const res = await fetch('/api/clinic/profile');
      if (res.ok) {
        const data = await res.json();
        if (data.profile) {
          setClinicProfile(data.profile);
        }
      }
    } catch {
      // Fallback safely to defaults
    }
  }, []);

  const loadAllClinicData = useCallback(async () => {
    void loadClinicProfile();
    if (!getClinicSessionToken()) {
      setNeedsAuth(true);
      return;
    }

    setIsLoadingData(true);
    setDataError(null);
    try {
      const [wlRes, invRes] = await Promise.all([
        authFetch('/api/worklist'),
        authFetch('/api/inventory'),
      ]);

      if (wlRes.status === 401 || invRes.status === 401) {
        clearClinicSession();
        setUser(null);
        setNeedsAuth(true);
        return;
      }

      const wlData = await wlRes.json();
      const invData = await invRes.json();
      if (!wlRes.ok) throw new Error(wlData.error || 'Failed to load clinic worklist.');
      if (!invRes.ok) throw new Error(invData.error || 'Failed to load inventory.');

      setWorklist(wlData);
      setInventory(invData);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load clinic records.');
    } finally {
      setIsLoadingData(false);
    }
  }, [loadClinicProfile]);

  useEffect(() => {
    void loadClinicProfile();
  }, [loadClinicProfile]);

  useEffect(() => {
    if (user && !needsAuth) {
      void loadAllClinicData();
    }
  }, [user, needsAuth, loadAllClinicData]);

  useEffect(() => {
    if (user && user.role !== 'admin' && activeSection === 'clinic') {
      setActiveSection('worklist');
    }
  }, [user, activeSection]);

  const handleLoginSuccess = (token: string, loggedInUser: ClinicAccountUser) => {
    setClinicSession(token, loggedInUser);
    setUser(loggedInUser);
    setAuthNotice(null);
    setNeedsAuth(false);
  };

  const handleSignOut = () => {
    clearClinicSession();
    setUser(null);
    setSelectedVisitId(null);
    setActiveDispenseTarget(null);
    setIsMenuOpen(false);
    setActiveSection('worklist');
    setNeedsAuth(true);
  };

  const selectedVisit = useMemo(
    () => worklist.visits.find((v) => v.id === selectedVisitId) ?? null,
    [worklist.visits, selectedVisitId],
  );

  const selectedPatient = useMemo(
    () =>
      selectedVisit
        ? worklist.patients.find((p) => p.id === selectedVisit.patientId) ?? null
        : null,
    [worklist.patients, selectedVisit],
  );

  const queueWaitingCount = useMemo(
    () =>
      groupPatientsWithLatestVisit(worklist.patients, worklist.visits).filter(
        ({ latestVisit }) => latestVisit.status !== 'Consultation Completed',
      ).length,
    [worklist.patients, worklist.visits],
  );

  const lowStockCount = useMemo(() => {
    let alerts = 0;
    for (const m of inventory.medicines) {
      const qty = inventory.batches
        .filter((b) => b.medicineId === m.id && getExpiryStatus(b.expiryDate) !== 'EXPIRED')
        .reduce((acc, b) => acc + b.quantityRemaining, 0);
      if (getStockStatus(qty, m.reorderLevel) !== 'IN_STOCK') {
        alerts += 1;
      }
    }
    return alerts;
  }, [inventory.medicines, inventory.batches]);

  const scheduledRemindersCount = useMemo(
    () => worklist.emailReminders.filter((r) => r.status === 'Scheduled').length,
    [worklist.emailReminders],
  );

  if (needsAuth || !user) {
    return (
      <SignedOutScreen
        onLoginSuccess={handleLoginSuccess}
        notice={authNotice}
        initialShowForm={initialKioskState.openRegistrationForm}
        clinicUid={initialKioskState.clinicUid}
        clinicProfile={clinicProfile}
      />
    );
  }

  if (isStandaloneKiosk && activeSection === 'kiosk') {
    return (
      <div className="min-h-screen bg-slate-50 p-3 md:p-6">
        <div className="max-w-4xl mx-auto">
          <FrontDeskKioskView
            existingPatients={worklist.patients}
            initialShowForm={kioskInitialForm}
            isStandaloneKiosk
            clinicUid={user.uid}
            clinicProfile={clinicProfile}
            onExitKiosk={() => {
              setIsStandaloneKiosk(false);
              setKioskInitialForm(false);
              setActiveSection('worklist');
            }}
            onRegistrationComplete={loadAllClinicData}
          />
        </div>
      </div>
    );
  }

  const isAdmin = user.role === 'admin';
  const currentSectionTitle =
    selectedVisit && selectedPatient
      ? `${selectedPatient.lastName.toUpperCase()}, ${selectedPatient.firstName}`
      : activeSection === 'worklist'
        ? 'Patient List'
        : activeSection === 'reminders'
          ? 'Email Reminders'
          : activeSection === 'kiosk'
            ? 'Patient Registration'
            : activeSection === 'templates'
              ? 'Prefilled Prescriptions'
              : activeSection === 'inventory'
                ? 'Medicine Stock Control'
                : activeSection === 'dispense'
                  ? 'Dispense Medicine'
                  : 'Settings';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Sidebar
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        activeSection={activeSection}
        onSelectSection={(sec) => {
          if (sec === 'clinic' && !isAdmin) return;
          setSelectedVisitId(null);
          setActiveDispenseTarget(null);
          setKioskInitialForm(false);
          setActiveSection(sec);
        }}
        userEmail={user.email}
        userName={user.displayName ?? clinicProfile.doctorName}
        userRole={user.role}
        onSignOut={handleSignOut}
        queueCount={queueWaitingCount}
        lowStockCount={lowStockCount}
        scheduledRemindersCount={scheduledRemindersCount}
        clinicProfile={clinicProfile}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Portrait-Ready Top Header with Burger Icon */}
        <header className="no-print bg-white border-b border-slate-200 px-4 md:px-6 py-2.5 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setIsMenuOpen(true)}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center bg-[#0B3B8C] hover:bg-[#082d6b] text-white cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-500 truncate">
                {clinicProfile.clinicName || 'Doc AL Clinics'}
              </div>
              <div className="text-sm sm:text-base text-[#0B3B8C] font-bold truncate">
                {currentSectionTitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAllClinicData()}
              disabled={isLoadingData}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingData ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-4 md:p-6 max-w-6xl w-full mx-auto">
          {dataError && (
            <div role="alert" className="mb-4 border border-red-300 bg-red-50 text-red-800 px-4 py-2.5 text-sm font-medium">
              {dataError}
            </div>
          )}

          {selectedVisit && selectedPatient ? (
            <PatientEmrView
              patient={selectedPatient}
              visit={selectedVisit}
              allPatientVisits={worklist.visits.filter((v) => v.patientId === selectedPatient.id)}
              prescriptions={worklist.prescriptions.filter(
                (p) => p.patientId === selectedPatient.id,
              )}
              certificates={worklist.certificates.filter(
                (c) => c.patientId === selectedPatient.id,
              )}
              documents={worklist.documents.filter(
                (d) => d.patientId === selectedPatient.id,
              )}
              rxTemplates={worklist.rxTemplates}
              clinicProfile={clinicProfile}
              onSelectVisit={(visitId) => setSelectedVisitId(visitId)}
              onOpenDispense={(target) => {
                setActiveDispenseTarget(target);
                setSelectedVisitId(null);
                setActiveSection('dispense');
              }}
              onBack={() => setSelectedVisitId(null)}
              onRefresh={loadAllClinicData}
            />
          ) : activeSection === 'worklist' ? (
            <PatientWorklistView
              patients={worklist.patients}
              visits={worklist.visits}
              isLoading={isLoadingData}
              onOpenVisit={(visit: VisitRecord, _patient: PatientRecord) => {
                setSelectedVisitId(visit.id);
              }}
              onOpenNewRegistration={() => {
                setKioskInitialForm(true);
                setActiveSection('kiosk');
              }}
              onOpenKiosk={() => {
                setKioskInitialForm(false);
                setIsStandaloneKiosk(true);
                setActiveSection('kiosk');
              }}
            />
          ) : activeSection === 'kiosk' ? (
            <FrontDeskKioskView
              existingPatients={worklist.patients}
              initialShowForm={kioskInitialForm}
              clinicUid={user.uid}
              clinicProfile={clinicProfile}
              onExitKiosk={() => {
                setKioskInitialForm(false);
                setActiveSection('worklist');
              }}
              onRegistrationComplete={loadAllClinicData}
            />
          ) : activeSection === 'reminders' ? (
            <EmailRemindersView
              reminders={worklist.emailReminders}
              patients={worklist.patients}
              onRefresh={loadAllClinicData}
            />
          ) : activeSection === 'templates' ? (
            <RxTemplatesView
              templates={worklist.rxTemplates}
              onRefresh={loadAllClinicData}
            />
          ) : activeSection === 'inventory' ? (
            <InventoryView
              medicines={inventory.medicines}
              batches={inventory.batches}
              audits={inventory.audits}
              stockReceipts={inventory.stockReceipts}
              onRefresh={loadAllClinicData}
            />
          ) : activeSection === 'dispense' ? (
            <DispenseRecordsView
              dispenseRecords={inventory.dispenseRecords}
              medicines={inventory.medicines}
              batches={inventory.batches}
              patients={worklist.patients}
              prescriptions={worklist.prescriptions}
              clinicProfile={clinicProfile}
              activeTarget={activeDispenseTarget}
              onBackToPatient={() => {
                if (activeDispenseTarget) {
                  setSelectedVisitId(activeDispenseTarget.visitId);
                  setActiveDispenseTarget(null);
                  setActiveSection('worklist');
                }
              }}
              onClearTarget={() => setActiveDispenseTarget(null)}
              onRefresh={loadAllClinicData}
            />
          ) : activeSection === 'clinic' && isAdmin ? (
            <ClinicDockerView
              currentUserUid={user.uid}
              onProfileUpdated={loadClinicProfile}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}
