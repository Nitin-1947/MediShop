import React, { useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation, ShieldCheck, Clock, ExternalLink, Star } from 'lucide-react';

export interface NearbyShop {
  shop_id: string;
  shop_name: string;
  address: string;
  city_zone: string;
  drug_license_no: string;
  lat: number;
  lng: number;
  distance_km: number;
  rating: number;
  reviews_count?: number;
  is_24_7: boolean;
  net_basket_price: number;
  total_mrp: number;
  total_discount_percent: number;
  in_stock_count: number;
  requested_count: number;
  is_fully_stocked: boolean;
  requires_prescription?: boolean;
}

interface NearbyShopsMapProps {
  userLocation: { lat: number; lng: number };
  radiusMeters: number;
  shops: NearbyShop[];
  selectedShopId: string | null;
  hoveredShopId: string | null;
  onSelectShop: (shopId: string) => void;
  onBookHold: (shop: NearbyShop) => void;
  onRecenter: () => void;
}

function MapSyncController({
  userLocation,
  shops,
  selectedShopId,
  markerRefs,
  recenterSignal
}: {
  userLocation: { lat: number; lng: number };
  shops: NearbyShop[];
  selectedShopId: string | null;
  markerRefs: React.MutableRefObject<Record<string, L.Marker | null>>;
  recenterSignal: number;
}) {
  const map = useMap();
  const prevLocRef = useRef(userLocation);

  useEffect(() => {
    if (
      prevLocRef.current.lat !== userLocation.lat ||
      prevLocRef.current.lng !== userLocation.lng
    ) {
      prevLocRef.current = userLocation;
      if (!selectedShopId) {
        map.flyTo([userLocation.lat, userLocation.lng], 14, { duration: 0.65 });
      }
    }
  }, [userLocation, selectedShopId, map]);

  useEffect(() => {
    if (!selectedShopId) return;
    const target = shops.find(s => s.shop_id === selectedShopId);
    if (target) {
      map.flyTo([target.lat, target.lng], 15, { duration: 0.65 });
      const marker = markerRefs.current[selectedShopId];
      if (marker) {
        setTimeout(() => {
          marker.openPopup();
        }, 250);
      }
    }
  }, [selectedShopId, shops, map, markerRefs]);

  useEffect(() => {
    if (recenterSignal > 0) {
      map.flyTo([userLocation.lat, userLocation.lng], 14, { duration: 0.65 });
    }
  }, [recenterSignal, userLocation, map]);

  return null;
}

