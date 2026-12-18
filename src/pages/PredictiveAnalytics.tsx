import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  CustomerPredictionRow,
  MLOverviewData,
  PaginatedPredictionsResponse,
} from '../types/banking';
import { apiFetch } from '../utils/api';
import {
  BRAND_COLORS,
  formatNaira,
  formatNairaCompact,
  formatNumber,
  formatPct,
  getRiskBarColor,
  getRiskTextColor,
  truncateLabel,
} from '../utils/format';
import { ChartCard } from '../components/ChartCard';

interface PredictiveAnalyticsProps {
  refreshKey: number;
  onSettingsSynced: () => void;
}

export const PredictiveAnalytics: React.FC<PredictiveAnalyticsProps> = ({
  refreshKey,
  onSettingsSynced,
}) => {
  const [overview, setOverview] = useState<MLOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modelId, setModelId] = useState<'logistic_regression' | 'random_forest'>('logistic_regression');
  const [classThresh, setClassThresh] = useState(0.35);
  const [lowMax, setLowMax] = useState(0.15);
  const [modMax, setModMax] = useState(0.35);
  const [highMax, setHighMax] = useState(0.6);
  const [lgd, setLgd] = useState(0.45);
  const [eadMult, setEadMult] = useState(1.0);

  const [section, setSection] = useState<'evaluation' | 'risk_tiers' | 'ecl' | 'customers' | 'fairness'>('evaluation');

  // Customer predictions table state
  const [preds, setPreds] = useState<PaginatedPredictionsResponse | null>(null);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('All');
  const [sortBy, setSortBy] = useState('predictedPd');
  const [page, setPage] = useState(1);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerPredictionRow | null>(null);

  const fetchOverview = useCallback(
    async (overrides?: Partial<{
      modelId: 'logistic_regression' | 'random_forest';
      classThresh: number;
      lowMax: number;
      modMax: number;
      highMax: number;
      lgd: number;
      eadMult: number;
    }>) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          modelId: overrides?.modelId ?? modelId,
          classificationThreshold: String(overrides?.classThresh ?? classThresh),
          lowMax: String(overrides?.lowMax ?? lowMax),
          moderateMax: String(overrides?.modMax ?? modMax),
          highMax: String(overrides?.highMax ?? highMax),
          lgd: String(overrides?.lgd ?? lgd),
          eadMult: String(overrides?.eadMult ?? eadMult),
        });
        const res = await apiFetch<MLOverviewData>(
          `/api/ml/overview?${params.toString()}`
        );
        const data = res.data;
        setOverview(data);
        setModelId(data.selectedModelId);
        setClassThresh(data.classificationThreshold);
        setLowMax(data.thresholds.lowMax);
        setModMax(data.thresholds.moderateMax);
        setHighMax(data.thresholds.highMax);
        setLgd(data.lgdAssumption);
        setEadMult(data.eadMultiplier);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load ML analytics.');
      } finally {
        setLoading(false);
      }
    },
    [modelId, classThresh, lowMax, modMax, highMax, lgd, eadMult]
  );

  useEffect(() => {
    void fetchOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const fetchCustomers = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        modelId,
        search,
        tier: tierFilter,
        sortBy,
        sortDir: 'desc',
        page: String(page),
        pageSize: '15',
      });
      const res = await apiFetch<PaginatedPredictionsResponse>(
        `/api/ml/customers?${params.toString()}`
      );
      setPreds(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Customer predictions could not be loaded.');
    }
  }, [modelId, search, tierFilter, sortBy, page]);

  useEffect(() => {
    if (section === 'customers' && overview) {
      void fetchCustomers();
    }
  }, [section, overview, fetchCustomers]);

  const applyParameters = async (overrides?: Parameters<typeof fetchOverview>[0]) => {
    await fetchOverview(overrides);
    onSettingsSynced();
  };

  const handleRetrain = async () => {
    setRetraining(true);
    setError(null);
    try {
      const res = await apiFetch<MLOverviewData>('/api/ml/retrain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelId, classificationThreshold: classThresh, testRatio: 0.2 }),
      });
      setOverview(res.data);
      onSettingsSynced();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retraining failed.');
    } finally {
      setRetraining(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="space-y-5">
        <div className="h-24 animate-pulse rounded-xl border border-[#DDE5EE] bg-white" />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-xl border border-[#DDE5EE] bg-white" />
          <div className="h-72 animate-pulse rounded-xl border border-[#DDE5EE] bg-white" />
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="rounded-xl border border-[#DC2626]/25 bg-white p-8 text-center">
        <AlertCircle className="mx-auto mb-2 h-8 w-8 text-[#DC2626]" />
        <p className="font-display text-sm font-semibold text-[#12304A]">Unable to load ML analytics</p>
        <p className="mt-1 text-xs text-[#5A6B7D]">{error}</p>
      </div>
    );
  }

  const activeModel = overview.models[modelId];
  const lr = overview.models.logistic_regression;
  const rf = overview.models.random_forest;

  // Build aligned curve arrays for side-by-side comparison
  const rocChartData = Array.from({ length: 21 }, (_, idx) => {
    const x = Number((idx * 0.05).toFixed(2));
    const closest = (pts: { x: number; y: number }[]) =>
      pts.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best), pts[0]).y;
    return { fpr: x, lrTpr: closest(lr.rocCurve), rfTpr: closest(rf.rocCurve), baseline: x };
  });

  const prChartData = Array.from({ length: 20 }, (_, idx) => {
    const x = Number(((idx + 1) * 0.05).toFixed(2));
    const closest = (pts: { x: number; y: number }[]) =>
      pts.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best), pts[0]).y;
    return { recall: x, lrPrec: closest(lr.prCurve), rfPrec: closest(rf.prCurve) };
  });

  const calChartData = activeModel.calibrationCurve.map((b) => ({
    ...b,
    ideal: b.meanPredicted,
  }));

  const cm = activeModel.confusionMatrix;
  const cmTotal = Math.max(1, cm.tp + cm.fp + cm.tn + cm.fn);

  return (
    <div className="space-y-6">
      {/* Top Control Strip */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DDE5EE] bg-white px-5 py-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-semibold text-[#12304A]">
              Active Scoring Pipeline
            </h2>
            <span className="text-[#94A3B8]">·</span>
            <span className="text-xs text-[#5A6B7D] tabular-nums">
              {formatNumber(overview.trainSize)} train / {formatNumber(overview.testSize)} test · {overview.featureCount} encoded features · Imbalance {overview.classImbalanceRatio}:1
            </span>
          </div>
          <p className="text-xs text-[#5A6B7D]">{overview.validationMethod}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-[#E6EDF4] p-1">
            {(['logistic_regression', 'random_forest'] as const).map((id) => (
              <button
                key={id}
                onClick={() => void applyParameters({ modelId: id })}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  modelId === id
                    ? 'bg-white text-[#12304A] shadow-sm'
                    : 'text-[#5A6B7D] hover:text-[#12304A]'
                }`}
              >
                {id === 'logistic_regression' ? 'Logistic Regression' : 'Random Forest'}
              </button>
            ))}
          </div>
          <button
            onClick={() => void handleRetrain()}
            disabled={retraining}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#12304A] transition-colors hover:bg-[#F4F7FA] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retraining ? 'animate-spin' : ''}`} />
            {retraining ? 'Retraining…' : 'Retrain Models'}
          </button>
        </div>
      </section>

      {/* Section Navigation */}
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#E6EDF4] p-1 w-fit">
        {(
          [
            { id: 'evaluation', label: 'Model Evaluation & Drivers' },
            { id: 'risk_tiers', label: 'Risk Categories & Thresholds' },
            { id: 'ecl', label: 'Expected Credit Loss (₦)' },
            { id: 'customers', label: 'Customer Predictions' },
            { id: 'fairness', label: 'Fairness Audit' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSection(tab.id)}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              section === tab.id
                ? 'bg-white text-[#12304A] shadow-sm'
                : 'text-[#5A6B7D] hover:text-[#12304A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SECTION 1: Model Evaluation & Feature Importance */}
      {section === 'evaluation' && (
        <div className="space-y-5">
          {/* Model Selection Rationale */}
          <div className="rounded-xl border border-[#0B6B53]/25 bg-[#0B6B53]/5 px-5 py-3.5 text-xs leading-relaxed text-[#12304A]">
            <strong className="font-semibold text-[#0B6B53]">Model Selection Rationale: </strong>
            {overview.bestModelRationale}
          </div>

          {/* Model Comparison Matrix */}
          <ChartCard
            title="Model Performance Comparison (Stratified Holdout & 5-Fold Cross-Validation)"
            subtitle="All metrics computed from real predictions — no synthetic benchmark overrides"
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DDE5EE] text-[11px] font-medium text-[#5A6B7D]">
                    <th className="py-2.5 pr-4">Model</th>
                    <th className="py-2.5 px-3 text-right">ROC-AUC</th>
                    <th className="py-2.5 px-3 text-right">PR-AUC</th>
                    <th className="py-2.5 px-3 text-right">F1-Score</th>
                    <th className="py-2.5 px-3 text-right">Accuracy</th>
                    <th className="py-2.5 px-3 text-right">Precision</th>
                    <th className="py-2.5 px-3 text-right">Recall</th>
                    <th className="py-2.5 px-3 text-right">Brier Score</th>
                    <th className="py-2.5 pl-3 text-right">5-Fold CV ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {[lr, rf].map((m) => {
                    const isSelected = m.id === modelId;
                    return (
                      <tr
                        key={m.id}
                        className={isSelected ? 'bg-[#0B6B53]/5' : 'hover:bg-[#F4F7FA]/70'}
                      >
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#12304A]">
                            {m.name} {isSelected ? '· Active' : ''}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#5A6B7D]">
                            Fit time: {m.trainingTimeMs} ms
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-[#12304A]">
                          {m.rocAuc.toFixed(3)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#334155]">
                          {m.prAuc.toFixed(3)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#334155]">
                          {m.f1Score.toFixed(3)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#334155]">
                          {formatPct(m.accuracy)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#334155]">
                          {formatPct(m.precision)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#334155]">
                          {formatPct(m.recall)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#334155]">
                          {m.brierScore.toFixed(4)}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#12304A]">
                          {m.cvSummary.rocAucMean.toFixed(3)} ± {m.cvSummary.rocAucStd.toFixed(3)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </ChartCard>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard
              title="ROC Curve Comparison"
              subtitle="True Positive Rate vs False Positive Rate across thresholds"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rocChartData} margin={{ right: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="fpr"
                      type="number"
                      domain={[0, 1]}
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      domain={[0, 1]}
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={44}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        `${(Number(val) * 100).toFixed(1)}%`,
                        name === 'lrTpr' ? 'Logistic Regression' : name === 'rfTpr' ? 'Random Forest' : 'Random Chance',
                      ]}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="lrTpr" name={`LR (AUC ${lr.rocAuc.toFixed(3)})`} stroke={BRAND_COLORS.navy} strokeWidth={2.2} dot={false} />
                    <Line type="monotone" dataKey="rfTpr" name={`RF (AUC ${rf.rocAuc.toFixed(3)})`} stroke={BRAND_COLORS.emerald} strokeWidth={2.2} dot={false} />
                    <Line type="monotone" dataKey="baseline" name="Random" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth={1.2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Precision–Recall Curve"
              subtitle="Evaluating default detection trade-offs under class imbalance"
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={prChartData} margin={{ right: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="recall"
                      type="number"
                      domain={[0, 1]}
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      domain={[0, 1]}
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={44}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        `${(Number(val) * 100).toFixed(1)}%`,
                        name === 'lrPrec' ? 'Logistic Regression' : 'Random Forest',
                      ]}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="lrPrec" name={`LR (PR-AUC ${lr.prAuc.toFixed(3)})`} stroke={BRAND_COLORS.navy} strokeWidth={2.2} dot={false} />
                    <Line type="monotone" dataKey="rfPrec" name={`RF (PR-AUC ${rf.prAuc.toFixed(3)})`} stroke={BRAND_COLORS.emerald} strokeWidth={2.2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title={`Calibration Curve — ${activeModel.name}`}
              subtitle={`10-bin reliability plot (Brier score: ${activeModel.brierScore.toFixed(4)})`}
            >
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={calChartData} margin={{ right: 12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="meanPredicted"
                      type="number"
                      domain={[0, 1]}
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      domain={[0, 1]}
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={44}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        `${(Number(val) * 100).toFixed(1)}%`,
                        name === 'observedRate' ? 'Observed Default Rate' : 'Perfect Calibration',
                      ]}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="observedRate" name="Observed Default Rate" stroke={BRAND_COLORS.emerald} strokeWidth={2.5} dot={{ r: 4 }} />
                    <Line type="monotone" dataKey="ideal" name="Ideal Diagonal" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth={1.3} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard
              title="Confusion Matrix (Holdout Test Set)"
              subtitle={`Decision threshold: ${(classThresh * 100).toFixed(0)}% predicted PD`}
              action={
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#5A6B7D]">Cutoff:</span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.8}
                    step={0.05}
                    value={classThresh}
                    onChange={(e) => setClassThresh(Number(e.target.value))}
                    onMouseUp={() => void applyParameters({ classThresh })}
                    onTouchEnd={() => void applyParameters({ classThresh })}
                    className="w-24 accent-[#0B6B53]"
                  />
                  <span className="font-mono font-semibold text-[#12304A] tabular-nums">
                    {(classThresh * 100).toFixed(0)}%
                  </span>
                </div>
              }
            >
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-lg border border-[#0B6B53]/25 bg-[#0B6B53]/8 p-4">
                  <div className="text-[11px] font-medium text-[#0B6B53]">True Negative (No Default)</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[#12304A] tabular-nums">{formatNumber(cm.tn)}</div>
                  <div className="mt-1 text-[11px] text-[#5A6B7D] tabular-nums">{((cm.tn / cmTotal) * 100).toFixed(1)}% of test set</div>
                </div>
                <div className="rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/10 p-4">
                  <div className="text-[11px] font-medium text-[#B45309]">False Positive (Flagged, Paid)</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[#12304A] tabular-nums">{formatNumber(cm.fp)}</div>
                  <div className="mt-1 text-[11px] text-[#5A6B7D] tabular-nums">{((cm.fp / cmTotal) * 100).toFixed(1)}% of test set</div>
                </div>
                <div className="rounded-lg border border-[#DC2626]/25 bg-[#DC2626]/8 p-4">
                  <div className="text-[11px] font-medium text-[#DC2626]">False Negative (Missed Default)</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[#12304A] tabular-nums">{formatNumber(cm.fn)}</div>
                  <div className="mt-1 text-[11px] text-[#5A6B7D] tabular-nums">{((cm.fn / cmTotal) * 100).toFixed(1)}% of test set</div>
                </div>
                <div className="rounded-lg border border-[#12304A]/25 bg-[#12304A]/8 p-4">
                  <div className="text-[11px] font-medium text-[#12304A]">True Positive (Caught Default)</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[#12304A] tabular-nums">{formatNumber(cm.tp)}</div>
                  <div className="mt-1 text-[11px] text-[#5A6B7D] tabular-nums">{((cm.tp / cmTotal) * 100).toFixed(1)}% of test set</div>
                </div>
              </div>
              <button
                onClick={() => void applyParameters({ classThresh })}
                className="mt-4 w-full rounded-lg border border-[#CBD5E1] py-2 text-xs font-medium text-[#12304A] transition-colors hover:bg-[#F4F7FA]"
              >
                Apply {(classThresh * 100).toFixed(0)}% Cutoff Across Evaluation &amp; Fairness Audit
              </button>
            </ChartCard>
          </div>

          {/* Global Feature Importance */}
          <ChartCard
            title={`Key Predictive Risk Factors — ${activeModel.name}`}
            subtitle={
              modelId === 'logistic_regression'
                ? 'Ranked by standardized absolute log-odds coefficient magnitude (red increases default risk; emerald decreases risk)'
                : 'Ranked by mean Gini impurity reduction across 28 decision trees'
            }
          >
            <div className="h-[420px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={activeModel.featureImportance.slice(0, 14)}
                  layout="vertical"
                  margin={{ left: 16, right: 24 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis
                    type="category"
                    dataKey="displayName"
                    tickFormatter={(v) => truncateLabel(v, 28)}
                    tick={{ fontSize: 11, fill: '#12304A' }}
                    width={190}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [Number(val).toFixed(4), 'Importance']}
                    contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="normalizedImportance" radius={[0, 4, 4, 0]}>
                    {activeModel.featureImportance.slice(0, 14).map((f, idx) => (
                      <Cell
                        key={idx}
                        fill={f.direction === 'increases_risk' ? BRAND_COLORS.danger : BRAND_COLORS.emerald}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#5A6B7D]">
              <strong className="font-medium text-[#12304A]">Predictive vs. Causal Interpretation:</strong>{' '}
              Feature importance indicates statistical predictive utility within this dataset, not causal proof. Individual repayment outcomes are influenced by external household and business factors outside banking snapshots.
            </p>
          </ChartCard>
        </div>
      )}

      {/* SECTION 2: Risk Categories & Adjustable Thresholds */}
      {section === 'risk_tiers' && (
        <div className="space-y-5">
          <ChartCard
            title="Adjustable Portfolio Risk Category Thresholds"
            subtitle="Configure PD cutoffs to dynamically reclassify all customers across every dashboard page"
          >
            <div className="grid gap-4 md:grid-cols-4">
              <label className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#0B6B53]">Low Risk Max PD</span>
                  <span className="font-mono font-semibold tabular-nums">{(lowMax * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.3}
                  step={0.01}
                  value={lowMax}
                  onChange={(e) => setLowMax(Number(e.target.value))}
                  className="w-full accent-[#0B6B53]"
                />
              </label>
              <label className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#B45309]">Moderate Risk Max PD</span>
                  <span className="font-mono font-semibold tabular-nums">{(modMax * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={Math.max(0.15, lowMax + 0.05)}
                  max={0.55}
                  step={0.01}
                  value={modMax}
                  onChange={(e) => setModMax(Number(e.target.value))}
                  className="w-full accent-[#D4A72C]"
                />
              </label>
              <label className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#C2410C]">High Risk Max PD</span>
                  <span className="font-mono font-semibold tabular-nums">{(highMax * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={Math.max(0.35, modMax + 0.05)}
                  max={0.85}
                  step={0.01}
                  value={highMax}
                  onChange={(e) => setHighMax(Number(e.target.value))}
                  className="w-full accent-[#F59E0B]"
                />
              </label>
              <div className="flex items-end">
                <button
                  onClick={() => void applyParameters({ lowMax, modMax, highMax })}
                  className="w-full rounded-lg bg-[#12304A] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1B4366]"
                >
                  Apply Risk Cutoffs
                </button>
              </div>
            </div>
          </ChartCard>

          <ChartCard
            title="Portfolio Distribution by Predicted Risk Category"
            subtitle={`Derived directly from ${activeModel.name} probabilities`}
          >
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.riskTiers}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#12304A' }} />
                    <YAxis
                      tickFormatter={(v) => formatNairaCompact(v)}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={64}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [formatNaira(Number(val)), 'Outstanding Balance']}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Bar dataKey="totalOutstanding" radius={[4, 4, 0, 0]}>
                      {overview.riskTiers.map((t) => (
                        <Cell key={t.category} fill={getRiskBarColor(t.category)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.riskTiers}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#12304A' }} />
                    <YAxis
                      tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                      tick={{ fontSize: 11, fill: '#475569' }}
                      width={46}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        `${(Number(val) * 100).toFixed(2)}%`,
                        name === 'historicalDefaultRate' ? 'Historical Default Rate' : 'Avg Predicted PD',
                      ]}
                      contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="historicalDefaultRate" name="Historical Default Rate" fill={BRAND_COLORS.danger} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="avgPredictedPd" name="Avg Predicted PD" fill={BRAND_COLORS.navy} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </ChartCard>

          <ChartCard title="Risk Tier Quantitative Breakdown" subtitle="All currency amounts in Nigerian Naira (₦)">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DDE5EE] text-[11px] font-medium text-[#5A6B7D]">
                    <th className="py-2.5 pr-3">Risk Category</th>
                    <th className="py-2.5 px-3 text-right">Customers</th>
                    <th className="py-2.5 px-3 text-right">Share</th>
                    <th className="py-2.5 px-3 text-right">Outstanding Bal. (₦)</th>
                    <th className="py-2.5 px-3 text-right">Avg Facility Limit (₦)</th>
                    <th className="py-2.5 px-3 text-right">Hist. Default Rate</th>
                    <th className="py-2.5 px-3 text-right">Avg Predicted PD</th>
                    <th className="py-2.5 px-3 text-right">Expected Defaults</th>
                    <th className="py-2.5 pl-3 text-right">Illustrative ECL (₦)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {overview.riskTiers.map((t) => (
                    <tr key={t.category} className="hover:bg-[#F4F7FA]/80">
                      <td className={`py-3 pr-3 font-semibold ${getRiskTextColor(t.category)}`}>
                        {t.category}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(t.count)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{t.sharePct.toFixed(1)}%</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#12304A]">
                        {formatNaira(t.totalOutstanding)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#475569]">
                        {formatNaira(t.avgFacilityLimit)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatPct(t.historicalDefaultRate)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium">{formatPct(t.avgPredictedPd)}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNumber(t.expectedDefaults, 1)}</td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-[#DC2626]">
                        {formatNaira(t.ecl)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ChartCard>
        </div>
      )}

      {/* SECTION 3: Expected Credit Loss (ECL) Analysis */}
      {section === 'ecl' && (
        <div className="space-y-5">
          <ChartCard
            title="Illustrative Expected Credit Loss Assumptions (PD × EAD × LGD)"
            subtitle="Hypothetical inputs only — adjust LGD and EAD multiplier to test portfolio loss sensitivity"
          >
            <div className="grid gap-5 md:grid-cols-4">
              <label className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#12304A]">LGD Assumption (%)</span>
                  <span className="font-mono font-semibold tabular-nums">{(lgd * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  value={lgd}
                  onChange={(e) => setLgd(Number(e.target.value))}
                  className="w-full accent-[#DC2626]"
                />
                <span className="text-[11px] text-[#64748B]">Loss Given Default (hypothetical)</span>
              </label>

              <label className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#12304A]">EAD Multiplier</span>
                  <span className="font-mono font-semibold tabular-nums">{eadMult.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.3}
                  step={0.05}
                  value={eadMult}
                  onChange={(e) => setEadMult(Number(e.target.value))}
                  className="w-full accent-[#12304A]"
                />
                <span className="text-[11px] text-[#64748B]">Applied to current balance (hypothetical)</span>
              </label>

              <div className="rounded-lg border border-[#DDE5EE] bg-[#F4F7FA]/60 p-3">
                <div className="text-[11px] font-medium text-[#5A6B7D]">Total Illustrative ECL</div>
                <div className="mt-1 font-mono text-xl font-semibold text-[#DC2626] tabular-nums">
                  {formatNairaCompact(overview.totalIllustrativeEcl)}
                </div>
                <div className="text-[11px] text-[#64748B] tabular-nums">{formatNaira(overview.totalIllustrativeEcl)}</div>
              </div>

              <div className="flex items-center">
                <button
                  onClick={() => void applyParameters({ lgd, eadMult })}
                  className="w-full rounded-lg bg-[#0B6B53] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#095542]"
                >
                  Recalculate ECL
                </button>
              </div>
            </div>
          </ChartCard>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard title="Expected Credit Loss by Loan Product (₦)" subtitle="Ranked by total illustrative credit loss exposure">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[...overview.eclByProduct].sort((a, b) => b.ecl - a.ecl)} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => formatNairaCompact(v)} tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis type="category" dataKey="label" tickFormatter={(v) => truncateLabel(v, 20)} tick={{ fontSize: 11, fill: '#12304A' }} width={142} />
                    <Tooltip formatter={(val: unknown) => [formatNaira(Number(val)), 'Illustrative ECL']} contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }} />
                    <Bar dataKey="ecl" fill={BRAND_COLORS.danger} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard title="Expected Credit Loss by State / FCT (₦)" subtitle="Top 10 Nigerian markets by illustrative ECL">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[...overview.eclByState].sort((a, b) => b.ecl - a.ecl).slice(0, 10)} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" tickFormatter={(v) => formatNairaCompact(v)} tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis type="category" dataKey="label" tick={{ fontSize: 11, fill: '#12304A' }} width={86} />
                    <Tooltip formatter={(val: unknown) => [formatNaira(Number(val)), 'Illustrative ECL']} contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }} />
                    <Bar dataKey="ecl" fill={BRAND_COLORS.navy} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>
        </div>
      )}

      {/* SECTION 4: Customer-Level Predictions & SHAP-style Explanations */}
      {section === 'customers' && (
        <ChartCard
          title="Customer-Level Predictions & Local Attribution"
          subtitle="Click any customer row to inspect exact additive risk drivers and mitigants"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search ID, state, product…"
                  className="rounded-lg border border-[#CBD5E1] py-1.5 pl-8 pr-3 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
                />
              </div>
              <select
                value={tierFilter}
                onChange={(e) => {
                  setTierFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                <option value="All">All Risk Tiers</option>
                <option value="Low Risk">Low Risk</option>
                <option value="Moderate Risk">Moderate Risk</option>
                <option value="High Risk">High Risk</option>
                <option value="Very High Risk">Very High Risk</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
              >
                <option value="predictedPd">Sort by PD</option>
                <option value="ecl">Sort by ECL (₦)</option>
                <option value="balance">Sort by Balance</option>
                <option value="utilisation">Sort by Utilisation</option>
              </select>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#DDE5EE] text-[11px] font-medium text-[#5A6B7D]">
                  <th className="py-2.5 pr-3">Customer ID</th>
                  <th className="py-2.5 pr-3">State</th>
                  <th className="py-2.5 pr-3">Product</th>
                  <th className="py-2.5 pr-3 text-right">Balance (₦)</th>
                  <th className="py-2.5 pr-3 text-right">LR PD</th>
                  <th className="py-2.5 pr-3 text-right">RF PD</th>
                  <th className="py-2.5 pr-3 text-right">Active PD</th>
                  <th className="py-2.5 pr-3 text-right">Risk Tier</th>
                  <th className="py-2.5 text-right">Illustrative ECL (₦)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {preds?.rows.map((r) => (
                  <tr
                    key={r.Customer_ID}
                    onClick={() => setSelectedCustomer(r)}
                    className="cursor-pointer transition-colors hover:bg-[#F4F7FA]"
                  >
                    <td className="py-2.5 pr-3 font-mono font-medium text-[#12304A]">{r.Customer_ID}</td>
                    <td className="py-2.5 pr-3 text-[#334155]">{r.State_or_FCT}</td>
                    <td className="py-2.5 pr-3 text-[#334155]">{truncateLabel(r.Loan_Product, 20)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#12304A]">{formatNaira(r.OUTSTANDING_BALANCE_1_NGN)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#5A6B7D]">{formatPct(r.lrPd)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#5A6B7D]">{formatPct(r.rfPd)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold text-[#12304A]">{formatPct(r.predictedPd)}</td>
                    <td className={`py-2.5 pr-3 text-right font-medium ${getRiskTextColor(r.riskCategory)}`}>{r.riskCategory}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-[#DC2626]">{formatNaira(r.ecl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preds && (
            <div className="mt-4 flex items-center justify-between border-t border-[#F1F5F9] pt-3 text-xs text-[#5A6B7D]">
              <span className="tabular-nums">
                Showing {formatNumber((preds.page - 1) * preds.pageSize + 1)}–
                {formatNumber(Math.min(preds.page * preds.pageSize, preds.total))} of {formatNumber(preds.total)} accounts
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CBD5E1] disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-mono tabular-nums text-[#12304A]">
                  Page {preds.page} / {Math.max(1, Math.ceil(preds.total / preds.pageSize))}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(Math.ceil(preds.total / preds.pageSize), p + 1))}
                  disabled={page * preds.pageSize >= preds.total}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CBD5E1] disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </ChartCard>
      )}

      {/* SECTION 5: Fairness Audit */}
      {section === 'fairness' && (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-[#D4A72C]/35 bg-[#D4A72C]/8 px-5 py-4 text-xs text-[#12304A]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <div>
              <strong className="font-semibold">Fairness Governance Note:</strong>{' '}
              Both <span className="font-mono">AGE</span> and <span className="font-mono">Gender_Audit_Only</span> are strictly excluded from operational model features. This audit inspects whether non-demographic financial features still produce calibration or error-rate disparities across protected groups.
            </div>
          </div>

          <ChartCard
            title="Demographic Disparity & Calibration Audit"
            subtitle={`Evaluated using ${activeModel.name} at ${(classThresh * 100).toFixed(0)}% classification threshold`}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DDE5EE] text-[11px] font-medium text-[#5A6B7D]">
                    <th className="py-2.5 pr-3">Audit Attribute</th>
                    <th className="py-2.5 pr-3">Subgroup</th>
                    <th className="py-2.5 px-3 text-right">Accounts</th>
                    <th className="py-2.5 px-3 text-right">Actual Default Rate</th>
                    <th className="py-2.5 px-3 text-right">Avg Predicted PD</th>
                    <th className="py-2.5 px-3 text-right">Calibration Gap</th>
                    <th className="py-2.5 px-3 text-right">Flagged Rate</th>
                    <th className="py-2.5 px-3 text-right">TPR (Recall)</th>
                    <th className="py-2.5 pl-3 text-right">FPR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {overview.fairnessAudit.map((g) => (
                    <tr key={`${g.attribute}-${g.group}`} className="hover:bg-[#F4F7FA]/80">
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[#5A6B7D]">{g.attribute}</td>
                      <td className="py-2.5 pr-3 font-medium text-[#12304A]">{g.group}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(g.count)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPct(g.actualDefaultRate)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPct(g.avgPredictedPd)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {g.calibrationGap >= 0 ? '+' : ''}
                        {(g.calibrationGap * 100).toFixed(2)} pts
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPct(g.flaggedHighRiskRate)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatPct(g.tpr)}</td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums">{formatPct(g.fpr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ChartCard>
        </div>
      )}

      {/* Individual Customer Local Explanation Drawer */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C2134]/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-xl border border-[#DDE5EE] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-[#F1F5F9] pb-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#12304A]">
                  {selectedCustomer.Customer_ID} · Risk Attribution
                </h3>
                <p className="mt-0.5 text-xs text-[#5A6B7D]">
                  {selectedCustomer.State_or_FCT} · {selectedCustomer.Employment_Category} · {selectedCustomer.Loan_Product}
                </p>
              </div>
              <button
                onClick={() => setSelectedCustomer(null)}
                className="rounded-lg p-1.5 text-[#5A6B7D] hover:bg-[#F4F7FA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg bg-[#F4F7FA] p-3">
                <div className="text-[11px] text-[#5A6B7D]">Predicted PD</div>
                <div className="mt-1 font-mono text-lg font-semibold text-[#DC2626] tabular-nums">
                  {formatPct(selectedCustomer.predictedPd)}
                </div>
              </div>
              <div className="rounded-lg bg-[#F4F7FA] p-3">
                <div className="text-[11px] text-[#5A6B7D]">Risk Category</div>
                <div className={`mt-1 text-xs font-semibold ${getRiskTextColor(selectedCustomer.riskCategory)}`}>
                  {selectedCustomer.riskCategory}
                </div>
              </div>
              <div className="rounded-lg bg-[#F4F7FA] p-3">
                <div className="text-[11px] text-[#5A6B7D]">Illustrative ECL</div>
                <div className="mt-1 font-mono text-sm font-semibold text-[#12304A] tabular-nums">
                  {formatNaira(selectedCustomer.ecl)}
                </div>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-2 text-xs font-semibold text-[#12304A]">
                Top Local Feature Contributions ({modelId === 'logistic_regression' ? 'log-odds' : 'pp impact'})
              </div>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={selectedCustomer.topDrivers} layout="vertical" margin={{ left: 10, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis
                      type="category"
                      dataKey="displayName"
                      tickFormatter={(v) => truncateLabel(v, 22)}
                      tick={{ fontSize: 10.5, fill: '#12304A' }}
                      width={148}
                    />
                    <ReferenceLine x={0} stroke="#64748B" />
                    <Tooltip contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 11 }} />
                    <Bar dataKey="contribution" radius={[3, 3, 3, 3]}>
                      {selectedCustomer.topDrivers.map((d, idx) => (
                        <Cell
                          key={idx}
                          fill={d.contribution >= 0 ? BRAND_COLORS.danger : BRAND_COLORS.emerald}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
