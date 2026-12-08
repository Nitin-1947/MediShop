import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  Camera,
  FileText,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ArrowRightLeft,
  Minus,
  Plus,
  Search
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];

function getScheduleBadgeClass(schedule) {
  if (schedule === 'H1' || schedule === 'X') return 'bg-rose-50 text-rose-800 border-rose-200';
  if (schedule === 'H') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-emerald-50 text-emerald-800 border-emerald-200';
}

export default function PrescriptionOcrModal({ isOpen, onClose, onConfirmItems }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');

  const [doctorName, setDoctorName] = useState('');
  const [prescriptionUrl, setPrescriptionUrl] = useState('');
  const [detectedItems, setDetectedItems] = useState([]);

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  if (!isOpen) return null;

  const resetState = () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSelectedFile(null);
    setLocalPreviewUrl('');
    setIsExtracting(false);
    setErrorBanner('');
    setDoctorName('');
    setPrescriptionUrl('');
    setDetectedItems([]);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleFileSelect = async (file) => {
    if (!file) return;
    setErrorBanner('');

    if (!ACCEPTED_MIME_TYPES.includes((file.type || '').toLowerCase())) {
      setErrorBanner('Unsupported file format. Please upload a JPEG, PNG, WEBP image or PDF prescription.');
      return;
    }

    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSelectedFile(file);
    setLocalPreviewUrl(file.type.startsWith('image/') ? URL.createObjectURL(file) : '');
    await runVisionExtraction(file);
  };

  const runVisionExtraction = async (fileToScan) => {
    const targetFile = fileToScan || selectedFile;
    if (!targetFile) return;

    setIsExtracting(true);
    setErrorBanner('');

    try {
      const formData = new FormData();
      formData.append('file', targetFile);
      formData.append('mode', 'prescription');

      const data = await apiFetch('/api/ocr/extract', {
        method: 'POST',
        body: formData
      });

      setDoctorName(data.doctor_name || '');
      setPrescriptionUrl(data.prescription_url || '');
      const normalized = (data.medicines || []).map(item => ({
        ...item,
        selected: Boolean(item.matched_medicine_id),
        qty: Math.max(1, parseInt(item.suggested_qty, 10) || 1),
        active_medicine_id: item.matched_medicine_id,
        active_brand_name: item.matched_brand_name || item.medicine_name,
        active_mrp: item.mrp,
        active_schedule_type: item.schedule_type || 'OTC',
        swapped_from_original: false
      }));
      setDetectedItems(normalized);
    } catch (err) {
      setErrorBanner(err.message || 'Prescription scan failed. Please upload a clear photo or PDF.');
      setDetectedItems([]);
    } finally {
      setIsExtracting(false);
    }
  };

  const toggleItemSelected = (tempId) => {
    setDetectedItems(prev =>
      prev.map(it => (it.temp_id === tempId ? { ...it, selected: !it.selected } : it))
    );
  };

  const updateItemQty = (tempId, delta) => {
    setDetectedItems(prev =>
      prev.map(it =>
        it.temp_id === tempId ? { ...it, qty: Math.max(1, (it.qty || 1) + delta) } : it
      )
    );
  };

  const handleSwapGeneric = (tempId, altId) => {
    setDetectedItems(prev =>
      prev.map(it => {
        if (it.temp_id !== tempId) return it;
        if (!altId || altId === it.matched_medicine_id) {
          return {
            ...it,
            active_medicine_id: it.matched_medicine_id,
            active_brand_name: it.matched_brand_name || it.medicine_name,
            active_mrp: it.mrp,
            active_schedule_type: it.schedule_type || 'OTC',
            swapped_from_original: false
          };
        }
        const alt = (it.generic_alternatives || []).find(a => a.id === altId);
        if (!alt) return it;
        return {
          ...it,
          active_medicine_id: alt.id,
          active_brand_name: alt.brand_name,
          active_mrp: alt.mrp,
          active_schedule_type: alt.schedule_type || it.schedule_type,
          swapped_from_original: true
        };
      })
    );
  };

  const selectedMatchedItems = detectedItems.filter(it => it.selected && it.active_medicine_id);

  const handleConfirmAndSearch = () => {
    if (selectedMatchedItems.length === 0) {
      setErrorBanner('Select at least one matched medicine from your prescription to compare nearby store prices.');
      return;
    }

    const basketItems = selectedMatchedItems.map(it => ({
      id: it.active_medicine_id,
      brand_name: it.active_brand_name,
      generic_salt: it.generic_salt,
      mrp: it.active_mrp || 0,
      schedule_type: it.active_schedule_type || 'H',
      qty: it.qty || 1
    }));

    const attachedUrl = prescriptionUrl;
    resetState();
    onConfirmItems(basketItems, attachedUrl);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Scan Doctor Prescription (Vision AI OCR)
              </h2>
              <p className="text-xs text-slate-500">
                Reads printed or handwritten prescriptions, verifies Schedule H/H1 items, and attaches your Rx for 1-hr pickup holds.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors"
            aria-label="Close prescription scanner modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorBanner && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs font-semibold text-rose-800">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1">{errorBanner}</div>
            </div>
          )}

          {/* Upload Zone + Image Preview */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFileSelect(f);
            }}
            className={`border-2 border-dashed rounded-2xl p-4 transition-colors ${
              isDragging
                ? 'border-teal-500 bg-teal-50/70'
                : 'border-slate-300 bg-slate-50/70 hover:border-teal-400'
            }`}
          >
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {localPreviewUrl ? (
                  <img
                    src={localPreviewUrl}
                    alt="Uploaded prescription preview"
                    className="w-20 h-20 rounded-xl object-cover border border-slate-200 bg-white shrink-0 shadow-xs"
                  />
                ) : selectedFile ? (
                  <div className="w-20 h-20 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
                    <FileText className="w-8 h-8 text-teal-600" />
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <Upload className="w-6 h-6 text-teal-600" />
                  </div>
                )}

                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {selectedFile ? selectedFile.name : 'Upload or capture your prescription'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Accepts JPEG, PNG, WEBP photos or PDF (max 10 MB). Stored securely to fulfill Schedule H/H1 holds.
                  </p>
                  {prescriptionUrl && (
                    <span className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" /> Rx attached: {prescriptionUrl}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelect(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelect(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isExtracting}
                  className="clinical-btn-secondary py-2 px-3 text-xs"
                >
                  <Camera className="w-3.5 h-3.5 text-teal-600" />
                  <span>Take Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isExtracting}
                  className="clinical-btn-primary py-2 px-3.5 text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{selectedFile ? 'Replace File' : 'Upload Rx'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Loading Skeleton */}
          {isExtracting && (
            <div className="clinical-card p-5 bg-white space-y-3 animate-pulse">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-700">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Decoding handwriting, dosages & matching catalog bioequivalents...</span>
              </div>
              <div className="h-16 bg-slate-100 rounded-xl" />
              <div className="h-16 bg-slate-100 rounded-xl" />
            </div>
          )}

          {/* Detected Medicines Review Drawer */}
          {!isExtracting && detectedItems.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Detected Medicines Review ({detectedItems.length})
                  </h3>
                  {doctorName && (
                    <p className="text-xs text-slate-500">Prescriber: {doctorName}</p>
                  )}
                </div>
                <span className="text-[11px] font-semibold text-slate-500">
                  {selectedMatchedItems.length} selected for PostGIS price check
                </span>
              </div>

              <div className="space-y-2.5">
                {detectedItems.map((item) => {
                  const isMatched = Boolean(item.active_medicine_id);
                  return (
                    <div
                      key={item.temp_id}
                      className={`p-4 rounded-xl border transition-colors space-y-2.5 ${
                        item.confidence === 'low' || !isMatched
                          ? 'bg-amber-50/70 border-amber-300'
                          : item.selected
                          ? 'bg-white border-teal-300 shadow-xs'
                          : 'bg-slate-50 border-slate-200 opacity-75'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={item.selected}
                            disabled={!isMatched}
                            onChange={() => toggleItemSelected(item.temp_id)}
                            className="mt-1 w-4 h-4 rounded accent-teal-600 shrink-0"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm text-slate-900">
                                {item.active_brand_name || item.medicine_name}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getScheduleBadgeClass(
                                  item.active_schedule_type
                                )}`}
                              >
                                Schedule {item.active_schedule_type}
                              </span>
                              {item.confidence === 'low' && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                  <AlertTriangle className="w-3 h-3" /> Low confidence
                                </span>
                              )}
                              {!isMatched && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                                  Not in local catalog
                                </span>
                              )}
                            </div>

                            <div className="text-xs text-slate-600">
                              Detected: <span className="font-mono text-slate-800">{item.raw_text}</span>
                              {item.dosage ? ` • ${item.dosage}` : ''}
                            </div>

                            {item.generic_salt && (
                              <div className="text-[11px] text-teal-800 font-medium">
                                Salt: {item.generic_salt}
                                {item.active_mrp ? ` • MRP ₹${item.active_mrp}` : ''}
                              </div>
                            )}
                          </div>
                        </label>

                        {/* Quantity Adjuster */}
                        {isMatched && (
                          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                            <span className="text-[11px] font-semibold text-slate-500">Strips/Qty:</span>
                            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                              <button
                                type="button"
                                onClick={() => updateItemQty(item.temp_id, -1)}
                                className="w-6 h-6 rounded bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-50"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center text-xs font-mono font-bold text-slate-900">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateItemQty(item.temp_id, 1)}
                                className="w-6 h-6 rounded bg-teal-600 text-white flex items-center justify-center hover:bg-teal-700"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Generic Salt Alternative Swapper */}
                      {item.generic_alternatives && item.generic_alternatives.length > 0 && (
                        <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
                            <ArrowRightLeft className="w-3 h-3 text-teal-600" />
                            Generic salt options:
                          </span>
                          <select
                            value={item.active_medicine_id}
                            onChange={(e) => handleSwapGeneric(item.temp_id, e.target.value)}
                            className="clinical-input py-1 px-2 text-xs w-auto max-w-full bg-white"
                          >
                            <option value={item.matched_medicine_id}>
                              Original: {item.matched_brand_name} (MRP ₹{item.mrp})
                            </option>
                            {item.generic_alternatives.map(alt => (
                              <option key={alt.id} value={alt.id}>
                                Swap → {alt.brand_name} (MRP ₹{alt.mrp}
                                {alt.savings_vs_brand > 0 ? ` • Save ₹${alt.savings_vs_brand}` : ''})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500">
            Confirmed items + your uploaded Rx attachment feed directly into verified pharmacy pricing.
          </div>
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={handleClose} className="clinical-btn-secondary py-2 px-4 text-xs">
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmAndSearch}
              disabled={isExtracting || selectedMatchedItems.length === 0}
              className="clinical-btn-primary py-2 px-4 text-xs disabled:opacity-50"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Find Best Prices Nearby ({selectedMatchedItems.length})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
