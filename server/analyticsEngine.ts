import type {
  CustomerRecord,
  DataQualityReport,
  ExecutiveDashboardData,
  GroupBreakdown,
  IndividualAssessmentInput,
  IndividualAssessmentResult,
  MLOverviewData,
  MonthlyRepaymentPoint,
  PaginatedPredictionsResponse,
  PortfolioFilters,
  RiskCategory,
  RiskThresholds,
  RiskTierSummary,
  StressScenarioParams,
  StressScenarioResult,
} from '../src/types/banking.ts';
import { computeDerivedFields } from './dataEngine.ts';
import {
  classifyRisk,
  computeFairnessAudit,
  recomputeConfusionForThreshold,
  scoreSingleCustomer,
  type TrainedPipeline,
} from './mlEngine.ts';

function filterRecordsWithIndices(
  records: CustomerRecord[],
  filters: PortfolioFilters
): number[] {
  const out: number[] = [];
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (filters.state && filters.state !== 'All' && r.State_or_FCT !== filters.state) continue;
    if (filters.employment && filters.employment !== 'All' && r.Employment_Category !== filters.employment) continue;
    if (filters.industry && filters.industry !== 'All' && r.Industry_or_Sector !== filters.industry) continue;
    if (filters.product && filters.product !== 'All' && r.Loan_Product !== filters.product) continue;
    if (filters.channel && filters.channel !== 'All' && r.Acquisition_Channel !== filters.channel) continue;
    if (filters.minLimit !== undefined && r.Credit_Facility_Limit_NGN < filters.minLimit) continue;
    if (filters.maxLimit !== undefined && r.Credit_Facility_Limit_NGN > filters.maxLimit) continue;
    if (filters.minIncome !== undefined && r.Monthly_Net_Income_NGN < filters.minIncome) continue;
    if (filters.maxIncome !== undefined && r.Monthly_Net_Income_NGN > filters.maxIncome) continue;
    if (filters.minTenure !== undefined && r.Account_Tenure_Months < filters.minTenure) continue;
    if (filters.maxTenure !== undefined && r.Account_Tenure_Months > filters.maxTenure) continue;
    if (filters.repaymentStatus && filters.repaymentStatus !== 'all') {
      if (filters.repaymentStatus === 'current' && r.Months_Past_Due_in_Last_6_Months > 0) continue;
      if (filters.repaymentStatus === 'delayed' && r.Months_Past_Due_in_Last_6_Months === 0) continue;
      if (filters.repaymentStatus === 'repeated' && r.Months_Past_Due_in_Last_6_Months < 2) continue;
    }
    out.push(i);
  }
  return out;
}

function buildGroupBreakdown(
  records: CustomerRecord[],
  indices: number[],
  probs: Float64Array,
  keyFn: (r: CustomerRecord) => string,
  lgd: number,
  eadMult: number
): GroupBreakdown[] {
  const map = new Map<
    string,
    {
      count: number;
      exp: number;
      lim: number;
      inc: number;
      expM: number;
      util: number;
      def: number;
      pdSum: number;
      ecl: number;
    }
  >();

  const totalCount = Math.max(1, indices.length);
  for (const i of indices) {
    const r = records[i];
    const key = keyFn(r);
    const pd = probs[i];
    const ead = r.OUTSTANDING_BALANCE_1_NGN * eadMult;
    const entry = map.get(key) ?? {
      count: 0,
      exp: 0,
      lim: 0,
      inc: 0,
      expM: 0,
      util: 0,
      def: 0,
      pdSum: 0,
      ecl: 0,
    };
    entry.count++;
    entry.exp += r.OUTSTANDING_BALANCE_1_NGN;
    entry.lim += r.Credit_Facility_Limit_NGN;
    entry.inc += r.Monthly_Net_Income_NGN;
    entry.expM += r.Monthly_Living_Expenses_NGN;
    entry.util += r.Current_Credit_Utilisation_Ratio;
    entry.def += r.Default_Next_Month;
    entry.pdSum += pd;
    entry.ecl += pd * ead * lgd;
    map.set(key, entry);
  }

  return [...map.entries()]
    .map(([label, e]) => ({
      label,
      count: e.count,
      sharePct: Number(((e.count / totalCount) * 100).toFixed(2)),
      totalExposure: Math.round(e.exp),
      totalLimit: Math.round(e.lim),
      avgIncome: Math.round(e.inc / e.count),
      avgExpense: Math.round(e.expM / e.count),
      avgUtilisation: Number((e.util / e.count).toFixed(4)),
      defaultCount: e.def,
      defaultRate: Number((e.def / e.count).toFixed(4)),
      avgPd: Number((e.pdSum / e.count).toFixed(4)),
      expectedDefaults: Number(e.pdSum.toFixed(1)),
      ecl: Math.round(e.ecl),
    }))
    .sort((a, b) => b.totalExposure - a.totalExposure);
}

