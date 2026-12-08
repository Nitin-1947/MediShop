import React, { useState, useEffect } from 'react';
import { Map, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function AnalyticsView() {
  const [zones, setZones] = useState([]);

  useEffect(() => {
    apiFetch('/api/admin/analytics/heatmap')
      .then(data => setZones(data.zones || []))
      .catch(err => console.error(err));
  }, []);

  const heatCellClass = (status) => {
    switch (status) {
      case 'CRITICAL_SHORTAGE':
        return 'bg-rose-100 text-rose-900 border-rose-300';
      case 'LOW_STOCK':
        return 'bg-amber-100 text-amber-900 border-amber-300';
      default:
        return 'bg-emerald-50 text-emerald-900 border-emerald-200';
    }
  };

  return (
    <div className="space-y-6">
      <div className="clinical-card p-6 bg-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Map className="w-5 h-5 text-teal-600" />
              <span>PostGIS Geospatial Medicine Shortage Heatmap</span>
            </h3>
            <p className="text-xs text-slate-500">
              Aggregated sellable inventory across verified pharmacies by city zone and therapeutic category. Excludes pending, suspended, expired, and prohibited batches.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Optimal</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-400 inline-block" /> Low Stock</span>
            <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-rose-500 inline-block" /> Critical Shortage</span>
          </div>
        </div>

        <div className="space-y-4">
          {zones.map(z => (
            <div key={z.city_zone} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{z.city_zone}</h4>
                  <div className="text-xs text-slate-500">
                    {z.verified_shops_count} Verified Shop(s) • {z.pending_or_suspended_count} Unverified/Pending • {z.total_sellable_units} Verified Sellable Units
                  </div>
                </div>
                {z.shortage_alerts_count > 0 ? (
                  <span className="clinical-badge bg-rose-600 text-white">
                    <AlertTriangle className="w-3.5 h-3.5" /> {z.shortage_alerts_count} Category Shortage(s)
                  </span>
                ) : (
                  <span className="clinical-badge bg-emerald-100 text-emerald-800 border border-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Zone Stock Healthy
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {z.categories.map(cat => (
                  <div key={cat.category} className={`p-3 rounded-xl border text-xs ${heatCellClass(cat.status)}`}>
                    <div className="font-bold truncate">{cat.category}</div>
                    <div className="text-lg font-extrabold font-mono mt-0.5">{cat.units_available}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide mt-0.5">
                      {cat.status.replace('_', ' ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
