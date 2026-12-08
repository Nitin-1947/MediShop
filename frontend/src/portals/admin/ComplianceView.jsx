import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Plus,
  Trash2,
  Activity,
  RefreshCw
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

export default function ComplianceView() {
  const [compliance, setCompliance] = useState(null);
  const [aiAudit, setAiAudit] = useState(null);
  const [bannedDrugs, setBannedDrugs] = useState([]);
  const [actionMsg, setActionMsg] = useState(null);

  // Add banned drug form
  const [banName, setBanName] = useState('');
  const [banSalt, setBanSalt] = useState('');
  const [banReason, setBanReason] = useState('');
  const [banGazette, setBanGazette] = useState('');

  const loadCompliance = async () => {
    try {
      const [compData, banData, aiData] = await Promise.all([
        apiFetch('/api/admin/compliance'),
        apiFetch('/api/admin/banned-drugs'),
        apiFetch('/api/admin/ai-audit')
      ]);
      setCompliance(compData);
      setBannedDrugs(banData.banned_drugs || []);
      setAiAudit(aiData);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadCompliance();
  }, []);

  const handleConfiscate = async (shopId) => {
    setActionMsg(null);
    try {
      const data = await apiFetch(`/api/admin/shops/${shopId}/confiscate`, { method: 'POST' });
      setActionMsg(data.message);
      await loadCompliance();
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddBan = async (e) => {
    e.preventDefault();
    if (!banName.trim() || !banReason.trim()) return;
    try {
      await apiFetch('/api/admin/banned-drugs', {
        method: 'POST',
        body: JSON.stringify({
          drug_name: banName,
          generic_salt: banSalt,
          gazette_ref: banGazette,
          reason: banReason
        })
      });
      setBanName('');
      setBanSalt('');
      setBanReason('');
      setBanGazette('');
      setActionMsg('Prohibition order added to banned registry.');
      await loadCompliance();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteBan = async (id) => {
    try {
      await apiFetch(`/api/admin/banned-drugs/${id}`, { method: 'DELETE' });
      await loadCompliance();
    } catch (err) {
      console.error(err);
    }
  };

  const summary = compliance?.summary || {};

  return (
    <div className="space-y-6">
      {actionMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{actionMsg}</span>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="clinical-card p-4 bg-white">
          <div className="text-xs font-semibold text-slate-500">Verified Active Shops</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{summary.verified_shops || 0} / {summary.total_shops || 0}</div>
          <div className="text-[11px] text-amber-700 font-semibold mt-0.5">{summary.pending_shops || 0} awaiting verification</div>
        </div>
        <div className="clinical-card p-4 bg-white border-rose-200">
          <div className="text-xs font-semibold text-rose-700">Expired Batches Flagged</div>
          <div className="text-2xl font-bold text-rose-600 mt-1">{summary.expired_batches_count || 0}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active shelves past expiry</div>
        </div>
        <div className="clinical-card p-4 bg-white border-rose-200">
          <div className="text-xs font-semibold text-rose-700">Prohibited / NSQ Batches</div>
          <div className="text-2xl font-bold text-rose-600 mt-1">{summary.prohibited_batches_count || 0}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Banned or spurious stock</div>
        </div>
        <div className="clinical-card p-4 bg-white">
          <div className="text-xs font-semibold text-slate-500">Immutable Compliance Logs</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{summary.total_compliance_logs || 0}</div>
          <button onClick={loadCompliance} className="text-[11px] font-bold text-teal-700 hover:underline mt-0.5 flex items-center gap-1">
            <RefreshCw className="w-3 h-3" /> Refresh Audit
          </button>
        </div>
      </div>

      {/* AI Health Assistant Regulatory Audit Strip */}
      {aiAudit && (
        <div className="clinical-card p-4 bg-slate-900 text-white border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase text-teal-300 tracking-wider">
              AI Symptom Assistant Audit (Telemedicine & CDSCO Guardrails)
            </div>
            <div className="text-xs text-slate-300">
              Sessions: <strong className="text-white">{aiAudit.audit_summary.total_chat_sessions}</strong> •
              OTC Suggestions: <strong className="text-white">{aiAudit.audit_summary.total_otc_recommendations}</strong> •
              Red-Flag / Doctor Escalations: <strong className="text-amber-300">{aiAudit.audit_summary.escalated_sessions_count}</strong> •
              Doctor Consult Tickets: <strong className="text-teal-300">{aiAudit.audit_summary.doctor_consults_count}</strong>
            </div>
          </div>
          <span className={`clinical-badge shrink-0 ${
            aiAudit.audit_summary.zero_schedule_h_h1_x_verified
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'bg-rose-600 text-white'
          }`}>
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {aiAudit.audit_summary.non_otc_schedule_violations} Schedule H/H1/X AI Violations Verified
            </span>
          </span>
        </div>
      )}

      {/* Flagged Expired Batches + Prohibited Stock + Schedule H1 High Volume */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="clinical-card p-5 bg-white space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-600" />
            <span>Expired & Prohibited Stock Violations</span>
          </h3>

          {[...(compliance?.flagged_expired_batches || []), ...(compliance?.flagged_prohibited_batches || [])].length === 0 ? (
            <div className="p-6 text-center text-xs text-emerald-700 bg-emerald-50 rounded-xl border border-emerald-200">
              All monitored pharmacies have zero expired or prohibited batches!
            </div>
          ) : (
            <div className="space-y-2.5">
              {compliance?.flagged_expired_batches?.map(item => (
                <div key={item.inventory_id} className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-300 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-amber-950">EXPIRED BATCH: {item.brand_name} ({item.batch_no})</div>
                    <div className="text-amber-800">{item.shop_name} • Expired {item.days_expired}d ago ({item.expiry_date})</div>
                  </div>
                  <button onClick={() => handleConfiscate(item.shop_id)} className="clinical-btn-danger py-1.5 px-3 text-xs shrink-0">
                    Confiscate
                  </button>
                </div>
              ))}

              {compliance?.flagged_prohibited_batches?.map(item => (
                <div key={item.inventory_id} className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-rose-950">{item.authenticity_status}: {item.brand_name} ({item.batch_no})</div>
                    <div className="text-rose-800">{item.shop_name} • {item.reason}</div>
                  </div>
                  <button onClick={() => handleConfiscate(item.shop_id)} className="clinical-btn-danger py-1.5 px-3 text-xs shrink-0">
                    Confiscate
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* High Volume Schedule H1 Sales Flag */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-teal-600" />
              <span>Schedule H1 High-Volume Sales Monitor</span>
            </div>
            {compliance?.high_volume_h1_shops?.map(s => (
              <div key={s.shop_id} className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                s.flagged_spike ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'
              }`}>
                <div>
                  <div className="font-bold text-slate-900">{s.shop_name} <span className="font-mono text-[11px] text-slate-500">({s.drug_license_no})</span></div>
                  <div className="text-[11px] text-slate-600">{s.latest_note}</div>
                </div>
                {s.flagged_spike ? (
                  <span className="clinical-badge bg-amber-500 text-slate-900 text-[10px]">H1 SPIKE ALERT</span>
                ) : (
                  <span className="clinical-badge bg-teal-50 text-teal-800 text-[10px]">{s.h1_events_count} H1 logs</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Banned Drugs Blacklist + Immutable Audit Log */}
        <div className="space-y-6">
          <div className="clinical-card p-5 bg-white space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Ban className="w-5 h-5 text-rose-600" />
              <span>Prohibited / Not-Allowed-to-Sell Drugs Registry</span>
            </h3>

            <form onSubmit={handleAddBan} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 bg-slate-50 rounded-xl border border-slate-200">
              <input
                type="text"
                value={banName}
                onChange={(e) => setBanName(e.target.value)}
                placeholder="Banned Drug Name *"
                className="clinical-input text-xs"
                required
              />
              <input
                type="text"
                value={banGazette}
                onChange={(e) => setBanGazette(e.target.value)}
                placeholder="Gazette Ref (e.g. G.S.R. 212)"
                className="clinical-input text-xs font-mono"
              />
              <input
                type="text"
                value={banSalt}
                onChange={(e) => setBanSalt(e.target.value)}
                placeholder="Generic Salt"
                className="clinical-input text-xs"
              />
              <input
                type="text"
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Prohibition Reason *"
                className="clinical-input text-xs"
                required
              />
              <button type="submit" className="sm:col-span-2 clinical-btn-danger py-1.5 text-xs">
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Prohibited Drugs Registry</span>
              </button>
            </form>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {bannedDrugs.map(b => (
                <div key={b.id} className="p-2.5 rounded-lg bg-rose-50/50 border border-rose-200 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{b.drug_name} <span className="font-mono text-[10px] text-rose-700">({b.gazette_ref})</span></div>
                    <div className="text-[11px] text-slate-600">{b.reason}</div>
                  </div>
                  <button onClick={() => handleDeleteBan(b.id)} className="p-1.5 text-slate-500 hover:text-rose-600">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Compliance Logs Stream */}
          <div className="clinical-card p-5 bg-white space-y-3">
            <h3 className="text-base font-bold text-slate-900">Immutable Compliance Audit Stream</h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {compliance?.compliance_logs?.map(log => (
                <div key={log.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{log.shop_name}</span>
                    <span className={`clinical-badge text-[10px] ${
                      log.severity === 'CRITICAL'
                        ? 'bg-rose-600 text-white'
                        : log.severity === 'WARNING'
                        ? 'bg-amber-400 text-slate-900'
                        : 'bg-teal-50 text-teal-800 border border-teal-200'
                    }`}>
                      {log.event_type}
                    </span>
                  </div>
                  <p className="text-slate-600">{log.notes}</p>
                  <div className="text-[10px] font-mono text-slate-400">{new Date(log.created_at).toLocaleString()}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