function createCustomerIcon() {
  return L.divIcon({
    className: 'custom-customer-pin',
    html: `
      <div class="relative flex items-center justify-center w-6 h-6">
        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-500 opacity-60"></span>
        <span class="relative inline-flex rounded-full h-3.5 w-3.5 bg-blue-600 border-2 border-white shadow-md"></span>
      </div>
    `,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

function createPriceBadgeIcon(shop: NearbyShop, isHighlighted: boolean) {
  const label =
    shop.requested_count > 0 && shop.net_basket_price > 0
      ? `₹${Math.round(shop.net_basket_price)}`
      : `${shop.total_discount_percent}% OFF`;

  const badgeBg = isHighlighted
    ? '#0F172A'
    : shop.is_fully_stocked
    ? '#059669'
    : '#D97706';

  const borderColor = isHighlighted ? '#14B8A6' : '#FFFFFF';
  const scaleTransform = isHighlighted ? 'scale(1.14)' : 'scale(1)';
  const zClass = isHighlighted ? 'z-30' : 'z-10';

  return L.divIcon({
    className: `custom-shop-price-pin ${zClass}`,
    html: `
      <div style="
        transform: ${scaleTransform};
        transition: transform 150ms ease, background-color 150ms ease;
        background-color: ${badgeBg};
        color: #FFFFFF;
        border: 2px solid ${borderColor};
        box-shadow: 0 4px 10px rgba(15, 23, 42, 0.25);
        border-radius: 9999px;
        padding: 4px 10px;
        font-size: 11px;
        font-weight: 800;
        font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        gap: 4px;
      ">
        <span>${label}</span>
      </div>
    `,
    iconSize: [86, 30],
    iconAnchor: [43, 15],
    popupAnchor: [0, -16]
  });
}

export default function NearbyShopsMap({
  userLocation,
  radiusMeters,
  shops,
  selectedShopId,
  hoveredShopId,
  onSelectShop,
  onBookHold,
  onRecenter
}: NearbyShopsMapProps) {
  const markerRefs = useRef<Record<string, L.Marker | null>>({});
  const [recenterSignal, setRecenterSignal] = React.useState(0);

  if (typeof window === 'undefined') {
    return null;
  }

  const handleRecenterClick = () => {
    onRecenter();
    setRecenterSignal(c => c + 1);
  };

  return (
    <div className="relative w-full h-[460px] lg:h-[620px] rounded-xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100">
      {/* Map Legend Overlay */}
      <div className="absolute top-3 left-3 z-[400] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block" /> You
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Full Stock
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" /> Partial Stock
        </span>
      </div>

      {/* Re-center on Me Button */}
      <button
        type="button"
        onClick={handleRecenterClick}
        className="absolute top-3 right-3 z-[400] bg-white hover:bg-teal-50 text-slate-800 border border-slate-300 hover:border-teal-500 rounded-lg px-3 py-1.5 text-xs font-bold shadow-sm flex items-center gap-1.5 transition-colors"
      >
        <Navigation className="w-3.5 h-3.5 text-teal-600" />
        <span>Re-center on Me</span>
      </button>

      <MapContainer
        center={[userLocation.lat, userLocation.lng]}
        zoom={14}
        scrollWheelZoom={true}
        className="w-full h-full z-10"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapSyncController
          userLocation={userLocation}
          shops={shops}
          selectedShopId={selectedShopId}
          markerRefs={markerRefs}
          recenterSignal={recenterSignal}
        />

        {/* Active Search Radius Ring */}
        <Circle
          center={[userLocation.lat, userLocation.lng]}
          radius={radiusMeters}
          pathOptions={{
            color: '#0D9488',
            fillColor: '#14B8A6',
            fillOpacity: 0.08,
            weight: 1.5,
            dashArray: '6 6'
          }}
        />

        {/* Customer Location Marker */}
        <Marker position={[userLocation.lat, userLocation.lng]} icon={createCustomerIcon()}>
          <Popup>
            <div className="text-xs font-bold text-slate-900">Your Current Location</div>
            <div className="text-[11px] text-slate-500">
              Searching within {(radiusMeters / 1000).toFixed(0)} km radius
            </div>
          </Popup>
        </Marker>

        {/* Verified Pharmacy Price-Badge Markers */}
        {shops.map(shop => {
          const isHighlighted = selectedShopId === shop.shop_id || hoveredShopId === shop.shop_id;
          return (
            <Marker
              key={shop.shop_id}
              position={[shop.lat, shop.lng]}
              icon={createPriceBadgeIcon(shop, isHighlighted)}
              ref={(ref) => {
                markerRefs.current[shop.shop_id] = ref;
              }}
              eventHandlers={{
                click: () => onSelectShop(shop.shop_id)
              }}
            >
              <Popup minWidth={250}>
                <div className="space-y-2.5 p-0.5 font-sans">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-[10px] font-bold">
                        <ShieldCheck className="w-3 h-3" /> Verified DL
                      </span>
                      {shop.is_24_7 && (
                        <span className="px-2 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded-full text-[10px] font-bold">
                          24/7
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-sm text-slate-900 leading-snug">
                      {shop.shop_name}
                    </div>
                    <div className="text-[11px] text-slate-500">{shop.address}</div>
                  </div>

                  <div className="flex items-center justify-between text-xs bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <div>
                      <div className="text-[10px] text-slate-400 font-bold uppercase">Distance & Rating</div>
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <span>{shop.distance_km} km</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-600">
                          <Star className="w-3 h-3 fill-current" /> {shop.rating}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400 font-bold uppercase">
                        {shop.requested_count > 0 ? 'Net Basket' : 'Flat Discount'}
                      </div>
                      <div className="font-mono font-extrabold text-teal-800 text-sm">
                        {shop.requested_count > 0 && shop.net_basket_price > 0
                          ? `₹${shop.net_basket_price}`
                          : `${shop.total_discount_percent}% OFF`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onBookHold(shop)}
                      className="flex-1 bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold py-2 px-2.5 rounded-lg flex items-center justify-center gap-1 transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      <span>Book 1-Hr Pickup Hold</span>
                    </button>

                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${shop.lat},${shop.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold py-2 px-2.5 rounded-lg flex items-center justify-center gap-1 border border-slate-300 transition-colors shrink-0"
                    >
                      <span>Directions</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
