import React, { useState, useEffect } from 'react';
import { Clock, CheckCircle2, XCircle, FileText, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function PartnerHoldsView({ onRefreshShop }) {
  const [holds, setHolds] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);

  const loadHolds = async () => {
    setIsLoading(true);
    try {
      const data = await apiFetch('/api/partner/holds');
      setHolds(data.holds || []);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadHolds();
  }, []);

  const handleTransition = async (holdId, newStatus) => {
    setStatusMsg(null);
    try {
      const data = await apiFetch(`/api/partner/holds/${holdId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus })
      });
      setStatusMsg(data.message);
      await loadHolds();
      onRefreshShop();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Incoming 1-Hour Customer Pickup Holds</h3>
          <p className="text-xs text-slate-500">Review uploaded Schedule H/H1 prescriptions and accept, reject, or dispense customer counter reservations.</p>
        </div>
        <button onClick={loadHolds} className="clinical-btn-secondary py-1.5 px-3 text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800">
          {statusMsg}
        </div>
      )}

      {holds.length === 0 ? (
        <div className="clinical-card p-10 bg-white text-center text-xs text-slate-400">
          No customer pickup holds queued for your shop right now.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {holds.map(hold => (
            <div key={hold.id} className="clinical-card p-5 bg-white space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs bg-slate-100 px-2 py-0.5 rounded">{hold.hold_code}</span>
                    <span className={`clinical-badge text-[10px] uppercase ${
                      hold.status === 'pending'
                        ? 'bg-amber-100 text-amber-800'
                        : hold.status === 'accepted'
                        ? 'bg-teal-100 text-teal-800'
                        : hold.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}>
                      {hold.status}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 text-sm mt-1">
                    Patient: {hold.customer_name} ({hold.customer_phone})
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-base font-bold text-teal-800">₹{hold.total_net_price}</div>
                  <div className="text-[10px] text-slate-400">MRP ₹{hold.total_mrp}</div>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1 text-xs">
                {hold.items.map((it, i) => (
                  <div key={i} className="flex justify-between">
                    <span>{it.brand_name} (x{it.qty})</span>
                    <span className="font-mono text-slate-600">Sched {it.schedule_type}</span>
                  </div>
                ))}
              </div>

              {hold.prescription_url && (
                <div className="p-2.5 bg-teal-50 border border-teal-200 rounded-lg text-xs flex items-center justify-between text-teal-900">
                  <span className="flex items-center gap-1.5 font-semibold truncate">
                    <FileText className="w-4 h-4 text-teal-600 shrink-0" />
                    Rx Preview: <span className="font-mono">{hold.prescription_url}</span>
                  </span>
                  <span className="text-[10px] font-bold bg-white px-2 py-0.5 rounded border border-teal-200 shrink-0">
                    Attached
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                {hold.status === 'pending' && (
                  <>
                    <button onClick={() => handleTransition(hold.id, 'accepted')} className="clinical-btn-primary py-1.5 px-3 text-xs">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Accept Hold</span>
                    </button>
                    <button onClick={() => handleTransition(hold.id, 'rejected')} className="clinical-btn-danger py-1.5 px-3 text-xs">
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </>
                )}
                {hold.status === 'accepted' && (
                  <button onClick={() => handleTransition(hold.id, 'completed')} className="clinical-btn bg-emerald-600 hover:bg-emerald-700 text-white py-1.5 px-4 text-xs">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verify Rx & Complete Dispense</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
