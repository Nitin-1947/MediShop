import React, { useState, useEffect } from 'react';
import {
  ClipboardCheck,
  CheckCircle2,
  Ban,
  FileText,
  ShieldCheck,
  Clock
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function VerifyShopsView({ onCountsChanged }) {
  const [shops, setShops] = useState([]);
  const [counts, setCounts] = useState({});
  const [filter, setFilter] = useState('ALL');
  const [statusMsg, setStatusMsg] = useState(null);

  const loadShops = async () => {
    try {
      const data = await apiFetch(`/api/admin/shops?status=${filter}`);
      setShops(data.shops || []);
      setCounts(data.counts || {});
      if (onCountsChanged) onCountsChanged(data.counts);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadShops();
  }, [filter]);

  const handleToggleStatus = async (shopId, newStatus) => {
    setStatusMsg(null);
    try {
      const data = await apiFetch(`/api/admin/shops/${shopId}/verification`, {
        method: 'PATCH',
        body: JSON.stringify({ verification_status: newStatus })
      });
      setStatusMsg(data.message);
      await loadShops();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-5">
      <div className="clinical-card p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-teal-600" />
            <span>Pharmacy License Verification Gate Queue</span>
          </h3>
          <p className="text-xs text-slate-500">
            Newly registered shops default to PENDING and remain invisible in Customer search until approved.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
          {[
            { k: 'ALL', label: `All (${counts.total || 0})` },
            { k: 'pending', label: `Pending (${counts.pending || 0})` },
            { k: 'verified', label: `Verified (${counts.verified || 0})` },
            { k: 'suspended', label: `Suspended (${counts.suspended || 0})` }
          ].map(tab => (
            <button
              key={tab.k}
              onClick={() => setFilter(tab.k)}
              className={`px-3 py-1.5 rounded-lg border ${
                filter === tab.k ? 'bg-teal-600 text-white border-teal-600' : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {shops.map(shop => (
          <div key={shop.id} className={`clinical-card p-5 bg-white space-y-4 border-2 ${
            shop.verification_status === 'pending'
              ? 'border-amber-300 bg-amber-50/20'
              : shop.verification_status === 'suspended'
              ? 'border-rose-300 bg-rose-50/20'
              : 'border-slate-200'
          }`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-base font-bold text-slate-900">{shop.shop_name}</h4>
                  <span className={`clinical-badge text-[10px] uppercase ${
                    shop.verification_status === 'verified'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : shop.verification_status === 'suspended'
                      ? 'bg-rose-600 text-white'
                      : 'bg-amber-400 text-slate-900'
                  }`}>
                    {shop.verification_status}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Owner: <strong>{shop.owner_name}</strong> ({shop.owner_phone})
                </div>
                <div className="text-[11px] text-slate-400">{shop.address} • Zone: {shop.city_zone}</div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Drug License (Form 20/21):</span>
                <span className="font-mono font-bold text-slate-900">{shop.drug_license_no}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Pharmacist Reg No:</span>
                <span className="font-mono font-bold text-slate-900">{shop.pharmacist_reg_no}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Uploaded KYC Doc:</span>
                <span className="font-mono text-teal-700 flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" /> {shop.license_doc_url}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Batches: <strong>{shop.total_batches}</strong></span>
              <span>Expired: <strong className={shop.expired_batches_count > 0 ? 'text-rose-600' : ''}>{shop.expired_batches_count}</strong></span>
              <span>Flagged/NSQ: <strong className={shop.prohibited_or_nsq_count > 0 ? 'text-rose-600' : ''}>{shop.prohibited_or_nsq_count}</strong></span>
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              {shop.verification_status !== 'verified' && (
                <button
                  onClick={() => handleToggleStatus(shop.id, 'verified')}
                  className="clinical-btn-primary py-1.5 px-3 text-xs"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Approve & Verify Shop</span>
                </button>
              )}
              {shop.verification_status !== 'suspended' && (
                <button
                  onClick={() => handleToggleStatus(shop.id, 'suspended')}
                  className="clinical-btn-danger py-1.5 px-3 text-xs"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Suspend License</span>
                </button>
              )}
              {shop.verification_status === 'verified' && (
                <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1 ml-auto">
                  <CheckCircle2 className="w-4 h-4" /> Visible in Customer PostGIS Search
                </span>
              )}
              {shop.verification_status === 'pending' && (
                <span className="text-xs font-semibold text-amber-700 flex items-center gap-1 ml-auto">
                  <Clock className="w-4 h-4" /> Hidden from Customer Search
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
