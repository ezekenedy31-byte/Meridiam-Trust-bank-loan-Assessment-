import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { DataQualityReport } from '../types/banking';
import { formatNumber, formatPct } from '../utils/format';

interface DataManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  quality: DataQualityReport | null;
  onDatasetChanged: () => void;
}

export const DataManagementModal: React.FC<DataManagementModalProps> = ({
  isOpen,
  onClose,
  quality,
  onDatasetChanged,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    setUploading(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/dataset/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Upload failed');
      }
      setStatusMessage(data.message);
      onDatasetChanged();
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/dataset/reset', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reset failed');
      setStatusMessage(data.message);
      onDatasetChanged();
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setResetting(false);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C2134]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-mgmt-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#DDE5EE] bg-white shadow-xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#DDE5EE] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#12304A] text-white">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 id="data-mgmt-title" className="font-display text-lg font-semibold text-[#12304A]">
                Global Data Management &amp; Governance
              </h2>
              <p className="text-xs text-[#5A6B7D]">
                Shared Customer_Portfolio source feeding all analytics, models, and stress tests
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5A6B7D] transition-colors hover:bg-[#F4F7FA] hover:text-[#12304A]"
            aria-label="Close data management"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
            className={`rounded-xl border border-dashed p-6 text-center transition-colors ${
              dragActive
                ? 'border-[#0B6B53] bg-[#0B6B53]/5'
                : 'border-[#CBD5E1] bg-[#F4F7FA]/70'
            }`}
          >
            <FileSpreadsheet className="mx-auto mb-3 h-8 w-8 text-[#12304A]" />
            <p className="font-display text-sm font-semibold text-[#12304A]">
              Upload Meridian Trust Bank Excel (.xlsx / .xls) or CSV Workbook
            </p>
            <p className="mx-auto mt-1 max-w-xl text-xs text-[#5A6B7D]">
              Automatically reads the <span className="font-mono font-medium">Customer_Portfolio</span> worksheet, validates Nigerian Naira columns, removes duplicate Customer_IDs, imputes missing numeric cells with medians, and retrains both Logistic Regression and Random Forest pipelines.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B6B53] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#095542] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                {uploading ? 'Validating & Retraining…' : 'Select Workbook'}
              </button>
              <a
                href="/api/dataset/export"
                className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#12304A] transition-colors hover:bg-[#F4F7FA] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Export Excel Report
              </a>
              <button
                onClick={handleReset}
                disabled={resetting || uploading}
                className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#5A6B7D] transition-colors hover:bg-[#F4F7FA] hover:text-[#12304A] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} />
                Restore Synthetic Benchmark
              </button>
            </div>
          </div>

          {statusMessage && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#0B6B53]/25 bg-[#0B6B53]/5 px-4 py-3 text-xs text-[#0B6B53]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#DC2626]/25 bg-[#DC2626]/5 px-4 py-3 text-xs text-[#DC2626]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Active Data Quality Summary */}
          {quality && (
            <div className="space-y-5">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#12304A]">
                  Active Dataset Validation Audit
                </h3>
                <p className="mt-0.5 text-xs text-[#5A6B7D]">
                  {quality.fileName} · Worksheet: {quality.sheetName} · Loaded{' '}
                  {new Date(quality.loadedAt).toLocaleString('en-NG')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-[#DDE5EE] bg-[#F4F7FA]/50 p-3.5">
                  <div className="text-[11px] font-medium text-[#5A6B7D]">Valid Accounts</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[#12304A] tabular-nums">
                    {formatNumber(quality.validRows)}
                  </div>
                </div>
                <div className="rounded-lg border border-[#DDE5EE] bg-[#F4F7FA]/50 p-3.5">
                  <div className="text-[11px] font-medium text-[#5A6B7D]">Observed Default Rate</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[#DC2626] tabular-nums">
                    {formatPct(quality.classDistribution.defaultRate)}
                  </div>
                </div>
                <div className="rounded-lg border border-[#DDE5EE] bg-[#F4F7FA]/50 p-3.5">
                  <div className="text-[11px] font-medium text-[#5A6B7D]">Duplicates Removed</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[#12304A] tabular-nums">
                    {formatNumber(quality.duplicateIdsRemoved)}
                  </div>
                </div>
                <div className="rounded-lg border border-[#DDE5EE] bg-[#F4F7FA]/50 p-3.5">
                  <div className="text-[11px] font-medium text-[#5A6B7D]">Missing Cells Imputed</div>
                  <div className="mt-1 font-mono text-lg font-semibold text-[#12304A] tabular-nums">
                    {formatNumber(quality.totalMissingCells)}
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {quality.warnings.length > 0 && (
                <div className="space-y-2 rounded-lg border border-[#D4A72C]/35 bg-[#D4A72C]/5 p-4">
                  <div className="text-xs font-semibold text-[#12304A]">Validation &amp; Data Notes</div>
                  <ul className="space-y-1.5 text-xs text-[#475569]">
                    {quality.warnings.map((w, i) => (
                      <li key={i} className="leading-relaxed">
                        • {w}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Governance Exclusions */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-[#DDE5EE] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#12304A]">
                    <ShieldCheck className="h-4 w-4 text-[#0B6B53]" />
                    Excluded from Operational Predictors
                  </div>
                  <p className="mt-1 text-xs text-[#5A6B7D]">
                    Preventing target leakage and non-predictive identifiers:
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-x-2 gap-y-1 font-mono text-[11px] text-[#12304A]">
                    {quality.excludedFromModel.map((c, idx) => (
                      <span key={c}>
                        {c}
                        {idx < quality.excludedFromModel.length - 1 ? ' ·' : ''}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-[#DDE5EE] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#12304A]">
                    <ShieldCheck className="h-4 w-4 text-[#D4A72C]" />
                    Reserved Strictly for Fairness Audit
                  </div>
                  <p className="mt-1 text-xs text-[#5A6B7D]">
                    Protected demographic attributes excluded from scoring:
                  </p>
                  <div className="mt-2.5 font-mono text-[11px] text-[#12304A]">
                    {quality.fairnessAuditOnlyColumns.join(' · ')}
                  </div>
                </div>
              </div>

              {/* Missing values table if any */}
              {Object.keys(quality.missingValuesByColumn).length > 0 && (
                <div className="rounded-lg border border-[#DDE5EE] p-4">
                  <div className="mb-2 text-xs font-semibold text-[#12304A]">
                    Missing Values by Column (Pre-Imputation)
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                    {Object.entries(quality.missingValuesByColumn).map(([col, cnt]) => (
                      <div key={col} className="flex items-center justify-between border-b border-[#F1F5F9] py-1">
                        <span className="truncate font-mono text-[11px] text-[#475569]" title={col}>
                          {col}
                        </span>
                        <span className="ml-2 font-mono text-[11px] font-medium text-[#12304A] tabular-nums">
                          {cnt}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
