import React from 'react';
import {
  ClipboardList,
  FileCheck2,
  LogOut,
  Mail,
  Package,
  Pill,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { ClinicPublicProfile } from '../types/clinic.ts';
import { DOCTOR_PROFILE } from '../constants/clinic.ts';
import { DocAlLogo } from './DocAlLogo.tsx';

export type NavSection =
  | 'worklist'
  | 'kiosk'
  | 'reminders'
  | 'templates'
  | 'inventory'
  | 'dispense'
  | 'clinic';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  userEmail: string;
  userName: string;
  userRole: string;
  onSignOut: () => void;
  queueCount: number;
  lowStockCount: number;
  scheduledRemindersCount: number;
  clinicProfile?: ClinicPublicProfile | null;
}

const BASE_NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: 'worklist', label: 'Patient List', icon: Users },
  { id: 'reminders', label: 'Email Reminders', icon: Mail },
  { id: 'templates', label: 'Prefilled Prescriptions', icon: FileCheck2 },
  { id: 'inventory', label: 'Medicine Stock', icon: Package },
  { id: 'dispense', label: 'Dispense Medicine', icon: Pill },
  { id: 'clinic', label: 'Settings', icon: Settings, adminOnly: true },
];

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  activeSection,
  onSelectSection,
  userEmail,
  userName,
  userRole,
  onSignOut,
  queueCount,
  lowStockCount,
  scheduledRemindersCount,
  clinicProfile,
}) => {
  if (!isOpen) return null;

  const isAdmin = userRole === 'admin';
  const navItems = BASE_NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const doctorName = clinicProfile?.doctorName || DOCTOR_PROFILE.name;
  const doctorSpecialty = clinicProfile?.doctorSpecialty || DOCTOR_PROFILE.specialty;
  const doctorLicense = clinicProfile?.doctorLicenseNumber || '';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Clinic Navigation Menu"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close navigation backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/50 cursor-pointer"
      />

      {/* Slide-over Drawer */}
      <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-[#0B3B8C] text-white flex flex-col justify-between border-r border-[#082d6b] shadow-xl overflow-y-auto">
        <div>
          <div className="bg-white px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <DocAlLogo compact />
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-600 hover:text-[#0B3B8C] hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav aria-label="Main Clinic Navigation" className="p-3 space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSection(item.id);
                    onClose();
                  }}
                  className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 text-left text-sm font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#0B3B8C]'
                      : 'text-blue-50 hover:bg-[#0077C8] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-3 whitespace-nowrap">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'worklist' && queueCount > 0 && (
                    <span
                      className={`font-mono-num text-xs font-bold px-2 py-0.5 ${
                        isActive ? 'bg-[#0B3B8C] text-white' : 'bg-[#0077C8] text-white'
                      }`}
                    >
                      {queueCount}
                    </span>
                  )}
                  {item.id === 'inventory' && lowStockCount > 0 && (
                    <span
                      className={`font-mono-num text-xs font-bold px-2 py-0.5 ${
                        isActive ? 'bg-amber-600 text-white' : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      {lowStockCount}
                    </span>
                  )}
                  {item.id === 'reminders' && scheduledRemindersCount > 0 && (
                    <span
                      className={`font-mono-num text-xs font-bold px-2 py-0.5 ${
                        isActive ? 'bg-[#0B3B8C] text-white' : 'bg-[#0077C8] text-white'
                      }`}
                    >
                      {scheduledRemindersCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="px-3.5 py-3 mx-3 mt-2 border border-blue-700/60 bg-[#082d6b]/60">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span className="truncate">{doctorName}</span>
            </div>
            <p className="text-[11px] text-blue-200 mt-0.5">{doctorSpecialty}</p>
            {doctorLicense && (
              <p className="font-mono-num text-[11px] text-blue-200 mt-0.5">
                Lic. No.: {doctorLicense}
              </p>
            )}
          </div>
        </div>

        <div className="p-3.5 border-t border-blue-800 bg-[#082d6b]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white truncate">{userName || 'Clinic Account'}</p>
            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 bg-blue-800 text-blue-100 border border-blue-500/40 shrink-0">
              {isAdmin ? 'Admin' : 'Doctor'}
            </span>
          </div>
          <p className="text-xs text-blue-200 truncate">{userEmail}</p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="mt-3 w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-blue-400/30 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
