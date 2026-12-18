import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  BrainCircuit,
  Database,
  Download,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { DataQualityReport, PortfolioFilters } from './types/banking';
import { ExecutiveDashboard } from './pages/ExecutiveDashboard';
import { PredictiveAnalytics } from './pages/PredictiveAnalytics';
import { DecisionSimulator } from './pages/DecisionSimulator';
import { DataManagementModal } from './components/DataManagementModal';
import { AssistantDrawer } from './components/AssistantDrawer';

type PageId = 'executive' | 'predictive' | 'simulator';

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'executive',
    label: 'Executive Dashboard',
    shortLabel: 'Dashboard',
    description: 'Portfolio exposure, repayment trends & economic pressure',
    icon: BarChart3,
  },
  {
    id: 'predictive',
    label: 'Predictive Analytics',
    shortLabel: 'Analytics',
    description: 'Logistic Regression, Random Forest, ECL & fairness audit',
    icon: BrainCircuit,
  },
  {
    id: 'simulator',
    label: 'Credit Risk Decision Simulator',
    shortLabel: 'Simulator',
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
  const [quality, setQuality] = useState<DataQualityReport | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [filters, setFilters] = useState<PortfolioFilters>({});

  useEffect(() => {
    const loadInfo = async () => {
      try {
        const res = await fetch('/api/dataset/info');
        if (res.ok) {
          const json = await res.json();
          setQuality(json.quality);
        }
      } catch {
        // Non-blocking initial info fetch
      }
    };
    void loadInfo();
  }, [refreshKey]);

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
        {/* Brand Wordmark */}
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
              <path d="M7 22V10L12.5 16L16 11.5L19.5 16L25 10V22H21.8V16.2L16 21.8L10.2 16.2V22H7Z" fill="white" />
              <rect x="7" y="24" width="18" height="2" rx="1" fill="#D4A72C" />
            </svg>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-bold tracking-tight text-white">
                  Meridian Trust Bank
                </div>
                <div className="truncate text-[10.5px] text-white/65">Credit Risk Intelligence</div>
              </div>
            )}
          </div>
          <button
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white lg:flex"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        {/* Exact 3 Main Navigation Pages */}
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

        {/* Global Data Management (Separate Function) */}
        <div className="space-y-1 border-t border-white/10 p-3">
          <button
            onClick={() => setDataModalOpen(true)}
            title="Data Management (Upload Excel / CSV)"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Database className="h-4 w-4 shrink-0 text-[#D4A72C]" />
            {!sidebarCollapsed && <span className="truncate">Data Management</span>}
          </button>
          <a
            href="/api/dataset/export"
            title="Download Excel Report"
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Download className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span className="truncate">Export Excel Report</span>}
          </a>
          {!sidebarCollapsed && (
            <div className="mt-2 rounded-lg bg-[#0C2134] px-3 py-2.5 text-[10.5px] leading-relaxed text-white/60">
              <div className="font-medium text-white/85">Nigeria · NGN (₦)</div>
              <div>Reporting period: Sep 2026</div>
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
        {/* Clean Single-Row Top Header */}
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#12304A] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1B4366] whitespace-nowrap shrink-0"
            >
              <Bot className="h-3.5 w-3.5 text-[#D4A72C]" />
              <span>AI Assistant</span>
            </button>
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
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
        </main>

        {/* Quiet Responsible Use Footer */}
        <footer className="border-t border-[#DDE5EE] bg-white px-6 py-3.5 text-[11px] text-[#5A6B7D]">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <span>
              Meridian Trust Bank PLC · Nigerian commercial banking practice dataset (synthetic) · Denominated in NGN (₦)
            </span>
            <span>
              Decision-support tool for human review only · Not official regulatory advice or automated lending approval
            </span>
          </div>
        </footer>
      </div>

      {/* Global Data Management Modal */}
      <DataManagementModal
        isOpen={dataModalOpen}
        onClose={() => setDataModalOpen(false)}
        quality={quality}
        onDatasetChanged={handleDatasetChanged}
      />

      {/* Gemini AI Banking Assistant Drawer */}
      <AssistantDrawer
        isOpen={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        activeFilters={filters}
      />
    </div>
  );
}
