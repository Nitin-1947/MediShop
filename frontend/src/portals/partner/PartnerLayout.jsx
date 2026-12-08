import React from 'react';
import {
  Store,
  LayoutDashboard,
  Package,
  Clock,
  FileCheck,
  AlertTriangle,
  ShieldCheck,
  Ban
} from 'lucide-react';

export default function PartnerLayout({ currentPath, onNavigate, shop, stats, children }) {
  const tabs = [
    { path: '/partner/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { path: '/partner/inventory', label: `Inventory & OCR (${stats?.total_sku_count ?? 0})`, icon: Package },
    { path: '/partner/holds', label: `Incoming Holds (${stats?.pending_holds_count ?? 0})`, icon: Clock },
    { path: '/partner/kyc', label: 'KYC & Drug License', icon: FileCheck }
  ];

  return (
    <div className="space-y-6">
      {/* Verification Gate Status Banner */}
      {shop?.verification_status === 'pending' && (
        <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-amber-900 text-sm">
                Verification Gate: Pending Drug Inspector Approval
              </div>
              <p className="text-amber-800">
                Your pharmacy ({shop.drug_license_no}) is currently excluded from Customer PostGIS search results until an Admin / Drug Inspector verifies your Form 20/21 license and Pharmacist registration. You can pre-load inventory & review KYC details in the meantime.
              </p>
            </div>
          </div>
          <button onClick={() => onNavigate('/partner/kyc')} className="clinical-btn bg-amber-500 text-slate-900 text-xs py-1.5 px-3 shrink-0">
            Review KYC
          </button>
        </div>
      )}

      {shop?.verification_status === 'suspended' && (
        <div className="p-4 bg-rose-50 border-2 border-rose-300 rounded-xl flex items-start gap-3">
          <Ban className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-rose-900 text-sm">
              Pharmacy License Suspended by State FDA
            </div>
            <p className="text-rose-800">
              Your store is hidden from public search. Inspect compliance flags and coordinate with your Drug Inspector for reinstatement.
            </p>
          </div>
        </div>
      )}

      {/* Partner Header + Sub-Nav */}
      <div className="clinical-card p-4 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-700">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase text-teal-700 tracking-wider">
                Pharmacy Partner Portal
              </span>
              <span className={`clinical-badge text-[10px] uppercase ${
                shop?.verification_status === 'verified'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : shop?.verification_status === 'suspended'
                  ? 'bg-rose-100 text-rose-800 border border-rose-300'
                  : 'bg-amber-100 text-amber-800 border border-amber-300'
              }`}>
                {shop?.verification_status === 'verified' && <ShieldCheck className="w-3 h-3" />}
                {shop?.verification_status || 'pending'}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              {shop?.shop_name || 'Pharmacy Partner'} <span className="text-xs font-mono text-slate-500">({shop?.drug_license_no})</span>
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map(tab => {
            const Icon = tab.icon;
            const active = currentPath === tab.path;
            return (
              <button
                key={tab.path}
                onClick={() => onNavigate(tab.path)}
                className={`clinical-btn text-xs py-2 px-3 ${
                  active
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100'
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