export function buildExecutiveDashboard(
  records: CustomerRecord[],
  pipeline: TrainedPipeline,
  quality: DataQualityReport,
  filters: PortfolioFilters,
  thresholds: RiskThresholds,
  lgd = 0.45,
  eadMult = 1.0,
  modelId: 'logistic_regression' | 'random_forest' = pipeline.selectedModelId
): ExecutiveDashboardData {
  const probs = modelId === 'logistic_regression' ? pipeline.lrPredictions : pipeline.rfPredictions;
  const idxs = filterRecordsWithIndices(records, filters);

  // Filter options always come from full dataset
  const stateSet = new Set<string>();
  const empSet = new Set<string>();
  const indSet = new Set<string>();
  const prodSet = new Set<string>();
  const chSet = new Set<string>();
  let minL = Infinity;
  let maxL = 0;
  let minI = Infinity;
  let maxI = 0;
  let minT = Infinity;
  let maxT = 0;
  const allBalances: number[] = [];

  for (const r of records) {
    stateSet.add(r.State_or_FCT);
    empSet.add(r.Employment_Category);
    indSet.add(r.Industry_or_Sector);
    prodSet.add(r.Loan_Product);
    chSet.add(r.Acquisition_Channel);
    if (r.Credit_Facility_Limit_NGN < minL) minL = r.Credit_Facility_Limit_NGN;
    if (r.Credit_Facility_Limit_NGN > maxL) maxL = r.Credit_Facility_Limit_NGN;
    if (r.Monthly_Net_Income_NGN < minI) minI = r.Monthly_Net_Income_NGN;
    if (r.Monthly_Net_Income_NGN > maxI) maxI = r.Monthly_Net_Income_NGN;
    if (r.Account_Tenure_Months < minT) minT = r.Account_Tenure_Months;
    if (r.Account_Tenure_Months > maxT) maxT = r.Account_Tenure_Months;
    allBalances.push(r.OUTSTANDING_BALANCE_1_NGN);
  }
  allBalances.sort((a, b) => a - b);
  const p85Exposure = allBalances[Math.floor(allBalances.length * 0.85)] ?? 5000000;

  let totalLimits = 0;
  let totalOutstanding = 0;
  let totalIncome = 0;
  let totalExpenses = 0;
  let delayedCount = 0;
  let defaultCount = 0;
  let utilSum = 0;
  let highExposureCount = 0;
  let expectedDefaults = 0;
  let totalEcl = 0;

  let highCommit = 0;
  let highCommitDef = 0;
  let irregularInc = 0;
  let irregularIncDef = 0;
  let repeatedDelay = 0;
  let repeatedDelayDef = 0;
  let highUtil = 0;
  let highUtilDef = 0;

  for (const i of idxs) {
    const r = records[i];
    const pd = probs[i];
    totalLimits += r.Credit_Facility_Limit_NGN;
    totalOutstanding += r.OUTSTANDING_BALANCE_1_NGN;
    totalIncome += r.Monthly_Net_Income_NGN;
    totalExpenses += r.Monthly_Living_Expenses_NGN;
    if (r.Months_Past_Due_in_Last_6_Months > 0) delayedCount++;
    defaultCount += r.Default_Next_Month;
    utilSum += r.Current_Credit_Utilisation_Ratio;
    if (r.OUTSTANDING_BALANCE_1_NGN >= p85Exposure) highExposureCount++;
    expectedDefaults += pd;
    totalEcl += pd * (r.OUTSTANDING_BALANCE_1_NGN * eadMult) * lgd;

    if (r.Expense_Burden_Ratio >= 0.8) {
      highCommit++;
      highCommitDef += r.Default_Next_Month;
    }
    if (r.Income_Volatility_Index >= 0.45) {
      irregularInc++;
      irregularIncDef += r.Default_Next_Month;
    }
    if (r.Months_Past_Due_in_Last_6_Months >= 2) {
      repeatedDelay++;
      repeatedDelayDef += r.Default_Next_Month;
    }
    if (r.Current_Credit_Utilisation_Ratio >= 0.8) {
      highUtil++;
      highUtilDef += r.Default_Next_Month;
    }
  }

  const n = idxs.length;
  const denom = Math.max(1, n);

  // 6-Month repayment trend (Apr 2026 -> Sep 2026)
  const monthLabels = ['Apr 2026', 'May 2026', 'Jun 2026', 'Jul 2026', 'Aug 2026', 'Sep 2026'];
  const monthlyPerformance: MonthlyRepaymentPoint[] = [];
  for (let m = 6; m >= 1; m--) {
    let bal = 0;
    let rep = 0;
    let del = 0;
    let dpdSum = 0;
    const balKey = `OUTSTANDING_BALANCE_${m}_NGN` as keyof CustomerRecord;
    const repKey = `AMOUNT_REPAID_${m}_NGN` as keyof CustomerRecord;
    const dpdKey = `DPD_${m}M` as keyof CustomerRecord;
    for (const i of idxs) {
      const r = records[i];
      bal += Number(r[balKey]);
      rep += Number(r[repKey]);
      const d = Number(r[dpdKey]);
      if (d > 0) del++;
      dpdSum += d;
    }
    monthlyPerformance.push({
      month: monthLabels[6 - m],
      monthIndex: 7 - m,
      totalOutstanding: Math.round(bal),
      totalRepaid: Math.round(rep),
      repaymentRate: bal > 0 ? Number(((rep / bal) * 100).toFixed(2)) : 0,
      delayedCustomers: del,
      avgDpd: Number((dpdSum / denom).toFixed(1)),
    });
  }

  // Repeated delay buckets
  const delayLabels = ['0 Months', '1 Month', '2 Months', '3 Months', '4–6 Months'];
  const delayAgg = delayLabels.map((label) => ({ label, count: 0, def: 0, exposure: 0 }));
  for (const i of idxs) {
    const r = records[i];
    const mpd = r.Months_Past_Due_in_Last_6_Months;
    const b = mpd >= 4 ? 4 : Math.max(0, mpd);
    delayAgg[b].count++;
    delayAgg[b].def += r.Default_Next_Month;
    delayAgg[b].exposure += r.OUTSTANDING_BALANCE_1_NGN;
  }

  // Income-to-expense buckets
  const ieDefs = [
    { label: '< 1.0× (Deficit)', test: (v: number) => v < 1.0 },
    { label: '1.0–1.25×', test: (v: number) => v >= 1.0 && v < 1.25 },
    { label: '1.25–1.5×', test: (v: number) => v >= 1.25 && v < 1.5 },
    { label: '1.5–2.0×', test: (v: number) => v >= 1.5 && v < 2.0 },
    { label: '> 2.0×', test: (v: number) => v >= 2.0 },
  ];
  const ieBuckets = ieDefs.map((d) => ({ ...d, count: 0, inc: 0, exp: 0, def: 0 }));
  for (const i of idxs) {
    const r = records[i];
    const b = ieBuckets.find((d) => d.test(r.Income_to_Expense_Ratio)) ?? ieBuckets[ieBuckets.length - 1];
    b.count++;
    b.inc += r.Monthly_Net_Income_NGN;
    b.exp += r.Monthly_Living_Expenses_NGN;
    b.def += r.Default_Next_Month;
  }

  // Utilisation buckets
  const uDefs = [
    { label: '0–25%', test: (v: number) => v < 0.25 },
    { label: '25–50%', test: (v: number) => v >= 0.25 && v < 0.5 },
    { label: '50–75%', test: (v: number) => v >= 0.5 && v < 0.75 },
    { label: '75–90%', test: (v: number) => v >= 0.75 && v < 0.9 },
    { label: '90%+', test: (v: number) => v >= 0.9 },
  ];
  const uBuckets = uDefs.map((d) => ({ ...d, count: 0, def: 0, bal: 0 }));
  for (const i of idxs) {
    const r = records[i];
    const b = uBuckets.find((d) => d.test(r.Current_Credit_Utilisation_Ratio)) ?? uBuckets[uBuckets.length - 1];
    b.count++;
    b.def += r.Default_Next_Month;
    b.bal += r.OUTSTANDING_BALANCE_1_NGN;
  }

  // Volatility buckets
  const vDefs = [
    { label: 'Low (<0.20)', test: (v: number) => v < 0.2 },
    { label: 'Moderate (0.20–0.40)', test: (v: number) => v >= 0.2 && v < 0.4 },
    { label: 'Elevated (0.40–0.60)', test: (v: number) => v >= 0.4 && v < 0.6 },
    { label: 'High (0.60+)', test: (v: number) => v >= 0.6 },
  ];
  const vBuckets = vDefs.map((d) => ({ ...d, count: 0, def: 0, pdSum: 0 }));
  for (const i of idxs) {
    const r = records[i];
    const b = vBuckets.find((d) => d.test(r.Income_Volatility_Index)) ?? vBuckets[vBuckets.length - 1];
    b.count++;
    b.def += r.Default_Next_Month;
    b.pdSum += probs[i];
  }

  // Balance to income buckets
  const biDefs = [
    { label: '< 2× Income', test: (v: number) => v < 2 },
    { label: '2–5× Income', test: (v: number) => v >= 2 && v < 5 },
    { label: '5–8× Income', test: (v: number) => v >= 5 && v < 8 },
    { label: '8–12× Income', test: (v: number) => v >= 8 && v < 12 },
    { label: '12×+ Income', test: (v: number) => v >= 12 },
  ];
  const biBuckets = biDefs.map((d) => ({ ...d, count: 0, def: 0, exp: 0 }));
  for (const i of idxs) {
    const r = records[i];
    const b = biBuckets.find((d) => d.test(r.Balance_to_Income_Ratio)) ?? biBuckets[biBuckets.length - 1];
    b.count++;
    b.def += r.Default_Next_Month;
    b.exp += r.OUTSTANDING_BALANCE_1_NGN;
  }

  // Top highest risk sample accounts from filtered cohort
  const topSample = [...idxs]
    .sort((a, b) => probs[b] - probs[a])
    .slice(0, 12)
    .map((i) => {
      const r = records[i];
      const pd = probs[i];
      return {
        Customer_ID: r.Customer_ID,
        State_or_FCT: r.State_or_FCT,
        Employment_Category: r.Employment_Category,
        Industry_or_Sector: r.Industry_or_Sector,
        Loan_Product: r.Loan_Product,
        Monthly_Net_Income_NGN: r.Monthly_Net_Income_NGN,
        OUTSTANDING_BALANCE_1_NGN: r.OUTSTANDING_BALANCE_1_NGN,
        Current_Credit_Utilisation_Ratio: r.Current_Credit_Utilisation_Ratio,
        Months_Past_Due_in_Last_6_Months: r.Months_Past_Due_in_Last_6_Months,
        predictedPd: Number(pd.toFixed(4)),
        riskCategory: classifyRisk(pd, thresholds),
        Default_Next_Month: r.Default_Next_Month,
      };
    });

  return {
    kpis: {
      totalCustomers: n,
      totalFacilityLimits: Math.round(totalLimits),
      totalOutstandingBalance: Math.round(totalOutstanding),
      avgMonthlyIncome: Math.round(totalIncome / denom),
      avgMonthlyExpenses: Math.round(totalExpenses / denom),
      customersWithDelays: delayedCount,
      delaySharePct: Number(((delayedCount / denom) * 100).toFixed(1)),
      historicalDefaultRate: Number(((defaultCount / denom) * 100).toFixed(2)),
      historicalDefaultsCount: defaultCount,
      avgCreditUtilisation: Number(((utilSum / denom) * 100).toFixed(1)),
      highExposureCustomers: highExposureCount,
      highExposureThresholdNgn: Math.round(p85Exposure),
      expectedDefaults: Number(expectedDefaults.toFixed(1)),
      illustrativeEcl: Math.round(totalEcl),
      lgdAssumption: lgd,
      eadMultiplier: eadMult,
    },
    filterOptions: {
      states: [...stateSet].sort(),
      employments: [...empSet].sort(),
      industries: [...indSet].sort(),
      products: [...prodSet].sort(),
      channels: [...chSet].sort(),
      limitRange: [Math.round(minL), Math.round(maxL)],
      incomeRange: [Math.round(minI), Math.round(maxI)],
      tenureRange: [minT, maxT],
    },
    charts: {
      byState: buildGroupBreakdown(records, idxs, probs, (r) => r.State_or_FCT, lgd, eadMult),
      byEmployment: buildGroupBreakdown(records, idxs, probs, (r) => r.Employment_Category, lgd, eadMult),
      byProduct: buildGroupBreakdown(records, idxs, probs, (r) => r.Loan_Product, lgd, eadMult),
      byIndustry: buildGroupBreakdown(records, idxs, probs, (r) => r.Industry_or_Sector, lgd, eadMult),
      byChannel: buildGroupBreakdown(records, idxs, probs, (r) => r.Acquisition_Channel, lgd, eadMult),
      monthlyPerformance,
      delayBuckets: delayAgg.map((d) => ({
        label: d.label,
        count: d.count,
        defaultRate: d.count > 0 ? Number((d.def / d.count).toFixed(4)) : 0,
        exposure: Math.round(d.exposure),
      })),
      incomeExpenseBuckets: ieBuckets.map((b) => ({
        label: b.label,
        avgIncome: b.count > 0 ? Math.round(b.inc / b.count) : 0,
        avgExpense: b.count > 0 ? Math.round(b.exp / b.count) : 0,
        defaultRate: b.count > 0 ? Number((b.def / b.count).toFixed(4)) : 0,
        count: b.count,
      })),
      utilisationBuckets: uBuckets.map((b) => ({
        label: b.label,
        count: b.count,
        defaultRate: b.count > 0 ? Number((b.def / b.count).toFixed(4)) : 0,
        avgBalance: b.count > 0 ? Math.round(b.bal / b.count) : 0,
      })),
      volatilityBuckets: vBuckets.map((b) => ({
        label: b.label,
        count: b.count,
        defaultRate: b.count > 0 ? Number((b.def / b.count).toFixed(4)) : 0,
        avgPd: b.count > 0 ? Number((b.pdSum / b.count).toFixed(4)) : 0,
      })),
      balanceToIncomeBuckets: biBuckets.map((b) => ({
        label: b.label,
        count: b.count,
        defaultRate: b.count > 0 ? Number((b.def / b.count).toFixed(4)) : 0,
        exposure: Math.round(b.exp),
      })),
    },
    sampleCustomers: topSample,
    dataQuality: quality,
    activeModelName: pipeline.metrics[modelId].name,
    economicPressureStats: {
      highCommitmentCount: highCommit,
      highCommitmentPct: Number(((highCommit / denom) * 100).toFixed(1)),
      highCommitmentDefaultRate: highCommit > 0 ? Number(((highCommitDef / highCommit) * 100).toFixed(1)) : 0,
      irregularIncomeCount: irregularInc,
      irregularIncomePct: Number(((irregularInc / denom) * 100).toFixed(1)),
      irregularIncomeDefaultRate: irregularInc > 0 ? Number(((irregularIncDef / irregularInc) * 100).toFixed(1)) : 0,
      repeatedDelayCount: repeatedDelay,
      repeatedDelayPct: Number(((repeatedDelay / denom) * 100).toFixed(1)),
      repeatedDelayDefaultRate: repeatedDelay > 0 ? Number(((repeatedDelayDef / repeatedDelay) * 100).toFixed(1)) : 0,
      highUtilCount: highUtil,
      highUtilDefaultRate: highUtil > 0 ? Number(((highUtilDef / highUtil) * 100).toFixed(1)) : 0,
    },
  };
}

