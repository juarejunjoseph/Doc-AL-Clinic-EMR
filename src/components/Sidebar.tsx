import React from 'react';
import {
  Building2,
  ClipboardList,
  FileCheck2,
  LogOut,
  Package,
  Pill,
  Users,
} from 'lucide-react';
import { DocAlLogo } from './DocAlLogo.tsx';

export type NavSection =
  | 'worklist'
  | 'kiosk'
  | 'templates'
  | 'inventory'
  | 'dispense'
  | 'clinic';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  userEmail: string;
  userName: string;
  userRole: string;
  onSignOut: () => void;
  queueCount: number;
  lowStockCount: number;
}

const BASE_NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { id: 'worklist', label: 'Patient List', icon: Users },
  { id: 'templates', label: 'Prefilled Reseta', icon: FileCheck2 },
  { id: 'inventory', label: 'Medicine Stock', icon: Package },
  { id: 'dispense', label: 'Dispense Log', icon: Pill },
  { id: 'clinic', label: 'Clinic & Docker', icon: Building2, adminOnly: true },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  userEmail,
  userName,
  userRole,
  onSignOut,
  queueCount,
  lowStockCount,
}) => {
  const isAdmin = userRole === 'admin';
  const navItems = BASE_NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  return (
    <aside className="no-print w-full lg:w-60 shrink-0 bg-[#0B3B8C] text-white flex flex-col justify-between border-r border-[#082d6b]">
      <div>
        <div className="bg-white px-4 py-2 border-b border-slate-200 flex justify-center">
          <DocAlLogo compact />
        </div>

        <nav aria-label="Main Clinic Navigation" className="p-2.5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-left text-sm font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#0B3B8C]'
                    : 'text-blue-50 hover:bg-[#0077C8] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'worklist' && queueCount > 0 && (
                  <span
                    className={`font-mono-num text-xs font-bold px-1.5 py-0.5 ${
                      isActive ? 'bg-[#0B3B8C] text-white' : 'bg-[#0077C8] text-white'
                    }`}
                  >
                    {queueCount}
                  </span>
                )}
                {item.id === 'inventory' && lowStockCount > 0 && (
                  <span
                    className={`font-mono-num text-xs font-bold px-1.5 py-0.5 ${
                      isActive ? 'bg-amber-600 text-white' : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-3.5 py-2.5 mx-2.5 mt-2 border border-blue-700/60 bg-[#082d6b]/60">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-100">
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span>Dr. Aldin L. Inocencio</span>
          </div>
          <p className="text-[11px] text-blue-200 mt-0.5">Internal Medicine</p>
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
          onClick={onSignOut}
          className="mt-2.5 w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-blue-400/30 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
};
