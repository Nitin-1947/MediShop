import React, { useState, useEffect } from 'react';
import {
  Landmark,
  ShieldCheck,
  ShieldAlert,
  Ban,
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Eye,
  FileText,
  RefreshCw,
  Building2,
  ClipboardCheck,
  Lock,
  Unlock,
  Trash2,
  Plus,
  QrCode,
  Activity,
  X
} from 'lucide-react';

export default function FDADashboard({ activeOfficer = null, onOpenFdaAuth }) {
  const [activeTab, setActiveTab] = useState('shops_monitor');
  const [isLoading, setIsLoading] = useState(false);

  // Overview & Lists
  const [overview, setOverview] = useState(null);
  const [shops, setShops] = useState([]);
  const [bannedDrugs, setBannedDrugs] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [complianceStream, setComplianceStream] = useState([]);

  // Filters
  const [shopSearch, setShopSearch] = useState('');
  const [shopStatusFilter, setShopStatusFilter] = useState('ALL');

  // Deep Shop Inspection Drawer State
  const [inspectedShopData, setInspectedShopData] = useState(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState(null);

  // New Prohibition Form State
  const [banDrugName, setBanDrugName] = useState('');
  const [banSalt, setBanSalt] = useState('');
  const [banType, setBanType] = useState('PROHIBITED_FDC');
  const [banBatchPattern, setBanBatchPattern] = useState('ALL_BATCHES');
  const [banGazetteRef, setBanGazetteRef] = useState('');
  const [banReason, setBanReason] = useState('');
  const [banNotificationMsg, setBanNotificationMsg] = useState(null);

  // Batch Tracer State
  const [batchQuery, setBatchQuery] = useState('NSQ-AZ-2024-99');
  const [batchResults, setBatchResults] = useState(null);
  const [isTracingBatch, setIsTracingBatch] = useState(false);

  const officerProfile = activeOfficer || {
    officer_name: "Dr. Kavitha Deshpande, M.Pharm",
    designation: "Assistant Drugs Controller & State FDA Inspector",
    badge_id: "FDA-KA-INSP-042",
    state_name: "Karnataka",
    department: "Karnataka State Drugs Control Department (FDA)"
  };

  const fetchAllFdaData = async () => {
    setIsLoading(true);
    try {
      const [ovRes, shopsRes, bansRes, alertsRes, logsRes] = await Promise.all([
        fetch('/api/fda/overview'),
        fetch(`/api/fda/shops?search=${encodeURIComponent(shopSearch)}&status=${shopStatusFilter}`),
        fetch('/api/fda/banned-drugs'),
        fetch('/api/fda/alerts'),
        fetch('/api/fda/compliance-stream')
      ]);

      const [ovData, shopsData, bansData, alertsData, logsData] = await Promise.all([
        ovRes.json(),
        shopsRes.json(),
        bansRes.json(),
        alertsRes.json(),
        logsRes.json()
      ]);

      if (ovData.success) setOverview(ovData.metrics);
      if (shopsData.success) setShops(shopsData.shops);
      if (bansData.success) setBannedDrugs(bansData.banned_drugs);
      if (alertsData.success) setAlerts(alertsData.alerts);
      if (logsData.success) setComplianceStream(logsData.logs);
    } catch (err) {
      console.error("Failed to fetch State FDA data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAllFdaData();
  }, [shopSearch, shopStatusFilter]);

  useEffect(() => {
    handleTraceBatch('NSQ-AZ-2024-99');
  }, []);

  // Open deep audit for a pharmacy
  const handleInspectShop = async (pharmacyId) => {
    setIsInspecting(true);
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/fda/shops/${pharmacyId}/audit`);
      const data = await res.json();
      if (data.success) {
        setInspectedShopData(data);
      }
    } catch (err) {
      console.error("Audit fetch error:", err);
    } finally {
      setIsInspecting(false);
    }
  };

  // Issue Enforcement Action on Pharmacy
  const handleShopAuditAction = async (pharmacyId, actionType, customNotes = '') => {
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/fda/shops/${pharmacyId}/audit-action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionType,
          notes: customNotes,
          officer_name: officerProfile.officer_name
        })
      });
      const data = await res.json();
      if (data.success) {
        setActionFeedback({ type: 'success', text: data.message });
        await handleInspectShop(pharmacyId);
        await fetchAllFdaData();
      } else {
        setActionFeedback({ type: 'error', text: data.error || "Action failed." });
      }
    } catch (err) {
      setActionFeedback({ type: 'error', text: "Server error executing enforcement action." });
    }
  };

  // Add New Banned Drug / NSQ Batch Alert
  const handleAddBannedDrug = async (e) => {
    e.preventDefault();
    setBanNotificationMsg(null);
    if (!banDrugName.trim() || !banReason.trim()) return;

    try {
      const res = await fetch('/api/fda/banned-drugs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drug_name: banDrugName,
          generic_salt: banSalt,
          ban_type: banType,
          batch_pattern: banBatchPattern,
          gazette_ref: banGazetteRef,
          reason: banReason,
          issued_by: `${officerProfile.officer_name} (${officerProfile.badge_id})`
        })
      });
      const data = await res.json();
      if (data.success) {
        setBanNotificationMsg(data.message);
        setBanDrugName('');
        setBanSalt('');
        setBanGazetteRef('');
        setBanReason('');
        setBanBatchPattern('ALL_BATCHES');
        await fetchAllFdaData();
      }
    } catch (err) {
      console.error("Add ban error:", err);
    }
  };

  // Revoke Ban Order
  const handleLiftBan = async (banId) => {
    try {
      const res = await fetch(`/api/fda/banned-drugs/${banId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setBanNotificationMsg(data.message);
        await fetchAllFdaData();
      }
    } catch (err) {
      console.error("Revoke ban error:", err);
    }
  };

  // Trace Batch Authenticity
  const handleTraceBatch = async (overrideQuery = batchQuery) => {
    if (!overrideQuery.trim()) return;
    setBatchQuery(overrideQuery);
    setIsTracingBatch(true);
    try {
      const res = await fetch('/api/fda/verify-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: overrideQuery })
      });
      const data = await res.json();
      if (data.success) {
        setBatchResults(data);
      }
    } catch (err) {
      console.error("Batch trace error:", err);
    } finally {
      setIsTracingBatch(false);
    }
  };

  // Resolve Alert
  const handleResolveAlert = async (alertId) => {
    try {
      const res = await fetch(`/api/fda/alerts/${alertId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ officer_name: officerProfile.officer_name })
      });
      const data = await res.json();
      if (data.success) {
        await fetchAllFdaData();
      }
    } catch (err) {
      console.error("Resolve alert error:", err);
    }
  };

  const renderStatusBadge = (status) => {
    switch (status) {
      case 'ACTIVE':
        return (
          <span className="clinical-badge bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> Compliant & Active
          </span>
        );
      case 'UNDER_INSPECTION':
        return (
          <span className="clinical-badge bg-amber-50 text-amber-800 border border-amber-300">
            <AlertTriangle className="w-3 h-3" /> Under Inspection
          </span>
        );
      case 'SHOW_CAUSE_ISSUED':
        return (
          <span className="clinical-badge bg-rose-50 text-rose-700 border border-rose-200">
            <ShieldAlert className="w-3 h-3" /> Show-Cause Issued
          </span>
        );
      case 'SUSPENDED':
        return (
          <span className="clinical-badge bg-slate-900 text-rose-300 border border-slate-800">
            <Ban className="w-3 h-3" /> License Suspended
          </span>
        );
      default:
        return (
          <span className="clinical-badge bg-slate-100 text-slate-700 border border-slate-200">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* State FDA Officer Header Banner */}
      <div className="clinical-card p-6 bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white border border-slate-800">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-teal-500/20 text-teal-300 rounded-full text-xs font-semibold border border-teal-500/30">
                <Landmark className="w-3.5 h-3.5 text-teal-400" />
                {officerProfile.department}
              </span>
              <span className="text-xs font-mono text-slate-300 bg-slate-800 px-2.5 py-0.5 rounded border border-slate-700">
                Badge ID: {officerProfile.badge_id}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              State FDA Regulatory & Medicine Authenticity Monitor
            </h1>

            <p className="text-xs text-slate-300 font-medium max-w-2xl">
              Officer in Charge: <strong className="text-white">{officerProfile.officer_name}</strong> ({officerProfile.designation}) • Real-time supervision of retail pharmacy Drug Licenses, authentic wholesaler batch sourcing, and prohibited drug enforcement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!activeOfficer && onOpenFdaAuth && (
              <button
                onClick={onOpenFdaAuth}
                className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Switch / Verify FDA Officer</span>
              </button>
            )}
            <button
              onClick={fetchAllFdaData}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Run Statewide Sweep</span>
            </button>
          </div>
        </div>

        {/* KPI Summary Grid */}
        {overview && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-5 mt-5 border-t border-slate-800">
            <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/80">
              <div className="text-[11px] font-semibold text-slate-400">Monitored Pharmacies</div>
              <div className="text-2xl font-bold text-white mt-0.5 flex items-baseline gap-2">
                <span>{overview.total_monitored_shops}</span>
                <span className="text-xs font-semibold text-emerald-400">
                  {overview.compliant_shops} compliant
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/80">
              <div className="text-[11px] font-semibold text-slate-400">Authentic Batch Score</div>
              <div className="text-2xl font-bold text-teal-300 mt-0.5 flex items-baseline gap-2">
                <span>{overview.statewide_authenticity_rate}%</span>
                <span className="text-xs font-medium text-slate-300">
                  {overview.authentic_batches}/{overview.total_batches_monitored} batches
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-800/60">
              <div className="text-[11px] font-semibold text-rose-300">Prohibited / NSQ Batches</div>
              <div className="text-2xl font-bold text-rose-400 mt-0.5 flex items-baseline gap-2">
                <span>{overview.prohibited_stock_batches + overview.suspect_nsq_batches}</span>
                <span className="text-xs font-medium text-rose-300">
                  in {overview.flagged_shops} shop(s)
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/80">
              <div className="text-[11px] font-semibold text-slate-400">Banned Drugs Registry</div>
              <div className="text-2xl font-bold text-amber-300 mt-0.5 flex items-baseline gap-2">
                <span>{overview.active_banned_drugs_count}</span>
                <span className="text-xs font-medium text-slate-300">
                  {overview.open_alerts_count} open alerts
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('shops_monitor')}
          className={`clinical-btn ${
            activeTab === 'shops_monitor'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>1. Monitored Pharmacies ({shops.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('banned_drugs')}
          className={`clinical-btn ${
            activeTab === 'banned_drugs'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Ban className="w-4 h-4 text-rose-500" />
          <span>2. Prohibited & Banned Drugs ({bannedDrugs.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('batch_tracer')}
          className={`clinical-btn ${
            activeTab === 'batch_tracer'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <QrCode className="w-4 h-4 text-teal-500" />
          <span>3. Medicine Authenticity Tracer</span>
        </button>

        <button
          onClick={() => setActiveTab('alerts_stream')}
          className={`clinical-btn ${
            activeTab === 'alerts_stream'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ShieldAlert className="w-4 h-4 text-amber-500" />
          <span>
            4. Violations & Schedule H/H1 Stream ({alerts.filter(a => a.status === 'OPEN').length})
          </span>
        </button>
      </div>

      {/* TAB 1: MONITORED PHARMACIES & DEEP SHOP AUDIT */}
      {activeTab === 'shops_monitor' && (
        <div className="space-y-5">
          {/* Search & Status Filters */}
          <div className="clinical-card p-4 bg-white flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={shopSearch}
                onChange={(e) => setShopSearch(e.target.value)}
                placeholder="Search pharmacy by name, Drug License No. (KA-BLR-DL-...), owner, or pincode..."
                className="clinical-input pl-10 text-xs sm:text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {[
                { key: 'ALL', label: 'All Shops' },
                { key: 'VIOLATIONS', label: 'Flagged Violations' },
                { key: 'ACTIVE', label: 'Compliant' },
                { key: 'SUSPENDED', label: 'Suspended' }
              ].map(f => (
                <button
                  key={f.key}
                  onClick={() => setShopStatusFilter(f.key)}
                  className={`px-3 py-1.5 rounded-lg border transition-colors ${
                    shopStatusFilter === f.key
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Shop List Column */}
            <div className={`${inspectedShopData ? 'lg:col-span-6' : 'lg:col-span-12'} grid grid-cols-1 ${inspectedShopData ? '' : 'md:grid-cols-2'} gap-4`}>
              {shops.map(shop => {
                const hasViolations = shop.prohibited_batches > 0 || shop.suspect_nsq_batches > 0;
                const isSelected = inspectedShopData?.shop?.id === shop.id;

                return (
                  <div
                    key={shop.id}
                    className={`clinical-card p-5 space-y-4 border-2 transition-all ${
                      isSelected
                        ? 'border-teal-600 ring-2 ring-teal-500/20'
                        : hasViolations || shop.fda_status === 'SUSPENDED'
                        ? 'border-rose-200 bg-rose-50/20'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{shop.store_name}</h3>
                          {renderStatusBadge(shop.fda_status)}
                        </div>
                        <div className="text-xs text-slate-500 font-medium">
                          DL No: <span className="font-mono font-semibold text-slate-700">{shop.license_number}</span> • Owner: {shop.owner_name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {shop.address} (PIN: {shop.pincode})
                        </div>
                      </div>
                    </div>

                    {/* Authenticity Score Bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-slate-600">Authentic Batch Verification</span>
                        <span className={shop.authenticity_rate === 100 ? 'text-emerald-700' : 'text-rose-700'}>
                          {shop.authenticity_rate}% ({shop.authentic_batches}/{shop.total_batches} verified)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            shop.authenticity_rate === 100
                              ? 'bg-emerald-500'
                              : shop.authenticity_rate >= 80
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                          }`}
                          style={{ width: `${shop.authenticity_rate}%` }}
                        />
                      </div>
                    </div>

                    {/* Violation Callout or Clear Status */}
                    {hasViolations ? (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                        <div className="font-bold flex items-center gap-1.5 text-rose-900">
                          <ShieldAlert className="w-4 h-4 text-rose-600" />
                          <span>
                            {shop.prohibited_batches > 0 && `${shop.prohibited_batches} Prohibited Drug(s) `}
                            {shop.suspect_nsq_batches > 0 && `${shop.suspect_nsq_batches} Suspect NSQ Batch(es)`}
                          </span>
                        </div>
                        <div className="text-[11px] text-rose-700">{shop.fda_notes}</div>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                        <span>{shop.fda_notes || "All stocked medicines verified authentic."}</span>
                        <span className="font-mono font-semibold text-teal-700 shrink-0 ml-2">
                          {shop.schedule_h_logs_count} H/H1 logs
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="text-[11px] text-slate-400">
                        Total Shelf Stock: <strong className="text-slate-700">{shop.total_units} units</strong>
                      </span>
                      <button
                        onClick={() => handleInspectShop(shop.id)}
                        className="clinical-btn-slate py-1.5 px-3 text-xs"
                      >
                        <Eye className="w-3.5 h-3.5 text-teal-400" />
                        <span>Inspect Stock & Enforce</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Deep Inspection Drawer / Panel */}
            {inspectedShopData && (
              <div className="lg:col-span-6 clinical-card p-5 bg-white border-2 border-teal-600 space-y-5 sticky top-24">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-teal-700 tracking-wider">
                      State FDA Live Audit Inspection
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">
                      {inspectedShopData.shop.store_name}
                    </h3>
                    <div className="text-xs text-slate-500 font-mono">
                      DL: {inspectedShopData.shop.license_number} • {inspectedShopData.shop.phone}
                    </div>
                  </div>
                  <button
                    onClick={() => setInspectedShopData(null)}
                    className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {actionFeedback && (
                  <div className={`p-3 rounded-lg text-xs font-semibold flex items-center gap-2 ${
                    actionFeedback.type === 'success'
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border border-rose-200 text-rose-800'
                  }`}>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{actionFeedback.text}</span>
                  </div>
                )}

                {/* Enforcement Action Buttons */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-teal-600" />
                    <span>FDA Enforcement Controls</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(inspectedShopData.shop.prohibited_batches > 0 || inspectedShopData.shop.suspect_nsq_batches > 0) && (
                      <button
                        onClick={() => handleShopAuditAction(inspectedShopData.shop.id, 'CONFISCATE_PROHIBITED')}
                        className="clinical-btn-danger py-1.5 px-3 text-xs"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Seize & Confiscate Flagged Stock</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleShopAuditAction(inspectedShopData.shop.id, 'ISSUE_SHOWCAUSE')}
                      className="clinical-btn bg-amber-500 hover:bg-amber-600 text-slate-900 py-1.5 px-3 text-xs"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Issue Show-Cause Notice</span>
                    </button>

                    {inspectedShopData.shop.fda_status !== 'SUSPENDED' ? (
                      <button
                        onClick={() => handleShopAuditAction(inspectedShopData.shop.id, 'SUSPEND_LICENSE')}
                        className="clinical-btn bg-slate-900 hover:bg-slate-800 text-rose-300 py-1.5 px-3 text-xs"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Suspend License</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => handleShopAuditAction(inspectedShopData.shop.id, 'REINSTATE_LICENSE')}
                        className="clinical-btn bg-emerald-600 hover:bg-emerald-700 text-white py-1.5 px-3 text-xs"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Reinstate License</span>
                      </button>
                    )}

                    {inspectedShopData.shop.fda_status !== 'ACTIVE' && inspectedShopData.shop.prohibited_batches === 0 && inspectedShopData.shop.suspect_nsq_batches === 0 && (
                      <button
                        onClick={() => handleShopAuditAction(inspectedShopData.shop.id, 'CLEAR_COMPLIANCE')}
                        className="clinical-btn bg-emerald-600 hover:bg-emerald-700 text-white py-1.5 px-3 text-xs"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Clean & Active</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Shop Inventory Table */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-800">
                    Active Medicine Batches on Shelf ({inspectedShopData.inventory.length})
                  </div>
                  <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 sticky top-0">
                        <tr>
                          <th className="p-2.5">Medicine & Salt</th>
                          <th className="p-2.5">Batch / Supplier</th>
                          <th className="p-2.5">Authenticity Verdict</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {inspectedShopData.inventory.map(item => (
                          <tr
                            key={item.id}
                            className={!item.is_authentic ? 'bg-rose-50/70' : 'hover:bg-slate-50'}
                          >
                            <td className="p-2.5">
                              <div className="font-bold text-slate-900">{item.medicine?.brand_name}</div>
                              <div className="text-[10px] text-slate-500">
                                {item.medicine?.generic_salt} • Qty: {item.stock_quantity}
                              </div>
                            </td>
                            <td className="p-2.5">
                              <div className="font-mono font-semibold text-slate-800">{item.batch_no}</div>
                              <div className="text-[10px] text-slate-500 truncate max-w-[140px]">
                                {item.wholesaler_dl}
                              </div>
                            </td>
                            <td className="p-2.5">
                              {item.is_prohibited ? (
                                <span className="clinical-badge bg-rose-100 text-rose-800 border border-rose-300 text-[10px]">
                                  <Ban className="w-3 h-3" /> PROHIBITED DRUG
                                </span>
                              ) : item.is_suspect_nsq ? (
                                <span className="clinical-badge bg-amber-100 text-amber-900 border border-amber-300 text-[10px]">
                                  <AlertTriangle className="w-3 h-3" /> SUSPECT NSQ
                                </span>
                              ) : (
                                <span className="clinical-badge bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                                  <CheckCircle2 className="w-3 h-3" /> AUTHENTIC
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PROHIBITED & BANNED DRUGS REGISTRY */}
      {activeTab === 'banned_drugs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Issue New Ban Notification */}
          <div className="lg:col-span-4 clinical-card p-5 bg-white space-y-4">
            <div className="space-y-1 pb-2 border-b border-slate-100">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-rose-50 text-rose-700 rounded-full text-[11px] font-bold border border-rose-200">
                <Ban className="w-3 h-3" /> State Gazette Enforcement
              </div>
              <h3 className="text-base font-bold text-slate-900">
                Prohibit Drug or Flag Spurious Batch
              </h3>
              <p className="text-[11px] text-slate-500">
                Adding an item immediately runs a statewide sweep across all licensed shops and blocks customer sales.
              </p>
            </div>

            {banNotificationMsg && (
              <div className="p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs font-semibold text-teal-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                <span>{banNotificationMsg}</span>
              </div>
            )}

            <form onSubmit={handleAddBannedDrug} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Drug / Brand Name *
                </label>
                <input
                  type="text"
                  value={banDrugName}
                  onChange={(e) => setBanDrugName(e.target.value)}
                  placeholder="e.g. Dolo 650 (Batch X) or Codeine Syrup"
                  className="clinical-input text-xs"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Generic Chemical Salt
                </label>
                <input
                  type="text"
                  value={banSalt}
                  onChange={(e) => setBanSalt(e.target.value)}
                  placeholder="e.g. Codeine Phosphate + Chlorpheniramine"
                  className="clinical-input text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Classification
                  </label>
                  <select
                    value={banType}
                    onChange={(e) => setBanType(e.target.value)}
                    className="clinical-input text-xs"
                  >
                    <option value="PROHIBITED_FDC">Prohibited FDC</option>
                    <option value="PROHIBITED_MOLECULE">Banned Molecule</option>
                    <option value="NSQ_SPURIOUS_BATCH">NSQ / Spurious Batch</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Batch Scope
                  </label>
                  <input
                    type="text"
                    value={banBatchPattern}
                    onChange={(e) => setBanBatchPattern(e.target.value)}
                    placeholder="ALL_BATCHES or Batch #"
                    className="clinical-input text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Gazette / Lab Notification Ref
                </label>
                <input
                  type="text"
                  value={banGazetteRef}
                  onChange={(e) => setBanGazetteRef(e.target.value)}
                  placeholder="e.g. CDSCO G.S.R. 588(E)"
                  className="clinical-input text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Clinical / Legal Prohibition Reason *
                </label>
                <textarea
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  rows={2}
                  placeholder="Reason not allowed to sell..."
                  className="clinical-input text-xs resize-none"
                  required
                />
              </div>

              <button type="submit" className="w-full clinical-btn-danger py-2 text-xs">
                <Plus className="w-4 h-4" />
                <span>Issue Ban Order & Sweep All Shops</span>
              </button>
            </form>
          </div>

          {/* Right: Active Blacklist */}
          <div className="lg:col-span-8 space-y-3">
            {bannedDrugs.map(ban => (
              <div key={ban.id} className="clinical-card p-5 bg-white border-l-4 border-l-rose-600 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="clinical-badge bg-rose-100 text-rose-800 border border-rose-200">
                        {ban.ban_type.replace(/_/g, ' ')}
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                        {ban.gazette_ref}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        Scope: <strong>{ban.batch_pattern}</strong>
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-slate-900">{ban.drug_name}</h4>
                    <div className="text-xs text-teal-800 font-semibold">{ban.generic_salt}</div>
                  </div>

                  <button
                    onClick={() => handleLiftBan(ban.id)}
                    className="clinical-btn-secondary py-1 px-2.5 text-xs shrink-0"
                    title="Revoke Prohibition Order"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-slate-500" />
                    <span>Revoke Order</span>
                  </button>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
                  {ban.reason}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                  <span className="text-[11px] text-slate-400">Issued by: {ban.issued_by}</span>
                  {ban.affected_shops_count > 0 ? (
                    <div className="flex items-center gap-2">
                      <span className="clinical-badge bg-rose-600 text-white">
                        Detected in {ban.affected_shops_count} shop(s) ({ban.total_seizable_units} units)
                      </span>
                      {ban.affected_shops.map(s => (
                        <button
                          key={s.id}
                          onClick={() => {
                            setActiveTab('shops_monitor');
                            handleInspectShop(s.id);
                          }}
                          className="text-xs font-bold text-teal-700 hover:underline"
                        >
                          Inspect {s.store_name} →
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="clinical-badge bg-emerald-50 text-emerald-700 border border-emerald-200">
                      0 Shops Currently Holding Stock
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: AUTHENTIC MEDICINE & BATCH TRACER */}
      {activeTab === 'batch_tracer' && (
        <div className="clinical-card p-6 bg-white space-y-5">
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-5 h-5 text-teal-600" />
              <span>CDSCO & State FDA Batch Authenticity Verification</span>
            </h3>
            <p className="text-xs text-slate-500">
              Verify whether any medicine batch stocked across retail pharmacies originates from licensed pharmaceutical wholesalers or matches counterfeit / NSQ alerts.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={batchQuery}
                onChange={(e) => setBatchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleTraceBatch(batchQuery)}
                placeholder="Enter Batch No. (e.g. NSQ-AZ-2024-99, AG-9021), Drug Name, or License ID..."
                className="clinical-input pl-10 font-mono text-xs sm:text-sm"
              />
            </div>
            <button
              onClick={() => handleTraceBatch(batchQuery)}
              disabled={isTracingBatch}
              className="clinical-btn-primary px-5 text-xs"
            >
              <span>{isTracingBatch ? "Tracing Ledger..." : "Verify Authenticity"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-semibold">Quick Batch Audit Lookups:</span>
            {[
              { code: 'NSQ-AZ-2024-99', label: 'NSQ-AZ-2024-99 (Spurious Azithral)' },
              { code: 'NIM-PED-404', label: 'NIM-PED-404 (Prohibited FDC)' },
              { code: 'AG-9021', label: 'AG-9021 (Authentic Augmentin)' },
              { code: 'DL-4412', label: 'DL-4412 (Authentic Dolo 650)' }
            ].map(preset => (
              <button
                key={preset.code}
                onClick={() => handleTraceBatch(preset.code)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-800 border border-slate-200 font-mono text-[11px] font-semibold transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {batchResults && (
            <div className="space-y-3 pt-2">
              {batchResults.direct_ban_match && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-3">
                  <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-rose-900">
                      BLACKLIST HIT: {batchResults.direct_ban_match.drug_name} ({batchResults.direct_ban_match.gazette_ref})
                    </div>
                    <div className="text-rose-700">{batchResults.direct_ban_match.reason}</div>
                  </div>
                </div>
              )}

              {batchResults.batches.length === 0 ? (
                <div className="p-6 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500">
                  No retail shop batches matched "{batchResults.query}".
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {batchResults.batches.map(b => (
                    <div
                      key={b.inventory_id}
                      className={`p-4 rounded-xl border space-y-2 ${
                        b.is_authentic
                          ? 'bg-emerald-50/40 border-emerald-200'
                          : 'bg-rose-50/70 border-rose-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 text-sm">{b.medicine_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {b.manufacturer} • {b.generic_salt}
                          </div>
                        </div>
                        {b.is_authentic ? (
                          <span className="clinical-badge bg-emerald-100 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3" /> Verified Authentic
                          </span>
                        ) : (
                          <span className="clinical-badge bg-rose-600 text-white">
                            <ShieldAlert className="w-3 h-3" /> {b.authenticity_status}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-white p-2.5 rounded-lg border border-slate-200">
                        <div>
                          <div className="text-[10px] text-slate-400 font-bold uppercase">Batch Number</div>
                          <div className="font-mono font-bold text-slate-900">{b.batch_no}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400 font-bold uppercase">Wholesaler DL</div>
                          <div className="font-mono text-[11px] text-slate-700 truncate">{b.wholesaler_dl}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400 font-bold uppercase">Holding Pharmacy</div>
                          <div className="font-semibold text-slate-800 truncate">{b.store_name}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400 font-bold uppercase">Shelf Stock / Expiry</div>
                          <div className="text-slate-700">{b.stock_quantity} units • {b.expiry_date}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ENFORCEMENT ALERTS & STATEWIDE SCHEDULE H/H1 STREAM */}
      {activeTab === 'alerts_stream' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Open Violation Alerts */}
          <div className="lg:col-span-6 clinical-card p-5 bg-white space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-600" />
              <span>Active FDA Violation & Enforcement Alerts</span>
            </h3>

            <div className="space-y-3">
              {alerts.map(alert => (
                <div
                  key={alert.id}
                  className={`p-4 rounded-xl border space-y-2 ${
                    alert.status === 'OPEN'
                      ? 'bg-rose-50/60 border-rose-200'
                      : 'bg-slate-50 border-slate-200 opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className={`clinical-badge text-[10px] ${
                          alert.status === 'OPEN'
                            ? 'bg-rose-600 text-white'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {alert.status}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500">{alert.license_number}</span>
                      </div>
                      <div className="font-bold text-slate-900 text-sm">{alert.store_name}</div>
                      <div className="text-xs font-semibold text-rose-800">
                        {alert.drug_name} (Batch: {alert.batch_no})
                      </div>
                    </div>

                    {alert.status === 'OPEN' && (
                      <div className="flex flex-col gap-1.5 shrink-0">
                        <button
                          onClick={() => {
                            setActiveTab('shops_monitor');
                            handleInspectShop(alert.pharmacy_id);
                          }}
                          className="clinical-btn-slate py-1 px-2.5 text-[11px]"
                        >
                          Inspect Shop
                        </button>
                        <button
                          onClick={() => handleResolveAlert(alert.id)}
                          className="clinical-btn-secondary py-1 px-2.5 text-[11px]"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{alert.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Statewide Schedule H / H1 Dispensing Stream */}
          <div className="lg:col-span-6 clinical-card p-5 bg-white space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-teal-600" />
              <span>Statewide Schedule H / H1 Dispensing Audit Stream</span>
            </h3>
            <p className="text-xs text-slate-500">
              Immutable prescription & registered doctor verification trail synced across all monitored pharmacies.
            </p>

            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {complianceStream.map(log => (
                <div key={log.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{log.store_name}</span>
                    <span className="clinical-badge bg-teal-50 text-teal-800 border border-teal-200 text-[10px]">
                      {log.schedule_category}
                    </span>
                  </div>
                  <div className="text-slate-700 font-medium">
                    Dispensed: <strong>{log.drug_names?.join(', ')}</strong>
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1">
                    <span>Patient: {log.patient_name}</span>
                    <span>•</span>
                    <span>Doctor: {log.doctor_name}</span>
                    <span>•</span>
                    <span>Chemist: {log.verified_by_chemist}</span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    DL: {log.license_number} • Rx ID: {log.rx_id} • {new Date(log.verified_at).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
