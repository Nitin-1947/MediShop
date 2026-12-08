import React, { useState, useEffect } from 'react';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  MapPin,
  ShieldCheck,
  AlertTriangle,
  UploadCloud,
  CheckCircle2,
  ArrowRight,
  Clock,
  Camera
} from 'lucide-react';
import { apiFetch } from '../../utils/api';
import PrescriptionOcrModal from '../../components/ocr/PrescriptionOcrModal';

export default function BasketView({
  cartItems,
  onUpdateQty,
  onAddPrescriptionItems,
  onClearCart,
  radiusKm,
  prescriptionUrl,
  setPrescriptionUrl,
  onHoldCreated,
  onNavigate
}) {
  const [estimateData, setEstimateData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [bookingError, setBookingError] = useState(null);
  const [isBooking, setIsBooking] = useState(false);
  const [isOcrOpen, setIsOcrOpen] = useState(false);

  const handlePrescriptionConfirmed = (items, rxUrl) => {
    if (onAddPrescriptionItems) {
      onAddPrescriptionItems(items, rxUrl);
    } else if (rxUrl) {
      setPrescriptionUrl(rxUrl);
    }
    setIsOcrOpen(false);
  };

  const requiresPrescription = cartItems.some(item => ['H', 'H1', 'X'].includes(item.schedule_type));

  useEffect(() => {
    if (cartItems.length === 0) {
      setEstimateData(null);
      return;
    }

    const fetchEstimates = async () => {
      setIsLoading(true);
      try {
        const data = await apiFetch('/api/customer/basket/estimate', {
          method: 'POST',
          body: JSON.stringify({
            radius_km: radiusKm,
            items: cartItems.map(i => ({ id: i.id, qty: i.qty }))
          })
        });
        setEstimateData(data);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchEstimates();
  }, [cartItems, radiusKm]);

  const handleBookHold = async (shopId) => {
    setBookingError(null);
    if (requiresPrescription && !prescriptionUrl.trim()) {
      setBookingError('Prescription document upload is mandatory for Schedule H / H1 medicines in your basket.');
      return;
    }

    setIsBooking(true);
    try {
      const data = await apiFetch('/api/customer/holds', {
        method: 'POST',
        body: JSON.stringify({
          shop_id: shopId,
          prescription_url: prescriptionUrl,
          items: cartItems.map(i => ({ id: i.id, qty: i.qty }))
        })
      });
      onHoldCreated(data.hold);
      onNavigate('/holds');
    } catch (err) {
      setBookingError(err.message);
    } finally {
      setIsBooking(false);
    }
  };

  if (cartItems.length === 0) {
    return (
      <>
        <div className="clinical-card p-12 bg-white text-center space-y-4">
          <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">Your Pre-Visit Basket is Empty</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Search medicines or scan a prescription to rank verified pharmacies by net discounted price and distance.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button onClick={() => onNavigate('/search')} className="clinical-btn-secondary text-xs">
              Browse Medicines
            </button>
            <button onClick={() => setIsOcrOpen(true)} className="clinical-btn-primary text-xs">
              <Camera className="w-3.5 h-3.5" />
              <span>Scan Prescription</span>
            </button>
          </div>
        </div>
        <PrescriptionOcrModal
          isOpen={isOcrOpen}
          onClose={() => setIsOcrOpen(false)}
          onConfirmItems={handlePrescriptionConfirmed}
        />
      </>
    );
  }

  return (
    <>
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Basket Items & Prescription Gate */}
      <div className="lg:col-span-5 space-y-4">
        <div className="clinical-card p-5 bg-white space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">
              Basket Items ({cartItems.length})
            </h3>
            <button onClick={onClearCart} className="text-xs text-rose-600 font-semibold flex items-center gap-1 hover:underline">
              <Trash2 className="w-3.5 h-3.5" /> Clear All
            </button>
          </div>

          <div className="space-y-2.5">
            {cartItems.map(item => (
              <div key={item.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-sm text-slate-900 truncate">{item.brand_name}</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                      {item.schedule_type}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">MRP ₹{item.mrp} each</div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onUpdateQty(item.id, -1)}
                    className="w-6 h-6 rounded bg-white border border-slate-200 flex items-center justify-center"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="text-xs font-mono font-bold w-6 text-center">{item.qty}</span>
                  <button
                    onClick={() => onUpdateQty(item.id, 1)}
                    className="w-6 h-6 rounded bg-teal-600 text-white flex items-center justify-center"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Prescription Upload / Scan Section (Always Accessible + Mandatory Highlight for H/H1) */}
          <div
            className={`p-4 rounded-xl space-y-2.5 border ${
              requiresPrescription
                ? 'bg-amber-50 border-amber-300'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                {requiresPrescription ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <UploadCloud className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                )}
                <div className="text-xs">
                  <div className={`font-bold ${requiresPrescription ? 'text-amber-900' : 'text-slate-900'}`}>
                    {requiresPrescription ? 'Schedule H / H1 Prescription Required' : 'Optional Prescription Scan'}
                  </div>
                  <p className={`mt-0.5 ${requiresPrescription ? 'text-amber-800' : 'text-slate-600'}`}>
                    {requiresPrescription
                      ? 'One or more medicines in your basket require a valid doctor prescription before placing a 1-hour counter hold.'
                      : 'Scan another doctor prescription to auto-detect and add medicines to your basket.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setIsOcrOpen(true)}
                  className="clinical-btn-primary flex-1 py-2 text-xs"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Scan Prescription</span>
                </button>
              </div>
              {prescriptionUrl && (
                <div className="p-2 bg-white border border-emerald-200 rounded-lg flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-emerald-800 truncate">{prescriptionUrl}</span>
                  <span className="font-bold text-emerald-700 shrink-0 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Attached
                  </span>
                </div>
              )}
              <input
                type="text"
                value={prescriptionUrl}
                onChange={(e) => setPrescriptionUrl(e.target.value)}
                placeholder="Prescription file URL auto-populates after OCR scan..."
                className="clinical-input text-xs bg-white"
              />
            </div>
          </div>

          {bookingError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-700">
              {bookingError}
            </div>
          )}
        </div>
      </div>

      {/* Right: PostGIS Ranked Verified Shops */}
      <div className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Verified Pharmacy Price & Stock Rankings ({radiusKm}km radius)
          </h3>
          {isLoading && <span className="text-xs text-teal-700 font-semibold">Ranking shops...</span>}
        </div>

        <div className="space-y-3">
          {estimateData?.single_store_matches?.map((match, idx) => (
            <div
              key={match.shop_id}
              className={`clinical-card p-5 bg-white space-y-4 border-2 ${
                idx === 0 && match.is_fully_stocked ? 'border-teal-500 ring-2 ring-teal-500/15' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {idx === 0 && match.is_fully_stocked && (
                      <span className="clinical-badge bg-teal-600 text-white text-[10px]">
                        Best Match
                      </span>
                    )}
                    <h4 className="text-base font-bold text-slate-900">{match.shop_name}</h4>
                    <span className="clinical-badge bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                      <ShieldCheck className="w-3 h-3" /> Verified DL
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1 font-semibold text-slate-700">
                      <MapPin className="w-3.5 h-3.5 text-teal-600" /> {match.distance_km} km away
                    </span>
                    <span>•</span>
                    <span>{match.city_zone}</span>
                    <span>•</span>
                    <span className="font-mono text-[11px]">{match.drug_license_no}</span>
                  </div>
                </div>

                <div className="text-left sm:text-right shrink-0">
                  <div className="text-xs text-slate-400 line-through font-mono">MRP ₹{match.total_mrp}</div>
                  <div className="text-xl font-extrabold text-teal-800 font-mono">₹{match.total_net_price}</div>
                  <div className="text-[11px] font-bold text-emerald-700">
                    Save ₹{match.total_savings} ({match.savings_percentage}% OFF)
                  </div>
                </div>
              </div>

              {/* Per-item stock fulfillment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {match.item_fulfillments.map(item => (
                  <div
                    key={item.medicine_id}
                    className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                      item.in_stock ? 'bg-slate-50 border-slate-200' : 'bg-rose-50/70 border-rose-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{item.brand_name} (x{item.requested_qty})</div>
                      <div className="text-[11px] text-slate-500">
                        {item.in_stock ? `In stock (${item.available_stock}) • ₹${item.total_net_price}` : 'Out of stock'}
                      </div>
                      {!item.in_stock && item.suggested_substitute && (
                        <div className="text-[10px] font-bold text-teal-700">
                          Alt available: {item.suggested_substitute.brand_name} (₹{item.suggested_substitute.mrp})
                        </div>
                      )}
                    </div>
                    {item.in_stock && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <span className="text-xs font-semibold text-slate-600">
                  Availability: <strong>{match.items_available_count}/{match.total_items_requested}</strong> requested items in stock
                </span>
                <button
                  onClick={() => handleBookHold(match.shop_id)}
                  disabled={isBooking || match.items_available_count === 0}
                  className="clinical-btn-primary py-2 px-4 text-xs"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Book 1-Hour Pickup Hold</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
    <PrescriptionOcrModal
      isOpen={isOcrOpen}
      onClose={() => setIsOcrOpen(false)}
      onConfirmItems={handlePrescriptionConfirmed}
    />
    </>
  );
}
