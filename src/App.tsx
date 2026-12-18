import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  BrainCircuit,
  Database,
  Download,
  FileSpreadsheet,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import type { DataQualityReport, PortfolioFilters } from './types/banking';
import { apiFetch } from './utils/api';
import { ExecutiveDashboard } from './pages/ExecutiveDashboard';
import { PredictiveAnalytics } from './pages/PredictiveAnalytics';
import { DecisionSimulator } from './pages/DecisionSimulator';
import { DataManagementModal } from './components/DataManagementModal';
import { AssistantDrawer } from './components/AssistantDrawer';

type PageId = 'executive' | 'predictive' | 'simulator';

interface DatasetInfoPayload {
  loaded: boolean;
  quality: DataQualityReport | null;
  activeModelId: 'logistic_regression' | 'random_forest' | null;
  activeModelName: string | null;
}

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'executive',
    label: 'Executive Dashboard',
    description: 'Portfolio exposure, repayment trends & economic pressure',
    icon: BarChart3,
  },
  {
    id: 'predictive',
    label: 'Predictive Analytics',
    description: 'Logistic Regression, Random Forest, ECL & fairness audit',
    icon: BrainCircuit,
  },
  {
    id: 'simulator',
    label: 'Credit Risk Decision Simulator',
    description: 'Underwriting scenarios & Nigerian stress testing',
    icon: SlidersHorizontal,
  },
];

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('executive');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [dataModalOpen, setDataModalOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  const [infoLoading, setInfoLoading] = useState(true);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [datasetLoaded, setDatasetLoaded] = useState(false);
  const [quality, setQuality] = useState<DataQualityReport | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [filters, setFilters] = useState<PortfolioFilters>({});

  const loadInfo = useCallback(async () => {
    setInfoLoading(true);
    setInfoError(null);
    try {
      const res = await apiFetch<DatasetInfoPayload>('/api/dataset/info');
      setDatasetLoaded(Boolean(res.data.loaded && res.data.quality));
      setQuality(res.data.quality);
    } catch (err) {
      setDatasetLoaded(false);
      setQuality(null);
      setInfoError(
        err instanceof Error
          ? err.message
          : 'Unable to check dataset status from the server.'
      );
    } finally {
      setInfoLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo, refreshKey]);

  const handleDatasetChanged = () => {
    setFilters({});
    setRefreshKey((k) => k + 1);
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activePage)!;

  return (
    <div className="flex min-h-screen bg-[#F4F7FA] text-[#12304A]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col bg-[#12304A] text-white transition-all duration-200 lg:flex ${
          sidebarCollapsed ? 'w-[74px]' : 'w-[264px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <svg
              width="30"
              height="30"
              viewBox="0 0 32 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="shrink-0"
              aria-hidden="true"
            >
              <rect width="32" height="32" rx="7" fill="#0B6B53" />
              <path
                d="M7 22V10L12.5 16L16 11.5L19.5 16L25 10V22H21.8V16.2L16 21.8L10.2 16.2V22H7Z"
                fill="white"
              />
              <rect x="7" y="24" width="18" height="2" rx="1" fill="#D4A72C" />
            </svg>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-bold tracking-tight text-white">
                  Meridian Trust Bank
                </div>
                <div className="truncate text-[10.5px] text-white/65">
                  Credit Risk Intelligence
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white lg:flex"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Main navigation">
          {!sidebarCollapsed && (
            <div className="px-3 pb-1.5 pt-2 text-[10.5px] font-medium text-white/50">
              Analytics Workspace
            </div>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActivePage(item.id)}
                title={item.label}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#0B6B53] text-white'
                    : 'text-white/75 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-white/10 p-3">
          <button
            onClick={() => setDataModalOpen(true)}
            title="Data Management (Upload Excel / CSV)"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Database className="h-4 w-4 shrink-0 text-[#D4A72C]" />
            {!sidebarCollapsed && <span className="truncate">Data Management</span>}
          </button>
          {datasetLoaded && (
            <a
              href="/api/dataset/export"
              title="Download Excel Report"
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white"
            >
              <Download className="h-4 w-4 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">Export Excel Report</span>}
            </a>
          )}
          {!sidebarCollapsed && (
            <div className="mt-2 rounded-lg bg-[#0C2134] px-3 py-2.5 text-[10.5px] leading-relaxed text-white/60">
              <div className="font-medium text-white/85">Nigeria · NGN (₦)</div>
              <div>
                {datasetLoaded && quality
                  ? `${quality.validRows.toLocaleString('en-NG')} validated accounts`
                  : 'Awaiting Excel workbook'}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#0C2134]/55" onClick={() => setMobileNavOpen(false)} />
          <div className="relative flex w-72 max-w-[85vw] flex-col bg-[#12304A] text-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <span className="font-display text-sm font-bold">Meridian Trust Bank PLC</span>
              <button
                onClick={() => setMobileNavOpen(false)}
                className="rounded-md p-1.5 text-white/75 hover:bg-white/10"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActivePage(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium ${
                      active ? 'bg-[#0B6B53] text-white' : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-white/10 p-3">
              <button
                onClick={() => {
                  setMobileNavOpen(false);
                  setDataModalOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-white/85 hover:bg-white/10"
              >
                <Database className="h-4 w-4 shrink-0 text-[#D4A72C]" />
                <span>Data Management</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#DDE5EE] bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DDE5EE] text-[#12304A] hover:bg-[#F4F7FA] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-base font-bold text-[#12304A]">
                {activeNav.label}
              </h1>
              <p className="hidden truncate text-xs text-[#5A6B7D] sm:block">
                {activeNav.description}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => setDataModalOpen(true)}
              className="hidden items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#12304A] transition-colors hover:bg-[#F4F7FA] sm:inline-flex whitespace-nowrap shrink-0"
            >
              <Database className="h-3.5 w-3.5 text-[#0B6B53]" />
              Data
            </button>
            <button
              onClick={() => setAssistantOpen(true)}
              disabled={!datasetLoaded}
              title={
                datasetLoaded
                  ? 'Open AI Banking Assistant'
                  : 'Upload a valid Customer_Portfolio workbook first'
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#12304A] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1B4366] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Bot className="h-3.5 w-3.5 text-[#D4A72C]" />
              <span>AI Assistant</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {infoLoading && !datasetLoaded ? (
            <div className="rounded-xl border border-[#DDE5EE] bg-white p-10 text-center text-xs text-[#5A6B7D]">
              Checking active Customer_Portfolio dataset status…
            </div>
          ) : infoError ? (
            <div className="mx-auto max-w-2xl rounded-xl border border-[#DC2626]/25 bg-white p-8 text-center">
              <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-[#DC2626]" />
              <h2 className="font-display text-base font-semibold text-[#12304A]">
                Dataset status could not be loaded
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#5A6B7D]">{infoError}</p>
              <button
                onClick={() => void loadInfo()}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#12304A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1B4366]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Connection
              </button>
            </div>
          ) : !datasetLoaded ? (
            <DatasetRequiredGate
              onDatasetLoaded={handleDatasetChanged}
              onOpenDataModal={() => setDataModalOpen(true)}
            />
          ) : (
            <>
              {activePage === 'executive' && (
                <ExecutiveDashboard
                  filters={filters}
                  onFiltersChange={setFilters}
                  refreshKey={refreshKey}
                  onOpenDataModal={() => setDataModalOpen(true)}
                />
              )}
              {activePage === 'predictive' && (
                <PredictiveAnalytics
                  refreshKey={refreshKey}
                  onSettingsSynced={() => setRefreshKey((k) => k + 1)}
                />
              )}
              {activePage === 'simulator' && <DecisionSimulator refreshKey={refreshKey} />}
            </>
          )}
        </main>

        <footer className="border-t border-[#DDE5EE] bg-white px-6 py-3.5 text-[11px] text-[#5A6B7D]">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <span>
              Meridian Trust Bank PLC · Nigerian commercial banking analytics · Denominated in NGN (₦)
            </span>
            <span>
              Decision-support tool for human review only · KPIs render strictly from validated Excel/CSV records
            </span>
          </div>
        </footer>
      </div>

      <DataManagementModal
        isOpen={dataModalOpen}
        onClose={() => setDataModalOpen(false)}
        quality={quality}
        datasetLoaded={datasetLoaded}
        onDatasetChanged={handleDatasetChanged}
      />

      <AssistantDrawer
        isOpen={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        activeFilters={filters}
      />
    </div>
  );
}

interface DatasetRequiredGateProps {
  onDatasetLoaded: () => void;
  onOpenDataModal: () => void;
}

const DatasetRequiredGate: React.FC<DatasetRequiredGateProps> = ({
  onDatasetLoaded,
  onOpenDataModal,
}) => {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'sample' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const uploadFile = async (file: File) => {
    setBusy('upload');
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await apiFetch<{ quality: DataQualityReport }>('/api/dataset/upload', {
        method: 'POST',
        body: formData,
      });
      onDatasetLoaded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset could not be loaded.');
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const loadSampleWorkbook = async () => {
    setBusy('sample');
    setError(null);
    try {
      await apiFetch<{ quality: DataQualityReport }>('/api/dataset/load-sample', {
        method: 'POST',
      });
      onDatasetLoaded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Practice dataset could not be loaded.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl py-6 sm:py-10">
      <div className="rounded-xl border border-[#DDE5EE] bg-white p-6 sm:p-10">
        <div className="flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#12304A] text-white">
            <FileSpreadsheet className="h-6 w-6 text-[#D4A72C]" />
          </div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#12304A]">
            Upload Customer Portfolio Workbook
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#5A6B7D]">
            Dashboard KPIs, machine learning predictions, and stress-testing metrics remain locked until a valid Nigerian banking Excel (<span className="font-mono text-[#12304A]">.xlsx</span>) or CSV dataset containing the <span className="font-mono font-medium text-[#12304A]">Customer_Portfolio</span> worksheet is uploaded and validated.
          </p>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void uploadFile(f);
          }}
          className={`mt-7 rounded-xl border border-dashed p-8 text-center transition-colors ${
            dragActive
              ? 'border-[#0B6B53] bg-[#0B6B53]/5'
              : 'border-[#CBD5E1] bg-[#F4F7FA]/75'
          }`}
        >
          <p className="font-display text-sm font-semibold text-[#12304A]">
            Drop Meridian_Trust_Bank_Nigerian_Credit_Risk_Dataset.xlsx here
          </p>
          <p className="mt-1 text-xs text-[#5A6B7D]">
            Validates worksheet structure, required NGN columns, missing values, duplicates, and target labels via SheetJS before processing.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadFile(f);
            }}
          />
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={busy !== null}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B6B53] px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#095542] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              {busy === 'upload' ? 'Validating & Training Models…' : 'Upload Excel / CSV'}
            </button>
            <button
              onClick={() => void loadSampleWorkbook()}
              disabled={busy !== null}
              className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-medium text-[#12304A] transition-colors hover:bg-[#F4F7FA] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy === 'sample' ? 'animate-spin' : ''}`} />
              {busy === 'sample' ? 'Parsing Practice Workbook…' : 'Load Synthetic Practice Workbook'}
            </button>
            <a
              href="/api/dataset/template"
              className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-medium text-[#5A6B7D] transition-colors hover:bg-[#F4F7FA] hover:text-[#12304A] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download Template (.xlsx)
            </a>
          </div>
        </div>

        {error && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-[#DC2626]/25 bg-[#DC2626]/5 px-4 py-3 text-xs text-[#DC2626]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-7 grid gap-4 border-t border-[#F1F5F9] pt-6 text-xs text-[#5A6B7D] sm:grid-cols-3">
          <div>
            <div className="font-semibold text-[#12304A]">Strict Worksheet Check</div>
            <p className="mt-1 leading-relaxed">
              Reads <span className="font-mono">Customer_Portfolio</span> directly from Excel binary files — never assumes JSON input.
            </p>
          </div>
          <div>
            <div className="font-semibold text-[#12304A]">Model Governance</div>
            <p className="mt-1 leading-relaxed">
              Excludes <span className="font-mono">Synthetic_Default_Probability_Reference</span>, <span className="font-mono">AGE</span>, and <span className="font-mono">Gender_Audit_Only</span> from lending predictors.
            </p>
          </div>
          <div>
            <div className="font-semibold text-[#12304A]">Nigerian Naira (₦) Only</div>
            <p className="mt-1 leading-relaxed">
              All portfolio balances, limits, incomes, expenses, and ECL calculations stay strictly in NGN.
            </p>
          </div>
        </div>

        <div className="mt-5 text-center">
          <button
            onClick={onOpenDataModal}
            className="text-xs font-medium text-[#0B6B53] hover:underline"
          >
            Open full Data Management &amp; Validation Rules
          </button>
        </div>
      </div>
    </div>
  );
};
