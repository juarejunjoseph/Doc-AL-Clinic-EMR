import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  authFetch,
  clearClinicSession,
  getClinicSessionToken,
  setClinicSession,
} from './lib/authClient.ts';
import type {
  ClinicAccountUser,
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

export default function App() {
  const [user, setUser] = useState<ClinicAccountUser | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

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

  const [worklist, setWorklist] = useState<WorklistPayload>({
    patients: [],
    visits: [],
    prescriptions: [],
    certificates: [],
    documents: [],
    rxTemplates: [],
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

  const loadAllClinicData = useCallback(async () => {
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
  }, []);

  useEffect(() => {
    if (user && !needsAuth) {
      void loadAllClinicData();
    }
  }, [user, needsAuth, loadAllClinicData]);

  // Prevent non-admin users from accessing the admin-only Clinic & Docker view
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

  if (needsAuth || !user) {
    return (
      <SignedOutScreen
        onLoginSuccess={handleLoginSuccess}
        notice={authNotice}
        initialShowForm={initialKioskState.openRegistrationForm}
        clinicUid={initialKioskState.clinicUid}
      />
    );
  }

  if (isStandaloneKiosk && activeSection === 'kiosk') {
    return (
      <div className="min-h-screen bg-slate-50 p-4 md:p-8">
        <div className="max-w-6xl mx-auto">
          <FrontDeskKioskView
            existingPatients={worklist.patients}
            initialShowForm={kioskInitialForm}
            isStandaloneKiosk
            clinicUid={user.uid}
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

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          if (sec === 'clinic' && !isAdmin) return;
          setSelectedVisitId(null);
          setKioskInitialForm(false);
          setActiveSection(sec);
        }}
        userEmail={user.email}
        userName={user.displayName ?? 'Dr. Aldin L. Inocencio'}
        userRole={user.role}
        onSignOut={handleSignOut}
        queueCount={queueWaitingCount}
        lowStockCount={lowStockCount}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Workspace Top Utility Strip */}
        <header className="no-print bg-white border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-semibold text-slate-600">
            <span>Doc AL Clinics</span>
            <span className="mx-2">/</span>
            <span className="text-[#0B3B8C] font-bold">
              {selectedVisit && selectedPatient
                ? `${selectedPatient.lastName.toUpperCase()}, ${selectedPatient.firstName}`
                : activeSection === 'worklist'
                  ? 'Patient List'
                  : activeSection === 'kiosk'
                    ? 'Front Desk iPad Kiosk'
                    : activeSection === 'templates'
                      ? 'Prefilled Reseta Templates'
                      : activeSection === 'inventory'
                        ? 'Medicine Stock Control'
                        : activeSection === 'dispense'
                          ? 'Dispense Records'
                          : 'Clinic & Docker Setup'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void loadAllClinicData()}
              disabled={isLoadingData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-5 max-w-7xl w-full mx-auto">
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
              medicines={inventory.medicines}
              batches={inventory.batches}
              onSelectVisit={(visitId) => setSelectedVisitId(visitId)}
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
              onExitKiosk={() => {
                setKioskInitialForm(false);
                setActiveSection('worklist');
              }}
              onRegistrationComplete={loadAllClinicData}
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
              onRefresh={loadAllClinicData}
            />
          ) : activeSection === 'clinic' && isAdmin ? (
            <ClinicDockerView currentUserUid={user.uid} />
          ) : null}
        </main>
      </div>
    </div>
  );
}