export function buildMLOverview(
  records: CustomerRecord[],
  pipeline: TrainedPipeline,
  quality: DataQualityReport,
  modelId: 'logistic_regression' | 'random_forest',
  thresholds: RiskThresholds,
  classificationThreshold: number,
  lgd: number,
  eadMult: number
): MLOverviewData {
  const probs = modelId === 'logistic_regression' ? pipeline.lrPredictions : pipeline.rfPredictions;
  const allIdxs = records.map((_, i) => i);

  const tierOrder: RiskCategory[] = ['Low Risk', 'Moderate Risk', 'High Risk', 'Very High Risk'];
  const tierAgg = new Map<
    RiskCategory,
    { count: number; out: number; lim: number; def: number; pdSum: number; ecl: number; minPd: number; maxPd: number }
  >();
  for (const cat of tierOrder) {
    tierAgg.set(cat, { count: 0, out: 0, lim: 0, def: 0, pdSum: 0, ecl: 0, minPd: 1, maxPd: 0 });
  }

  let totalEcl = 0;
  let totalExpectedDef = 0;
  let totalExposure = 0;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const pd = probs[i];
    const cat = classifyRisk(pd, thresholds);
    const ead = r.OUTSTANDING_BALANCE_1_NGN * eadMult;
    const ecl = pd * ead * lgd;
    totalEcl += ecl;
    totalExpectedDef += pd;
    totalExposure += r.OUTSTANDING_BALANCE_1_NGN;

    const bucket = tierAgg.get(cat)!;
    bucket.count++;
    bucket.out += r.OUTSTANDING_BALANCE_1_NGN;
    bucket.lim += r.Credit_Facility_Limit_NGN;
    bucket.def += r.Default_Next_Month;
    bucket.pdSum += pd;
    bucket.ecl += ecl;
    if (pd < bucket.minPd) bucket.minPd = pd;
    if (pd > bucket.maxPd) bucket.maxPd = pd;
  }

  const riskTiers: RiskTierSummary[] = tierOrder.map((cat) => {
    const b = tierAgg.get(cat)!;
    return {
      category: cat,
      count: b.count,
      sharePct: Number(((b.count / Math.max(1, records.length)) * 100).toFixed(1)),
      totalOutstanding: Math.round(b.out),
      avgFacilityLimit: b.count > 0 ? Math.round(b.lim / b.count) : 0,
      historicalDefaultRate: b.count > 0 ? Number((b.def / b.count).toFixed(4)) : 0,
      avgPredictedPd: b.count > 0 ? Number((b.pdSum / b.count).toFixed(4)) : 0,
      expectedDefaults: Number(b.pdSum.toFixed(1)),
      ecl: Math.round(b.ecl),
      minPd: b.count > 0 ? Number(b.minPd.toFixed(3)) : 0,
      maxPd: b.count > 0 ? Number(b.maxPd.toFixed(3)) : 0,
    };
  });

  // Update confusion matrices dynamically for selected classificationThreshold
  const lrMetrics = {
    ...pipeline.metrics.logistic_regression,
    confusionMatrix: recomputeConfusionForThreshold(pipeline, 'logistic_regression', classificationThreshold),
  };
  const rfMetrics = {
    ...pipeline.metrics.random_forest,
    confusionMatrix: recomputeConfusionForThreshold(pipeline, 'random_forest', classificationThreshold),
  };

  return {
    trainedAt: pipeline.trainedAt,
    trainSize: pipeline.trainSize,
    testSize: pipeline.testSize,
    featureCount: pipeline.preprocessor.features.length,
    categoricalFeatures: ['State_or_FCT', 'Employment_Category', 'Industry_or_Sector', 'Loan_Product', 'Acquisition_Channel'],
    numericFeatures: pipeline.preprocessor.features.filter((f) => !f.isCategorical).map((f) => f.displayName),
    classImbalanceRatio: pipeline.classImbalanceRatio,
    selectedModelId: modelId,
    bestModelRationale: pipeline.bestModelRationale,
    validationMethod: 'Stratified 80/20 holdout split + 5-fold stratified cross-validation (cross-sectional customer snapshot)',
    models: {
      logistic_regression: lrMetrics,
      random_forest: rfMetrics,
    },
    thresholds,
    classificationThreshold,
    lgdAssumption: lgd,
    eadMultiplier: eadMult,
    riskTiers,
    eclByProduct: buildGroupBreakdown(records, allIdxs, probs, (r) => r.Loan_Product, lgd, eadMult),
    eclByState: buildGroupBreakdown(records, allIdxs, probs, (r) => r.State_or_FCT, lgd, eadMult),
    totalIllustrativeEcl: Math.round(totalEcl),
    totalExpectedDefaults: Number(totalExpectedDef.toFixed(1)),
    totalPortfolioExposure: Math.round(totalExposure),
    fairnessAudit: computeFairnessAudit(records, pipeline, modelId, classificationThreshold),
    dataQuality: quality,
  };
}

