import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, Calculator, Play, ShieldAlert } from 'lucide-react';
import type {
  IndividualAssessmentInput,
  IndividualAssessmentResult,
  StressScenarioParams,
  StressScenarioResult,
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

const STATES = [
  'Lagos', 'FCT Abuja', 'Rivers', 'Oyo', 'Kano', 'Ogun', 'Enugu', 'Kaduna',
  'Delta', 'Edo', 'Anambra', 'Akwa Ibom', 'Kwara',
];

const EMPLOYMENTS = [
  'Salaried - Private Sector',
  'Salaried - Public Sector',
  'SME Owner',
  'Self-Employed Trader',
  'Contract / Freelance',
];

const INDUSTRIES = [
  'FMCG & Retail Trade',
  'Financial Services',
  'Telecoms & Technology',
  'Oil & Gas Services',
  'Manufacturing',
  'Agriculture & Agro-Processing',
  'Construction & Real Estate',
  'Logistics & Haulage',
  'Healthcare & Pharma',
  'Education & Professional Services',
  'Hospitality & Tourism',
];

const PRODUCTS = [
  'Personal Term Loan',
  'Salary Advance',
  'SME Working Capital',
  'Credit Card Facility',
  'Asset Finance',
  'Home Equity / Mortgage',
];

const CHANNELS = [
  'Branch Network',
  'Mobile Banking App',
  'Relationship Manager',
  'Corporate Payroll Scheme',
  'Digital Partner / USSD',
];

const DEFAULT_SCENARIOS: StressScenarioParams[] = [
  {
    id: 'baseline',
    name: 'Baseline Conditions',
    expenseIncreasePct: 0,
    incomeShockPct: 0,
    selfEmployedVolatilityAdd: 0,
    dpdShiftDays: 0,
    utilisationAddPct: 0,
    lgdAssumption: 0.45,
    eadMultiplier: 1.0,
  },
  {
    id: 'moderate',
    name: 'Moderate Economic Pressure',
    expenseIncreasePct: 15,
    incomeShockPct: -8,
    selfEmployedVolatilityAdd: 0.14,
    dpdShiftDays: 14,
    utilisationAddPct: 8,
    lgdAssumption: 0.5,
    eadMultiplier: 1.05,
  },
  {
    id: 'severe',
    name: 'Severe Economic Pressure',
    expenseIncreasePct: 30,
    incomeShockPct: -18,
    selfEmployedVolatilityAdd: 0.28,
    dpdShiftDays: 32,
    utilisationAddPct: 18,
    lgdAssumption: 0.58,
    eadMultiplier: 1.12,
  },
];

interface DecisionSimulatorProps {
  refreshKey: number;
}

export const DecisionSimulator: React.FC<DecisionSimulatorProps> = ({ refreshKey }) => {
  const [mode, setMode] = useState<'individual' | 'stress'>('individual');

  // Individual customer simulator state
  const [form, setForm] = useState<IndividualAssessmentInput>({
    State_or_FCT: 'Lagos',
    Employment_Category: 'SME Owner',
    Industry_or_Sector: 'FMCG & Retail Trade',
    Loan_Product: 'SME Working Capital',
    Acquisition_Channel: 'Relationship Manager',
    Account_Tenure_Months: 24,
    Monthly_Net_Income_NGN: 850000,
    Monthly_Living_Expenses_NGN: 610000,
    Existing_Facility_Limit_NGN: 3000000,
    Requested_Credit_Facility_NGN: 2000000,
    Outstanding_Balance_NGN: 1850000,
    Annual_Interest_Rate_Assumption: 0.28,
    Income_Volatility_Index: 0.42,
    DPD_1M: 12,
    DPD_2M: 0,
    DPD_3M: 0,
    DPD_4M: 0,
    DPD_5M: 0,
    DPD_6M: 0,
    Previous_Repayment_Amount_NGN: 210000,
    LGD_Assumption: 0.45,
    EAD_Multiplier: 1.0,
    Max_Acceptable_PD: 0.25,
    Max_Credit_Utilisation: 0.75,
    Min_Affordability_Ratio: 1.25,
    Model_Id: 'logistic_regression',
  });

  const [assessment, setAssessment] = useState<IndividualAssessmentResult | null>(null);
  const [assessLoading, setAssessLoading] = useState(false);
  const [assessError, setAssessError] = useState<string | null>(null);

  // Portfolio stress testing state
  const [scenarios, setScenarios] = useState<StressScenarioParams[]>(DEFAULT_SCENARIOS);
  const [stressResults, setStressResults] = useState<StressScenarioResult[] | null>(null);
  const [stressModelUsed, setStressModelUsed] = useState<string>('');
  const [stressLoading, setStressLoading] = useState(false);
  const [stressError, setStressError] = useState<string | null>(null);

  const runAssessment = async () => {
    setAssessLoading(true);
    setAssessError(null);
    try {
      const res = await apiFetch<IndividualAssessmentResult>('/api/simulator/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      setAssessment(res.data);
    } catch (err) {
      setAssessError(err instanceof Error ? err.message : 'Assessment could not be completed.');
    } finally {
      setAssessLoading(false);
    }
  };

  const runStressTest = async () => {
    setStressLoading(true);
    setStressError(null);
    try {
      const res = await apiFetch<{
        modelUsed: string;
        scenarios: StressScenarioResult[];
      }>('/api/simulator/stress-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarios, modelId: form.Model_Id }),
      });
      setStressResults(res.data.scenarios);
      setStressModelUsed(res.data.modelUsed);
    } catch (err) {
      setStressError(err instanceof Error ? err.message : 'Stress test could not be executed.');
    } finally {
      setStressLoading(false);
    }
  };

  useEffect(() => {
    void runAssessment();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const updateScenario = (idx: number, key: keyof StressScenarioParams, value: number) => {
    setScenarios((prev) => prev.map((s, i) => (i === idx ? { ...s, [key]: value } : s)));
  };

  const migrationChartData = stressResults
    ? ['Low Risk', 'Moderate Risk', 'High Risk', 'Very High Risk'].map((cat) => {
        const row: Record<string, string | number> = { category: cat };
        stressResults.forEach((sc) => {
          const entry = sc.riskDistribution.find((d) => d.category === cat);
          row[sc.name] = entry?.count ?? 0;
        });
        return row;
      })
    : [];

  return (
    <div className="space-y-6">
      {/* Mode Switch + Governance Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 rounded-lg bg-[#E6EDF4] p-1">
          <button
            onClick={() => setMode('individual')}
            className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'individual' ? 'bg-white text-[#12304A] shadow-sm' : 'text-[#5A6B7D] hover:text-[#12304A]'
            }`}
          >
            Individual Credit Assessment
          </button>
          <button
            onClick={() => {
              setMode('stress');
              if (!stressResults) void runStressTest();
            }}
            className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'stress' ? 'bg-white text-[#12304A] shadow-sm' : 'text-[#5A6B7D] hover:text-[#12304A]'
            }`}
          >
            Portfolio Stress Testing
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#5A6B7D]">
          <span>Scoring model:</span>
          <select
            value={form.Model_Id}
            onChange={(e) => setForm({ ...form, Model_Id: e.target.value as 'logistic_regression' | 'random_forest' })}
            className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#12304A]"
          >
            <option value="logistic_regression">Logistic Regression (L2)</option>
            <option value="random_forest">Random Forest Classifier</option>
          </select>
        </div>
      </div>

      {/* MODE 1: INDIVIDUAL CUSTOMER RISK & LOAN SCENARIO SIMULATOR */}
      {mode === 'individual' && (
        <div className="grid gap-6 xl:grid-cols-12">
          {/* Left Inputs Column */}
          <div className="space-y-5 xl:col-span-5">
            <ChartCard
              title="Hypothetical Customer Profile & Loan Request"
              subtitle="Educational simulation only — does not auto-approve or auto-decline real applicants"
            >
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#5A6B7D]">State / FCT</span>
                  <select
                    value={form.State_or_FCT}
                    onChange={(e) => setForm({ ...form, State_or_FCT: e.target.value })}
                    className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5"
                  >
                    {STATES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#5A6B7D]">Employment</span>
                  <select
                    value={form.Employment_Category}
                    onChange={(e) => setForm({ ...form, Employment_Category: e.target.value })}
                    className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5"
                  >
                    {EMPLOYMENTS.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>

                <label className="col-span-2 space-y-1">
                  <span className="text-[11px] font-medium text-[#5A6B7D]">Industry / Sector</span>
                  <select
                    value={form.Industry_or_Sector}
                    onChange={(e) => setForm({ ...form, Industry_or_Sector: e.target.value })}
                    className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5"
                  >
                    {INDUSTRIES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#5A6B7D]">Loan Product</span>
                  <select
                    value={form.Loan_Product}
                    onChange={(e) => setForm({ ...form, Loan_Product: e.target.value })}
                    className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5"
                  >
                    {PRODUCTS.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-[#5A6B7D]">Acquisition Channel</span>
                  <select
                    value={form.Acquisition_Channel}
                    onChange={(e) => setForm({ ...form, Acquisition_Channel: e.target.value })}
                    className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5"
                  >
                    {CHANNELS.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>

                <NumberInput
                  label="Monthly Net Income (₦)"
                  value={form.Monthly_Net_Income_NGN}
                  step={50000}
                  onChange={(v) => setForm({ ...form, Monthly_Net_Income_NGN: v })}
                />
                <NumberInput
                  label="Monthly Living Expenses (₦)"
                  value={form.Monthly_Living_Expenses_NGN}
                  step={25000}
                  onChange={(v) => setForm({ ...form, Monthly_Living_Expenses_NGN: v })}
                />
                <NumberInput
                  label="Existing Facility Limit (₦)"
                  value={form.Existing_Facility_Limit_NGN}
                  step={250000}
                  onChange={(v) => setForm({ ...form, Existing_Facility_Limit_NGN: v })}
                />
                <NumberInput
                  label="Requested Loan Amount (₦)"
                  value={form.Requested_Credit_Facility_NGN}
                  step={250000}
                  onChange={(v) => setForm({ ...form, Requested_Credit_Facility_NGN: v })}
                />
                <NumberInput
                  label="Current Outstanding Bal. (₦)"
                  value={form.Outstanding_Balance_NGN}
                  step={100000}
                  onChange={(v) => setForm({ ...form, Outstanding_Balance_NGN: v })}
                />
                <NumberInput
                  label="Last Monthly Repayment (₦)"
                  value={form.Previous_Repayment_Amount_NGN}
                  step={25000}
                  onChange={(v) => setForm({ ...form, Previous_Repayment_Amount_NGN: v })}
                />
                <NumberInput
                  label="Account Tenure (Months)"
                  value={form.Account_Tenure_Months}
                  step={3}
                  onChange={(v) => setForm({ ...form, Account_Tenure_Months: v })}
                />
                <NumberInput
                  label="Most Recent DPD (Days)"
                  value={form.DPD_1M}
                  step={5}
                  onChange={(v) => setForm({ ...form, DPD_1M: v })}
                />
                <NumberInput
                  label="DPD 2M Ago (Days)"
                  value={form.DPD_2M}
                  step={5}
                  onChange={(v) => setForm({ ...form, DPD_2M: v })}
                />
                <NumberInput
                  label="DPD 3M Ago (Days)"
                  value={form.DPD_3M}
                  step={5}
                  onChange={(v) => setForm({ ...form, DPD_3M: v })}
                />

                <label className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#5A6B7D]">
                    <span>Interest Rate (%)</span>
                    <span className="font-mono font-medium text-[#12304A]">{(form.Annual_Interest_Rate_Assumption * 100).toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.16}
                    max={0.42}
                    step={0.01}
                    value={form.Annual_Interest_Rate_Assumption}
                    onChange={(e) => setForm({ ...form, Annual_Interest_Rate_Assumption: Number(e.target.value) })}
                    className="w-full accent-[#12304A]"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#5A6B7D]">
                    <span>Income Volatility</span>
                    <span className="font-mono font-medium text-[#12304A]">{form.Income_Volatility_Index.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.05}
                    value={form.Income_Volatility_Index}
                    onChange={(e) => setForm({ ...form, Income_Volatility_Index: Number(e.target.value) })}
                    className="w-full accent-[#D4A72C]"
                  />
                </label>
              </div>

              {/* Policy Threshold Benchmarks */}
              <div className="mt-4 border-t border-[#F1F5F9] pt-4">
                <div className="mb-2 text-[11px] font-semibold text-[#12304A]">Underwriting Benchmark Assumptions</div>
                <div className="grid grid-cols-3 gap-3 text-[11px]">
                  <label className="space-y-1">
                    <span className="text-[#5A6B7D]">Max PD: {(form.Max_Acceptable_PD * 100).toFixed(0)}%</span>
                    <input
                      type="range"
                      min={0.1}
                      max={0.5}
                      step={0.05}
                      value={form.Max_Acceptable_PD}
                      onChange={(e) => setForm({ ...form, Max_Acceptable_PD: Number(e.target.value) })}
                      className="w-full accent-[#0B6B53]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#5A6B7D]">Max Util: {(form.Max_Credit_Utilisation * 100).toFixed(0)}%</span>
                    <input
                      type="range"
                      min={0.4}
                      max={0.95}
                      step={0.05}
                      value={form.Max_Credit_Utilisation}
                      onChange={(e) => setForm({ ...form, Max_Credit_Utilisation: Number(e.target.value) })}
                      className="w-full accent-[#0B6B53]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[#5A6B7D]">LGD: {(form.LGD_Assumption * 100).toFixed(0)}%</span>
                    <input
                      type="range"
                      min={0.15}
                      max={0.9}
                      step={0.05}
                      value={form.LGD_Assumption}
                      onChange={(e) => setForm({ ...form, LGD_Assumption: Number(e.target.value) })}
                      className="w-full accent-[#DC2626]"
                    />
                  </label>
                </div>
              </div>

              <button
                onClick={() => void runAssessment()}
                disabled={assessLoading}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B6B53] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#095542] disabled:opacity-60"
              >
                <Calculator className="h-4 w-4" />
                {assessLoading ? 'Running Model Pipeline…' : 'Run Credit Assessment'}
              </button>
            </ChartCard>
          </div>

          {/* Right Results Column */}
          <div className="space-y-5 xl:col-span-7">
            {assessError && (
              <div className="rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/5 p-4 text-xs text-[#DC2626]">
                {assessError}
              </div>
            )}

            {assessment && (
              <>
                {/* Top Metrics */}
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-[#DDE5EE] bg-white p-4">
                    <div className="text-[11px] text-[#5A6B7D]">Predicted Default Prob.</div>
                    <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${getRiskTextColor(assessment.riskCategory)}`}>
                      {formatPct(assessment.predictedPd)}
                    </div>
                    <div className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                      LR {formatPct(assessment.lrPd)} · RF {formatPct(assessment.rfPd)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#DDE5EE] bg-white p-4">
                    <div className="text-[11px] text-[#5A6B7D]">Risk Category</div>
                    <div className={`mt-2 text-sm font-semibold ${getRiskTextColor(assessment.riskCategory)}`}>
                      {assessment.riskCategory}
                    </div>
                    <div className="mt-1 text-[11px] text-[#64748B]">Model-derived tier</div>
                  </div>
                  <div className="rounded-xl border border-[#DDE5EE] bg-white p-4">
                    <div className="text-[11px] text-[#5A6B7D]">Proposed Exposure</div>
                    <div className="mt-1.5 font-mono text-lg font-semibold text-[#12304A] tabular-nums">
                      {formatNairaCompact(assessment.proposedExposure)}
                    </div>
                    <div className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                      {formatNaira(assessment.proposedExposure)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#DDE5EE] bg-white p-4">
                    <div className="text-[11px] text-[#5A6B7D]">Illustrative ECL</div>
                    <div className="mt-1.5 font-mono text-lg font-semibold text-[#DC2626] tabular-nums">
                      {formatNairaCompact(assessment.illustrativeEcl)}
                    </div>
                    <div className="mt-1 text-[11px] text-[#64748B] tabular-nums">
                      {formatNaira(assessment.illustrativeEcl)}
                    </div>
                  </div>
                </div>

                {/* Policy Guideline Matrix */}
                <ChartCard
                  title="Repayment Affordability & Benchmark Checks"
                  subtitle={`Disposable income: ${formatNaira(assessment.disposableIncome)}/mo · Est. 24-month installment: ${formatNaira(assessment.estimatedMonthlyDebtService)}/mo`}
                >
                  <div className="divide-y divide-[#F1F5F9]">
                    {assessment.policyChecks.map((pc) => (
                      <div key={pc.check} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-medium text-[#12304A]">{pc.check}</div>
                          <div className="text-[11px] text-[#64748B]">Guideline benchmark: {pc.benchmark}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-semibold text-[#12304A] tabular-nums">{pc.value}</div>
                          <div
                            className={`text-[11px] font-medium ${
                              pc.status === 'within_guideline'
                                ? 'text-[#0B6B53]'
                                : pc.status === 'review_required'
                                  ? 'text-[#B45309]'
                                  : 'text-[#DC2626]'
                            }`}
                          >
                            {pc.status === 'within_guideline'
                              ? 'Within guideline'
                              : pc.status === 'review_required'
                                ? 'Manual review suggested'
                                : 'Elevated concern'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </ChartCard>

                {/* Local Feature Attribution */}
                <ChartCard
                  title="Major Factors Influencing This Prediction"
                  subtitle={`Exact local attribution via ${assessment.modelUsed} (red increases PD; emerald reduces PD)`}
                >
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={assessment.contributions} layout="vertical" margin={{ left: 16, right: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis
                          type="category"
                          dataKey="displayName"
                          tickFormatter={(v) => truncateLabel(v, 24)}
                          tick={{ fontSize: 11, fill: '#12304A' }}
                          width={165}
                        />
                        <ReferenceLine x={0} stroke="#64748B" />
                        <Tooltip
                          formatter={(val: unknown) => [Number(val).toFixed(3), 'Contribution']}
                          contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }}
                        />
                        <Bar dataKey="contribution" radius={[3, 3, 3, 3]}>
                          {assessment.contributions.map((c, idx) => (
                            <Cell key={idx} fill={c.contribution >= 0 ? BRAND_COLORS.danger : BRAND_COLORS.emerald} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartCard>

                {/* Risk Management Considerations */}
                <ChartCard title="Risk Management Considerations (Human Review Support)">
                  <ul className="space-y-2 text-xs leading-relaxed text-[#334155]">
                    {assessment.considerations.map((c, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-[#0B6B53]">•</span>
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 border-t border-[#F1F5F9] pt-3 text-[11px] text-[#64748B]">
                    Governance notice: Predictions support human credit-officer review and must not be used for automated lending approval or rejection.
                  </p>
                </ChartCard>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: PORTFOLIO STRESS TESTING */}
      {mode === 'stress' && (
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-[#D4A72C]/35 bg-[#D4A72C]/8 px-5 py-3.5 text-xs text-[#12304A]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <div>
              <strong className="font-semibold">Hypothetical Stress Tests:</strong>{' '}
              These scenarios apply user-defined shocks across all customer accounts and re-score the entire portfolio through your trained ML model. They are illustrative sensitivity analyses, not official Nigerian macroeconomic forecasts.
            </div>
          </div>

          {/* 3 Editable Scenario Assumption Cards */}
          <div className="grid gap-4 lg:grid-cols-3">
            {scenarios.map((sc, idx) => (
              <section key={sc.id} className="rounded-xl border border-[#DDE5EE] bg-white p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-[#12304A]">{sc.name}</h3>
                  <span className="font-mono text-[11px] text-[#5A6B7D]">Scenario {idx + 1}</span>
                </div>
                <div className="space-y-3 text-xs">
                  <SliderRow
                    label="Living Expense Increase"
                    value={sc.expenseIncreasePct}
                    min={0}
                    max={50}
                    step={1}
                    suffix="%"
                    disabled={idx === 0}
                    onChange={(v) => updateScenario(idx, 'expenseIncreasePct', v)}
                  />
                  <SliderRow
                    label="Income / Cash-Flow Shock"
                    value={sc.incomeShockPct}
                    min={-35}
                    max={10}
                    step={1}
                    suffix="%"
                    disabled={idx === 0}
                    onChange={(v) => updateScenario(idx, 'incomeShockPct', v)}
                  />
                  <SliderRow
                    label="Self-Employed Vol. Add-on"
                    value={sc.selfEmployedVolatilityAdd}
                    min={0}
                    max={0.45}
                    step={0.02}
                    suffix=""
                    disabled={idx === 0}
                    onChange={(v) => updateScenario(idx, 'selfEmployedVolatilityAdd', v)}
                  />
                  <SliderRow
                    label="Repayment Delay Shift"
                    value={sc.dpdShiftDays}
                    min={0}
                    max={60}
                    step={2}
                    suffix=" days"
                    disabled={idx === 0}
                    onChange={(v) => updateScenario(idx, 'dpdShiftDays', v)}
                  />
                  <SliderRow
                    label="Utilisation Increase"
                    value={sc.utilisationAddPct}
                    min={0}
                    max={30}
                    step={1}
                    suffix=" pts"
                    disabled={idx === 0}
                    onChange={(v) => updateScenario(idx, 'utilisationAddPct', v)}
                  />
                  <SliderRow
                    label="LGD Assumption"
                    value={Math.round(sc.lgdAssumption * 100)}
                    min={20}
                    max={85}
                    step={1}
                    suffix="%"
                    disabled={false}
                    onChange={(v) => updateScenario(idx, 'lgdAssumption', v / 100)}
                  />
                </div>
              </section>
            ))}
          </div>

          <div className="flex items-center justify-between gap-4">
            <p className="text-xs text-[#5A6B7D]">
              {stressModelUsed ? `Last executed using: ${stressModelUsed}` : 'Click Execute Stress Tests to evaluate all scenarios through the active ML model.'}
            </p>
            <button
              onClick={() => void runStressTest()}
              disabled={stressLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#12304A] px-5 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1B4366] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5" />
              {stressLoading ? 'Scoring Portfolio Scenarios…' : 'Execute Stress Tests'}
            </button>
          </div>

          {stressError && (
            <div className="flex items-center gap-2 rounded-xl border border-[#DC2626]/25 bg-[#DC2626]/5 p-4 text-xs text-[#DC2626]">
              <AlertCircle className="h-4 w-4" />
              <span>{stressError}</span>
            </div>
          )}

          {stressResults && (
            <>
              {/* Comparison Table */}
              <ChartCard
                title="Management Scenario Comparison (Baseline vs Economic Pressure)"
                subtitle="Portfolio-wide impact on predicted PD, expected defaults, and illustrative ECL (₦)"
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DDE5EE] text-[11px] font-medium text-[#5A6B7D]">
                        <th className="py-2.5 pr-4">Scenario</th>
                        <th className="py-2.5 px-3 text-right">Total Exposure (₦)</th>
                        <th className="py-2.5 px-3 text-right">Avg Predicted PD</th>
                        <th className="py-2.5 px-3 text-right">PD Change</th>
                        <th className="py-2.5 px-3 text-right">Expected Defaults</th>
                        <th className="py-2.5 px-3 text-right">Illustrative ECL (₦)</th>
                        <th className="py-2.5 pl-3 text-right">ECL Impact vs Base</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {stressResults.map((r, i) => (
                        <tr key={r.id} className={i === 0 ? 'bg-[#F4F7FA]/60' : 'hover:bg-[#F4F7FA]/80'}>
                          <td className="py-3 pr-4 font-semibold text-[#12304A]">{r.name}</td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNaira(r.totalExposure)}</td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">{formatPct(r.avgPredictedPd)}</td>
                          <td className={`py-3 px-3 text-right font-mono tabular-nums ${r.deltaPdPts > 0 ? 'text-[#DC2626]' : 'text-[#5A6B7D]'}`}>
                            {r.deltaPdPts > 0 ? `+${r.deltaPdPts.toFixed(2)}` : r.deltaPdPts.toFixed(2)} pts
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {formatNumber(r.expectedDefaults, 1)}{' '}
                            {r.deltaExpectedDefaults > 0 && (
                              <span className="text-[#DC2626]">(+{formatNumber(r.deltaExpectedDefaults, 1)})</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold text-[#DC2626] tabular-nums">
                            {formatNaira(r.illustrativeEcl)}
                          </td>
                          <td className={`py-3 pl-3 text-right font-mono font-semibold tabular-nums ${r.deltaEclNgn > 0 ? 'text-[#DC2626]' : 'text-[#5A6B7D]'}`}>
                            {i === 0 ? 'Baseline' : `+${r.deltaEclPct.toFixed(1)}% (${formatNairaCompact(r.deltaEclNgn)})`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </ChartCard>

              <div className="grid gap-5 lg:grid-cols-2">
                <ChartCard
                  title="Risk Category Migration Across Scenarios"
                  subtitle="Shift in customer counts from Low Risk toward High / Very High Risk"
                >
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={migrationChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                        <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#12304A' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#475569' }} width={48} />
                        <Tooltip contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey={stressResults[0].name} fill={BRAND_COLORS.emerald} radius={[3, 3, 0, 0]} />
                        {stressResults[1] && <Bar dataKey={stressResults[1].name} fill={BRAND_COLORS.gold} radius={[3, 3, 0, 0]} />}
                        {stressResults[2] && <Bar dataKey={stressResults[2].name} fill={BRAND_COLORS.danger} radius={[3, 3, 0, 0]} />}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartCard>

                <ChartCard
                  title={`Loan Product ECL Increase — ${stressResults[stressResults.length - 1].name}`}
                  subtitle="Incremental illustrative credit loss (₦) vs Baseline"
                >
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={stressResults[stressResults.length - 1].topAffectedProducts}
                        layout="vertical"
                        margin={{ left: 10, right: 20 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                        <XAxis type="number" tickFormatter={(v) => formatNairaCompact(v)} tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis type="category" dataKey="label" tickFormatter={(v) => truncateLabel(v, 20)} tick={{ fontSize: 11, fill: '#12304A' }} width={142} />
                        <Tooltip formatter={(val: unknown) => [formatNaira(Number(val)), 'Incremental ECL']} contentStyle={{ borderColor: '#DDE5EE', borderRadius: 8, fontSize: 12 }} />
                        <Bar dataKey="deltaEcl" radius={[0, 4, 4, 0]}>
                          {stressResults[stressResults.length - 1].topAffectedProducts.map((_, idx) => (
                            <Cell key={idx} fill={idx < 2 ? BRAND_COLORS.danger : getRiskBarColor('High Risk')} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartCard>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

const NumberInput: React.FC<{
  label: string;
  value: number;
  step: number;
  onChange: (val: number) => void;
}> = ({ label, value, step, onChange }) => (
  <label className="space-y-1">
    <span className="text-[11px] font-medium text-[#5A6B7D]">{label}</span>
    <input
      type="number"
      value={value}
      step={step}
      min={0}
      onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      className="w-full rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#12304A] focus:border-[#0B6B53] focus:outline-none"
    />
  </label>
);

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  disabled: boolean;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, suffix, disabled, onChange }) => (
  <label className="block space-y-1">
    <div className="flex justify-between text-[11px]">
      <span className="text-[#5A6B7D]">{label}</span>
      <span className="font-mono font-semibold text-[#12304A] tabular-nums">
        {value}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#0B6B53] disabled:opacity-40"
    />
  </label>
);
