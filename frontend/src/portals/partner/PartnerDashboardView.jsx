import React, { useState, useEffect, useRef } from 'react';
import {
  Package,
  ShieldCheck,
  ArrowRight,
  BellRing,
  Sparkles,
  AlertTriangle,
  Plus,
  CheckCircle2,
  CalendarClock,
  TrendingUp
} from 'lucide-react';
import { apiFetch } from '../../utils/api';
import ExpiryAlertPopupModal from '../../components/partner/ExpiryAlertPopupModal';

const PRIORITY_STYLES = {
  CRITICAL: 'bg-rose-100 text-rose-800 border-rose-300',
  HIGH: 'bg-amber-100 text-amber-900 border-amber-300',
  MEDIUM: 'bg-teal-50 text-teal-800 border-teal-200'
};

const STATUS_LABELS = {
  OUT_OF_STOCK: 'Out of Stock (0 units)',
  LOW_STOCK: 'Low Stock',
  NOT_IN_STORE: 'Not Stocked Yet'
};

export default function PartnerDashboardView({ shopData, onRefreshShop, onNavigate }) {
  const stats = shopData?.stats || {};
  const logs = shopData?.compliance_logs || [];
  const expiryAlerts = shopData?.expiry_alerts || { total_count: 0, batches: [] };
  const restockRecommendations = shopData?.ai_restock_recommendations || [];
  const restockStats = shopData?.restock_stats || {};
  const aiSummary = shopData?.ai_executive_summary || '';

  // 3-Month Expiry Notification Popup (auto-opens when opening dashboard if expiring stock exists)
  const [isExpiryPopupOpen, setIsExpiryPopupOpen] = useState(false);
  const autoShownShopRef = useRef(null);

  // AI Restock filter & 1-click quick restock modal state
  const [restockFilter, setRestockFilter] = useState('ALL'); // 'ALL' | 'OUT_OF_STOCK' | 'NOT_IN_STORE'
  const [restockingId, setRestockingId] = useState(null);
  const [restockSuccess, setRestockSuccess] = useState('');
  const [restockError, setRestockError] = useState('');

  useEffect(() => {
    const shopId = shopData?.shop?.id;
    if (!shopId) return;
    if (expiryAlerts.total_count > 0 && autoShownShopRef.current !== shopId) {
      autoShownShopRef.current = shopId;
      setIsExpiryPopupOpen(true);
    }
  }, [shopData?.shop?.id, expiryAlerts.total_count]);

  const filteredRecommendations = restockRecommendations.filter(item => {
    if (restockFilter === 'OUT_OF_STOCK') {
      return item.status_tag === 'OUT_OF_STOCK' || item.status_tag === 'LOW_STOCK';
    }
    if (restockFilter === 'NOT_IN_STORE') {
      return item.status_tag === 'NOT_IN_STORE';
    }
    return true;
  });

  const handleQuickRestock = async (item) => {
    setRestockingId(item.medicine_id);
    setRestockSuccess('');
    setRestockError('');
    try {
      const nextYear = new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0];
      const batchCode = `AI-${item.medicine_id.toUpperCase()}-${String(Date.now()).slice(-4)}`;
      await apiFetch('/api/partner/inventory', {
        method: 'POST',
        body: JSON.stringify({
          medicine_id: item.medicine_id,
          batch_no: batchCode,
          expiry_date: nextYear,
          stock_qty: item.recommended_reorder_qty || 40,
          discount_percent: shopData?.shop?.flat_store_discount ?? 15
        })
      });
      setRestockSuccess(
        `Restocked ${item.recommended_reorder_qty || 40} packs of ${item.brand_name} (Batch ${batchCode}).`
      );
      if (onRefreshShop) await onRefreshShop();
    } catch (err) {
      setRestockError(err.message || 'Quick restock failed.');
    } finally {
      setRestockingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Persistent 3-Month Expiry Notification Bar */}
      {expiryAlerts.total_count > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-amber-100 text-amber-800 shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-extrabold text-amber-950 text-sm">
                Expiry Notice: {expiryAlerts.total_count} Medicine Batch(es) Expiring Within Next 3 Months
              </div>
              <p className="text-amber-800">
                Month 1 (&lt;=30d): <strong>{expiryAlerts.month_1_count || 0}</strong> • Month 2 (31–60d):{' '}
                <strong>{expiryAlerts.month_2_count || 0}</strong> • Month 3 (61–90d):{' '}
                <strong>{expiryAlerts.month_3_count || 0}</strong> • Stock at risk:{' '}
                <strong>₹{expiryAlerts.total_at_risk_value}</strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsExpiryPopupOpen(true)}
              className="clinical-btn bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs py-2 px-3.5 font-bold"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>View 3-Month Alert Popup</span>
            </button>
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="clinical-card p-5 bg-white">
          <div className="text-xs font-semibold text-slate-500">Active SKUs &amp; Units</div>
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
            <div className="text-xs font-semibold text-slate-500">Expiring (&lt;=3 Months)</div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
              Store Disc {shopData?.shop?.flat_store_discount ?? 15}%
            </span>
          </div>
          <div className="text-2xl font-bold text-amber-600 mt-1">
            {stats.expiring_3_months_count ?? stats.near_expiry_count ?? 0}
          </div>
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

      {/* AI Out-of-Stock & Restock Recommendations Section */}
      <div className="clinical-card p-5 bg-white space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-teal-600" />
                <span>AI Out-of-Stock &amp; Restock Recommendations</span>
              </h3>
              <span className="clinical-badge bg-teal-50 text-teal-800 border border-teal-200 text-[10px]">
                {restockRecommendations.length} Suggested SKUs
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {aiSummary || 'AI scans depleted store batches, low-stock SKUs, and hyperlocal hold demand to prioritize restocking.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'ALL', label: `All (${restockRecommendations.length})` },
              {
                id: 'OUT_OF_STOCK',
                label: `Out / Low Stock (${(restockStats.out_of_stock_count || 0) + (restockStats.low_stock_count || 0)})`
              },
              {
                id: 'NOT_IN_STORE',
                label: `Not in Store (${restockStats.missing_catalog_count || 0})`
              }
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRestockFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors ${
                  restockFilter === tab.id
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {restockSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{restockSuccess}</span>
          </div>
        )}
        {restockError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{restockError}</span>
          </div>
        )}

        {filteredRecommendations.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
            All matching medicines are well-stocked in your inventory right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 max-h-[430px] overflow-y-auto pr-1">
            {filteredRecommendations.map(item => (
              <div
                key={item.medicine_id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 hover:border-teal-300 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-slate-900">{item.brand_name}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${PRIORITY_STYLES[item.priority] || PRIORITY_STYLES.MEDIUM}`}>
                          {item.priority}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-teal-700 mt-0.5">
                        {item.generic_salt} • {item.category}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 shrink-0">
                      {STATUS_LABELS[item.status_tag] || item.status_tag}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200/80 leading-relaxed">
                    <TrendingUp className="w-3.5 h-3.5 text-teal-600 inline mr-1.5 -mt-0.5" />
                    {item.ai_suggestion}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 text-xs">
                  <div className="text-[11px] text-slate-600">
                    Suggested: <strong className="text-slate-900">{item.recommended_reorder_qty} packs</strong> • MRP ₹{item.mrp}
                  </div>
                  <button
                    type="button"
                    disabled={restockingId === item.medicine_id}
                    onClick={() => handleQuickRestock(item)}
                    className="clinical-btn-primary py-1.5 px-3 text-xs disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{restockingId === item.medicine_id ? 'Adding...' : 'Quick Restock'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Store Compliance Audit Logs */}
      <div className="clinical-card p-5 bg-white space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-600" />
            <span>Shop Regulatory &amp; Schedule H/H1 Audit Logs</span>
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

      <ExpiryAlertPopupModal
        isOpen={isExpiryPopupOpen}
        onClose={() => setIsExpiryPopupOpen(false)}
        expiryAlerts={expiryAlerts}
        onClearanceApplied={onRefreshShop}
        onOpenInventory={() => onNavigate('/partner/inventory')}
      />
    </div>
  );
}
