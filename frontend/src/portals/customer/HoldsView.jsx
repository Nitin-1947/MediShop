import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  Star,
  FileText,
  MapPin,
  RefreshCw
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function HoldsView() {
  const [holds, setHolds] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  // Post-visit rating form
  const [ratingShopId, setRatingShopId] = useState(null);
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingSuccess, setRatingSuccess] = useState(null);

  const loadHolds = async () => {
    setIsLoading(true);
    try {
      const data = await apiFetch('/api/customer/holds');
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

  const handleSubmitRating = async (e) => {
    e.preventDefault();
    if (!ratingShopId || !ratingComment.trim()) return;
    try {
      await apiFetch('/api/customer/reviews', {
        method: 'POST',
        body: JSON.stringify({
          shop_id: ratingShopId,
          rating: ratingScore,
          comment: ratingComment
        })
      });
      setRatingSuccess('Thank you! Your post-visit rating has been published.');
      setRatingShopId(null);
      setRatingComment('');
    } catch (err) {
      console.error(err);
    }
  };

  const statusBadge = (status) => {
    switch (status) {
      case 'accepted':
        return <span className="clinical-badge bg-teal-50 text-teal-800 border border-teal-200">Accepted • Ready for Pickup</span>;
      case 'completed':
        return <span className="clinical-badge bg-emerald-50 text-emerald-700 border border-emerald-200">Completed & Dispensed</span>;
      case 'rejected':
        return <span className="clinical-badge bg-rose-50 text-rose-700 border border-rose-200">Rejected by Pharmacy</span>;
      default:
        return <span className="clinical-badge bg-amber-50 text-amber-800 border border-amber-200">Pending Pharmacy Confirmation</span>;
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Your 1-Hour Pickup Holds</h3>
          <p className="text-xs text-slate-500">Present your Hold QR token at the pharmacy counter within 60 minutes.</p>
        </div>
        <button onClick={loadHolds} className="clinical-btn-secondary py-1.5 px-3 text-xs">
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Status</span>
        </button>
      </div>

      {ratingSuccess && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{ratingSuccess}</span>
        </div>
      )}

      {ratingShopId && (
        <form onSubmit={handleSubmitRating} className="clinical-card p-5 bg-white border-2 border-teal-500 space-y-3">
          <div className="font-bold text-sm text-slate-900">Rate Your Counter Pickup Experience</div>
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map(star => (
              <button
                key={star}
                type="button"
                onClick={() => setRatingScore(star)}
                className={`p-1.5 rounded-lg border ${ratingScore >= star ? 'bg-amber-50 border-amber-300 text-amber-600' : 'bg-slate-50 border-slate-200 text-slate-400'}`}
              >
                <Star className="w-4 h-4 fill-current" />
              </button>
            ))}
          </div>
          <textarea
            value={ratingComment}
            onChange={(e) => setRatingComment(e.target.value)}
            rows={2}
            placeholder="Share your experience (stock accuracy, counter wait time, discount honored)..."
            className="clinical-input text-xs resize-none"
            required
          />
          <div className="flex gap-2">
            <button type="submit" className="clinical-btn-primary py-1.5 px-4 text-xs">Submit Verified Review</button>
            <button type="button" onClick={() => setRatingShopId(null)} className="clinical-btn-secondary py-1.5 px-3 text-xs">Cancel</button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {holds.map(hold => (
          <div key={hold.id} className="clinical-card p-5 bg-white space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-xs text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                    {hold.hold_code}
                  </span>
                  {statusBadge(hold.status)}
                </div>
                <h4 className="text-base font-bold text-slate-900">{hold.shop_name}</h4>
                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-teal-600" /> {hold.shop_address}
                </div>
              </div>

              <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl shrink-0">
                <QRCodeSVG value={hold.hold_code} size={64} />
              </div>
            </div>

            <div className="space-y-1.5 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
              {hold.items.map((it, idx) => (
                <div key={idx} className="flex justify-between">
                  <span className="font-semibold text-slate-800">
                    {it.brand_name} (x{it.qty}) <span className="text-[10px] text-slate-500">[{it.schedule_type}]</span>
                  </span>
                  <span className="font-mono font-bold text-slate-900">₹{(it.selling_price * it.qty).toFixed(2)}</span>
                </div>
              ))}
              <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-teal-800">
                <span>Counter Payable (Saved ₹{hold.total_savings}):</span>
                <span className="font-mono">₹{hold.total_net_price}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <FileText className="w-3.5 h-3.5" />
                {hold.prescription_url ? `Rx: ${hold.prescription_url}` : 'No Rx needed (OTC)'}
              </span>

              <button
                onClick={() => setRatingShopId(hold.shop_id)}
                className="clinical-btn-secondary py-1 px-2.5 text-xs"
              >
                <Star className="w-3.5 h-3.5 text-amber-500" />
                <span>Rate Pharmacy</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
