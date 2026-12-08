import React, { useState, useEffect, useRef, Suspense } from 'react';
import {
  Search,
  Plus,
  Minus,
  Camera,
  MapPin,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Layers,
  ArrowRight,
  CheckCircle2,
  Map as MapIcon,
  List,
  Navigation,
  Star,
  ExternalLink,
  UploadCloud,
  X
} from 'lucide-react';
import { apiFetch } from '../../utils/api';
import PrescriptionOcrModal from '../../components/ocr/PrescriptionOcrModal';

// Dynamic client-only import for Leaflet map (avoids SSR window errors)
const NearbyShopsMap = React.lazy(() => import('../../components/map/NearbyShopsMap'));

// Default fallback center: Indore, Madhya Pradesh
const INDORE_FALLBACK_COORDS = { lat: 22.7196, lng: 75.8577 };

export default function SearchView({
  cartItems,
  onAddToCart,
  onUpdateQty,
  onAddPrescriptionItems,
  radiusKm,
  setRadiusKm,
  prescriptionUrl,
  setPrescriptionUrl,
  onHoldCreated,
  onNavigate
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [medicines, setMedicines] = useState([]);
  const [isLoadingMeds, setIsLoadingMeds] = useState(false);

  // Geolocation & Live PostGIS Nearby Pharmacies
  const [userLocation, setUserLocation] = useState(INDORE_FALLBACK_COORDS);
  const [geoLabel, setGeoLabel] = useState('Detecting GPS location...');
  const [nearbyShops, setNearbyShops] = useState([]);
  const [isLoadingShops, setIsLoadingShops] = useState(false);

  // Split-View Map Sync State
  const [selectedShopId, setSelectedShopId] = useState(null);
  const [hoveredShopId, setHoveredShopId] = useState(null);
  const [mobileTab, setMobileTab] = useState('map'); // 'list' | 'map'
  const cardRefs = useRef({});

  // Prescription OCR modal state
  const [isOcrOpen, setIsOcrOpen] = useState(false);

  // Quick 1-Hr Pickup Hold Modal from Map Popup / Shop Card
  const [holdTargetShop, setHoldTargetShop] = useState(null);
  const [holdError, setHoldError] = useState(null);
  const [isSubmittingHold, setIsSubmittingHold] = useState(false);

  const requestUserLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setUserLocation(INDORE_FALLBACK_COORDS);
      setGeoLabel('Indore, MP (GPS unavailable)');
      return;
    }

    setGeoLabel('Requesting high-accuracy GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserLocation({ lat, lng });
        setGeoLabel(`Live GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
      },
      () => {
        setUserLocation(INDORE_FALLBACK_COORDS);
        setGeoLabel('Indore, MP (Fallback Center)');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  useEffect(() => {
    requestUserLocation();
  }, []);

  // Load Medicines Catalog
  useEffect(() => {
    const loadCatalog = async () => {
      setIsLoadingMeds(true);
      try {
        const params = new URLSearchParams();
        if (searchQuery) params.append('q', searchQuery);
        if (selectedCategory !== 'ALL') params.append('category', selectedCategory);
        const data = await apiFetch(`/api/customer/medicines?${params.toString()}`);
        setMedicines(data.medicines || []);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoadingMeds(false);
      }
    };
    loadCatalog();
  }, [searchQuery, selectedCategory]);

  // Load PostGIS Nearby Verified Shops
  useEffect(() => {
    const loadNearby = async () => {
      setIsLoadingShops(true);
      try {
        const data = await apiFetch('/api/shops/nearby', {
          method: 'POST',
          body: JSON.stringify({
            user_lat: userLocation.lat,
            user_lng: userLocation.lng,
            radius_meters: radiusKm * 1000,
            medicine_ids: cartItems.map(i => i.id)
          })
        });
        setNearbyShops(data.shops || []);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoadingShops(false);
      }
    };
    loadNearby();
  }, [userLocation.lat, userLocation.lng, radiusKm, cartItems]);

  const handleSelectShopFromMap = (shopId) => {
    setSelectedShopId(shopId);
    const el = cardRefs.current[shopId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handlePrescriptionConfirmed = (items, rxUrl) => {
    onAddPrescriptionItems(items, rxUrl);
    setIsOcrOpen(false);
    onNavigate('/basket');
  };

  const handleOpenHoldBooking = (shop) => {
    setHoldError(null);
    if (cartItems.length === 0) {
      onNavigate('/basket');
      return;
    }
    setHoldTargetShop(shop);
  };

  const handleConfirmHold = async () => {
    if (!holdTargetShop || cartItems.length === 0) return;
    const needsRx = cartItems.some(i => ['H', 'H1', 'X'].includes(i.schedule_type));
    if (needsRx && !prescriptionUrl?.trim()) {
      setHoldError('Prescription upload is mandatory because your basket has Schedule H / H1 medicine(s).');
      return;
    }

    setIsSubmittingHold(true);
    setHoldError(null);
    try {
      await apiFetch('/api/customer/holds', {
        method: 'POST',
        body: JSON.stringify({
          shop_id: holdTargetShop.shop_id,
          prescription_url: prescriptionUrl,
          items: cartItems.map(i => ({ id: i.id, qty: i.qty }))
        })
      });
      setHoldTargetShop(null);
      if (onHoldCreated) onHoldCreated();
      onNavigate('/holds');
    } catch (err) {
      setHoldError(err.message);
    } finally {
      setIsSubmittingHold(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search, Radius Pills (1, 3, 5, 10 km) & Prescription OCR Bar */}
      <div className="clinical-card p-5 bg-white space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search brand (Augmentin, Dolo, Azithral) or generic salt..."
              className="clinical-input pl-10 text-xs sm:text-sm"
            />
          </div>

          <div className="lg:col-span-4 flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
            <MapPin className="w-3.5 h-3.5 text-teal-600 ml-1.5 shrink-0" />
            <span className="text-xs font-semibold text-slate-600 mr-0.5">Radius:</span>
            {[1, 3, 5, 10].map(r => (
              <button
                key={r}
                onClick={() => setRadiusKm(r)}
                className={`flex-1 py-1 rounded text-xs font-semibold transition-colors ${
                  radiusKm === r ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                {r} km
              </button>
            ))}
          </div>

          <div className="lg:col-span-3">
            <button
              onClick={() => setIsOcrOpen(true)}
              className="w-full clinical-btn-primary py-2.5 text-xs"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Prescription</span>
            </button>
          </div>
        </div>

        {/* Category Pills + Location Status */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['ALL', 'Antibiotic', 'Analgesic', 'Gastrointestinal', 'Cardiovascular', 'Anti-Allergic', 'OTC'].map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full font-semibold ${
                  selectedCategory === cat ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="text-slate-500 font-mono text-[11px] flex items-center gap-1">
              <Navigation className="w-3 h-3 text-blue-600" /> {geoLabel}
            </span>
            <button
              type="button"
              onClick={() => {
                setUserLocation(INDORE_FALLBACK_COORDS);
                setGeoLabel('Indore, MP (22.7196, 75.8577)');
              }}
              className="text-[11px] font-bold text-teal-700 hover:underline"
            >
              Use Indore Hub
            </button>
          </div>
        </div>
      </div>

      <PrescriptionOcrModal
        isOpen={isOcrOpen}
        onClose={() => setIsOcrOpen(false)}
        onConfirmItems={handlePrescriptionConfirmed}
      />

      {/* LIVE NEARBY VERIFIED PHARMACIES SPLIT VIEW (LIST <-> LEAFLET MAP) */}
      <div className="clinical-card p-5 bg-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase text-teal-700 tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              PostGIS Spatial Discovery • Verified & Open Shops Only
            </div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Live Nearby Pharmacies ({nearbyShops.length} within {radiusKm} km)
            </h3>
          </div>

          {/* Mobile List / Map Toggle */}
          <div className="flex lg:hidden bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold self-start">
            <button
              onClick={() => setMobileTab('list')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${
                mobileTab === 'list' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
            <button
              onClick={() => setMobileTab('map')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${
                mobileTab === 'map' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" /> Map
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Shop Cards List */}
          <div className={`lg:col-span-5 space-y-3 max-h-[620px] overflow-y-auto pr-1 ${mobileTab === 'map' ? 'hidden lg:block' : 'block'}`}>
            {isLoadingShops && <div className="text-xs text-slate-500 p-4">Running PostGIS ST_DWithin query...</div>}

            {!isLoadingShops && nearbyShops.length === 0 && (
              <div className="p-6 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-2">
                <div className="font-bold text-slate-700">No verified pharmacies found within {radiusKm} km of your current GPS point.</div>
                <button
                  onClick={() => {
                    setUserLocation(INDORE_FALLBACK_COORDS);
                    setGeoLabel('Indore, MP (22.7196, 75.8577)');
                    setRadiusKm(10);
                  }}
                  className="clinical-btn-primary mx-auto py-1.5 px-3 text-xs"
                >
                  Center on Indore Hub (10 km)
                </button>
              </div>
            )}

            {nearbyShops.map(shop => {
              const isSelected = selectedShopId === shop.shop_id;
              return (
                <div
                  key={shop.shop_id}
                  ref={(el) => { cardRefs.current[shop.shop_id] = el; }}
                  onClick={() => setSelectedShopId(shop.shop_id)}
                  onMouseEnter={() => setHoveredShopId(shop.shop_id)}
                  onMouseLeave={() => setHoveredShopId(null)}
                  className={`p-4 rounded-xl border-2 cursor-pointer transition-all space-y-2.5 ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/40 ring-2 ring-teal-500/20'
                      : 'border-slate-200 bg-white hover:border-teal-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 truncate">{shop.shop_name}</span>
                        <span className="clinical-badge bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                          Verified
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{shop.address}</div>
                    </div>

                    <div className="text-right shrink-0 font-mono">
                      {shop.requested_count > 0 && shop.net_basket_price > 0 ? (
                        <>
                          <div className="text-base font-extrabold text-teal-800">₹{shop.net_basket_price}</div>
                          <div className="text-[10px] font-bold text-emerald-700">{shop.total_discount_percent}% OFF</div>
                        </>
                      ) : (
                        <div className="text-xs font-extrabold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                          {shop.total_discount_percent}% OFF
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 text-slate-600 font-semibold">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-teal-600" /> {shop.distance_km} km
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-0.5 text-amber-600">
                        <Star className="w-3 h-3 fill-current" /> {shop.rating}
                      </span>
                      {shop.requested_count > 0 && (
                        <>
                          <span>•</span>
                          <span className={shop.is_fully_stocked ? 'text-emerald-700' : 'text-amber-700'}>
                            {shop.in_stock_count}/{shop.requested_count} in stock
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenHoldBooking(shop);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px] flex items-center gap-1"
                      >
                        <Clock className="w-3 h-3" /> Hold 1-Hr
                      </button>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${shop.lat},${shop.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                        title="Get Directions"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Client-Only Interactive Leaflet Map */}
          <div className={`lg:col-span-7 ${mobileTab === 'list' ? 'hidden lg:block' : 'block'}`}>
            <Suspense
              fallback={
                <div className="w-full h-[460px] lg:h-[620px] rounded-xl border border-slate-200 bg-slate-100 flex items-center justify-center text-xs font-semibold text-slate-500">
                  Loading OpenStreetMap & PostGIS shop markers...
                </div>
              }
            >
              <NearbyShopsMap
                userLocation={userLocation}
                radiusMeters={radiusKm * 1000}
                shops={nearbyShops}
                selectedShopId={selectedShopId}
                hoveredShopId={hoveredShopId}
                onSelectShop={handleSelectShopFromMap}
                onBookHold={handleOpenHoldBooking}
                onRecenter={requestUserLocation}
              />
            </Suspense>
          </div>
        </div>
      </div>

      {/* Medicine Catalog Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Medicine Catalog & Generic Salt Matcher ({medicines.length})
          </h3>
          {isLoadingMeds && <span className="text-xs text-slate-500">Searching...</span>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {medicines.map(med => {
            const inCart = cartItems.find(c => c.id === med.id);
            const isRestricted = ['H', 'H1', 'X'].includes(med.schedule_type);

            return (
              <div key={med.id} className="clinical-card p-5 bg-white flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900 text-base">{med.brand_name}</h3>
                      <div className="text-xs font-semibold text-teal-700">{med.generic_salt}</div>
                    </div>
                    <span className={`clinical-badge text-[10px] shrink-0 ${
                      med.schedule_type === 'H1'
                        ? 'bg-rose-50 text-rose-800 border border-rose-200'
                        : med.schedule_type === 'H'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}>
                      {med.schedule_type === 'OTC' ? 'OTC' : `Sched ${med.schedule_type}`}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-500">
                    {med.manufacturer} • {med.pack_size}
                  </div>

                  {isRestricted && (
                    <div className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>Requires Rx upload for 1-hr pickup hold</span>
                    </div>
                  )}

                  {med.substitutes && med.substitutes.length > 0 && (
                    <div className="p-2.5 bg-teal-50/50 border border-teal-200/70 rounded-lg text-[11px] space-y-1">
                      <div className="font-bold text-teal-900 flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-teal-600" />
                        <span>Generic Bioequivalent Option:</span>
                      </div>
                      {med.substitutes.slice(0, 1).map(sub => (
                        <div key={sub.id} className="flex items-center justify-between text-slate-700">
                          <span>{sub.brand_name} (₹{sub.mrp})</span>
                          {sub.savings_pct > 0 && (
                            <span className="font-bold text-emerald-700">Save {sub.savings_pct}%</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <div>
                    <div className="text-[10px] uppercase text-slate-400 font-bold">MRP</div>
                    <div className="text-base font-bold font-mono text-slate-900">₹{med.mrp}</div>
                  </div>

                  {inCart ? (
                    <div className="flex items-center gap-2 bg-teal-50 border border-teal-200 rounded-lg px-2 py-1">
                      <button
                        onClick={() => onUpdateQty(med.id, -1)}
                        className="w-6 h-6 rounded bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-bold font-mono w-5 text-center">{inCart.qty}</span>
                      <button
                        onClick={() => onUpdateQty(med.id, 1)}
                        className="w-6 h-6 rounded bg-teal-600 text-white flex items-center justify-center hover:bg-teal-700"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => onAddToCart(med)}
                      className="clinical-btn-primary py-1.5 px-3 text-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add to Basket</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick 1-Hour Pickup Hold Confirmation Modal */}
      {holdTargetShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="clinical-card bg-white w-full max-w-md p-6 space-y-4 relative">
            <button
              onClick={() => setHoldTargetShop(null)}
              className="absolute top-4 right-4 w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1">
              <span className="clinical-badge bg-teal-50 text-teal-800 border border-teal-200 text-[10px]">
                60-Minute Counter Lock
              </span>
              <h4 className="text-lg font-bold text-slate-900">{holdTargetShop.shop_name}</h4>
              <p className="text-xs text-slate-500">
                {holdTargetShop.distance_km} km away • Net Basket Total: <strong className="text-teal-800 font-mono">₹{holdTargetShop.net_basket_price}</strong>
              </p>
            </div>

            {cartItems.some(i => ['H', 'H1', 'X'].includes(i.schedule_type)) && (
              <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl space-y-2 text-xs">
                <div className="font-bold text-amber-900">Prescription Required (Schedule H / H1)</div>
                <input
                  type="text"
                  value={prescriptionUrl}
                  onChange={(e) => setPrescriptionUrl(e.target.value)}
                  placeholder="Enter uploaded Rx ref..."
                  className="clinical-input text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={() => setPrescriptionUrl(`/uploads/rx-map-hold-${Date.now()}.pdf`)}
                  className="clinical-btn-secondary w-full py-1.5 text-xs bg-white"
                >
                  <UploadCloud className="w-3.5 h-3.5 text-teal-600" />
                  <span>{prescriptionUrl ? 'Prescription Attached ✓' : 'Attach Sample Prescription'}</span>
                </button>
              </div>
            )}

            {holdError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-xs font-semibold text-rose-700">
                {holdError}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={handleConfirmHold}
                disabled={isSubmittingHold}
                className="flex-1 clinical-btn-primary py-2.5 text-xs"
              >
                <Clock className="w-4 h-4" />
                <span>{isSubmittingHold ? 'Reserving...' : 'Confirm 1-Hr Pickup Hold'}</span>
              </button>
              <button
                onClick={() => onNavigate('/basket')}
                className="clinical-btn-secondary py-2.5 px-3 text-xs"
              >
                Full Optimizer <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