export function getPaginatedPredictions(
  records: CustomerRecord[],
  pipeline: TrainedPipeline,
  modelId: 'logistic_regression' | 'random_forest',
  thresholds: RiskThresholds,
  lgd: number,
  eadMult: number,
  opts: { search?: string; tier?: string; sortBy?: string; sortDir?: 'asc' | 'desc'; page?: number; pageSize?: number }
): PaginatedPredictionsResponse {
  const probs = modelId === 'logistic_regression' ? pipeline.lrPredictions : pipeline.rfPredictions;
  const search = (opts.search ?? '').trim().toLowerCase();
  const tier = opts.tier ?? 'All';

  let idxs: number[] = [];
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (tier !== 'All' && classifyRisk(probs[i], thresholds) !== tier) continue;
    if (search) {
      const hay = `${r.Customer_ID} ${r.State_or_FCT} ${r.Employment_Category} ${r.Loan_Product} ${r.Industry_or_Sector}`.toLowerCase();
      if (!hay.includes(search)) continue;
    }
    idxs.push(i);
  }

  const sortBy = opts.sortBy ?? 'predictedPd';
  const dir = opts.sortDir === 'asc' ? 1 : -1;
  idxs.sort((a, b) => {
    const ra = records[a];
    const rb = records[b];
    if (sortBy === 'predictedPd') return (probs[a] - probs[b]) * dir;
    if (sortBy === 'ecl') {
      const ea = probs[a] * ra.OUTSTANDING_BALANCE_1_NGN * eadMult * lgd;
      const eb = probs[b] * rb.OUTSTANDING_BALANCE_1_NGN * eadMult * lgd;
      return (ea - eb) * dir;
    }
    if (sortBy === 'balance') return (ra.OUTSTANDING_BALANCE_1_NGN - rb.OUTSTANDING_BALANCE_1_NGN) * dir;
    if (sortBy === 'income') return (ra.Monthly_Net_Income_NGN - rb.Monthly_Net_Income_NGN) * dir;
    if (sortBy === 'utilisation') return (ra.Current_Credit_Utilisation_Ratio - rb.Current_Credit_Utilisation_Ratio) * dir;
    return ra.Customer_ID.localeCompare(rb.Customer_ID) * dir;
  });

  const pageSize = Math.min(50, Math.max(10, opts.pageSize ?? 15));
  const page = Math.max(1, opts.page ?? 1);
  const start = (page - 1) * pageSize;
  const slice = idxs.slice(start, start + pageSize);

  const rows = slice.map((i) => {
    const r = records[i];
    const pd = probs[i];
    const ead = Math.round(r.OUTSTANDING_BALANCE_1_NGN * eadMult);
    const ecl = Math.round(pd * ead * lgd);
    const scored = scoreSingleCustomer(r, pipeline, modelId);
    return {
      Customer_ID: r.Customer_ID,
      State_or_FCT: r.State_or_FCT,
      Employment_Category: r.Employment_Category,
      Industry_or_Sector: r.Industry_or_Sector,
      Loan_Product: r.Loan_Product,
      Acquisition_Channel: r.Acquisition_Channel,
      Monthly_Net_Income_NGN: r.Monthly_Net_Income_NGN,
      Monthly_Living_Expenses_NGN: r.Monthly_Living_Expenses_NGN,
      Credit_Facility_Limit_NGN: r.Credit_Facility_Limit_NGN,
      OUTSTANDING_BALANCE_1_NGN: r.OUTSTANDING_BALANCE_1_NGN,
      Current_Credit_Utilisation_Ratio: r.Current_Credit_Utilisation_Ratio,
      Income_to_Expense_Ratio: r.Income_to_Expense_Ratio,
      Months_Past_Due_in_Last_6_Months: r.Months_Past_Due_in_Last_6_Months,
      Default_Next_Month: r.Default_Next_Month,
      predictedPd: Number(pd.toFixed(4)),
      lrPd: Number(pipeline.lrPredictions[i].toFixed(4)),
      rfPd: Number(pipeline.rfPredictions[i].toFixed(4)),
      riskCategory: classifyRisk(pd, thresholds),
      ead,
      ecl,
      topDrivers: scored.contributions.slice(0, 4),
    };
  });

  return {
    total: idxs.length,
    page,
    pageSize,
    rows,
  };
}

