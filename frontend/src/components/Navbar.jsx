import React from 'react';
import {
  MapPin,
  Store,
  User,
  Landmark,
  LogOut,
  ShieldCheck,
  ShoppingBag
} from 'lucide-react';

export default function Navbar({
  session,
  currentPath,
  onNavigate,
  onLogout,
  cartCount
}) {
  const role = session?.user?.role;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand */}
        <div
          onClick={() => onNavigate(role === 'admin' ? '/admin/compliance' : role === 'shop_owner' ? '/partner/dashboard' : role === 'customer' ? '/search' : '/login')}
          className="flex items-center gap-3 cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-teal-600 flex items-center justify-center text-white font-mono font-bold text-lg shadow-sm">
            +
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-lg font-bold text-slate-900 tracking-tight">
                Medishop<span className="text-teal-600">Connect</span>
              </span>
              <span className="px-2 py-0.5 bg-teal-50 text-teal-800 rounded-full text-[10px] font-bold border border-teal-200">
                RBAC 3.0
              </span>
            </div>
            <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1">
              <MapPin className="w-3 h-3 text-teal-600" />
              <span>Multi-Tenant PostGIS Pharmacy Network</span>
            </div>
          </div>
        </div>

        {/* Route Guard Test Bar (demonstrates strict role redirects) */}
        {session && (
          <nav className="hidden lg:flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold">
            <button
              onClick={() => onNavigate('/search')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                ['/search', '/basket', '/holds'].includes(currentPath)
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              (customer) /search
            </button>
            <button
              onClick={() => onNavigate('/partner/dashboard')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                currentPath.startsWith('/partner')
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              (partner) /partner/*
            </button>
            <button
              onClick={() => onNavigate('/admin/compliance')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                currentPath.startsWith('/admin')
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              (admin) /admin/*
            </button>
          </nav>
        )}

        {/* Active Session Badge + Logout */}
        <div className="flex items-center gap-2.5">
          {session?.user ? (
            <>
              {role === 'customer' && (
                <button
                  onClick={() => onNavigate('/basket')}
                  className="clinical-btn-primary py-1.5 px-3 text-xs"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Basket ({cartCount})</span>
                </button>
              )}

              <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs flex items-center gap-2">
                {role === 'admin' ? (
                  <Landmark className="w-4 h-4 text-teal-600 shrink-0" />
                ) : role === 'shop_owner' ? (
                  <Store className="w-4 h-4 text-teal-600 shrink-0" />
                ) : (
                  <User className="w-4 h-4 text-teal-600 shrink-0" />
                )}
                <div>
                  <div className="font-bold text-slate-900 leading-tight truncate max-w-[140px]">
                    {session.user.full_name}
                  </div>
                  <div className="text-[10px] font-mono text-teal-700 uppercase">
                    role: {role}
                  </div>
                </div>
              </div>

              <button
                onClick={onLogout}
                title="Sign Out & Switch Role"
                className="clinical-btn-secondary py-1.5 px-3 text-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Switch Role</span>
              </button>
            </>
          ) : (
            <div className="text-xs font-semibold text-teal-800 bg-teal-50 px-3 py-1.5 rounded-lg border border-teal-200 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              <span>Sign In Required</span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
