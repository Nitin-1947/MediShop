import React, { useState, useEffect } from 'react';
import {
  Package,
  Plus,
  Trash2,
  Upload,
  Scan,
  Save,
  AlertTriangle,
  CheckCircle2,
  Percent,
  Clock,
  Tag
} from 'lucide-react';
import { apiFetch } from '../../utils/api';
import BillOcrReviewModal from '../../components/ocr/BillOcrReviewModal';

export default function PartnerInventoryView({ shop, onRefreshShop }) {
  const [inventory, setInventory] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [statusMsg, setStatusMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Add batch form
  const [selectedMedId, setSelectedMedId] = useState('med-1');
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('2027-06-30');
  const [stockQty, setStockQty] = useState('40');
  const [discountPct, setDiscountPct] = useState('15');

  // Inline edits
  const [edits, setEdits] = useState({});

  // Nearest Expiry & Store Discount Section state
  const [storeFlatDiscount, setStoreFlatDiscount] = useState(String(shop?.flat_store_discount ?? 15));
  const [clearanceDiscount, setClearanceDiscount] = useState('30');
  const [clearanceDays, setClearanceDays] = useState('60');
  const [isApplyingDiscount, setIsApplyingDiscount] = useState(false);

  // Vision AI Bill OCR Modal
  const [isBillOcrOpen, setIsBillOcrOpen] = useState(false);

  useEffect(() => {
    if (shop?.flat_store_discount !== undefined) {
      setStoreFlatDiscount(String(shop.flat_store_discount));
    }
  }, [shop?.flat_store_discount]);

  const loadData = async () => {
    try {
      const [invData, catData] = await Promise.all([
        apiFetch('/api/partner/inventory'),
        apiFetch('/api/partner/medicines-catalog')
      ]);
      setInventory(invData.inventory || []);
      setCatalog(catData.medicines || []);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddBatch = async (e) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const data = await apiFetch('/api/partner/inventory', {
        method: 'POST',
        body: JSON.stringify({
          medicine_id: selectedMedId,
          batch_no: batchNo,
          expiry_date: expiryDate,
          stock_qty: parseInt(stockQty, 10) || 0,
          discount_percent: parseFloat(discountPct) || 0
        })
      });
      setStatusMsg(data.warning ? `Batch added with warning: ${data.warning}` : 'New batch added to your isolated shop inventory.');
      setBatchNo('');
      await loadData();
      onRefreshShop();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleSaveRow = async (itemId) => {
    const rowEdit = edits[itemId];
    if (!rowEdit) return;
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/partner/inventory/${itemId}`, {
        method: 'PUT',
        body: JSON.stringify(rowEdit)
      });
      setStatusMsg('Inventory batch updated.');
      setEdits(prev => {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      });
      await loadData();
      onRefreshShop();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteRow = async (itemId) => {
    try {
      await apiFetch(`/api/partner/inventory/${itemId}`, { method: 'DELETE' });
      setStatusMsg('Batch deleted from shop inventory.');
      await loadData();
      onRefreshShop();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleCsvSync = async () => {
    try {
      const data = await apiFetch('/api/partner/inventory/upload-csv', {
        method: 'POST',
        body: JSON.stringify({ sample_format: 'marg_erp' })
      });
      setStatusMsg(data.message);
      await loadData();
      onRefreshShop();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleBillOcrCommitted = async (result) => {
    setIsBillOcrOpen(false);
    setErrorMsg(null);
    const warningsText = result?.fda_warnings?.length
      ? ` (${result.fda_warnings.length} FDA batch warning(s) flagged)`
      : '';
    setStatusMsg(
      (result?.message || `Updated inventory (${result?.added_count || 0} added, ${result?.updated_count || 0} updated).`) +
        warningsText
    );
    await loadData();
    onRefreshShop();
  };

  const handleQuickItemDiscount = async (itemId, nextDiscount) => {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/partner/inventory/${itemId}`, {
        method: 'PUT',
        body: JSON.stringify({ discount_percent: nextDiscount })
      });
      setStatusMsg(`Batch discount updated to ${nextDiscount}%. Customer prices updated live.`);
      await loadData();
      onRefreshShop();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleSaveStoreFlatDiscount = async (e) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setIsApplyingDiscount(true);
    try {
      const val = Math.min(50, Math.max(0, parseFloat(storeFlatDiscount) || 0));
      await apiFetch('/api/partner/kyc', {
        method: 'PUT',
        body: JSON.stringify({ flat_store_discount: val })
      });
      setStatusMsg(`Store-wide default discount saved as ${val}%.`);
      await loadData();
      onRefreshShop();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsApplyingDiscount(false);
    }
  };

  const handleApplyNearExpiryDiscount = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    setIsApplyingDiscount(true);
    try {
      const data = await apiFetch('/api/partner/inventory/near-expiry-discount', {
        method: 'POST',
        body: JSON.stringify({
          discount_percent: parseFloat(clearanceDiscount) || 0,
          days_threshold: parseInt(clearanceDays, 10) || 60
        })
      });
      setStatusMsg(data.message);
      await loadData();
      onRefreshShop();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsApplyingDiscount(false);
    }
  };

  const nearestExpiryRows = [...inventory]
    .filter(r => !r.is_expired && r.is_authentic)
    .sort((a, b) => a.days_until_expiry - b.days_until_expiry)
    .slice(0, 5);

  const nearExpiryCount = inventory.filter(r => r.is_near_expiry && !r.is_expired).length;
  const avgInventoryDiscount = inventory.length
    ? (inventory.reduce((sum, r) => sum + (parseFloat(r.discount_percent) || 0), 0) / inventory.length).toFixed(1)
    : '0.0';

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Add Batch + Wholesaler OCR + CSV Upload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={handleAddBatch} className="lg:col-span-7 clinical-card p-5 bg-white space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-teal-600" />
            <span>Add Medicine Batch to Store Stock</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={selectedMedId}
              onChange={(e) => setSelectedMedId(e.target.value)}
              className="clinical-input text-xs"
            >
              {catalog.map(m => (
                <option key={m.id} value={m.id}>
                  {m.brand_name} (MRP ₹{m.mrp} • {m.schedule_type})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={batchNo}
              onChange={(e) => setBatchNo(e.target.value)}
              placeholder="Batch No. (e.g. AG-2026-B1) *"
              className="clinical-input text-xs font-mono uppercase"
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="clinical-input text-xs font-mono"
              required
            />
            <input
              type="number"
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              placeholder="Qty"
              min="0"
              className="clinical-input text-xs"
              required
            />
            <input
              type="number"
              value={discountPct}
              onChange={(e) => setDiscountPct(e.target.value)}
              placeholder="Discount %"
              min="0"
              max="60"
              className="clinical-input text-xs"
              required
            />
          </div>
          <button type="submit" className="clinical-btn-primary py-2 px-4 text-xs">
            <Plus className="w-3.5 h-3.5" />
            <span>Insert Batch (Tenant Isolated)</span>
          </button>
        </form>

        <div className="lg:col-span-5 clinical-card p-5 bg-white space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Quick Bulk Ingestion (POS CSV / Bill OCR)</h3>
          <p className="text-xs text-slate-500">
            Sync inventory from Marg ERP CSV or scan a wholesaler invoice directly into your shop stock.
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={handleCsvSync} className="clinical-btn-secondary py-2 px-3 text-xs">
              <Upload className="w-3.5 h-3.5 text-teal-600" />
              <span>Bulk CSV Sync (Marg ERP)</span>
            </button>
            <button onClick={() => setIsBillOcrOpen(true)} className="clinical-btn-primary py-2 px-3 text-xs">
              <Scan className="w-3.5 h-3.5" />
              <span>Scan Wholesale Bill (OCR)</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Powered by Vision AI: captures batch numbers, expiry dates, MRP & quantities for human review before stock upsert.
          </p>
        </div>
      </div>

      <BillOcrReviewModal
        isOpen={isBillOcrOpen}
        onClose={() => setIsBillOcrOpen(false)}
        onCommitted={handleBillOcrCommitted}
      />

      {/* Nearest Expiry & Discount Section (Side-by-Side) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Nearest Expiry Watchlist */}
        <div className="lg:col-span-7 clinical-card p-5 bg-white space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Nearest Expiry Batches</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Soonest-expiring authentic stock sorted by days remaining. Apply clearance discounts before expiry.
              </p>
            </div>
            <span className="clinical-badge bg-amber-50 text-amber-800 border border-amber-200 text-[11px]">
              <AlertTriangle className="w-3 h-3" /> {nearExpiryCount} near-expiry (&lt;60d)
            </span>
          </div>

          {nearestExpiryRows.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
              No active non-expired batches in your store inventory yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {nearestExpiryRows.map(row => (
                <div
                  key={row.id}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    row.is_near_expiry
                      ? 'bg-amber-50/60 border-amber-200'
                      : 'bg-slate-50/80 border-slate-200'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-xs text-slate-900 truncate">
                        {row.medicine?.brand_name}
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                        {row.batch_no}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          row.is_near_expiry
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-teal-50 text-teal-800 border border-teal-200'
                        }`}
                      >
                        {row.days_until_expiry}d left ({row.expiry_date})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                      <span>Stock: <strong>{row.stock_qty}</strong></span>
                      <span>•</span>
                      <span>MRP ₹{row.medicine?.mrp}</span>
                      <span>→</span>
                      <span className="font-mono font-bold text-teal-800">
                        Net ₹{row.selling_price} ({row.discount_percent}% OFF)
                      </span>
                    </div>
                  </div>

                  {/* Per-batch quick discount buttons right on the item */}
                  <div className="flex items-center gap-1 shrink-0">
                    {[15, 25, 35, 50].map(pct => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => handleQuickItemDiscount(row.id, pct)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors border ${
                          Math.round(row.discount_percent) === pct
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-teal-50 hover:border-teal-300'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Discount Section (Side of Nearest Expiry) */}
        <div className="lg:col-span-5 clinical-card p-5 bg-white space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Percent className="w-4 h-4 text-teal-600" />
                  <span>Discount &amp; Clearance Section</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Configure near-expiry liquidation &amp; store default discounts.
                </p>
              </div>
              <span className="clinical-badge bg-teal-50 text-teal-800 border border-teal-200 text-[11px]">
                Avg {avgInventoryDiscount}% OFF
              </span>
            </div>

            {/* Bulk Near-Expiry Clearance Control */}
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-950 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-amber-700" />
                  Near-Expiry Bulk Discount
                </span>
                <span className="font-mono font-bold text-teal-800">{clearanceDiscount}% OFF</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Expiry Window</label>
                  <select
                    value={clearanceDays}
                    onChange={(e) => setClearanceDays(e.target.value)}
                    className="clinical-input py-1.5 px-2 text-xs bg-white"
                  >
                    <option value="30">Within 30 days</option>
                    <option value="60">Within 60 days</option>
                    <option value="90">Within 90 days</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-1">Discount % (0-80)</label>
                  <input
                    type="number"
                    min="0"
                    max="80"
                    step="1"
                    value={clearanceDiscount}
                    onChange={(e) => setClearanceDiscount(e.target.value)}
                    className="clinical-input py-1.5 px-2 text-xs font-mono bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[20, 30, 40, 50].map(pct => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setClearanceDiscount(String(pct))}
                    className={`flex-1 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      Number(clearanceDiscount) === pct
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    {pct}% OFF
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={isApplyingDiscount}
                onClick={handleApplyNearExpiryDiscount}
                className="clinical-btn-primary w-full py-2 text-xs disabled:opacity-50"
              >
                <Percent className="w-3.5 h-3.5" />
                <span>Apply Clearance Discount to Near-Expiry Stock</span>
              </button>
            </div>

            {/* Store-Wide Default Discount Control */}
            <form onSubmit={handleSaveStoreFlatDiscount} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">Store-Wide Default Discount %</span>
                <span className="font-mono font-bold text-teal-700">{storeFlatDiscount}%</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="0.5"
                  value={storeFlatDiscount}
                  onChange={(e) => setStoreFlatDiscount(e.target.value)}
                  className="clinical-input py-1.5 px-2.5 text-xs font-mono bg-white w-24"
                />
                <div className="flex gap-1 flex-1">
                  {[10, 15, 20, 25].map(pct => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setStoreFlatDiscount(String(pct))}
                      className={`flex-1 py-1.5 rounded text-[11px] font-bold border ${
                        Number(storeFlatDiscount) === pct
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                disabled={isApplyingDiscount}
                className="clinical-btn-secondary w-full py-1.5 text-xs bg-white"
              >
                <Save className="w-3.5 h-3.5 text-teal-600" />
                <span>Save Store Default Discount</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Live Inventory Table */}
      <div className="clinical-card p-5 bg-white space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-teal-600" />
            <span>Store Inventory Rows ({inventory.length})</span>
          </h3>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3">Medicine & Salt</th>
                <th className="p-3">Batch No.</th>
                <th className="p-3">Stock Qty</th>
                <th className="p-3">Nearest Expiry &amp; Status</th>
                <th className="p-3">Discount %</th>
                <th className="p-3">Net Price</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inventory.map(row => {
                const draft = edits[row.id] || {};
                const currentQty = draft.stock_qty !== undefined ? draft.stock_qty : row.stock_qty;
                const currentDisc = draft.discount_percent !== undefined ? draft.discount_percent : row.discount_percent;
                const currentExpiry = draft.expiry_date !== undefined ? draft.expiry_date : row.expiry_date;

                return (
                  <tr key={row.id} className={row.is_expired || !row.is_authentic ? 'bg-rose-50/70' : 'hover:bg-slate-50'}>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{row.medicine?.brand_name}</div>
                      <div className="text-[10px] text-slate-500">MRP ₹{row.medicine?.mrp} • Sched {row.medicine?.schedule_type}</div>
                    </td>
                    <td className="p-3 font-mono">{row.batch_no}</td>
                    <td className="p-3">
                      <input
                        type="number"
                        value={currentQty}
                        onChange={(e) => setEdits(prev => ({ ...prev, [row.id]: { ...prev[row.id], stock_qty: e.target.value } }))}
                        className="w-16 px-2 py-1 border border-slate-200 rounded font-mono text-xs"
                      />
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="date"
                          value={currentExpiry}
                          onChange={(e) => setEdits(prev => ({ ...prev, [row.id]: { ...prev[row.id], expiry_date: e.target.value } }))}
                          className="px-2 py-1 border border-slate-200 rounded font-mono text-xs"
                        />
                        {row.is_expired ? (
                          <span className="clinical-badge bg-rose-600 text-white text-[10px]">EXPIRED</span>
                        ) : !row.is_authentic ? (
                          <span className="clinical-badge bg-rose-600 text-white text-[10px]">{row.authenticity_status}</span>
                        ) : row.is_near_expiry ? (
                          <span className="clinical-badge bg-amber-100 text-amber-800 text-[10px]">{row.days_until_expiry}d left</span>
                        ) : (
                          <span className="clinical-badge bg-emerald-50 text-emerald-700 text-[10px]">Valid</span>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          max="80"
                          value={currentDisc}
                          onChange={(e) => setEdits(prev => ({ ...prev, [row.id]: { ...prev[row.id], discount_percent: e.target.value } }))}
                          className="w-16 px-2 py-1 border border-slate-200 rounded font-mono text-xs"
                        />
                        <span className="text-[11px] font-bold text-slate-500">%</span>
                      </div>
                    </td>
                    <td className="p-3 font-mono font-bold text-teal-800">₹{row.selling_price}</td>
                    <td className="p-3 flex items-center gap-1.5">
                      {edits[row.id] && (
                        <button onClick={() => handleSaveRow(row.id)} className="p-1.5 bg-teal-600 text-white rounded hover:bg-teal-700" title="Save">
                          <Save className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button onClick={() => handleDeleteRow(row.id)} className="p-1.5 bg-rose-50 text-rose-600 rounded hover:bg-rose-100" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