export function assessIndividualProfile(
  input: IndividualAssessmentInput,
  pipeline: TrainedPipeline,
  thresholds: RiskThresholds
): IndividualAssessmentResult {
  const proposedTotalLimit = Math.max(1, input.Existing_Facility_Limit_NGN + input.Requested_Credit_Facility_NGN);
  const proposedBalance = Math.max(0, input.Outstanding_Balance_NGN + input.Requested_Credit_Facility_NGN);
  const monthlyRate = Math.max(0.001, input.Annual_Interest_Rate_Assumption / 12);
  const tenor = 24;
  const estMonthlyInstallment =
    proposedBalance > 0
      ? (proposedBalance * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -tenor))
      : 0;

  const syntheticRec = computeDerivedFields({
    Customer_ID: 'SIM-APPLICANT',
    Snapshot_Date: '2026-09-30',
    State_or_FCT: input.State_or_FCT,
    Employment_Category: input.Employment_Category,
    Industry_or_Sector: input.Industry_or_Sector,
    Loan_Product: input.Loan_Product,
    Acquisition_Channel: input.Acquisition_Channel,
    Account_Tenure_Months: input.Account_Tenure_Months,
    Monthly_Net_Income_NGN: input.Monthly_Net_Income_NGN,
    Monthly_Living_Expenses_NGN: input.Monthly_Living_Expenses_NGN,
    Credit_Facility_Limit_NGN: proposedTotalLimit,
    Annual_Interest_Rate_Assumption: input.Annual_Interest_Rate_Assumption,
    AGE: 35, // Audit-only, excluded from ML model
    Gender_Audit_Only: 'Unspecified', // Audit-only, excluded from ML model
    DPD_1M: input.DPD_1M,
    DPD_2M: input.DPD_2M,
    DPD_3M: input.DPD_3M,
    DPD_4M: input.DPD_4M,
    DPD_5M: input.DPD_5M,
    DPD_6M: input.DPD_6M,
    OUTSTANDING_BALANCE_1_NGN: proposedBalance,
    OUTSTANDING_BALANCE_2_NGN: Math.max(0, input.Outstanding_Balance_NGN * 0.98),
    OUTSTANDING_BALANCE_3_NGN: Math.max(0, input.Outstanding_Balance_NGN * 0.96),
    OUTSTANDING_BALANCE_4_NGN: Math.max(0, input.Outstanding_Balance_NGN * 0.95),
    OUTSTANDING_BALANCE_5_NGN: Math.max(0, input.Outstanding_Balance_NGN * 0.93),
    OUTSTANDING_BALANCE_6_NGN: Math.max(0, input.Outstanding_Balance_NGN * 0.91),
    AMOUNT_REPAID_1_NGN: input.Previous_Repayment_Amount_NGN,
    AMOUNT_REPAID_2_NGN: input.Previous_Repayment_Amount_NGN,
    AMOUNT_REPAID_3_NGN: input.Previous_Repayment_Amount_NGN,
    AMOUNT_REPAID_4_NGN: input.Previous_Repayment_Amount_NGN,
    AMOUNT_REPAID_5_NGN: input.Previous_Repayment_Amount_NGN,
    AMOUNT_REPAID_6_NGN: input.Previous_Repayment_Amount_NGN,
    Income_Volatility_Index: input.Income_Volatility_Index,
    Default_Next_Month: 0,
  });

  const scored = scoreSingleCustomer(syntheticRec, pipeline, input.Model_Id);
  const pd = scored.selectedPd;
  const riskCategory = classifyRisk(pd, thresholds);
  const estimatedEad = Math.round(proposedBalance * input.EAD_Multiplier);
  const illustrativeEcl = Math.round(pd * estimatedEad * input.LGD_Assumption);
  const disposable = input.Monthly_Net_Income_NGN - input.Monthly_Living_Expenses_NGN;
  const affordabilityRatio = estMonthlyInstallment > 0 ? disposable / estMonthlyInstallment : 9.9;

  const policyChecks: IndividualAssessmentResult['policyChecks'] = [
    {
      check: 'Predicted Default Probability (PD)',
      value: `${(pd * 100).toFixed(1)}%`,
      benchmark: `≤ ${(input.Max_Acceptable_PD * 100).toFixed(0)}%`,
      status:
        pd <= input.Max_Acceptable_PD
          ? 'within_guideline'
          : pd <= input.Max_Acceptable_PD * 1.4
            ? 'review_required'
            : 'elevated_concern',
    },
    {
      check: 'Proposed Credit Utilisation',
      value: `${(syntheticRec.Current_Credit_Utilisation_Ratio * 100).toFixed(1)}%`,
      benchmark: `≤ ${(input.Max_Credit_Utilisation * 100).toFixed(0)}%`,
      status:
        syntheticRec.Current_Credit_Utilisation_Ratio <= input.Max_Credit_Utilisation
          ? 'within_guideline'
          : syntheticRec.Current_Credit_Utilisation_Ratio <= input.Max_Credit_Utilisation + 0.15
            ? 'review_required'
            : 'elevated_concern',
    },
    {
      check: 'Disposable Income / Est. Installment',
      value: `${affordabilityRatio.toFixed(2)}×`,
      benchmark: `≥ ${input.Min_Affordability_Ratio.toFixed(2)}×`,
      status:
        affordabilityRatio >= input.Min_Affordability_Ratio
          ? 'within_guideline'
          : affordabilityRatio >= 1.0
            ? 'review_required'
            : 'elevated_concern',
    },
    {
      check: 'Recent Delinquency (6M)',
      value: `${syntheticRec.Months_Past_Due_in_Last_6_Months} mo past due`,
      benchmark: '0–1 mo past due',
      status:
        syntheticRec.Months_Past_Due_in_Last_6_Months === 0
          ? 'within_guideline'
          : syntheticRec.Months_Past_Due_in_Last_6_Months === 1
            ? 'review_required'
            : 'elevated_concern',
    },
  ];

  const considerations: string[] = [];
  if (pd > input.Max_Acceptable_PD) {
    considerations.push(
      `Model-estimated PD (${(pd * 100).toFixed(1)}%) exceeds the configured guideline threshold (${(input.Max_Acceptable_PD * 100).toFixed(0)}%). Consider enhanced underwriting review, reduced facility size, or additional collateral.`
    );
  }
  if (syntheticRec.Income_to_Expense_Ratio < 1.25) {
    considerations.push(
      `Tight household cash-flow buffer (Income-to-Expense ${syntheticRec.Income_to_Expense_Ratio.toFixed(2)}×). Verify bank statement cash flows before advancing credit.`
    );
  }
  if (syntheticRec.Months_Past_Due_in_Last_6_Months >= 2) {
    considerations.push(
      `Repeated historical repayment delays (${syntheticRec.Months_Past_Due_in_Last_6_Months} of the last 6 months). Direct debit or payroll-linked repayment structuring may warrant consideration.`
    );
  }
  if (input.Income_Volatility_Index >= 0.45) {
    considerations.push(
      `Elevated income volatility (${input.Income_Volatility_Index.toFixed(2)}) typical of irregular SME/self-employed cash flows. Consider conservative tenor matching and liquidity covenants.`
    );
  }
  if (considerations.length === 0) {
    considerations.push(
      'Profile sits within configured analytical benchmarks. Standard credit committee review, BVN/credit bureau verification, and affordability documentation still apply before any lending decision.'
    );
  }

  return {
    predictedPd: Number(pd.toFixed(4)),
    lrPd: Number(scored.lrPd.toFixed(4)),
    rfPd: Number(scored.rfPd.toFixed(4)),
    riskCategory,
    proposedExposure: Math.round(proposedBalance),
    estimatedEad,
    illustrativeEcl,
    computedUtilisation: Number(syntheticRec.Current_Credit_Utilisation_Ratio.toFixed(4)),
    incomeToExpenseRatio: Number(syntheticRec.Income_to_Expense_Ratio.toFixed(3)),
    disposableIncome: Math.round(disposable),
    estimatedMonthlyDebtService: Math.round(estMonthlyInstallment),
    affordabilityRatio: Number(affordabilityRatio.toFixed(2)),
    monthsPastDue6M: syntheticRec.Months_Past_Due_in_Last_6_Months,
    policyChecks,
    contributions: scored.contributions,
    considerations,
    modelUsed: pipeline.metrics[input.Model_Id].name,
  };
}

