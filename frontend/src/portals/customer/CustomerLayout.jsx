import React from 'react';
import { Search, ShoppingBag, Clock, ShieldCheck, MessageSquareHeart } from 'lucide-react';

export default function CustomerLayout({ currentPath, onNavigate, cartCount, children }) {
  const tabs = [
    { path: '/search', label: 'Search & Rx OCR', icon: Search },
    { path: '/basket', label: `Cost Optimizer (${cartCount})`, icon: ShoppingBag },
    { path: '/holds', label: '1-Hr Pickup Holds', icon: Clock },
    { path: '/assistant', label: 'Health Assistant', icon: MessageSquareHeart }
  ];

  return (
    <div className="space-y-6">
      {/* Customer Portal Sub-Navigation */}
      <div className="clinical-card p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-700">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-teal-700 tracking-wider">
              Patient & Buyer Portal • PostGIS Verified Shops Only
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Hyperlocal Medicine Discovery & Pre-Visit Hold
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
                className={`clinical-btn text-xs py-2 px-3.5 ${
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
