import React from 'react';
import { Landmark, ShieldAlert, ClipboardCheck, Map, ShieldCheck } from 'lucide-react';

export default function AdminLayout({ currentPath, onNavigate, user, pendingCount = 0, children }) {
  const tabs = [
    { path: '/admin/compliance', label: 'Compliance Monitor', icon: ShieldAlert },
    { path: '/admin/verify-shops', label: `Verify Shops (${pendingCount} pending)`, icon: ClipboardCheck },
    { path: '/admin/analytics', label: 'PostGIS Shortage Heatmap', icon: Map }
  ];

  return (
    <div className="space-y-6">
      <div className="clinical-card p-5 bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-teal-500/20 text-teal-300 rounded-full text-xs font-semibold border border-teal-500/30">
              <Landmark className="w-3.5 h-3.5 text-teal-400" />
              {user?.department || 'State Drugs Control Department (FDA)'}
            </span>
            <span className="text-xs font-mono text-slate-300 bg-slate-800 px-2.5 py-0.5 rounded border border-slate-700">
              {user?.badge_id || 'FDA-INSP'}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
            Gov Regulator & Drug Inspector Portal
          </h2>
          <p className="text-xs text-slate-300">
            Inspector: <strong className="text-white">{user?.full_name}</strong> • Full audit visibility across KYC licenses, expired/prohibited stock, Schedule H1 spikes, and city-zone shortages.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map(tab => {
            const Icon = tab.icon;
            const active = currentPath === tab.path;
            return (
              <button
                key={tab.path}
                onClick={() => onNavigate(tab.path)}
                className={`clinical-btn text-xs py-2 px-3.5 ${
                  active
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {children}
    </div>
  );
}
