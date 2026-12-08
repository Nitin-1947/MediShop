import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  ShieldAlert,
  Stethoscope,
  MapPin,
  ShoppingBag,
  Sparkles,
  CheckCircle2,
  X,
  Minimize2,
  AlertTriangle,
  Info,
  ArrowRight
} from 'lucide-react';
import { DoctorCartoonMascot } from '../../components/CartoonMascots';
import { apiFetch, getStoredSession } from '../../utils/api';

const QUICK_START_CHIPS = [
  { label: 'Fever & Body Ache', message: 'Fever & Body Ache', patch: { symptom: 'fever' } },
  { label: 'Cold & Flu', message: 'Cold & Flu', patch: { symptom: 'cold' } },
  { label: 'Headache', message: 'Mild Headache', patch: { symptom: 'headache' } },
  { label: 'Acidity / Gas', message: 'Acidity / Gas', patch: { symptom: 'acidity' } },
  { label: 'Consult a Doctor', message: 'Consult a Doctor', patch: {} }
];

export default function SymptomAssistant({
  variant = 'page', // 'page' | 'widget'
  radiusKm = 5,
  onAddOtcItemsToBasket,
  onNavigate
}) {
  const [isOpen, setIsOpen] = useState(variant === 'page');
  const [sessionId, setSessionId] = useState(null);
  const [triageSummary, setTriageSummary] = useState({});
  const [escalated, setEscalated] = useState(false);
  const [consultTicket, setConsultTicket] = useState(null);

  const [messages, setMessages] = useState([
    {
      id: 'welcome-bot',
      sender: 'bot',
      message_text:
        'Hello! I am your Medishop Connect Health Assistant. I can help find safe Over-the-Counter (OTC) options at nearby verified pharmacies for common adult ailments (fever, cold/flu, mild headache, acidity), or connect you to a doctor when needed.\n\nSelect a symptom below or describe how you feel:',
      quick_replies: QUICK_START_CHIPS,
      suggested_cards: []
    }
  ]);

  const [inputText, setInputText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingBubble, setStreamingBubble] = useState('');
  const [activeToolName, setActiveToolName] = useState(null);
  const [consultLoading, setConsultLoading] = useState(false);

  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingBubble, isOpen]);

  const handleSend = async (customText = null, triagePatch = {}) => {
    const textToSend = (customText !== null ? customText : inputText).trim();
    if (!textToSend && Object.keys(triagePatch).length === 0) return;
    if (isStreaming) return;

    if (customText === null) setInputText('');

    const userMsg = {
      id: `local-u-${Date.now()}`,
      sender: 'user',
      message_text: textToSend
    };
    setMessages(prev => [...prev, userMsg]);
    setIsStreaming(true);
    setStreamingBubble('');
    setActiveToolName(null);

    try {
      const token = getStoredSession()?.token;
      const response = await fetch('/api/chat/triage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          session_id: sessionId,
          message: textToSend,
          triage_patch: triagePatch,
          radius_km: radiusKm,
          stream: true
        })
      });

      if (!response.ok || !response.body) {
        throw new Error('Failed to connect to triage assistant.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('event: ')) {
            currentEvent = line.slice(7).trim();
          } else if (line.startsWith('data: ')) {
            const payload = JSON.parse(line.slice(6));
            if (currentEvent === 'tool_call') {
              setActiveToolName(payload.name);
            } else if (currentEvent === 'token') {
              setStreamingBubble(prev => prev + payload.chunk);
            } else if (currentEvent === 'done') {
              setSessionId(payload.session_id);
              setTriageSummary(payload.triage_summary || {});
              setEscalated(Boolean(payload.escalated_to_doctor));
              setMessages(prev => [...prev, payload.message]);
              setStreamingBubble('');
              setActiveToolName(null);
            }
          }
        }
      }
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'bot',
          message_text: 'Unable to reach triage assistant right now. Please try again or consult a physician directly.'
        }
      ]);
      setStreamingBubble('');
    } finally {
      setIsStreaming(false);
    }
  };

  const handleRequestDoctorConsult = async () => {
    setConsultLoading(true);
    try {
      const data = await apiFetch('/api/chat/consult', {
        method: 'POST',
        body: JSON.stringify({
          session_id: sessionId,
          symptoms_summary: triageSummary?.symptom
            ? `Symptom: ${triageSummary.symptom}, Age: ${triageSummary.age_group || 'Unspecified'}, Weight: ${triageSummary.weight_kg || 'Unspecified'}, Duration: ${triageSummary.duration_severity || 'Unspecified'}, Conditions (Diabetes/BP/Disease): ${triageSummary.chronic_conditions || 'Unspecified'}`
            : 'Red-flag / patient-requested physician consultation'
        })
      });
      setConsultTicket(data.consult);
      setEscalated(true);
      setMessages(prev => [
        ...prev,
        {
          id: `doc-${Date.now()}`,
          sender: 'doctor',
          message_text: `Consultation ticket #${data.consult.id} created (Status: REQUESTED). A registered doctor will review your triage summary shortly.`
        }
      ]);
    } catch (err) {
      console.error(err);
    } finally {
      setConsultLoading(false);
    }
  };

  const handleFindNearestShop = async (medicineId) => {
    try {
      const data = await apiFetch('/api/chat/basket-add', {
        method: 'POST',
        body: JSON.stringify({ medicine_ids: [medicineId] })
      });
      if (data.added_items?.length > 0 && onAddOtcItemsToBasket) {
        onAddOtcItemsToBasket(data.added_items);
      }
      if (variant === 'widget') setIsOpen(false);
      if (onNavigate) onNavigate('/basket');
    } catch (err) {
      console.error(err);
    }
  };

  const handleNewChat = () => {
    setSessionId(null);
    setTriageSummary({});
    setEscalated(false);
    setConsultTicket(null);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        sender: 'bot',
        message_text: 'Started a fresh OTC symptom triage session. How can I assist you today?',
        quick_replies: QUICK_START_CHIPS,
        suggested_cards: []
      }
    ]);
  };

  const chatBody = (
    <div className={`flex flex-col bg-white ${variant === 'page' ? 'clinical-card h-[680px]' : 'h-[540px]'}`}>
      {/* Header */}
      <div className="p-4 bg-gradient-to-r from-teal-800 via-slate-900 to-teal-900 text-white rounded-t-xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <DoctorCartoonMascot size={42} className="shrink-0 drop-shadow-sm" />
          <div>
            <div className="text-sm font-bold flex items-center gap-1.5">
              <span>AI Health & OTC Assistant</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-400/30">
                OTC ONLY
              </span>
            </div>
            <div className="text-[11px] text-slate-300">
              CDSCO & Telemedicine Compliant Triage
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleNewChat}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 border border-slate-700"
          >
            Reset
          </button>
          {variant === 'widget' && (
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              aria-label="Minimize assistant"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Persistent Disclaimer Banner */}
      <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 text-[11px] text-slate-600 font-medium flex items-center gap-1.5">
        <Info className="w-3.5 h-3.5 text-teal-700 shrink-0" />
        <span>AI Health Guide for general OTC information only—not a medical diagnosis.</span>
      </div>

      {/* 5-Step Safety Triage Checklist Status Strip */}
      <div className="px-4 py-2 bg-teal-50/50 border-b border-slate-200 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
        <span className="text-slate-500 uppercase tracking-wider mr-0.5">Triage:</span>
        <span className={`px-2 py-0.5 rounded-full border ${triageSummary.age_group ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-500 border-slate-200'}`}>
          1. Age {triageSummary.age_group ? '✓' : 'Pending'}
        </span>
        <span className={`px-2 py-0.5 rounded-full border ${triageSummary.weight_kg ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-500 border-slate-200'}`}>
          2. Weight {triageSummary.weight_kg ? `(${triageSummary.weight_kg}) ✓` : 'Pending'}
        </span>
        <span className={`px-2 py-0.5 rounded-full border ${triageSummary.duration_severity ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-500 border-slate-200'}`}>
          3. Duration {triageSummary.duration_severity ? '✓' : 'Pending'}
        </span>
        <span className={`px-2 py-0.5 rounded-full border ${triageSummary.chronic_conditions ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-500 border-slate-200'}`}>
          4. Diabetes/BP/Disease {triageSummary.chronic_conditions ? '✓' : 'Pending'}
        </span>
        <span className={`px-2 py-0.5 rounded-full border ${triageSummary.allergies_conditions ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-white text-slate-500 border-slate-200'}`}>
          5. Allergies {triageSummary.allergies_conditions ? '✓' : 'Pending'}
        </span>
      </div>

      {/* Chat Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
        {messages.map(msg => (
          <div key={msg.id} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'} space-y-2`}>
            <div
              className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-line ${
                msg.sender === 'user'
                  ? 'bg-teal-600 text-white rounded-br-sm'
                  : msg.sender === 'doctor'
                  ? 'bg-emerald-50 border border-emerald-300 text-emerald-950 rounded-bl-sm'
                  : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-xs'
              }`}
            >
              {msg.message_text}
            </div>

            {/* Red Flag Escalation Banner */}
            {msg.red_flag_alert && (
              <div className="w-full max-w-[92%] p-3.5 bg-rose-50 border-2 border-rose-300 rounded-xl space-y-2.5 text-xs">
                <div className="flex items-start gap-2 text-rose-900 font-bold">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>Red-Flag Escalation Triggered: OTC Suggestions Disabled</span>
                </div>
                <p className="text-rose-800 text-[11px]">{msg.red_flag_alert.reason}</p>
                {!consultTicket && (
                  <button
                    onClick={handleRequestDoctorConsult}
                    disabled={consultLoading}
                    className="clinical-btn-danger py-1.5 px-3.5 text-xs"
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    <span>{consultLoading ? 'Connecting...' : 'Consult a Doctor'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Structured OTC Medicine Suggestion Cards */}
            {msg.suggested_cards && msg.suggested_cards.length > 0 && (
              <div className="w-full max-w-[95%] space-y-2.5">
                {msg.suggested_cards.map(card => (
                  <div key={card.medicine_id} className="clinical-card p-3.5 bg-white border border-teal-200 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">{card.brand_name}</span>
                          <span className="clinical-badge bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                            OTC
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-teal-700">{card.generic_salt}</div>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <div className="text-xs font-bold text-slate-900">
                          {card.nearest_verified_shop ? `₹${card.nearest_verified_shop.selling_price}` : `MRP ₹${card.mrp}`}
                        </div>
                        {card.nearest_verified_shop && (
                          <div className="text-[10px] text-emerald-700 font-semibold">
                            {card.nearest_verified_shop.discount_percent}% OFF
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100">
                      <strong>Usage:</strong> {card.usage_note}
                    </div>

                    <div className="text-[10px] text-amber-800 bg-amber-50/70 p-2 rounded-lg border border-amber-200 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{card.safety_warning}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-teal-600" />
                        {card.nearest_verified_shop
                          ? `${card.nearest_verified_shop.shop_name} (${card.nearest_verified_shop.distance_km}km)`
                          : 'Verified stock lookup ready'}
                      </span>

                      <button
                        onClick={() => handleFindNearestShop(card.medicine_id)}
                        className="clinical-btn-primary py-1.5 px-3 text-xs"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Find Nearest Shop & Best Price</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Reply Triage Chips */}
            {msg.quick_replies && msg.quick_replies.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {msg.quick_replies.map((qr, i) => (
                  <button
                    key={i}
                    disabled={isStreaming}
                    onClick={() => handleSend(qr.message, qr.patch || {})}
                    className="px-3 py-1.5 rounded-full bg-white hover:bg-teal-50 border border-teal-300 text-teal-800 text-[11px] font-semibold transition-colors shadow-xs"
                  >
                    {qr.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* Live SSE Streaming Bubble */}
        {isStreaming && (
          <div className="flex flex-col items-start space-y-1.5">
            {activeToolName && (
              <div className="text-[11px] font-mono text-teal-700 bg-teal-50 px-2.5 py-1 rounded border border-teal-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                <span>Executing tool: {activeToolName}(schedule_type=&apos;OTC&apos;)...</span>
              </div>
            )}
            <div className="max-w-[88%] rounded-2xl px-4 py-3 text-xs bg-white border border-slate-200 text-slate-800 rounded-bl-sm whitespace-pre-line">
              {streamingBubble || 'Analyzing symptom safety triage...'}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend(null, {});
        }}
        className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 rounded-b-xl"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Describe symptoms, weight (e.g. 65 kg), Diabetes/BP, or allergies..."
          className="clinical-input text-xs py-2"
          disabled={isStreaming}
        />
        <button type="submit" disabled={isStreaming || !inputText.trim()} className="clinical-btn-primary py-2 px-3.5 shrink-0">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );

  if (variant === 'page') {
    return chatBody;
  }

  // Floating Widget Variant (Bottom-Left of Customer Dashboard)
  return (
    <div className="fixed bottom-5 left-5 z-50">
      {!isOpen ? (
        <button
          onClick={() => setIsOpen(true)}
          className="group flex items-center gap-2.5 bg-white hover:bg-teal-50 border-2 border-teal-600 rounded-full pl-1.5 pr-4 py-1.5 shadow-xl transition-all hover:scale-105"
          aria-label="Open Doctor Health Assistant"
        >
          <DoctorCartoonMascot size={48} className="shrink-0 group-hover:rotate-3 transition-transform" />
          <div className="text-left">
            <div className="text-xs font-extrabold text-slate-900 leading-tight">
              Health Assistant
            </div>
            <div className="text-[10px] font-semibold text-teal-700 leading-tight">
              OTC Symptom Guide
            </div>
          </div>
        </button>
      ) : (
        <div className="w-[360px] sm:w-[410px] shadow-2xl rounded-xl border border-slate-300 overflow-hidden">
          {chatBody}
        </div>
      )}
    </div>
  );
}
