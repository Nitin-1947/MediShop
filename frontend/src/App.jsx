import React, { useState, useEffect, useCallback } from 'react';
import Navbar from './components/Navbar';
import UnifiedAuthPortal from './components/UnifiedAuthPortal';
import CustomerLayout from './portals/customer/CustomerLayout';
import SearchView from './portals/customer/SearchView';
import BasketView from './portals/customer/BasketView';
import HoldsView from './portals/customer/HoldsView';
import SymptomAssistant from './portals/customer/SymptomAssistant';
import PartnerLayout from './portals/partner/PartnerLayout';
import PartnerDashboardView from './portals/partner/PartnerDashboardView';
import PartnerInventoryView from './portals/partner/PartnerInventoryView';
import PartnerHoldsView from './portals/partner/PartnerHoldsView';
import PartnerKycView from './portals/partner/PartnerKycView';
import AdminLayout from './portals/admin/AdminLayout';
import ComplianceView from './portals/admin/ComplianceView';
import VerifyShopsView from './portals/admin/VerifyShopsView';
import AnalyticsView from './portals/admin/AnalyticsView';
import { ShieldAlert, X } from 'lucide-react';
import {
  apiFetch,
  getStoredSession,
  saveStoredSession,
  clearStoredSession,
  getDefaultPathForRole
} from './utils/api';

const CUSTOMER_ROUTES = ['/search', '/basket', '/holds', '/assistant'];
const PARTNER_ROUTES = ['/partner/dashboard', '/partner/inventory', '/partner/holds', '/partner/kyc'];
const ADMIN_ROUTES = ['/admin/compliance', '/admin/verify-shops', '/admin/analytics'];

// Global RBAC Route Protection Middleware (Client-side mirror of backend RBAC guards)
function resolveAuthorizedPath(requestedPath, role) {
  if (!role) {
    return { path: '/login', blockedReason: null };
  }

  if (requestedPath === '/' || requestedPath === '/login') {
    return { path: getDefaultPathForRole(role), blockedReason: null };
  }

  if (role === 'customer') {
    if (requestedPath.startsWith('/partner') || requestedPath.startsWith('/admin')) {
      return {
        path: '/search',
        blockedReason: `RBAC Route Guard: 'customer' role is blocked from '${requestedPath}'. Redirected to /search.`
      };
    }
    return {
      path: CUSTOMER_ROUTES.includes(requestedPath) ? requestedPath : '/search',
      blockedReason: null
    };
  }

  if (role === 'shop_owner') {
    if (requestedPath.startsWith('/admin')) {
      return {
        path: '/partner/dashboard',
        blockedReason: `RBAC Route Guard: 'shop_owner' role is blocked from '${requestedPath}'. Redirected to /partner/dashboard.`
      };
    }
    if (CUSTOMER_ROUTES.includes(requestedPath)) {
      return {
        path: '/partner/dashboard',
        blockedReason: `RBAC Route Guard: 'shop_owner' session isolated to Partner Portal (/partner/dashboard).`
      };
    }
    return {
      path: PARTNER_ROUTES.includes(requestedPath) ? requestedPath : '/partner/dashboard',
      blockedReason: null
    };
  }

  if (role === 'admin') {
    if (ADMIN_ROUTES.includes(requestedPath)) {
      return { path: requestedPath, blockedReason: null };
    }
    return {
      path: '/admin/compliance',
      blockedReason: null
    };
  }

  return { path: '/login', blockedReason: null };
}

