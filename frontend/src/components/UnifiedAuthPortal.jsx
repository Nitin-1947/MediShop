import React, { useState, useEffect } from 'react';
import {
  User,
  Store,
  Landmark,
  ShieldCheck,
  Phone,
  Mail,
  MapPin,
  FileText,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Building2,
  Clock,
  BadgeCheck
} from 'lucide-react';
import { apiFetch } from '../utils/api';

export default function UnifiedAuthPortal({ onAuthSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [role, setRole] = useState('customer'); // 'customer' | 'shop_owner' | 'admin'
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [demoAccounts, setDemoAccounts] = useState([]);

  // Login Identifier
  const [identifier, setIdentifier] = useState('');

  // Shared Registration Fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [pincode, setPincode] = useState('452001');

  // Shop Owner KYC & Geolocation Fields
  const [shopName, setShopName] = useState('');
  const [address, setAddress] = useState('');
  const [cityZone, setCityZone] = useState('Vijay Nagar');
  const [drugLicenseNo, setDrugLicenseNo] = useState('');
  const [pharmacistRegNo, setPharmacistRegNo] = useState('');
  const [licenseDocUrl, setLicenseDocUrl] = useState('');
  const [flatDiscount, setFlatDiscount] = useState('15');
  const [is24x7, setIs24x7] = useState(false);
  const [shopLat, setShopLat] = useState('22.7196');
  const [shopLng, setShopLng] = useState('75.8577');
  const [gpsStatus, setGpsStatus] = useState('');

  // Admin Fields
  const [badgeId, setBadgeId] = useState('');

  const handleCaptureShopGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('GPS unavailable; using Indore fallback.');
      return;
    }
    setGpsStatus('Capturing GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setShopLat(pos.coords.latitude.toFixed(6));
        setShopLng(pos.coords.longitude.toFixed(6));
        setGpsStatus('Live GPS pinned!');
      },
      () => {
        setGpsStatus('Permission denied; using Indore fallback.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  useEffect(() => {
    fetch('/api/auth/demo-accounts')
      .then(r => r.json())
      .then(data => {
        if (data.success) setDemoAccounts(data.accounts);
      })
      .catch(() => {});
  }, []);

  const handleQuickDemoLogin = async (userId) => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ user_id: userId })
      });
      onAuthSuccess(data);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);

    try {
      if (mode === 'login') {
        const data = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier, role })
        });
        onAuthSuccess(data);
      } else {
        const payload = {
          role,
          full_name: fullName,
          phone,
          email,
          pincode,
          ...(role === 'shop_owner'
            ? {
                shop_name: shopName,
                address,
                city_zone: cityZone,
                drug_license_no: drugLicenseNo,
                pharmacist_reg_no: pharmacistRegNo,
                license_doc_url: licenseDocUrl,
                flat_store_discount: parseFloat(flatDiscount) || 12,
                is_24_7: is24x7,
                lat: parseFloat(shopLat),
                lng: parseFloat(shopLng)
              }
            : {}),
          ...(role === 'admin' ? { badge_id: badgeId } : {})
        };

        const data = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        onAuthSuccess(data);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto py-8 px-4 space-y-8">
      {/* Hero Banner */}
      <div className="clinical-card p-6 sm:p-8 bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-teal-500/20 text-teal-300 rounded-full text-xs font-semibold border border-teal-500/30">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
              Unified Multi-Tenant RBAC Authentication
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Medishop Connect — Role-Isolated Healthcare Network
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Single JWT-secured entry gateway enforcing role-based redirects, PostGIS verified pharmacy discovery, strict tenant stock isolation, and Drug Inspector compliance governance.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center shrink-0 text-[11px] font-semibold">
            <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
              <User className="w-4 h-4 text-teal-400 mx-auto mb-1" />
              <div>Customer</div>
              <div className="text-[10px] text-slate-400 font-mono">/search</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
              <Store className="w-4 h-4 text-teal-400 mx-auto mb-1" />
              <div>Partner</div>
              <div className="text-[10px] text-slate-400 font-mono">/partner/*</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700">
              <Landmark className="w-4 h-4 text-teal-400 mx-auto mb-1" />
              <div>Admin FDA</div>
              <div className="text-[10px] text-slate-400 font-mono">/admin/*</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Unified Auth Form */}
        <div className="lg:col-span-7 clinical-card p-6 bg-white space-y-5">
          {/* Role Switcher */}
          <div className="grid grid-cols-3 gap-2 p-1.5 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => { setRole('customer'); setErrorMsg(null); }}
              className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                role === 'customer' ? 'bg-white text-teal-800 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-4 h-4 text-teal-600" />
              <span>Customer</span>
            </button>
            <button
              type="button"
              onClick={() => { setRole('shop_owner'); setErrorMsg(null); }}
              className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                role === 'shop_owner' ? 'bg-white text-teal-800 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Store className="w-4 h-4 text-teal-600" />
              <span>Shop Partner</span>
            </button>
            <button
              type="button"
              onClick={() => { setRole('admin'); setErrorMsg(null); }}
              className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                role === 'admin' ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Landmark className={`w-4 h-4 ${role === 'admin' ? 'text-teal-400' : 'text-teal-600'}`} />
              <span>Gov / Admin</span>
            </button>
          </div>

          {/* Mode Toggle */}
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
              {mode === 'login' ? 'Sign In with Existing Profile' : `Register New ${role.replace('_', ' ')}`}
            </span>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => { setMode('login'); setErrorMsg(null); }}
                className={`pb-0.5 border-b-2 ${mode === 'login' ? 'text-teal-700 border-teal-600' : 'text-slate-400 border-transparent'}`}
              >
                Sign In
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={() => { setMode('register'); setErrorMsg(null); }}
                className={`pb-0.5 border-b-2 ${mode === 'register' ? 'text-teal-700 border-teal-600' : 'text-slate-400 border-transparent'}`}
              >
                New Registration
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'login' ? (
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  {role === 'customer'
                    ? 'Mobile Phone Number or Email'
                    : role === 'shop_owner'
                    ? 'Form 20/21 Drug License No., Phone, or Email'
                    : 'Drug Inspector Badge ID, Phone, or Gov Email'}
                </label>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    role === 'customer'
                      ? 'e.g. 9845012345'
                      : role === 'shop_owner'
                      ? 'e.g. MP-IND-DL-2023-88219 or 9845022334'
                      : 'e.g. FDA-MP-INSP-042'
                  }
                  className="clinical-input"
                  required
                />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Full Name *</label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Priya Nair"
                      className="clinical-input"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">10-Digit Phone *</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. 9845099887"
                      className="clinical-input"
                      maxLength={10}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@domain.in"
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Pincode</label>
                    <input
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="452001"
                      className="clinical-input"
                    />
                  </div>
                </div>

                {role === 'shop_owner' && (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div className="text-xs font-bold text-slate-800 flex items-center justify-between">
                      <span>Pharmacy Partner KYC (Verification Gate)</span>
                      <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-bold">
                        Starts as PENDING until Admin approves
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={shopName}
                        onChange={(e) => setShopName(e.target.value)}
                        placeholder="Registered Shop Name *"
                        className="clinical-input text-xs"
                        required
                      />
                      <select
                        value={cityZone}
                        onChange={(e) => setCityZone(e.target.value)}
                        className="clinical-input text-xs"
                      >
                        <option value="Vijay Nagar">Vijay Nagar, Indore</option>
                        <option value="Palasia">Palasia, Indore</option>
                        <option value="Bhawarkua">Bhawarkua, Indore</option>
                        <option value="Rajwada">Rajwada, Indore</option>
                        <option value="LIG Square">LIG Square, Indore</option>
                        <option value="Indore Central">Indore Central</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={drugLicenseNo}
                        onChange={(e) => setDrugLicenseNo(e.target.value)}
                        placeholder="Drug License Form 20/21 *"
                        className="clinical-input text-xs font-mono uppercase"
                        required
                      />
                      <input
                        type="text"
                        value={pharmacistRegNo}
                        onChange={(e) => setPharmacistRegNo(e.target.value)}
                        placeholder="Pharmacist Reg No. (MPPC-...) *"
                        className="clinical-input text-xs font-mono uppercase"
                        required
                      />
                    </div>

                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Full Physical Pharmacy Address (e.g. AB Road, Indore) *"
                      className="clinical-input text-xs"
                      required
                    />

                    {/* Shop Real-Time GPS Capture */}
                    <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-teal-600" />
                          Shop Map Coordinates (PostGIS Location)
                        </span>
                        <button
                          type="button"
                          onClick={handleCaptureShopGps}
                          className="px-2.5 py-1 rounded bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-300 text-[11px] font-bold"
                        >
                          Use Current Shop Location (GPS)
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          step="any"
                          value={shopLat}
                          onChange={(e) => setShopLat(e.target.value)}
                          placeholder="Latitude (e.g. 22.7196)"
                          className="clinical-input text-xs font-mono py-1.5"
                          required
                        />
                        <input
                          type="number"
                          step="any"
                          value={shopLng}
                          onChange={(e) => setShopLng(e.target.value)}
                          placeholder="Longitude (e.g. 75.8577)"
                          className="clinical-input text-xs font-mono py-1.5"
                          required
                        />
                      </div>
                      {gpsStatus && <div className="text-[10px] font-semibold text-teal-700">{gpsStatus}</div>}
                    </div>

                    <div className="grid grid-cols-2 gap-3 items-center">
                      <input
                        type="text"
                        value={licenseDocUrl}
                        onChange={(e) => setLicenseDocUrl(e.target.value)}
                        placeholder="License PDF/Doc URL (optional)"
                        className="clinical-input text-xs"
                      />
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={is24x7}
                          onChange={(e) => setIs24x7(e.target.checked)}
                          className="w-4 h-4 text-teal-600 rounded"
                        />
                        <span>24/7 Night Duty</span>
                      </label>
                    </div>
                  </div>
                )}

                {role === 'admin' && (
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Inspector Badge ID *
                    </label>
                    <input
                      type="text"
                      value={badgeId}
                      onChange={(e) => setBadgeId(e.target.value)}
                      placeholder="FDA-KA-INSP-..."
                      className="clinical-input font-mono uppercase"
                      required
                    />
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className={`w-full py-2.5 text-sm ${role === 'admin' ? 'clinical-btn-slate' : 'clinical-btn-primary'}`}
            >
              <span>
                {isLoading
                  ? 'Authenticating...'
                  : mode === 'login'
                  ? `Sign In as ${role.replace('_', ' ')}`
                  : `Register ${role.replace('_', ' ')} Profile`}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Right: 1-Click RBAC Demo Accounts */}
        <div className="lg:col-span-5 clinical-card p-6 bg-white space-y-4">
          <div className="space-y-1 pb-2 border-b border-slate-100">
            <div className="text-xs font-bold uppercase text-teal-700 tracking-wider">
              Instant RBAC Role Testing
            </div>
            <h3 className="text-base font-bold text-slate-900">
              1-Click Verified Demo Profiles
            </h3>
            <p className="text-xs text-slate-500">
              Switch seamlessly between isolated tenant roles to verify RBAC route protection, verification gates, and audit controls.
            </p>
          </div>

          <div className="space-y-2.5">
            {demoAccounts.map(acc => (
              <button
                key={acc.id}
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickDemoLogin(acc.id)}
                className="w-full p-3.5 rounded-xl border border-slate-200 hover:border-teal-500 hover:bg-teal-50/40 text-left transition-all flex items-center justify-between gap-3 group"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`clinical-badge text-[10px] uppercase ${
                      acc.role === 'admin'
                        ? 'bg-slate-900 text-teal-300'
                        : acc.role === 'shop_owner'
                        ? 'bg-teal-50 text-teal-800 border border-teal-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}>
                      {acc.role}
                    </span>
                    {acc.verification_status === 'pending' && (
                      <span className="clinical-badge bg-amber-100 text-amber-800 border border-amber-300 text-[10px]">
                        PENDING KYC
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-slate-900 text-sm truncate">
                    {acc.shop_name || acc.full_name}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono truncate">
                    {acc.role === 'shop_owner'
                      ? `${acc.full_name} • ${acc.drug_license_no}`
                      : acc.role === 'admin'
                      ? `${acc.badge_id} • Drug Inspector`
                      : `${acc.phone} • Patient`}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-teal-600 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
