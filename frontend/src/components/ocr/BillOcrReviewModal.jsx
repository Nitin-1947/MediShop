import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  Camera,
  FileText,
  Sparkles,
  AlertTriangle,
  Plus,
  Trash2,
  CheckCircle2,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import { apiFetch } from '../../utils/api';

const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];

function createEmptyBillRow() {
  return {
    temp_id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    medicine_name: '',
    generic_salt: '',
    batch_no: '',
    expiry_date: '',
    stock_qty: 10,
    mrp: 0,
    selling_price: 0,
    discount_percent: 15,
    confidence: 'high',
    matched_medicine_id: null
  };
}

export default function BillOcrReviewModal({ isOpen, onClose, onCommitted }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');

  const [invoiceNo, setInvoiceNo] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [rows, setRows] = useState([]);
  const [hasExtracted, setHasExtracted] = useState(false);

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  if (!isOpen) return null;

  const resetModalState = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl('');
    setIsExtracting(false);
    setIsSaving(false);
    setErrorBanner('');
    setInvoiceNo('');
    setSupplierName('');
    setRows([]);
    setHasExtracted(false);
  };

  const handleClose = () => {
    resetModalState();
    onClose();
  };

  const handleFileSelect = async (file) => {
    if (!file) return;
    setErrorBanner('');

    if (!ACCEPTED_MIME_TYPES.includes((file.type || '').toLowerCase())) {
      setErrorBanner('Unsupported file format. Please upload a JPEG, PNG, WEBP image or PDF bill.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(file.type.startsWith('image/') ? URL.createObjectURL(file) : '');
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
      formData.append('mode', 'distributor_bill');

      const data = await apiFetch('/api/ocr/extract', {
        method: 'POST',
        body: formData
      });

      setInvoiceNo(data.invoice_no || '');
      setSupplierName(data.supplier_name || '');
      setRows(Array.isArray(data.items) && data.items.length > 0 ? data.items : [createEmptyBillRow()]);
      setHasExtracted(true);
    } catch (err) {
      setErrorBanner(err.message || 'Could not extract items from bill. Please upload a clearer photo.');
    } finally {
      setIsExtracting(false);
    }
  };

  const updateRowField = (tempId, field, value) => {
    setRows(prev =>
      prev.map(row => {
        if (row.temp_id !== tempId) return row;
        const next = { ...row, [field]: value };

        if (field === 'mrp') {
          const mrpVal = Math.max(0, parseFloat(value) || 0);
          const discVal = Math.min(80, Math.max(0, parseFloat(next.discount_percent) || 0));
          next.selling_price = parseFloat((mrpVal * (1 - discVal / 100)).toFixed(2));
        } else if (field === 'discount_percent') {
          const discVal = Math.min(80, Math.max(0, parseFloat(value) || 0));
          const mrpVal = Math.max(0, parseFloat(next.mrp) || 0);
          next.selling_price = parseFloat((mrpVal * (1 - discVal / 100)).toFixed(2));
        } else if (field === 'selling_price') {
          const sellVal = Math.max(0, parseFloat(value) || 0);
          const mrpVal = Math.max(0, parseFloat(next.mrp) || 0);
          if (mrpVal > 0) {
            next.discount_percent = parseFloat(Math.max(0, Math.min(80, ((mrpVal - sellVal) / mrpVal) * 100)).toFixed(1));
          }
        }
        return next;
      })
    );
  };

  const handleConfirmUpsert = async () => {
    setErrorBanner('');
    if (rows.length === 0) {
      setErrorBanner('Add at least one medicine row before updating inventory.');
      return;
    }

    const invalidRowIdx = rows.findIndex(
      r => !String(r.medicine_name || '').trim() || !String(r.batch_no || '').trim() || !String(r.expiry_date || '').trim()
    );
    if (invalidRowIdx !== -1) {
      setErrorBanner(`Row ${invalidRowIdx + 1} needs Medicine Name, Batch No., and Expiry Date before saving.`);
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        invoice_no: invoiceNo.trim(),
        supplier_name: supplierName.trim(),
        items: rows.map(r => ({
          medicine_name: String(r.medicine_name || '').trim(),
          generic_salt: String(r.generic_salt || '').trim(),
          batch_no: String(r.batch_no || '').trim().toUpperCase(),
          expiry_date: r.expiry_date,
          stock_qty: Math.max(1, parseInt(r.stock_qty, 10) || 1),
          mrp: Math.max(0.5, parseFloat(r.mrp) || 0),
          selling_price: Math.max(0, parseFloat(r.selling_price) || 0),
          discount_percent: Math.min(80, Math.max(0, parseFloat(r.discount_percent) || 0)),
          matched_medicine_id: r.matched_medicine_id || null
        }))
      };

      const res = await apiFetch('/api/partner/inventory/bulk-upsert', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      resetModalState();
      onCommitted(res);
    } catch (err) {
      setErrorBanner(err.message || 'Failed to update store inventory.');
    } finally {
      setIsSaving(false);
    }
  };

  const lowConfidenceCount = rows.filter(
    r => r.confidence === 'low' || !String(r.batch_no || '').trim() || !String(r.expiry_date || '').trim()
  ).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white w-full max-w-6xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Scan Wholesale Distributor Bill (Vision AI OCR)
              </h2>
              <p className="text-xs text-slate-500">
                Upload a distributor invoice image or PDF, verify extracted batches & expiry dates, and bulk-upsert stock.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors"
            aria-label="Close bill OCR modal"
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

          {/* Upload / Camera Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileSelect(file);
            }}
            className={`border-2 border-dashed rounded-2xl p-5 transition-colors ${
              isDragging
                ? 'border-teal-500 bg-teal-50/70'
                : 'border-slate-300 bg-slate-50/70 hover:border-teal-400'
            }`}
          >
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Distributor bill preview"
                    className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                  />
                ) : selectedFile ? (
                  <div className="w-16 h-16 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
                    <FileText className="w-7 h-7 text-teal-600" />
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <Upload className="w-6 h-6 text-teal-600" />
                  </div>
                )}

                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {selectedFile ? selectedFile.name : 'Drag & drop wholesale GST bill / stock invoice here'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Supports JPEG, PNG, WEBP, and PDF up to 10 MB. Handwritten remarks & printed batches supported.
                  </p>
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
                  <span>Camera Capture</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isExtracting}
                  className="clinical-btn-primary py-2 px-3.5 text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{selectedFile ? 'Replace File' : 'Select Bill / PDF'}</span>
                </button>
                {selectedFile && (
                  <button
                    type="button"
                    onClick={() => runVisionExtraction(selectedFile)}
                    disabled={isExtracting}
                    className="clinical-btn-secondary py-2 px-3 text-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isExtracting ? 'animate-spin' : ''}`} />
                    <span>Re-Extract</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Loading Skeleton */}
          {isExtracting && (
            <div className="clinical-card p-5 bg-white space-y-3 animate-pulse">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-700">
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Gemini Vision AI is reading invoice line items, batch numbers, and expiry dates...</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="h-9 bg-slate-100 rounded-lg" />
                <div className="h-9 bg-slate-100 rounded-lg" />
              </div>
              <div className="h-10 bg-slate-100 rounded-lg" />
              <div className="h-10 bg-slate-100 rounded-lg" />
              <div className="h-10 bg-slate-100 rounded-lg" />
            </div>
          )}

          {/* Editable Human-in-the-Loop Review Table */}
          {!isExtracting && (hasExtracted || rows.length > 0) && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Invoice Number</label>
                  <input
                    type="text"
                    value={invoiceNo}
                    onChange={(e) => setInvoiceNo(e.target.value)}
                    placeholder="e.g. INV-2026-9941"
                    className="clinical-input text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Wholesale Supplier / Stockist</label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="e.g. Indore Pharma Distributors"
                    className="clinical-input text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-slate-800">
                    Extracted Line Items ({rows.length})
                  </span>
                  {lowConfidenceCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold text-[11px]">
                      <AlertTriangle className="w-3 h-3" />
                      {lowConfidenceCount} row{lowConfidenceCount > 1 ? 's' : ''} highlighted for verification
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setRows(prev => [...prev, createEmptyBillRow()])}
                  className="clinical-btn-secondary py-1.5 px-3 text-xs"
                >
                  <Plus className="w-3.5 h-3.5 text-teal-600" />
                  <span>+ Add Row</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs min-w-[900px]">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">Medicine Name *</th>
                      <th className="p-2.5">Generic Salt</th>
                      <th className="p-2.5">Batch No. *</th>
                      <th className="p-2.5">Expiry (YYYY-MM-DD) *</th>
                      <th className="p-2.5 w-20">Qty</th>
                      <th className="p-2.5 w-24">MRP (₹)</th>
                      <th className="p-2.5 w-24">Selling (₹)</th>
                      <th className="p-2.5 w-20">Disc %</th>
                      <th className="p-2.5 w-14 text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => {
                      const needsCheck =
                        row.confidence === 'low' ||
                        !String(row.batch_no || '').trim() ||
                        !String(row.expiry_date || '').trim();
                      return (
                        <tr
                          key={row.temp_id}
                          className={
                            needsCheck
                              ? 'bg-amber-50/90 border-l-4 border-l-amber-500'
                              : 'bg-white hover:bg-slate-50/60'
                          }
                        >
                          <td className="p-2">
                            <input
                              type="text"
                              value={row.medicine_name}
                              onChange={(e) => updateRowField(row.temp_id, 'medicine_name', e.target.value)}
                              placeholder="Brand name"
                              className="clinical-input py-1.5 px-2 text-xs"
                            />
                            {needsCheck && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 mt-1">
                                <AlertTriangle className="w-3 h-3" /> Low confidence / missing field
                              </span>
                            )}
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={row.generic_salt}
                              onChange={(e) => updateRowField(row.temp_id, 'generic_salt', e.target.value)}
                              placeholder="Salt composition"
                              className="clinical-input py-1.5 px-2 text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={row.batch_no}
                              onChange={(e) => updateRowField(row.temp_id, 'batch_no', e.target.value.toUpperCase())}
                              placeholder="BATCH"
                              className="clinical-input py-1.5 px-2 text-xs font-mono uppercase"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="date"
                              value={row.expiry_date}
                              onChange={(e) => updateRowField(row.temp_id, 'expiry_date', e.target.value)}
                              className="clinical-input py-1.5 px-2 text-xs font-mono"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              min="1"
                              value={row.stock_qty}
                              onChange={(e) => updateRowField(row.temp_id, 'stock_qty', e.target.value)}
                              className="clinical-input py-1.5 px-2 text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.mrp}
                              onChange={(e) => updateRowField(row.temp_id, 'mrp', e.target.value)}
                              className="clinical-input py-1.5 px-2 text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.selling_price}
                              onChange={(e) => updateRowField(row.temp_id, 'selling_price', e.target.value)}
                              className="clinical-input py-1.5 px-2 text-xs"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              min="0"
                              max="80"
                              step="0.5"
                              value={row.discount_percent}
                              onChange={(e) => updateRowField(row.temp_id, 'discount_percent', e.target.value)}
                              className="clinical-input py-1.5 px-2 text-xs"
                            />
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => setRows(prev => prev.filter(r => r.temp_id !== row.temp_id))}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Delete row"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (!hasExtracted) {
                setRows([createEmptyBillRow()]);
                setHasExtracted(true);
              }
            }}
            className="text-xs font-semibold text-slate-600 hover:text-teal-700"
          >
            {!hasExtracted ? 'Or enter wholesale rows manually →' : 'Existing batches matching Medicine + Batch No. automatically increment stock quantity.'}
          </button>

          <div className="flex items-center gap-2.5">
            <button type="button" onClick={handleClose} className="clinical-btn-secondary py-2 px-4 text-xs">
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmUpsert}
              disabled={isExtracting || isSaving || rows.length === 0}
              className="clinical-btn-primary py-2 px-4 text-xs disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSaving ? 'Updating Inventory...' : 'Confirm & Update Inventory'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