export default function App() {
  const [session, setSession] = useState(() => getStoredSession());
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname || '/');
  const [rbacNotice, setRbacNotice] = useState(null);

  // Customer shared basket state
  const [cartItems, setCartItems] = useState([
    {
      id: 'med-1',
      brand_name: 'Augmentin 625 Duo',
      generic_salt: 'Amoxicillin (500mg) + Clavulanic Acid (125mg)',
      schedule_type: 'H',
      mrp: 204.50,
      qty: 1
    },
    {
      id: 'med-3',
      brand_name: 'Dolo 650',
      generic_salt: 'Paracetamol (650mg)',
      schedule_type: 'OTC',
      mrp: 34.50,
      qty: 2
    }
  ]);
  const [radiusKm, setRadiusKm] = useState(5);
  const [prescriptionUrl, setPrescriptionUrl] = useState('');

  // Partner shop telemetry
  const [partnerShopData, setPartnerShopData] = useState(null);

  // Admin pending count
  const [adminPendingCount, setAdminPendingCount] = useState(1);

  const navigate = useCallback((targetPath, activeSession = session) => {
    const role = activeSession?.user?.role || null;
    const { path: allowedPath, blockedReason } = resolveAuthorizedPath(targetPath, role);

    if (blockedReason) {
      setRbacNotice(blockedReason);
    } else {
      setRbacNotice(null);
    }

    if (window.location.pathname !== allowedPath) {
      window.history.pushState({}, '', allowedPath);
    }
    setCurrentPath(allowedPath);
  }, [session]);

  // Enforce RBAC on initial mount & browser back/forward
  useEffect(() => {
    const { path: allowedPath } = resolveAuthorizedPath(window.location.pathname || '/', session?.user?.role || null);
    if (window.location.pathname !== allowedPath) {
      window.history.replaceState({}, '', allowedPath);
    }
    setCurrentPath(allowedPath);

    const onPopState = () => {
      const role = getStoredSession()?.user?.role || null;
      const res = resolveAuthorizedPath(window.location.pathname, role);
      if (res.blockedReason) setRbacNotice(res.blockedReason);
      if (window.location.pathname !== res.path) {
        window.history.replaceState({}, '', res.path);
      }
      setCurrentPath(res.path);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [session?.user?.role]);

  // Validate session token (localStorage or cookie) against persistent DB on mount/reload
  useEffect(() => {
    apiFetch('/api/auth/me')
      .then(data => {
        if (data?.user) {
          const existing = getStoredSession();
          const updated = {
            token: existing?.token || null,
            user: data.user,
            shop: data.shop
          };
          setSession(updated);
          saveStoredSession(updated);
        }
      })
      .catch((err) => {
        if (err.status === 401 || err.status === 404) {
          clearStoredSession();
          setSession(null);
          navigate('/login', null);
        }
      });
  }, []);

  // Load Partner Shop Data when shop_owner is active
  const refreshPartnerShop = useCallback(async () => {
    if (session?.user?.role !== 'shop_owner') return;
    try {
      const data = await apiFetch('/api/partner/shop');
      setPartnerShopData(data);
    } catch (err) {
      console.error(err);
    }
  }, [session?.user?.role]);

  useEffect(() => {
    refreshPartnerShop();
  }, [refreshPartnerShop]);

  // Load Admin pending shop count when admin is active
  useEffect(() => {
    if (session?.user?.role !== 'admin') return;
    apiFetch('/api/admin/shops?status=pending')
      .then(data => setAdminPendingCount(data.counts?.pending ?? 0))
      .catch(() => {});
  }, [session?.user?.role]);

  const handleAuthSuccess = (authPayload) => {
    const newSession = {
      token: authPayload.token,
      user: authPayload.user,
      shop: authPayload.shop
    };
    saveStoredSession(newSession);
    setSession(newSession);
    const target = authPayload.redirectTo || getDefaultPathForRole(authPayload.user.role);
    navigate(target, newSession);
  };

  const handleLogout = () => {
    fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    clearStoredSession();
    setSession(null);
    setPartnerShopData(null);
    setRbacNotice(null);
    window.history.pushState({}, '', '/login');
    setCurrentPath('/login');
  };

  // Cart helpers
  const handleAddToCart = (med) => {
    setCartItems(prev => {
      const found = prev.find(i => i.id === med.id);
      if (found) return prev.map(i => (i.id === med.id ? { ...i, qty: i.qty + 1 } : i));
      return [...prev, { ...med, qty: 1 }];
    });
  };

  const handleUpdateQty = (medId, delta) => {
    setCartItems(prev =>
      prev
        .map(i => (i.id === medId ? (i.qty + delta > 0 ? { ...i, qty: i.qty + delta } : null) : i))
        .filter(Boolean)
    );
  };

  const handleAddPrescriptionItems = (extracted, rxUrl) => {
    if (rxUrl) setPrescriptionUrl(rxUrl);
    setCartItems(prev => {
      const copy = [...prev];
      extracted.forEach(item => {
        const existing = copy.find(c => c.id === item.id);
        if (existing) existing.qty += item.qty || 1;
        else copy.push({ ...item, qty: item.qty || 1 });
      });
      return copy;
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between font-sans selection:bg-teal-100 selection:text-teal-900">
      <Navbar
        session={session}
        currentPath={currentPath}
        onNavigate={(p) => navigate(p)}
        onLogout={handleLogout}
        cartCount={cartItems.reduce((s, i) => s + i.qty, 0)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* Global RBAC Redirect Notice */}
        {rbacNotice && (
          <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl flex items-center justify-between gap-3 text-xs font-semibold text-rose-900">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{rbacNotice}</span>
            </div>
            <button onClick={() => setRbacNotice(null)} className="text-rose-700 hover:text-rose-950">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Unauthenticated -> Unified Auth Portal (/login) */}
        {!session?.user || currentPath === '/login' ? (
          <UnifiedAuthPortal onAuthSuccess={handleAuthSuccess} />
        ) : session.user.role === 'customer' ? (
          /* A. (customer) Route Group */
          <CustomerLayout
            currentPath={currentPath}
            onNavigate={(p) => navigate(p)}
            cartCount={cartItems.reduce((s, i) => s + i.qty, 0)}
          >
            {currentPath === '/basket' ? (
              <BasketView
                cartItems={cartItems}
                onUpdateQty={handleUpdateQty}
                onAddPrescriptionItems={handleAddPrescriptionItems}
                onClearCart={() => setCartItems([])}
                radiusKm={radiusKm}
                prescriptionUrl={prescriptionUrl}
                setPrescriptionUrl={setPrescriptionUrl}
                onHoldCreated={() => setCartItems([])}
                onNavigate={(p) => navigate(p)}
              />
            ) : currentPath === '/holds' ? (
              <HoldsView />
            ) : currentPath === '/assistant' ? (
              <SymptomAssistant
                variant="page"
                radiusKm={radiusKm}
                onAddOtcItemsToBasket={(items) => handleAddPrescriptionItems(items, null)}
                onNavigate={(p) => navigate(p)}
              />
            ) : (
              <SearchView
                cartItems={cartItems}
                onAddToCart={handleAddToCart}
                onUpdateQty={handleUpdateQty}
                onAddPrescriptionItems={handleAddPrescriptionItems}
                radiusKm={radiusKm}
                setRadiusKm={setRadiusKm}
                prescriptionUrl={prescriptionUrl}
                setPrescriptionUrl={setPrescriptionUrl}
                onHoldCreated={() => setCartItems([])}
                onNavigate={(p) => navigate(p)}
              />
            )}
          </CustomerLayout>
        ) : session.user.role === 'shop_owner' ? (
          /* B. (partner) Route Group */
          <PartnerLayout
            currentPath={currentPath}
            onNavigate={(p) => navigate(p)}
            shop={partnerShopData?.shop || session.shop}
            stats={partnerShopData?.stats}
          >
            {currentPath === '/partner/inventory' ? (
              <PartnerInventoryView
                shop={partnerShopData?.shop || session.shop}
                onRefreshShop={refreshPartnerShop}
              />
            ) : currentPath === '/partner/holds' ? (
              <PartnerHoldsView onRefreshShop={refreshPartnerShop} />
            ) : currentPath === '/partner/kyc' ? (
              <PartnerKycView
                shop={partnerShopData?.shop || session.shop}
                onRefreshShop={refreshPartnerShop}
              />
            ) : (
              <PartnerDashboardView
                shopData={partnerShopData}
                onRefreshShop={refreshPartnerShop}
                onNavigate={(p) => navigate(p)}
              />
            )}
          </PartnerLayout>
        ) : (
          /* C. (admin) Route Group */
          <AdminLayout
            currentPath={currentPath}
            onNavigate={(p) => navigate(p)}
            user={session.user}
            pendingCount={adminPendingCount}
          >
            {currentPath === '/admin/verify-shops' ? (
              <VerifyShopsView onCountsChanged={(c) => setAdminPendingCount(c?.pending ?? 0)} />
            ) : currentPath === '/admin/analytics' ? (
              <AnalyticsView />
            ) : (
              <ComplianceView />
            )}
          </AdminLayout>
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 mt-10 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="font-semibold text-slate-700">
            Medishop Connect • Multi-Tenant RBAC & PostgreSQL/PostGIS Edition
          </div>
          <div>
            Drugs & Cosmetics Act, 1940 • Strict Schedule H/H1 & Form 20/21 Compliance
          </div>
        </div>
      </footer>

      {/* Floating Health Assistant Widget for Customer Portal */}
      {session?.user?.role === 'customer' && currentPath !== '/assistant' && (
        <SymptomAssistant
          variant="widget"
          radiusKm={radiusKm}
          onAddOtcItemsToBasket={(items) => handleAddPrescriptionItems(items, null)}
          onNavigate={(p) => navigate(p)}
        />
      )}
    </div>
  );
}
