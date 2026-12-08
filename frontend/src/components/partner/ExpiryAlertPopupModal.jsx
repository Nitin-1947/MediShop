import React, { useState } from 'react';
import {
  X,
  AlertTriangle,
  CalendarClock,
  Percent,
  ArrowRight,
  CheckCircle2,
  Package
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

const MONTH_SECTIONS = [
  {
    bucket: 'month_1',
    title: 'Month 1 — Expiring Within 30 Days',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    cardClass: 'bg-rose-50/70 border-rose-200'
  },
  {
    bucket: 'month_2',
    title: 'Month 2 — Expiring in 31–60 Days',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    cardClass: 'bg-amber-50/70 border-amber-200'
  },
  {
    bucket: 'month_3',
    title: 'Month 3 — Expiring in 61–90 Days',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    cardClass: 'bg-slate-50 border-slate-200'
  }
];

export default function ExpiryAlertPopupModal({
  isOpen,
  onClose,
  expiryAlerts,
  onClearanceApplied,
  onOpenInventory
}) {
  const [isApplying, setIsApplying] = useState(false);
  const [applyFeedback, setApplyFeedback] = useState('');

  if (!isOpen || !expiryAlerts || expiryAlerts.total_count === 0) return null;

  const batches = expiryAlerts.batches || [];

  const handleBulkClearance = async () => {
    setIsApplying(true);
    setApplyFeedback('');
    try {
      const data = await apiFetch('/api/partner/inventory/near-expiry-discount', {
        method: 'POST',
        body: JSON.stringify({
          discount_percent: 30,
          days_threshold: 90
        })
      });
      setApplyFeedback(data.message || 'Clearance discount applied to 3-month expiring stock.');
      if (onClearanceApplied) await onClearanceApplied();
    } catch (err) {
      setApplyFeedback(err.message || 'Failed to apply clearance discount.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-3xl max-h-[90vh] rounded-2xl shadow-2xl border-2 border-amber-300 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-50 via-rose-50/40 to-white border-b border-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  3-Month Medicine Expiry Alert
                </h2>
                <span className="clinical-badge bg-rose-100 text-rose-800 border border-rose-200 text-[10px]">
                  {expiryAlerts.total_count} Batch(es) • ₹{expiryAlerts.total_at_risk_value} Stock Value
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                These medicines in your pharmacy inventory are scheduled to expire across the next 3 months. Review month-by-month below or apply a clearance discount.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
            aria-label="Close expiry alert popup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body — Month-by-Month Breakdown */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {applyFeedback && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{applyFeedback}</span>
            </div>
          )}

          {/* Month summary pills */}
          <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
              <div className="font-bold text-rose-900 text-base">{expiryAlerts.month_1_count || 0}</div>
              <div className="text-[11px] font-semibold text-rose-700">Month 1 (&lt;=30d)</div>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <div className="font-bold text-amber-900 text-base">{expiryAlerts.month_2_count || 0}</div>
              <div className="text-[11px] font-semibold text-amber-800">Month 2 (31–60d)</div>
            </div>
            <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200">
              <div className="font-bold text-teal-900 text-base">{expiryAlerts.month_3_count || 0}</div>
              <div className="text-[11px] font-semibold text-teal-700">Month 3 (61–90d)</div>
            </div>
          </div>

          {MONTH_SECTIONS.map(sec => {
            const items = batches.filter(b => b.expiry_bucket === sec.bucket);
            if (items.length === 0) return null;

            return (
              <div key={sec.bucket} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                    <span>{sec.title}</span>
                  </h3>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sec.badgeClass}`}>
                    {items.length} batch{items.length > 1 ? 'es' : ''}
                  </span>
                </div>

                <div className="space-y-2">
                  {items.map(batch => (
                    <div
                      key={batch.id}
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${sec.cardClass}`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">{batch.medicine_name}</span>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                            Batch: {batch.batch_no}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sec.badgeClass}`}>
                            {batch.days_until_expiry}d left • {batch.expiry_month_year} ({batch.expiry_date})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Stock: <strong>{batch.stock_qty} units</strong> • MRP ₹{batch.mrp} → Net ₹{batch.selling_price} ({batch.discount_percent}% OFF)
                        </div>
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <div className="text-[10px] text-slate-500 font-semibold">At-Risk Value</div>
                        <div className="font-mono font-bold text-slate-900">₹{batch.at_risk_value}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={handleBulkClearance}
            disabled={isApplying}
            className="clinical-btn-primary py-2 px-3.5 text-xs disabled:opacity-50"
          >
            <Percent className="w-3.5 h-3.5" />
            <span>{isApplying ? 'Applying...' : 'Apply 30% Clearance Discount (Next 3 Months)'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onOpenInventory) onOpenInventory();
              }}
              className="clinical-btn-secondary py-2 px-3.5 text-xs"
            >
              <Package className="w-3.5 h-3.5 text-teal-600" />
              <span>Open Inventory Discounts</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={onClose} className="clinical-btn-secondary py-2 px-3.5 text-xs">
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
