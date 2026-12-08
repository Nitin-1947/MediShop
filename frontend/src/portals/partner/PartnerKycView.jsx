import React, { useState } from 'react';
import { FileCheck, ShieldCheck, CheckCircle2, MapPin } from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function PartnerKycView({ shop, onRefreshShop }) {
  const [drugLicenseNo, setDrugLicenseNo] = useState(shop?.drug_license_no || '');
  const [pharmacistRegNo, setPharmacistRegNo] = useState(shop?.pharmacist_reg_no || '');
  const [licenseDocUrl, setLicenseDocUrl] = useState(shop?.license_doc_url || '');
  const [flatDiscount, setFlatDiscount] = useState(String(shop?.flat_store_discount ?? 15));
  const [isOpen, setIsOpen] = useState(Boolean(shop?.is_open));
  const [shopLat, setShopLat] = useState(String(shop?.lat ?? 22.7196));
  const [shopLng, setShopLng] = useState(String(shop?.lng ?? 75.8577));
  const [gpsStatus, setGpsStatus] = useState('');
  const [savedMsg, setSavedMsg] = useState(null);

  const handleCaptureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setGpsStatus('Reading GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setShopLat(pos.coords.latitude.toFixed(6));
        setShopLng(pos.coords.longitude.toFixed(6));
        setGpsStatus('Updated to live shop GPS coordinates.');
      },
      () => setGpsStatus('GPS permission denied.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSavedMsg(null);
    try {
      const data = await apiFetch('/api/partner/kyc', {
        method: 'PUT',
        body: JSON.stringify({
          drug_license_no: drugLicenseNo,
          pharmacist_reg_no: pharmacistRegNo,
          license_doc_url: licenseDocUrl,
          flat_store_discount: parseFloat(flatDiscount) || 0,
          is_open: isOpen,
          lat: parseFloat(shopLat),
          lng: parseFloat(shopLng)
        })
      });
      setSavedMsg(data.message);
      onRefreshShop();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="clinical-card p-6 bg-white max-w-2xl space-y-5">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FileCheck className="w-5 h-5 text-teal-600" />
            <span>Pharmacy KYC & Drug License Compliance</span>
          </h3>
          <p className="text-xs text-slate-500">
            Form 20 / Form 21 Drug License, Pharmacist credentials, and PostGIS shop map coordinates.
          </p>
        </div>
        <span className="clinical-badge bg-slate-100 text-slate-800 uppercase">
          Status: {shop?.verification_status}
        </span>
      </div>

      {savedMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{savedMsg}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Drug License No. (Form 20/21)</label>
            <input
              type="text"
              value={drugLicenseNo}
              onChange={(e) => setDrugLicenseNo(e.target.value)}
              className="clinical-input font-mono text-xs uppercase"
              required
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Registered Pharmacist Reg No.</label>
            <input
              type="text"
              value={pharmacistRegNo}
              onChange={(e) => setPharmacistRegNo(e.target.value)}
              className="clinical-input font-mono text-xs uppercase"
              required
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-700 block mb-1">Uploaded License Document URL</label>
          <input
            type="text"
            value={licenseDocUrl}
            onChange={(e) => setLicenseDocUrl(e.target.value)}
            className="clinical-input text-xs font-mono"
          />
        </div>

        {/* Shop GPS Location Pin */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-teal-600" />
              Shop PostGIS Coordinates (Lat / Lng)
            </span>
            <button
              type="button"
              onClick={handleCaptureGps}
              className="clinical-btn-secondary py-1 px-2.5 text-xs bg-white"
            >
              Use Current Shop Location
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              step="any"
              value={shopLat}
              onChange={(e) => setShopLat(e.target.value)}
              className="clinical-input font-mono text-xs"
            />
            <input
              type="number"
              step="any"
              value={shopLng}
              onChange={(e) => setShopLng(e.target.value)}
              className="clinical-input font-mono text-xs"
            />
          </div>
          {gpsStatus && <div className="text-[11px] font-semibold text-teal-700">{gpsStatus}</div>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">Flat Store Discount %</label>
            <input
              type="number"
              value={flatDiscount}
              onChange={(e) => setFlatDiscount(e.target.value)}
              min="0"
              max="50"
              className="clinical-input text-xs"
            />
          </div>
          <label className="flex items-center gap-2.5 text-xs font-bold text-slate-800 pt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={isOpen}
              onChange={(e) => setIsOpen(e.target.checked)}
              className="w-4 h-4 text-teal-600 rounded"
            />
            <span>Store Currently Open for Pickup Holds</span>
          </label>
        </div>

        <button type="submit" className="clinical-btn-primary py-2.5 px-5 text-xs">
          <ShieldCheck className="w-4 h-4" />
          <span>Update KYC & Store Settings</span>
        </button>
      </form>
    </div>
  );
}
