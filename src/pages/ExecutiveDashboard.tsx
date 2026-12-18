import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  Filter,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { ExecutiveDashboardData, PortfolioFilters } from '../types/banking';
import { apiFetch } from '../utils/api';
import {
  BRAND_COLORS,
  formatNaira,
  formatNairaCompact,
  formatNumber,
  formatPct,
  getRiskTextColor,
  truncateLabel,
} from '../utils/format';
import { ChartCard } from '../components/ChartCard';

interface ExecutiveDashboardProps {
  filters: PortfolioFilters;
  onFiltersChange: (next: PortfolioFilters) => void;
  refreshKey: number;
  onOpenDataModal: () => void;
}

const PIE_COLORS = ['#12304A', '#0B6B53', '#D4A72C', '#1E4A70', '#16876B', '#64748B'];

const LIMIT_PRESETS = [
  { label: 'All Limits', min: undefined, max: undefined },
  { label: 'Under ₦2M', min: 0, max: 2_000_000 },
  { label: '₦2M – ₦10M', min: 2_000_000, max: 10_000_000 },
  { label: '₦10M – ₦25M', min: 10_000_000, max: 25_000_000 },
  { label: '₦25M+', min: 25_000_000, max: undefined },
];

const INCOME_PRESETS = [
  { label: 'All Incomes', min: undefined, max: undefined },
  { label: 'Under ₦400K', min: 0, max: 400_000 },
  { label: '₦400K – ₦1M', min: 400_000, max: 1_000_000 },
  { label: '₦1M – ₦2.5M', min: 1_000_000, max: 2_500_000 },
  { label: '₦2.5M+', min: 2_500_000, max: undefined },
];