export function runPortfolioStressTests(
  records: CustomerRecord[],
  pipeline: TrainedPipeline,
  scenarios: StressScenarioParams[],
  modelId: 'logistic_regression' | 'random_forest',
  thresholds: RiskThresholds
): StressScenarioResult[] {
  const tierOrder: RiskCategory[] = ['Low Risk', 'Moderate Risk', 'High Risk', 'Very High Risk'];

  // First compute baseline strictly from scenario[0] (or zero-shock baseline)
  const baselineProbs =
    modelId === 'logistic_regression' ? pipeline.lrPredictions : pipeline.rfPredictions;
  const baseLgd = scenarios[0]?.lgdAssumption ?? 0.45;
  const baseEadMult = scenarios[0]?.eadMultiplier ?? 1.0;

  let basePdSum = 0;
  let baseEclSum = 0;
  const baseProdPd = new Map<string, { sum: number; n: number; ecl: number }>();
  const baseStatePd = new Map<string, { sum: number; n: number; ecl: number }>();

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const p = baselineProbs[i];
    const ecl = p * (r.OUTSTANDING_BALANCE_1_NGN * baseEadMult) * baseLgd;
    basePdSum += p;
    baseEclSum += ecl;

    const bp = baseProdPd.get(r.Loan_Product) ?? { sum: 0, n: 0, ecl: 0 };
    bp.sum += p;
    bp.n++;
    bp.ecl += ecl;
    baseProdPd.set(r.Loan_Product, bp);

    const bs = baseStatePd.get(r.State_or_FCT) ?? { sum: 0, n: 0, ecl: 0 };
    bs.sum += p;
    bs.n++;
    bs.ecl += ecl;
    baseStatePd.set(r.State_or_FCT, bs);
  }
  const baseAvgPd = basePdSum / Math.max(1, records.length);

  return scenarios.map((sc) => {
    const isBaseline =
      sc.expenseIncreasePct === 0 &&
      sc.incomeShockPct === 0 &&
      sc.selfEmployedVolatilityAdd === 0 &&
      sc.dpdShiftDays === 0 &&
      sc.utilisationAddPct === 0;

    let totalExp = 0;
    let pdSum = 0;
    let totalEcl = 0;

    const tierMap = new Map<RiskCategory, { count: number; exp: number; ecl: number }>();
    tierOrder.forEach((c) => tierMap.set(c, { count: 0, exp: 0, ecl: 0 }));

    const prodMap = new Map<string, { sum: number; n: number; ecl: number }>();
    const stateMap = new Map<string, { sum: number; n: number; ecl: number }>();

    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      let pd = baselineProbs[i];

      if (!isBaseline) {
        const isSelfOrSme =
          r.Employment_Category.includes('Self-Employed') ||
          r.Employment_Category.includes('SME') ||
          r.Employment_Category.includes('Freelance');
        const stressedIncome = Math.max(50000, r.Monthly_Net_Income_NGN * (1 + sc.incomeShockPct / 100));
        const stressedExpense = r.Monthly_Living_Expenses_NGN * (1 + sc.expenseIncreasePct / 100);
        const stressedVol = Math.min(0.98, r.Income_Volatility_Index + (isSelfOrSme ? sc.selfEmployedVolatilityAdd : sc.selfEmployedVolatilityAdd * 0.25));
        const stressedDpd1 = r.DPD_1M + (sc.dpdShiftDays > 0 && (r.DPD_1M > 0 || stressedExpense > stressedIncome * 0.78) ? sc.dpdShiftDays : Math.round(sc.dpdShiftDays * 0.35));
        const stressedDpd2 = r.DPD_2M + (sc.dpdShiftDays > 0 && r.DPD_2M > 0 ? Math.round(sc.dpdShiftDays * 0.75) : 0);
        const stressedUtil = Math.min(1.15, r.Current_Credit_Utilisation_Ratio + sc.utilisationAddPct / 100);
        const stressedBal = Math.round(r.Credit_Facility_Limit_NGN * stressedUtil);
        const stressedRep = Math.max(
          0,
          Math.round(r.AMOUNT_REPAID_1_NGN * Math.max(0.45, 1 + sc.incomeShockPct / 120 - sc.expenseIncreasePct / 200))
        );

        const stressedRec = computeDerivedFields({
          ...r,
          Monthly_Net_Income_NGN: stressedIncome,
          Monthly_Living_Expenses_NGN: stressedExpense,
          Income_Volatility_Index: stressedVol,
          DPD_1M: stressedDpd1,
          DPD_2M: stressedDpd2,
          OUTSTANDING_BALANCE_1_NGN: stressedBal,
          AMOUNT_REPAID_1_NGN: stressedRep,
          Current_Credit_Utilisation_Ratio: stressedUtil,
          Repayment_to_Balance_Ratio: stressedBal > 0 ? stressedRep / stressedBal : 1,
          Income_to_Expense_Ratio: stressedExpense > 0 ? stressedIncome / stressedExpense : 4,
          Months_Past_Due_in_Last_6_Months: [stressedDpd1, stressedDpd2, r.DPD_3M, r.DPD_4M, r.DPD_5M, r.DPD_6M].filter((d) => d > 0).length,
        });

        pd = scoreSingleCustomer(stressedRec, pipeline, modelId).selectedPd;
      }

      const exp = r.OUTSTANDING_BALANCE_1_NGN;
      const ead = exp * sc.eadMultiplier;
      const ecl = pd * ead * sc.lgdAssumption;
      const cat = classifyRisk(pd, thresholds);

      totalExp += exp;
      pdSum += pd;
      totalEcl += ecl;

      const t = tierMap.get(cat)!;
      t.count++;
      t.exp += exp;
      t.ecl += ecl;

      const pm = prodMap.get(r.Loan_Product) ?? { sum: 0, n: 0, ecl: 0 };
      pm.sum += pd;
      pm.n++;
      pm.ecl += ecl;
      prodMap.set(r.Loan_Product, pm);

      const sm = stateMap.get(r.State_or_FCT) ?? { sum: 0, n: 0, ecl: 0 };
      sm.sum += pd;
      sm.n++;
      sm.ecl += ecl;
      stateMap.set(r.State_or_FCT, sm);
    }

    const avgPd = pdSum / Math.max(1, records.length);
    return {
      id: sc.id,
      name: sc.name,
      params: sc,
      totalExposure: Math.round(totalExp),
      avgPredictedPd: Number(avgPd.toFixed(4)),
      expectedDefaults: Number(pdSum.toFixed(1)),
      expectedDefaultRate: Number((avgPd * 100).toFixed(2)),
      illustrativeEcl: Math.round(totalEcl),
      deltaPdPts: Number(((avgPd - baseAvgPd) * 100).toFixed(2)),
      deltaExpectedDefaults: Number((pdSum - basePdSum).toFixed(1)),
      deltaEclNgn: Math.round(totalEcl - baseEclSum),
      deltaEclPct: baseEclSum > 0 ? Number((((totalEcl - baseEclSum) / baseEclSum) * 100).toFixed(1)) : 0,
      riskDistribution: tierOrder.map((category) => {
        const d = tierMap.get(category)!;
        return {
          category,
          count: d.count,
          sharePct: Number(((d.count / Math.max(1, records.length)) * 100).toFixed(1)),
          exposure: Math.round(d.exp),
          ecl: Math.round(d.ecl),
        };
      }),
      topAffectedProducts: [...prodMap.entries()]
        .map(([label, d]) => {
          const bp = baseProdPd.get(label)!;
          return {
            label,
            baselinePd: Number((bp.sum / bp.n).toFixed(4)),
            scenarioPd: Number((d.sum / d.n).toFixed(4)),
            deltaEcl: Math.round(d.ecl - bp.ecl),
          };
        })
        .sort((a, b) => b.deltaEcl - a.deltaEcl),
      topAffectedStates: [...stateMap.entries()]
        .map(([label, d]) => {
          const bs = baseStatePd.get(label)!;
          return {
            label,
            baselinePd: Number((bs.sum / bs.n).toFixed(4)),
            scenarioPd: Number((d.sum / d.n).toFixed(4)),
            deltaEcl: Math.round(d.ecl - bs.ecl),
          };
        })
        .sort((a, b) => b.deltaEcl - a.deltaEcl)
        .slice(0, 8),
    };
  });
}
