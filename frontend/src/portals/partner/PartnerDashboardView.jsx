import React from 'react';
import { Package, Clock, AlertTriangle, ShieldCheck, ArrowRight } from 'lucide-react';

export default function PartnerDashboardView({ shopData, onNavigate }) {
  const stats = shopData?.stats || {};
  const logs = shopData?.compliance_logs || [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="clinical-card p-5 bg-white">
          <div className="text-xs font-semibold text-slate-500">Active SKUs & Units</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{stats.total_sku_count || 0} SKUs</div>
          <div className="text-xs text-teal-700 font-semibold mt-1">{stats.total_stock_units || 0} total units</div>
        </div>

        <div className="clinical-card p-5 bg-white">
          <div className="text-xs font-semibold text-slate-500">Pending 1-Hr Holds</div>
          <div className="text-2xl font-bold text-teal-700 mt-1">{stats.pending_holds_count || 0}</div>
          <button onClick={() => onNavigate('/partner/holds')} className="text-xs font-bold text-teal-600 hover:underline mt-1 flex items-center gap-1">
            Open Hold Queue <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="clinical-card p-5 bg-white">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-500">Near-Expiry (&lt;60d)</div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
              Store Disc {shopData?.shop?.flat_store_discount ?? 15}%
            </span>
          </div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{stats.near_expiry_count || 0}</div>
          <div className="flex items-center justify-between gap-2 mt-1">
            <span className="text-xs text-slate-500">Expired: {stats.expired_count || 0}</span>
            <button onClick={() => onNavigate('/partner/inventory')} className="text-xs font-bold text-teal-600 hover:underline flex items-center gap-1">
              Discounts <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="clinical-card p-5 bg-white">
          <div className="text-xs font-semibold text-slate-500">FDA Audit Flags</div>
          <div className={`text-2xl font-bold mt-1 ${(stats.flagged_count || 0) > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {stats.flagged_count || 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Prohibited / NSQ checks</div>
        </div>
      </div>

      {/* Store Compliance Audit Logs */}
      <div className="clinical-card p-5 bg-white space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-600" />
            <span>Shop Regulatory & Schedule H/H1 Audit Logs</span>
          </h3>
          <button onClick={() => onNavigate('/partner/inventory')} className="clinical-btn-primary py-1.5 px-3 text-xs">
            <Package className="w-3.5 h-3.5" />
            <span>Manage Inventory</span>
          </button>
        </div>

        {logs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
            No compliance events recorded for this pharmacy yet.
          </div>
        ) : (
          <div className="space-y-2">
            {logs.map(log => (
              <div key={log.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-900">{log.event_type}</span>
                  <p className="text-slate-600 mt-0.5">{log.notes}</p>
                </div>
                <span className="font-mono text-[11px] text-slate-400 shrink-0">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