const TENURE_PRESETS = [
  { label: 'All Tenures', min: undefined, max: undefined },
  { label: '0 – 12 Months', min: 0, max: 12 },
  { label: '13 – 36 Months', min: 13, max: 36 },
  { label: '37 – 60 Months', min: 37, max: 60 },
  { label: '60+ Months', min: 61, max: undefined },
];

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  filters,
  onFiltersChange,
  refreshKey,
  onOpenDataModal,
}) => {
  const [data, setData] = useState<ExecutiveDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(true);
  const [activeLens, setActiveLens] = useState<'overview' | 'segments' | 'repayment' | 'pressure'>('overview');

  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        Object.entries(filters).forEach(([k, v]) => {
          if (v !== undefined && v !== '' && v !== 'All' && v !== 'all') {
            params.set(k, String(v));
          }
        });
        const res = await apiFetch<ExecutiveDashboardData>(
          `/api/portfolio/summary?${params.toString()}`
        );
        if (active) setData(res.data);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Dashboard data could not be loaded.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchData();
    return () => {
      active = false;
    };
  }, [filters, refreshKey]);

  const handleGenerateInsights = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await apiFetch<{ insight: string; generatedAt: string }>(
        '/api/ai/insights',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filters }),
        }
      );
      setAiInsight(res.data.insight);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate executive briefing.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  const resetFilters = () => {
    onFiltersChange({});
  };

  const activeFilterCount = Object.values(filters).filter(
    (v) => v !== undefined && v !== '' && v !== 'All' && v !== 'all'
  ).length;

  const limitPresetIdx = LIMIT_PRESETS.findIndex(
    (p) => p.min === filters.minLimit && p.max === filters.maxLimit
  );
  const incomePresetIdx = INCOME_PRESETS.findIndex(
    (p) => p.min === filters.minIncome && p.max === filters.maxIncome
  );
  const tenurePresetIdx = TENURE_PRESETS.findIndex(
    (p) => p.min === filters.minTenure && p.max === filters.maxTenure
  );

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-[#DDE5EE] bg-white" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-xl border border-[#DDE5EE] bg-white" />
          <div className="h-72 animate-pulse rounded-xl border border-[#DDE5EE] bg-white" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-[#DC2626]/25 bg-white p-8 text-center">
        <AlertCircle className="mx-auto mb-2 h-8 w-8 text-[#DC2626]" />
        <p className="font-display text-sm font-semibold text-[#12304A]">Dashboard could not load</p>
        <p className="mt-1 text-xs text-[#5A6B7D]">{error}</p>
      </div>
    );
  }

  const { kpis, charts, filterOptions, economicPressureStats, dataQuality } = data;

  const renderAiText = (text: string) =>
    text.split('\n').map((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={i} className="h-2" />;
      if (trimmed.startsWith('#')) {
        return (
          <h4 key={i} className="mt-3 font-display text-xs font-semibold text-[#12304A]">
            {trimmed.replace(/^#+\s*/, '')}
          </h4>
        );
      }
      const bolded = trimmed.split(/\*\*(.*?)\*\*/g).map((part, idx) =>
        idx % 2 === 1 ? (
          <strong key={idx} className="font-semibold text-[#12304A]">
            {part}
          </strong>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      );
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        return (
          <p key={i} className="pl-3 text-xs leading-relaxed text-[#334155]">
            • {bolded}
          </p>
        );
      }
      return (
        <p key={i} className="text-xs leading-relaxed text-[#334155]">
          {bolded}
        </p>
      );
    });

  return (
    <div className="space-y-6">
      {/* Synthetic Data Disclosure Strip (quiet unboxed metadata) */}
      {dataQuality.sourceType === 'built-in-synthetic' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4A72C]/35 bg-[#D4A72C]/8 px-4 py-3 text-xs text-[#12304A]">
          <div>
            <span className="font-semibold">Synthetic Benchmark Active</span>
            <span className="mx-2 text-[#94A3B8]">·</span>
            <span className="text-[#475569]">
              Showing 5,000 synthetic Nigerian customer accounts matching the Customer_Portfolio schema (September 2026). Upload your Meridian_Trust_Bank_Nigerian_Credit_Risk_Dataset.xlsx workbook to inspect your own file.
            </span>
          </div>
          <button
            onClick={onOpenDataModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#12304A] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1B4366] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Workbook
          </button>
        </div>
      )}

      {/* Management Filters Bar */}
      <section className="rounded-xl border border-[#DDE5EE] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1F5F9] px-5 py-3">
          <div className="flex items-center gap-2 text-xs text-[#12304A]">
            <Filter className="h-3.5 w-3.5 text-[#0B6B53]" />
            <span className="font-display font-semibold">Management Filters</span>
            <span className="text-[#94A3B8]">·</span>
            <span className="text-[#5A6B7D] tabular-nums">
              {formatNumber(kpis.totalCustomers)} of {formatNumber(dataQuality.validRows)} accounts
              {activeFilterCount > 0 ? ` (${activeFilterCount} active)` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[#5A6B7D] transition-colors hover:bg-[#F4F7FA] hover:text-[#12304A] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
            <button
              onClick={() => setShowFilters((s) => !s)}
              className="rounded-md px-2.5 py-1 text-xs font-medium text-[#12304A] transition-colors hover:bg-[#F4F7FA] whitespace-nowrap shrink-0"
            >
              {showFilters ? 'Hide filters' : 'Show filters'}
            </button>
          </div>
        </div>

        {showFilters && (
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">State / FCT</span>
              <select
                value={filters.state ?? 'All'}
                onChange={(e) => onFiltersChange({ ...filters, state: e.target.value })}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                <option value="All">All States &amp; FCT</option>
                {filterOptions.states.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">Employment Category</span>
              <select
                value={filters.employment ?? 'All'}
                onChange={(e) => onFiltersChange({ ...filters, employment: e.target.value })}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                <option value="All">All Categories</option>
                {filterOptions.employments.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">Industry / Sector</span>
              <select
                value={filters.industry ?? 'All'}
                onChange={(e) => onFiltersChange({ ...filters, industry: e.target.value })}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                <option value="All">All Industries</option>
                {filterOptions.industries.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">Loan Product</span>
              <select
                value={filters.product ?? 'All'}
                onChange={(e) => onFiltersChange({ ...filters, product: e.target.value })}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                <option value="All">All Products</option>
                {filterOptions.products.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">Acquisition Channel</span>
              <select
                value={filters.channel ?? 'All'}
                onChange={(e) => onFiltersChange({ ...filters, channel: e.target.value })}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                <option value="All">All Channels</option>
                {filterOptions.channels.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">Facility Limit (₦)</span>
              <select
                value={limitPresetIdx >= 0 ? limitPresetIdx : 0}
                onChange={(e) => {
                  const p = LIMIT_PRESETS[Number(e.target.value)];
                  onFiltersChange({ ...filters, minLimit: p.min, maxLimit: p.max });
                }}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                {LIMIT_PRESETS.map((p, i) => (
                  <option key={p.label} value={i}>{p.label}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">Monthly Income (₦)</span>
              <select
                value={incomePresetIdx >= 0 ? incomePresetIdx : 0}
                onChange={(e) => {
                  const p = INCOME_PRESETS[Number(e.target.value)];
                  onFiltersChange({ ...filters, minIncome: p.min, maxIncome: p.max });
                }}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                {INCOME_PRESETS.map((p, i) => (
                  <option key={p.label} value={i}>{p.label}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">Repayment Status</span>
              <select
                value={filters.repaymentStatus ?? 'all'}
                onChange={(e) => onFiltersChange({ ...filters, repaymentStatus: e.target.value })}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="current">Current (0 DPD in 6M)</option>
                <option value="delayed">Any Delay (1+ mo DPD)</option>
                <option value="repeated">Repeated Delays (2+ mo)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-medium text-[#5A6B7D]">Account Tenure</span>
              <select
                value={tenurePresetIdx >= 0 ? tenurePresetIdx : 0}
                onChange={(e) => {
                  const p = TENURE_PRESETS[Number(e.target.value)];
                  onFiltersChange({ ...filters, minTenure: p.min, maxTenure: p.max });
                }}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                {TENURE_PRESETS.map((p, i) => (
                  <option key={p.label} value={i}>{p.label}</option>
                ))}
              </select>
            </label>

            <div className="flex flex-col justify-end text-[11px] text-[#5A6B7D]">
              <span>Active model</span>
              <span className="truncate font-medium text-[#12304A]">{data.activeModelName}</span>
            </div>
          </div>
        )}
      </section>

      {/* All 11 Executive KPI Cards — Clean Flat Grid */}
      <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-4">
        <KpiTile
          label="Total Customers"
          value={formatNumber(kpis.totalCustomers)}
          meta={`${formatNumber(kpis.historicalDefaultsCount)} observed defaults`}
        />
        <KpiTile
          label="Total Credit Facilities"
          value={formatNairaCompact(kpis.totalFacilityLimits)}
          meta={formatNaira(kpis.totalFacilityLimits)}
        />
        <KpiTile
          label="Total Outstanding Balance"
          value={formatNairaCompact(kpis.totalOutstandingBalance)}
          meta={formatNaira(kpis.totalOutstandingBalance)}
          tone="navy"
        />
        <KpiTile
          label="Illustrative Expected Credit Loss"
          value={formatNairaCompact(kpis.illustrativeEcl)}
          meta={`LGD ${formatPct(kpis.lgdAssumption, false, 0)} · EAD ${kpis.eadMultiplier.toFixed(1)}×`}
          tone="danger"
        />
        <KpiTile
          label="Avg Monthly Net Income"
          value={formatNaira(kpis.avgMonthlyIncome)}
          meta="Per customer account"
        />
        <KpiTile
          label="Avg Monthly Living Expenses"
          value={formatNaira(kpis.avgMonthlyExpenses)}
          meta={`${((kpis.avgMonthlyExpenses / Math.max(1, kpis.avgMonthlyIncome)) * 100).toFixed(1)}% of avg income`}
        />
        <KpiTile
          label="Customers with Delays (6M)"
          value={formatNumber(kpis.customersWithDelays)}
          meta={`${kpis.delaySharePct}% of active cohort`}
          tone="amber"
        />
        <KpiTile
          label="Historical Default Rate"
          value={`${kpis.historicalDefaultRate.toFixed(2)}%`}
          meta="Default_Next_Month = 1"
          tone="danger"
        />
        <KpiTile
          label="Average Credit Utilisation"
          value={`${kpis.avgCreditUtilisation.toFixed(1)}%`}
          meta="Balance / Facility Limit"
        />
        <KpiTile
          label="High Credit Exposure Accounts"
          value={formatNumber(kpis.highExposureCustomers)}
          meta={`≥ ${formatNairaCompact(kpis.highExposureThresholdNgn)} balance`}
        />
        <KpiTile
          label="Expected Defaults (Model)"
          value={formatNumber(kpis.expectedDefaults, 1)}
          meta="Sum of predicted PDs"
          tone="emerald"
        />
        <KpiTile
          label="ECL Coverage Ratio"
          value={`${((kpis.illustrativeEcl / Math.max(1, kpis.totalOutstandingBalance)) * 100).toFixed(2)}%`}
          meta="Illustrative ECL / Balance"
          tone="navy"
        />
      </section>

      {/* Analytical Lens Segmented Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#E6EDF4] p-1">
          {(
            [
              { id: 'overview', label: 'Geography & Products' },
              { id: 'segments', label: 'Employment, Industry & Channels' },
              { id: 'repayment', label: '6-Month Repayment Trends' },
              { id: 'pressure', label: 'Nigerian Economic Pressure' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveLens(tab.id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeLens === tab.id
                  ? 'bg-white text-[#12304A] shadow-sm'
                  : 'text-[#5A6B7D] hover:text-[#12304A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="text-xs text-[#5A6B7D]">
          Reporting period: September 2026 · Currency: Nigerian Naira (₦)
        </div>
      </div>

      {/* LENS 1: Geography & Products */}
      {activeLens === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <ChartCard
            title="Credit Exposure & Customer Count by State / FCT"
            subtitle="Top Nigerian markets ranked by total outstanding loan balance (₦)"
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byState} margin={{ left: 4, right: 12, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    angle={-30}
                    textAnchor="end"
                    height={55}
                  />
                  <YAxis
                    tickFormatter={(v) => formatNairaCompact(v)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={64}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => {
                      const n = Number(value);
                      if (name === 'totalExposure') return [formatNaira(n), 'Outstanding Balance'];
                      return [formatNumber(n), 'Customers'];
                    }}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="totalExposure" fill={BRAND_COLORS.navy} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Observed Default Rate by State & FCT"
            subtitle="Historical share of accounts defaulting next month (descriptive comparison)"
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...charts.byState].sort((a, b) => b.defaultRate - a.defaultRate)}
                  layout="vertical"
                  margin={{ left: 16, right: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#12304A' }}
                    width={82}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`${(Number(val) * 100).toFixed(2)}%`, 'Default Rate']}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="defaultRate" radius={[0, 4, 4, 0]}>
                    {[...charts.byState]
                      .sort((a, b) => b.defaultRate - a.defaultRate)
                      .map((entry, idx) => (
                        <Cell
                          key={idx}
                          fill={
                            entry.defaultRate >= 0.24
                              ? BRAND_COLORS.danger
                              : entry.defaultRate >= 0.17
                                ? BRAND_COLORS.amber
                                : BRAND_COLORS.emerald
                          }
                        />
                      ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Portfolio Distribution by Loan Product"
            subtitle="Share of total outstanding balance across commercial & retail products"
          >
            <div className="grid h-72 items-center gap-4 sm:grid-cols-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={charts.byProduct}
                    dataKey="totalExposure"
                    nameKey="label"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={2}
                  >
                    {charts.byProduct.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => [formatNaira(Number(val)), 'Outstanding Balance']}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2.5">
                {charts.byProduct.map((p, idx) => (
                  <div key={p.label} className="flex items-center justify-between text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate text-[#12304A]">{p.label}</span>
                    </div>
                    <span className="ml-2 font-mono text-[11px] font-medium text-[#5A6B7D] tabular-nums">
                      {formatNairaCompact(p.totalExposure)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </ChartCard>

          <ChartCard
            title="Default Rate & Average Credit Utilisation by Loan Product"
            subtitle="Comparing delinquency severity against credit line drawdowns"
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byProduct} margin={{ bottom: 20, right: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickFormatter={(v) => truncateLabel(v, 14)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis
                    tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={46}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      `${(Number(val) * 100).toFixed(2)}%`,
                      name === 'defaultRate' ? 'Default Rate' : 'Avg Credit Utilisation',
                    ]}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Legend
                    formatter={(v) => (v === 'defaultRate' ? 'Default Rate' : 'Avg Utilisation')}
                    wrapperStyle={{ fontSize: 11 }}
                  />
                  <Bar dataKey="avgUtilisation" fill={BRAND_COLORS.navy} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="defaultRate" fill={BRAND_COLORS.danger} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>
      )}

      {/* LENS 2: Employment, Industry & Acquisition Channels */}
      {activeLens === 'segments' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <ChartCard
            title="Outstanding Balance & Average Income by Employment Category"
            subtitle="Comparing exposure size and monthly Naira earnings across borrower segments"
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={charts.byEmployment} margin={{ bottom: 18, right: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickFormatter={(v) => truncateLabel(v, 15)}
                    tick={{ fontSize: 10.5, fill: '#475569' }}
                    interval={0}
                    angle={-12}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis
                    yAxisId="left"
                    tickFormatter={(v) => formatNairaCompact(v)}
                    tick={{ fontSize: 10.5, fill: '#475569' }}
                    width={62}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickFormatter={(v) => formatNairaCompact(v)}
                    tick={{ fontSize: 10.5, fill: '#0B6B53' }}
                    width={58}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      formatNaira(Number(val)),
                      name === 'totalExposure' ? 'Total Outstanding' : 'Avg Monthly Income',
                    ]}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    yAxisId="left"
                    dataKey="totalExposure"
                    name="Total Exposure"
                    fill={BRAND_COLORS.navy}
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="avgIncome"
                    name="Avg Monthly Income"
                    stroke={BRAND_COLORS.emerald}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Default Rate & Distribution by Employment Category"
            subtitle="Share of borrowers and observed next-month default rate"
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.byEmployment} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    tickFormatter={(v) => truncateLabel(v, 20)}
                    tick={{ fontSize: 11, fill: '#12304A' }}
                    width={136}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`${(Number(val) * 100).toFixed(2)}%`, 'Default Rate']}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="defaultRate" radius={[0, 4, 4, 0]}>
                    {charts.byEmployment.map((e, i) => (
                      <Cell
                        key={i}
                        fill={
                          e.defaultRate >= 0.25
                            ? BRAND_COLORS.danger
                            : e.defaultRate >= 0.16
                              ? BRAND_COLORS.amber
                              : BRAND_COLORS.emerald
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Industry / Sector Default Rate & Exposure"
            subtitle="Evaluating commercial & salaried concentration risk across 11 Nigerian sectors"
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...charts.byIndustry].sort((a, b) => b.defaultRate - a.defaultRate)}
                  layout="vertical"
                  margin={{ left: 8, right: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    tickFormatter={(v) => truncateLabel(v, 22)}
                    tick={{ fontSize: 10.5, fill: '#12304A' }}
                    width={148}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`${(Number(val) * 100).toFixed(2)}%`, 'Default Rate']}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="defaultRate" fill={BRAND_COLORS.navyLight} radius={[0, 4, 4, 0]}>
                    {[...charts.byIndustry]
                      .sort((a, b) => b.defaultRate - a.defaultRate)
                      .map((item, i) => (
                        <Cell
                          key={i}
                          fill={
                            item.defaultRate >= 0.24
                              ? BRAND_COLORS.danger
                              : item.defaultRate >= 0.16
                                ? BRAND_COLORS.gold
                                : BRAND_COLORS.emerald
                          }
                        />
                      ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Default Rate by Acquisition Channel"
            subtitle="Comparing credit quality across origination pathways"
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...charts.byChannel].sort((a, b) => b.defaultRate - a.defaultRate)}
                  margin={{ bottom: 24, right: 12 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickFormatter={(v) => truncateLabel(v, 16)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    angle={-15}
                    textAnchor="end"
                    height={54}
                  />
                  <YAxis
                    tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={46}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`${(Number(val) * 100).toFixed(2)}%`, 'Default Rate']}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="defaultRate" radius={[4, 4, 0, 0]}>
                    {[...charts.byChannel]
                      .sort((a, b) => b.defaultRate - a.defaultRate)
                      .map((c, i) => (
                        <Cell
                          key={i}
                          fill={
                            c.defaultRate >= 0.24
                              ? BRAND_COLORS.danger
                              : c.defaultRate >= 0.16
                                ? BRAND_COLORS.amber
                                : BRAND_COLORS.emerald
                          }
                        />
                      ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>
      )}

      {/* LENS 3: 6-Month Repayment Trends */}
      {activeLens === 'repayment' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <ChartCard
            title="Six-Month Loan Balances vs Repayments (Apr – Sep 2026)"
            subtitle="Tracking aggregate exposure and cash collected across the reporting window"
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={charts.monthlyPerformance} margin={{ right: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    tickFormatter={(v) => formatNairaCompact(v)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={64}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      formatNaira(Number(val)),
                      name === 'totalOutstanding' ? 'Total Outstanding' : 'Amount Repaid',
                    ]}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="totalOutstanding"
                    name="Total Outstanding"
                    fill={BRAND_COLORS.navy}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="totalRepaid"
                    name="Amount Repaid"
                    fill={BRAND_COLORS.emerald}
                    radius={[4, 4, 0, 0]}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Delayed Accounts & Repayment Rate Trend (6M)"
            subtitle="Monthly count of past-due accounts alongside repayment-to-balance percentage"
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={charts.monthlyPerformance} margin={{ right: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={50}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#0B6B53' }}
                    width={46}
                  />
                  <Tooltip
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    yAxisId="left"
                    dataKey="delayedCustomers"
                    name="Delayed Accounts"
                    fill={BRAND_COLORS.amber}
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="repaymentRate"
                    name="Repayment Rate (%)"
                    stroke={BRAND_COLORS.emerald}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <ChartCard
            title="Repeated Repayment Delays vs Default Rate"
            subtitle="Accounts grouped by Months_Past_Due_in_Last_6_Months"
            className="lg:col-span-2"
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={charts.delayBuckets} margin={{ right: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    width={56}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                    tick={{ fontSize: 11, fill: BRAND_COLORS.danger }}
                    width={48}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => {
                      if (name === 'defaultRate') return [`${(Number(val) * 100).toFixed(2)}%`, 'Default Rate'];
                      return [formatNumber(Number(val)), 'Customers'];
                    }}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    yAxisId="left"
                    dataKey="count"
                    name="Customers"
                    fill={BRAND_COLORS.navy}
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="defaultRate"
                    name="Default Rate"
                    stroke={BRAND_COLORS.danger}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>
      )}

      {/* LENS 4: Nigerian Economic Pressure Analysis */}
      {activeLens === 'pressure' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <KpiTile
              label="High Commitment (Exp ≥ 80% Inc)"
              value={`${economicPressureStats.highCommitmentPct}%`}
              meta={`${formatNumber(economicPressureStats.highCommitmentCount)} accts · ${economicPressureStats.highCommitmentDefaultRate}% default`}
              tone="danger"
            />
            <KpiTile
              label="Irregular Income (Vol ≥ 0.45)"
              value={`${economicPressureStats.irregularIncomePct}%`}
              meta={`${formatNumber(economicPressureStats.irregularIncomeCount)} accts · ${economicPressureStats.irregularIncomeDefaultRate}% default`}
              tone="amber"
            />
            <KpiTile
              label="Repeated Delays (2+ Months)"
              value={`${economicPressureStats.repeatedDelayPct}%`}
              meta={`${formatNumber(economicPressureStats.repeatedDelayCount)} accts · ${economicPressureStats.repeatedDelayDefaultRate}% default`}
              tone="danger"
            />
            <KpiTile
              label="High Utilisation (≥ 80% Limit)"
              value={formatNumber(economicPressureStats.highUtilCount)}
              meta={`${economicPressureStats.highUtilDefaultRate}% observed default rate`}
              tone="navy"
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard
              title="Income-to-Expense Ratio Bands vs Default Rate"
              subtitle="Household cash-flow cushion relative to observed next-month defaults"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={charts.incomeExpenseBuckets} margin={{ right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: '#475569' }} />
                    <YAxis
                      yAxisId="left"
                      tickFormatter={(v) => formatNairaCompact(v)}
                      tick={{ fontSize: 10.5, fill: '#475569' }}
                      width={60}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 10.5, fill: BRAND_COLORS.danger }}
                      width={46}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => {
                        if (name === 'defaultRate') return [`${(Number(val) * 100).toFixed(2)}%`, 'Default Rate'];
                        return [formatNaira(Number(val)), name === 'avgIncome' ? 'Avg Income' : 'Avg Expenses'];
                      }}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="avgIncome" name="Avg Income" fill={BRAND_COLORS.emerald} radius={[3, 3, 0, 0]} />
                    <Bar yAxisId="left" dataKey="avgExpense" name="Avg Expenses" fill={BRAND_COLORS.gold} radius={[3, 3, 0, 0]} />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="defaultRate"
                      name="Default Rate"
                      stroke={BRAND_COLORS.danger}
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Credit Utilisation vs Default Rate"
              subtitle="Accounts borrowing near or above facility limits"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={charts.utilisationBuckets} margin={{ right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#475569' }} width={48} />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: BRAND_COLORS.danger }}
                      width={46}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => {
                        if (name === 'defaultRate') return [`${(Number(val) * 100).toFixed(2)}%`, 'Default Rate'];
                        return [formatNumber(Number(val)), 'Customers'];
                      }}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="count" name="Customers" fill={BRAND_COLORS.navy} radius={[4, 4, 0, 0]} />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="defaultRate"
                      name="Default Rate"
                      stroke={BRAND_COLORS.danger}
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Income Volatility vs Observed & Predicted Default Rate"
              subtitle="Comparing irregular cash-flow segments against model risk estimates"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.volatilityBuckets} margin={{ right: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: '#475569' }} />
                    <YAxis
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={46}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        `${(Number(val) * 100).toFixed(2)}%`,
                        name === 'defaultRate' ? 'Observed Default Rate' : 'Avg Predicted PD',
                      ]}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="defaultRate" name="Observed Default Rate" fill={BRAND_COLORS.danger} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="avgPd" name="Avg Predicted PD" fill={BRAND_COLORS.navy} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Outstanding Balance-to-Monthly-Income Multiple"
              subtitle="Debt load relative to monthly net earnings (₦)"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={charts.balanceToIncomeBuckets} margin={{ right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: '#475569' }} />
                    <YAxis
                      yAxisId="left"
                      tickFormatter={(v) => formatNairaCompact(v)}
                      tick={{ fontSize: 10.5, fill: '#475569' }}
                      width={60}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 10.5, fill: BRAND_COLORS.danger }}
                      width={46}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => {
                        if (name === 'defaultRate') return [`${(Number(val) * 100).toFixed(2)}%`, 'Default Rate'];
                        return [formatNaira(Number(val)), 'Outstanding Exposure'];
                      }}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="exposure" name="Outstanding Exposure" fill={BRAND_COLORS.navyLight} radius={[4, 4, 0, 0]} />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="defaultRate"
                      name="Default Rate"
                      stroke={BRAND_COLORS.danger}
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>

          <div className="rounded-xl border border-[#DDE5EE] bg-white px-5 py-4 text-xs leading-relaxed text-[#475569]">
            <strong className="font-semibold text-[#12304A]">Methodological Limitation:</strong>{' '}
            This snapshot captures cross-sectional borrower expense-to-income ratios and repayment behaviour without customer-level longitudinal price-inflation series or external macroeconomic controls. Higher observed default rates among high-expense borrowers indicate a <em>predictive association</em>, not proof that headline Nigerian inflation directly caused individual defaults.
          </div>
        </div>
      )}

      {/* Executive AI Insights Section */}
      <ChartCard
        title="Executive AI Portfolio Briefing"
        subtitle="Concise management commentary generated from your live filtered NGN calculations"
        action={
          <button
            onClick={() => void handleGenerateInsights()}
            disabled={aiLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B6B53] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#095542] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {aiLoading ? 'Synthesising…' : aiInsight ? 'Regenerate Briefing' : 'Generate Briefing'}
          </button>
        }
      >
        {aiError && (
          <div className="rounded-lg border border-[#DC2626]/25 bg-[#DC2626]/5 px-4 py-3 text-xs text-[#DC2626]">
            {aiError}
          </div>
        )}
        {!aiInsight && !aiLoading && !aiError && (
          <p className="text-xs leading-relaxed text-[#5A6B7D]">
            Click <strong className="font-medium text-[#12304A]">Generate Briefing</strong> to have Gemini interpret the currently filtered portfolio — highlighting highest-risk states, vulnerable employment groups, loan product exposure, repayment patterns, and practical risk-management considerations strictly grounded in your calculated numbers.
          </p>
        )}
        {aiLoading && (
          <div className="space-y-2 py-2">
            <div className="h-3 w-3/4 animate-pulse rounded bg-[#E6EDF4]" />
            <div className="h-3 w-full animate-pulse rounded bg-[#E6EDF4]" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-[#E6EDF4]" />
          </div>
        )}
        {aiInsight && !aiLoading && <div className="space-y-1">{renderAiText(aiInsight)}</div>}
      </ChartCard>

      {/* Highest Predicted Risk Accounts Table */}
      <ChartCard
        title="Highest-Risk Accounts in Active Filter"
        subtitle="Top 12 accounts ranked by actual model predicted probability of default (PD)"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#DDE5EE] text-[11px] font-medium text-[#5A6B7D]">
                <th className="py-2.5 pr-3">Customer ID</th>
                <th className="py-2.5 pr-3">State / FCT</th>
                <th className="py-2.5 pr-3">Employment</th>
                <th className="py-2.5 pr-3">Loan Product</th>
                <th className="py-2.5 pr-3 text-right">Monthly Income</th>
                <th className="py-2.5 pr-3 text-right">Outstanding Bal.</th>
                <th className="py-2.5 pr-3 text-right">Utilisation</th>
                <th className="py-2.5 pr-3 text-right">DPD Mo (6M)</th>
                <th className="py-2.5 pr-3 text-right">Predicted PD</th>
                <th className="py-2.5 text-right">Risk Tier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {data.sampleCustomers.map((c) => (
                <tr key={c.Customer_ID} className="transition-colors hover:bg-[#F4F7FA]/80">
                  <td className="py-2.5 pr-3 font-mono font-medium text-[#12304A]">{c.Customer_ID}</td>
                  <td className="py-2.5 pr-3 text-[#334155]">{c.State_or_FCT}</td>
                  <td className="py-2.5 pr-3 text-[#334155]">{truncateLabel(c.Employment_Category, 20)}</td>
                  <td className="py-2.5 pr-3 text-[#334155]">{truncateLabel(c.Loan_Product, 20)}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#334155]">
                    {formatNaira(c.Monthly_Net_Income_NGN)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#12304A] font-medium">
                    {formatNaira(c.OUTSTANDING_BALANCE_1_NGN)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#334155]">
                    {formatPct(c.Current_Credit_Utilisation_Ratio)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#334155]">
                    {c.Months_Past_Due_in_Last_6_Months}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold text-[#DC2626]">
                    {formatPct(c.predictedPd)}
                  </td>
                  <td className={`py-2.5 text-right font-medium ${getRiskTextColor(c.riskCategory)}`}>
                    {c.riskCategory}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartCard>
    </div>
  );
};

interface KpiTileProps {
  label: string;
  value: string;
  meta: string;
  tone?: 'default' | 'navy' | 'emerald' | 'amber' | 'danger';
}

const KpiTile: React.FC<KpiTileProps> = ({ label, value, meta, tone = 'default' }) => {
  const valueClass =
    tone === 'emerald'
      ? 'text-[#0B6B53]'
      : tone === 'danger'
        ? 'text-[#DC2626]'
        : tone === 'amber'
          ? 'text-[#B45309]'
          : 'text-[#12304A]';

  return (
    <div className="rounded-xl border border-[#DDE5EE] bg-white px-4 py-3.5">
      <div className="text-[11px] font-medium text-[#5A6B7D]">{label}</div>
      <div className={`mt-1.5 font-mono text-xl font-semibold tracking-tight tabular-nums ${valueClass}`}>
        {value}
      </div>
      <div className="mt-1 truncate text-[11px] text-[#64748B]" title={meta}>
        {meta}
      </div>
    </div>
  );
};
