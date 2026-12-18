import * as XLSX from 'xlsx';
import type { CustomerRecord, DataQualityReport } from '../src/types/banking.ts';

export const REQUIRED_COLUMNS = [
  'Customer_ID',
  'Snapshot_Date',
  'State_or_FCT',
  'Employment_Category',
  'Industry_or_Sector',
  'Loan_Product',
  'Acquisition_Channel',
  'Account_Tenure_Months',
  'Monthly_Net_Income_NGN',
  'Monthly_Living_Expenses_NGN',
  'Credit_Facility_Limit_NGN',
  'Annual_Interest_Rate_Assumption',
  'AGE',
  'Gender_Audit_Only',
  'DPD_1M',
  'DPD_2M',
  'DPD_3M',
  'DPD_4M',
  'DPD_5M',
  'DPD_6M',
  'OUTSTANDING_BALANCE_1_NGN',
  'OUTSTANDING_BALANCE_2_NGN',
  'OUTSTANDING_BALANCE_3_NGN',
  'OUTSTANDING_BALANCE_4_NGN',
  'OUTSTANDING_BALANCE_5_NGN',
  'OUTSTANDING_BALANCE_6_NGN',
  'AMOUNT_REPAID_1_NGN',
  'AMOUNT_REPAID_2_NGN',
  'AMOUNT_REPAID_3_NGN',
  'AMOUNT_REPAID_4_NGN',
  'AMOUNT_REPAID_5_NGN',
  'AMOUNT_REPAID_6_NGN',
  'Income_Volatility_Index',
  'Default_Next_Month',
];

export const EXCLUDED_FROM_MODEL = [
  'Customer_ID',
  'Snapshot_Date',
  'Default_Next_Month',
  'Synthetic_Default_Probability_Reference',
];

export const FAIRNESS_AUDIT_ONLY = ['AGE', 'Gender_Audit_Only'];

const MONETARY_COLUMNS = [
  'Monthly_Net_Income_NGN',
  'Monthly_Living_Expenses_NGN',
  'Credit_Facility_Limit_NGN',
  'OUTSTANDING_BALANCE_1_NGN',
  'OUTSTANDING_BALANCE_2_NGN',
  'OUTSTANDING_BALANCE_3_NGN',
  'OUTSTANDING_BALANCE_4_NGN',
  'OUTSTANDING_BALANCE_5_NGN',
  'OUTSTANDING_BALANCE_6_NGN',
  'AMOUNT_REPAID_1_NGN',
  'AMOUNT_REPAID_2_NGN',
  'AMOUNT_REPAID_3_NGN',
  'AMOUNT_REPAID_4_NGN',
  'AMOUNT_REPAID_5_NGN',
  'AMOUNT_REPAID_6_NGN',
] as const;

// Deterministic Mulberry32 PRNG for reproducible synthetic portfolio generation
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u = Math.max(1e-7, rng());
  const v = Math.max(1e-7, rng());
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function weightedPick<T extends { weight: number }>(rng: () => number, items: T[]): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function sigmoid(z: number): number {
  if (z > 30) return 1;
  if (z < -30) return 0;
  return 1 / (1 + Math.exp(-z));
}

export function computeDerivedFields(raw: Partial<CustomerRecord>): CustomerRecord {
  const income = Math.max(1, Number(raw.Monthly_Net_Income_NGN) || 0);
  const expenses = Math.max(0, Number(raw.Monthly_Living_Expenses_NGN) || 0);
  const limit = Math.max(1, Number(raw.Credit_Facility_Limit_NGN) || 1);
  const b1 = Math.max(0, Number(raw.OUTSTANDING_BALANCE_1_NGN) || 0);
  const b2 = Math.max(0, Number(raw.OUTSTANDING_BALANCE_2_NGN) || 0);
  const b3 = Math.max(0, Number(raw.OUTSTANDING_BALANCE_3_NGN) || 0);
  const b4 = Math.max(0, Number(raw.OUTSTANDING_BALANCE_4_NGN) || 0);
  const b5 = Math.max(0, Number(raw.OUTSTANDING_BALANCE_5_NGN) || 0);
  const b6 = Math.max(0, Number(raw.OUTSTANDING_BALANCE_6_NGN) || 0);
  const r1 = Math.max(0, Number(raw.AMOUNT_REPAID_1_NGN) || 0);
  const r2 = Math.max(0, Number(raw.AMOUNT_REPAID_2_NGN) || 0);
  const r3 = Math.max(0, Number(raw.AMOUNT_REPAID_3_NGN) || 0);
  const r4 = Math.max(0, Number(raw.AMOUNT_REPAID_4_NGN) || 0);
  const r5 = Math.max(0, Number(raw.AMOUNT_REPAID_5_NGN) || 0);
  const r6 = Math.max(0, Number(raw.AMOUNT_REPAID_6_NGN) || 0);

  const dpdArr = [
    Math.max(0, Number(raw.DPD_1M) || 0),
    Math.max(0, Number(raw.DPD_2M) || 0),
    Math.max(0, Number(raw.DPD_3M) || 0),
    Math.max(0, Number(raw.DPD_4M) || 0),
    Math.max(0, Number(raw.DPD_5M) || 0),
    Math.max(0, Number(raw.DPD_6M) || 0),
  ];

  const avgRecentBal = (b1 + b2 + b3) / 3;
  const avgOlderBal = (b4 + b5 + b6) / 3;
  const avgRecentRep = (r1 + r2 + r3) / 3;
  const avgOlderRep = (r4 + r5 + r6) / 3;

  const computedUtil = clamp(b1 / limit, 0, 1.5);
  const computedRepToBal = b1 > 0 ? clamp(r1 / b1, 0, 2.0) : 1.0;
  const computedIncomeToExpense = expenses > 0 ? clamp(income / expenses, 0.2, 8.0) : 4.0;
  const computedMonthsPastDue = dpdArr.filter((d) => d > 0).length;

  return {
    Customer_ID: String(raw.Customer_ID ?? 'UNKNOWN'),
    Snapshot_Date: String(raw.Snapshot_Date ?? '2026-09-30'),
    State_or_FCT: String(raw.State_or_FCT ?? 'Lagos'),
    Employment_Category: String(raw.Employment_Category ?? 'Salaried - Private'),
    Industry_or_Sector: String(raw.Industry_or_Sector ?? 'FMCG & Retail Trade'),
    Loan_Product: String(raw.Loan_Product ?? 'Personal Term Loan'),
    Acquisition_Channel: String(raw.Acquisition_Channel ?? 'Branch Network'),
    Account_Tenure_Months: Math.max(1, Math.round(Number(raw.Account_Tenure_Months) || 12)),
    Monthly_Net_Income_NGN: Math.round(income),
    Monthly_Living_Expenses_NGN: Math.round(expenses),
    Credit_Facility_Limit_NGN: Math.round(limit),
    Annual_Interest_Rate_Assumption: Number(raw.Annual_Interest_Rate_Assumption) || 0.26,
    AGE: clamp(Math.round(Number(raw.AGE) || 35), 21, 72),
    Gender_Audit_Only: String(raw.Gender_Audit_Only ?? 'Female'),
    DPD_1M: Math.round(dpdArr[0]),
    DPD_2M: Math.round(dpdArr[1]),
    DPD_3M: Math.round(dpdArr[2]),
    DPD_4M: Math.round(dpdArr[3]),
    DPD_5M: Math.round(dpdArr[4]),
    DPD_6M: Math.round(dpdArr[5]),
    OUTSTANDING_BALANCE_1_NGN: Math.round(b1),
    OUTSTANDING_BALANCE_2_NGN: Math.round(b2),
    OUTSTANDING_BALANCE_3_NGN: Math.round(b3),
    OUTSTANDING_BALANCE_4_NGN: Math.round(b4),
    OUTSTANDING_BALANCE_5_NGN: Math.round(b5),
    OUTSTANDING_BALANCE_6_NGN: Math.round(b6),
    AMOUNT_REPAID_1_NGN: Math.round(r1),
    AMOUNT_REPAID_2_NGN: Math.round(r2),
    AMOUNT_REPAID_3_NGN: Math.round(r3),
    AMOUNT_REPAID_4_NGN: Math.round(r4),
    AMOUNT_REPAID_5_NGN: Math.round(r5),
    AMOUNT_REPAID_6_NGN: Math.round(r6),
    Current_Credit_Utilisation_Ratio: Number(
      Number.isFinite(raw.Current_Credit_Utilisation_Ratio)
        ? raw.Current_Credit_Utilisation_Ratio
        : computedUtil
    ),
    Repayment_to_Balance_Ratio: Number(
      Number.isFinite(raw.Repayment_to_Balance_Ratio)
        ? raw.Repayment_to_Balance_Ratio
        : computedRepToBal
    ),
    Income_to_Expense_Ratio: Number(
      Number.isFinite(raw.Income_to_Expense_Ratio)
        ? raw.Income_to_Expense_Ratio
        : computedIncomeToExpense
    ),
    Income_Volatility_Index: clamp(Number(raw.Income_Volatility_Index) || 0.25, 0, 1),
    Months_Past_Due_in_Last_6_Months: Number.isFinite(raw.Months_Past_Due_in_Last_6_Months)
      ? Math.round(Number(raw.Months_Past_Due_in_Last_6_Months))
      : computedMonthsPastDue,
    Default_Next_Month: Number(raw.Default_Next_Month) >= 0.5 ? 1 : 0,
    Balance_to_Income_Ratio: Number((b1 / income).toFixed(3)),
    Disposable_Income_NGN: Math.round(income - expenses),
    Max_DPD_6M: Math.max(...dpdArr),
    Avg_DPD_6M: Number((dpdArr.reduce((s, d) => s + d, 0) / 6).toFixed(2)),
    Balance_Trend_6M: avgOlderBal > 0 ? Number(((avgRecentBal - avgOlderBal) / avgOlderBal).toFixed(3)) : 0,
    Repayment_Trend_6M: avgOlderRep > 0 ? Number(((avgRecentRep - avgOlderRep) / avgOlderRep).toFixed(3)) : 0,
    Expense_Burden_Ratio: Number((expenses / income).toFixed(3)),
    Synthetic_Default_Probability_Reference: raw.Synthetic_Default_Probability_Reference,
  };
}

export function generateSyntheticNigerianPortfolio(count = 5000): {
  records: CustomerRecord[];
  quality: DataQualityReport;
} {
  const rng = createRng(20260930);

  const states = [
    { val: 'Lagos', weight: 28, riskBias: -0.05, incomeMult: 1.28 },
    { val: 'FCT Abuja', weight: 15, riskBias: -0.14, incomeMult: 1.22 },
    { val: 'Rivers', weight: 9, riskBias: 0.14, incomeMult: 1.15 },
    { val: 'Oyo', weight: 7, riskBias: 0.08, incomeMult: 0.88 },
    { val: 'Kano', weight: 8, riskBias: 0.24, incomeMult: 0.84 },
    { val: 'Ogun', weight: 6, riskBias: 0.02, incomeMult: 0.94 },
    { val: 'Enugu', weight: 5, riskBias: 0.05, incomeMult: 0.90 },
    { val: 'Kaduna', weight: 5, riskBias: 0.28, incomeMult: 0.82 },
    { val: 'Delta', weight: 4, riskBias: 0.16, incomeMult: 1.02 },
    { val: 'Edo', weight: 4, riskBias: 0.12, incomeMult: 0.89 },
    { val: 'Anambra', weight: 4, riskBias: 0.04, incomeMult: 0.98 },
    { val: 'Akwa Ibom', weight: 2.5, riskBias: 0.11, incomeMult: 0.93 },
    { val: 'Kwara', weight: 2.5, riskBias: 0.18, incomeMult: 0.83 },
  ];

  const employments = [
    { val: 'Salaried - Private Sector', weight: 32, baseIncome: 620000, volBase: 0.14, riskBias: -0.16 },
    { val: 'Salaried - Public Sector', weight: 18, baseIncome: 460000, volBase: 0.10, riskBias: -0.22 },
    { val: 'SME Owner', weight: 22, baseIncome: 1180000, volBase: 0.44, riskBias: 0.22 },
    { val: 'Self-Employed Trader', weight: 19, baseIncome: 490000, volBase: 0.56, riskBias: 0.34 },
    { val: 'Contract / Freelance', weight: 9, baseIncome: 520000, volBase: 0.48, riskBias: 0.28 },
  ];

  const industries = [
    { val: 'FMCG & Retail Trade', weight: 17, riskBias: 0.14 },
    { val: 'Financial Services', weight: 10, riskBias: -0.28 },
    { val: 'Telecoms & Technology', weight: 10, riskBias: -0.20 },
    { val: 'Oil & Gas Services', weight: 8, riskBias: -0.05 },
    { val: 'Manufacturing', weight: 9, riskBias: 0.08 },
    { val: 'Agriculture & Agro-Processing', weight: 10, riskBias: 0.32 },
    { val: 'Construction & Real Estate', weight: 8, riskBias: 0.24 },
    { val: 'Logistics & Haulage', weight: 8, riskBias: 0.28 },
    { val: 'Healthcare & Pharma', weight: 7, riskBias: -0.12 },
    { val: 'Education & Professional Services', weight: 8, riskBias: -0.14 },
    { val: 'Hospitality & Tourism', weight: 5, riskBias: 0.30 },
  ];

  const products = [
    { val: 'Personal Term Loan', weight: 27, limitMult: 6.5, rate: 0.27, riskBias: 0.04 },
    { val: 'Salary Advance', weight: 19, limitMult: 2.2, rate: 0.24, riskBias: -0.32 },
    { val: 'SME Working Capital', weight: 20, limitMult: 9.2, rate: 0.295, riskBias: 0.34 },
    { val: 'Credit Card Facility', weight: 14, limitMult: 3.1, rate: 0.34, riskBias: 0.22 },
    { val: 'Asset Finance', weight: 12, limitMult: 11.5, rate: 0.26, riskBias: 0.08 },
    { val: 'Home Equity / Mortgage', weight: 8, limitMult: 19.0, rate: 0.225, riskBias: -0.26 },
  ];

  const channels = [
    { val: 'Branch Network', weight: 30, riskBias: -0.06 },
    { val: 'Mobile Banking App', weight: 25, riskBias: 0.06 },
    { val: 'Relationship Manager', weight: 17, riskBias: -0.18 },
    { val: 'Corporate Payroll Scheme', weight: 15, riskBias: -0.30 },
    { val: 'Digital Partner / USSD', weight: 13, riskBias: 0.36 },
  ];

  const records: CustomerRecord[] = [];
  let defaultCount = 0;

  for (let i = 1; i <= count; i++) {
    const state = weightedPick(rng, states);
    const emp = weightedPick(rng, employments);
    const ind = weightedPick(rng, industries);
    const prod = weightedPick(rng, products);
    const ch = weightedPick(rng, channels);

    const tenure = Math.round(clamp(6 + Math.pow(rng(), 1.35) * 96, 3, 120));
    const age = Math.round(clamp(23 + rng() * 39 + gaussian(rng) * 3, 21, 68));
    const gender = rng() < 0.54 ? 'Male' : 'Female';

    // Realistic NGN net monthly income with log-normal spread
    const incomeRaw = emp.baseIncome * state.incomeMult * Math.exp(gaussian(rng) * 0.44);
    const income = Math.round(clamp(incomeRaw, 120000, 14500000) / 5000) * 5000;

    // Income volatility index (0-1)
    const vol = clamp(emp.volBase + gaussian(rng) * 0.11 + (ind.riskBias > 0.2 ? 0.08 : 0), 0.05, 0.96);

    // Living expenses as share of income reflecting household cost pressures in Nigeria
    const expShareBase =
      emp.val === 'Self-Employed Trader' ? 0.72 : emp.val === 'SME Owner' ? 0.68 : 0.62;
    const expShare = clamp(expShareBase + gaussian(rng) * 0.15 + (income < 350000 ? 0.12 : income > 2000000 ? -0.14 : 0), 0.28, 1.18);
    const expenses = Math.round((income * expShare) / 5000) * 5000;

    // Credit facility limit in NGN
    const limitMultNoise = clamp(prod.limitMult * (0.65 + rng() * 0.75), 1.4, 24);
    const limit = Math.round(clamp(income * limitMultNoise, 250000, 85000000) / 10000) * 10000;
    const interestRate = Number(clamp(prod.rate + gaussian(rng) * 0.025, 0.18, 0.40).toFixed(4));

    // Underlying stress propensity drives utilisation, DPDs, repayment ratio, and target
    const latentStress =
      -0.35 +
      state.riskBias * 0.65 +
      emp.riskBias * 0.8 +
      ind.riskBias * 0.65 +
      prod.riskBias * 0.85 +
      ch.riskBias * 0.65 +
      (expenses / income - 0.68) * 3.1 +
      (vol - 0.30) * 2.1 -
      (tenure / 60) * 0.45 +
      gaussian(rng) * 0.85;

    const baseUtil = clamp(sigmoid(latentStress * 0.85 + 0.15) * 1.05 + gaussian(rng) * 0.08, 0.04, 1.08);
    const bal1 = Math.round((limit * baseUtil) / 5000) * 5000;

    // Generate 6 months historical balances, DPDs, and repayments
    const balArr: number[] = [bal1];
    const growthDrift = clamp(latentStress * 0.025 + gaussian(rng) * 0.02, -0.08, 0.09);
    for (let m = 1; m < 6; m++) {
      const prev = balArr[m - 1];
      const older = clamp(prev * (1 - growthDrift + gaussian(rng) * 0.045), 0, limit * 1.15);
      balArr.push(Math.round(older / 5000) * 5000);
    }

    const dpdArr: number[] = [];
    let recentStreak = 0;
    for (let m = 5; m >= 0; m--) {
      const delayProb = sigmoid(latentStress * 1.25 - 1.55 + (5 - m) * 0.08 + recentStreak * 0.45);
      if (rng() < delayProb) {
        const severity = rng();
        const dpd =
          severity < 0.45
            ? Math.round(7 + rng() * 22)
            : severity < 0.8
              ? Math.round(30 + rng() * 30)
              : Math.round(60 + rng() * 60);
        dpdArr[m] = dpd;
        recentStreak = Math.min(3, recentStreak + 1);
      } else {
        dpdArr[m] = 0;
        recentStreak = Math.max(0, recentStreak - 1);
      }
    }

    const repArr: number[] = [];
    for (let m = 0; m < 6; m++) {
      const bal = balArr[m];
      const scheduled = bal * (prod.val === 'Salary Advance' ? 0.35 : 0.14);
      const dpdPenalty = dpdArr[m] > 60 ? 0.22 : dpdArr[m] > 30 ? 0.42 : dpdArr[m] > 0 ? 0.72 : 1.0;
      const repRatio = clamp(dpdPenalty * (0.82 + rng() * 0.38), 0.04, 1.35);
      repArr[m] = Math.round(Math.min(bal, scheduled * repRatio) / 1000) * 1000;
    }

    const monthsPastDue = dpdArr.filter((d) => d > 0).length;
    const utilRatio = clamp(balArr[0] / Math.max(1, limit), 0, 1.2);
    const repToBal = balArr[0] > 0 ? clamp(repArr[0] / balArr[0], 0, 1.5) : 1.0;
    const incToExp = clamp(income / Math.max(1, expenses), 0.25, 6.0);
    const balToInc = balArr[0] / Math.max(1, income);

    // Calibrated default probability next month (~18-22% overall portfolio default rate for a stressed credit book)
    const logOdds =
      -3.35 +
      1.65 * utilRatio +
      0.52 * monthsPastDue +
      0.022 * Math.max(dpdArr[0], dpdArr[1] * 0.7) +
      1.25 * Math.max(0, 1.15 - incToExp) +
      1.45 * vol +
      0.08 * Math.min(balToInc, 12) -
      2.1 * repToBal -
      0.011 * tenure +
      state.riskBias * 0.45 +
      prod.riskBias * 0.55 +
      emp.riskBias * 0.45 +
      ind.riskBias * 0.40 +
      ch.riskBias * 0.35;

    const trueProb = sigmoid(logOdds);
    const defaulted = rng() < trueProb ? 1 : 0;
    if (defaulted === 1) defaultCount++;

    records.push(
      computeDerivedFields({
        Customer_ID: `MTB-${String(i).padStart(5, '0')}`,
        Snapshot_Date: '2026-09-30',
        State_or_FCT: state.val,
        Employment_Category: emp.val,
        Industry_or_Sector: ind.val,
        Loan_Product: prod.val,
        Acquisition_Channel: ch.val,
        Account_Tenure_Months: tenure,
        Monthly_Net_Income_NGN: income,
        Monthly_Living_Expenses_NGN: expenses,
        Credit_Facility_Limit_NGN: limit,
        Annual_Interest_Rate_Assumption: interestRate,
        AGE: age,
        Gender_Audit_Only: gender,
        DPD_1M: dpdArr[0],
        DPD_2M: dpdArr[1],
        DPD_3M: dpdArr[2],
        DPD_4M: dpdArr[3],
        DPD_5M: dpdArr[4],
        DPD_6M: dpdArr[5],
        OUTSTANDING_BALANCE_1_NGN: balArr[0],
        OUTSTANDING_BALANCE_2_NGN: balArr[1],
        OUTSTANDING_BALANCE_3_NGN: balArr[2],
        OUTSTANDING_BALANCE_4_NGN: balArr[3],
        OUTSTANDING_BALANCE_5_NGN: balArr[4],
        OUTSTANDING_BALANCE_6_NGN: balArr[5],
        AMOUNT_REPAID_1_NGN: repArr[0],
        AMOUNT_REPAID_2_NGN: repArr[1],
        AMOUNT_REPAID_3_NGN: repArr[2],
        AMOUNT_REPAID_4_NGN: repArr[3],
        AMOUNT_REPAID_5_NGN: repArr[4],
        AMOUNT_REPAID_6_NGN: repArr[5],
        Current_Credit_Utilisation_Ratio: Number(utilRatio.toFixed(4)),
        Repayment_to_Balance_Ratio: Number(repToBal.toFixed(4)),
        Income_to_Expense_Ratio: Number(incToExp.toFixed(4)),
        Income_Volatility_Index: Number(vol.toFixed(4)),
        Months_Past_Due_in_Last_6_Months: monthsPastDue,
        Default_Next_Month: defaulted,
        Synthetic_Default_Probability_Reference: Number(trueProb.toFixed(5)),
      })
    );
  }

  const quality: DataQualityReport = {
    sourceType: 'built-in-synthetic',
    fileName: 'Meridian_Trust_Bank_Nigerian_Credit_Risk_Dataset (Synthetic Benchmark)',
    sheetName: 'Customer_Portfolio',
    availableSheets: ['Customer_Portfolio'],
    loadedAt: new Date().toISOString(),
    totalRows: records.length,
    validRows: records.length,
    duplicateIdsRemoved: 0,
    missingValuesByColumn: {},
    totalMissingCells: 0,
    negativeMonetaryFixes: 0,
    invalidRowsSkipped: 0,
    detectedColumns: [...REQUIRED_COLUMNS, 'Current_Credit_Utilisation_Ratio', 'Repayment_to_Balance_Ratio', 'Income_to_Expense_Ratio', 'Months_Past_Due_in_Last_6_Months', 'Synthetic_Default_Probability_Reference'],
    missingRequiredColumns: [],
    excludedFromModel: EXCLUDED_FROM_MODEL,
    fairnessAuditOnlyColumns: FAIRNESS_AUDIT_ONLY,
    classDistribution: {
      nonDefault: records.length - defaultCount,
      default: defaultCount,
      defaultRate: Number((defaultCount / records.length).toFixed(4)),
    },
    warnings: [
      'Using pre-loaded 5,000-account synthetic Nigerian banking benchmark matching the Customer_Portfolio schema. Upload your Meridian_Trust_Bank_Nigerian_Credit_Risk_Dataset.xlsx file via Data Management to analyze your own workbook.',
    ],
  };

  return { records, quality };
}

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = String(val).replace(/[₦,\s%]/g, '');
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseUploadedWorkbook(
  buffer: Buffer,
  fileName: string
): { records: CustomerRecord[]; quality: DataQualityReport } {
  if (!buffer || buffer.length === 0) {
    throw new Error('The uploaded file is empty.');
  }

  const isCsv = fileName.toLowerCase().endsWith('.csv');
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  } catch {
    throw new Error(
      `Unable to read "${fileName}". Ensure the file is a valid, uncorrupted Excel (.xlsx/.xls) or CSV file and is not already JSON.`
    );
  }

  const availableSheets = wb.SheetNames ?? [];
  if (!availableSheets.length) {
    throw new Error('The uploaded workbook contains no readable worksheets.');
  }

  // Strictly require Customer_Portfolio worksheet for Excel workbooks
  let targetSheet: string | undefined;
  if (isCsv) {
    targetSheet = availableSheets[0];
  } else {
    targetSheet = availableSheets.find((s) => s.trim().toLowerCase() === 'customer_portfolio');
    if (!targetSheet) {
      throw new Error(
        `Missing required worksheet "Customer_Portfolio". Found worksheet(s): ${availableSheets.join(', ')}.`
      );
    }
  }

  const ws = wb.Sheets[targetSheet];
  if (!ws) {
    throw new Error(`Worksheet "${targetSheet}" could not be read.`);
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: null,
    raw: true,
  });

  if (rawRows.length === 0) {
    throw new Error(`Worksheet "${targetSheet}" contains no customer records.`);
  }

  if (rawRows.length < 50) {
    throw new Error(
      `Worksheet "${targetSheet}" only contains ${rawRows.length} rows. At least 50 customer records are required for reliable stratified model training.`
    );
  }

  const detectedColumns = Object.keys(rawRows[0] ?? {}).map((k) => k.trim());
  const lowerMap = new Map<string, string>();
  Object.keys(rawRows[0] ?? {}).forEach((col) => lowerMap.set(col.trim().toLowerCase(), col));

  const missingRequiredColumns = REQUIRED_COLUMNS.filter(
    (req) => !lowerMap.has(req.toLowerCase())
  );

  // Strictly reject workbooks missing required columns rather than fabricating records
  if (missingRequiredColumns.length > 0) {
    throw new Error(
      `Worksheet "${targetSheet}" is missing required column(s): ${missingRequiredColumns.join(', ')}. Please upload a valid Meridian Trust Bank dataset matching the required schema.`
    );
  }

  // Track missing values & numeric medians for imputation (without inventing missing financial records blindly)
  const missingValuesByColumn: Record<string, number> = {};
  let totalMissingCells = 0;

  const getVal = (row: Record<string, unknown>, col: string): unknown => {
    const actualKey = lowerMap.get(col.toLowerCase());
    return actualKey !== undefined ? row[actualKey] : undefined;
  };

  for (const col of REQUIRED_COLUMNS) {
    if (missingRequiredColumns.includes(col)) continue;
    let miss = 0;
    for (const row of rawRows) {
      const v = getVal(row, col);
      if (v === null || v === undefined || v === '') miss++;
    }
    if (miss > 0) {
      missingValuesByColumn[col] = miss;
      totalMissingCells += miss;
    }
  }

  // Precompute column medians strictly for missing numeric fields
  const numericCols = [
    'Account_Tenure_Months',
    'Monthly_Net_Income_NGN',
    'Monthly_Living_Expenses_NGN',
    'Credit_Facility_Limit_NGN',
    'Annual_Interest_Rate_Assumption',
    'AGE',
    'DPD_1M', 'DPD_2M', 'DPD_3M', 'DPD_4M', 'DPD_5M', 'DPD_6M',
    'OUTSTANDING_BALANCE_1_NGN', 'OUTSTANDING_BALANCE_2_NGN', 'OUTSTANDING_BALANCE_3_NGN',
    'OUTSTANDING_BALANCE_4_NGN', 'OUTSTANDING_BALANCE_5_NGN', 'OUTSTANDING_BALANCE_6_NGN',
    'AMOUNT_REPAID_1_NGN', 'AMOUNT_REPAID_2_NGN', 'AMOUNT_REPAID_3_NGN',
    'AMOUNT_REPAID_4_NGN', 'AMOUNT_REPAID_5_NGN', 'AMOUNT_REPAID_6_NGN',
    'Income_Volatility_Index',
  ];

  const medians: Record<string, number> = {};
  for (const col of numericCols) {
    const vals: number[] = [];
    for (const row of rawRows) {
      const n = parseNumeric(getVal(row, col));
      if (n !== null && n >= 0) vals.push(n);
    }
    if (vals.length > 0) {
      vals.sort((a, b) => a - b);
      const mid = Math.floor(vals.length / 2);
      medians[col] = vals.length % 2 === 0 ? (vals[mid - 1] + vals[mid]) / 2 : vals[mid];
    } else {
      medians[col] = 0;
    }
  }

  const seenIds = new Set<string>();
  let duplicateIdsRemoved = 0;
  let negativeMonetaryFixes = 0;
  let invalidRowsSkipped = 0;
  let defaultCount = 0;
  const records: CustomerRecord[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const idRaw = getVal(row, 'Customer_ID');
    const id = idRaw ? String(idRaw).trim() : `ROW-${i + 1}`;
    if (seenIds.has(id)) {
      duplicateIdsRemoved++;
      continue;
    }
    seenIds.add(id);

    const targetRaw = parseNumeric(getVal(row, 'Default_Next_Month'));
    if (targetRaw === null && !missingRequiredColumns.includes('Default_Next_Month')) {
      invalidRowsSkipped++;
      continue;
    }

    const rawDate = getVal(row, 'Snapshot_Date');
    const snapshotDate =
      rawDate instanceof Date && !Number.isNaN(rawDate.getTime())
        ? rawDate.toISOString().slice(0, 10)
        : String(rawDate ?? '2026-09-30').trim() || '2026-09-30';

    const parsed: Partial<CustomerRecord> = {
      Customer_ID: id,
      Snapshot_Date: snapshotDate,
      State_or_FCT: String(getVal(row, 'State_or_FCT') ?? 'Lagos').trim() || 'Lagos',
      Employment_Category: String(getVal(row, 'Employment_Category') ?? 'Salaried - Private Sector').trim() || 'Salaried - Private Sector',
      Industry_or_Sector: String(getVal(row, 'Industry_or_Sector') ?? 'FMCG & Retail Trade').trim() || 'FMCG & Retail Trade',
      Loan_Product: String(getVal(row, 'Loan_Product') ?? 'Personal Term Loan').trim() || 'Personal Term Loan',
      Acquisition_Channel: String(getVal(row, 'Acquisition_Channel') ?? 'Branch Network').trim() || 'Branch Network',
      Gender_Audit_Only: String(getVal(row, 'Gender_Audit_Only') ?? 'Unspecified').trim() || 'Unspecified',
      Default_Next_Month: targetRaw !== null && targetRaw >= 0.5 ? 1 : 0,
    };

    for (const col of numericCols) {
      const n = parseNumeric(getVal(row, col));
      if (n === null) {
        (parsed as Record<string, unknown>)[col] = medians[col];
      } else if (n < 0 && (MONETARY_COLUMNS as readonly string[]).includes(col)) {
        negativeMonetaryFixes++;
        (parsed as Record<string, unknown>)[col] = 0;
      } else {
        (parsed as Record<string, unknown>)[col] = n;
      }
    }

    const optUtil = parseNumeric(getVal(row, 'Current_Credit_Utilisation_Ratio'));
    if (optUtil !== null) parsed.Current_Credit_Utilisation_Ratio = optUtil;
    const optRep = parseNumeric(getVal(row, 'Repayment_to_Balance_Ratio'));
    if (optRep !== null) parsed.Repayment_to_Balance_Ratio = optRep;
    const optIncExp = parseNumeric(getVal(row, 'Income_to_Expense_Ratio'));
    if (optIncExp !== null) parsed.Income_to_Expense_Ratio = optIncExp;
    const optMpd = parseNumeric(getVal(row, 'Months_Past_Due_in_Last_6_Months'));
    if (optMpd !== null) parsed.Months_Past_Due_in_Last_6_Months = optMpd;
    const optRef = parseNumeric(getVal(row, 'Synthetic_Default_Probability_Reference'));
    if (optRef !== null) parsed.Synthetic_Default_Probability_Reference = optRef;

    const record = computeDerivedFields(parsed);
    if (record.Default_Next_Month === 1) defaultCount++;
    records.push(record);
  }

  if (records.length < 50) {
    throw new Error('Fewer than 50 valid rows remained after removing duplicates and invalid targets.');
  }

  const warnings: string[] = [];
  if (missingRequiredColumns.length > 0) {
    warnings.push(
      `Missing expected columns (${missingRequiredColumns.join(', ')}). Default/derived fallbacks were applied only where safe.`
    );
  }
  if (duplicateIdsRemoved > 0) {
    warnings.push(`Removed ${duplicateIdsRemoved} duplicate Customer_ID rows to prevent data leakage across train/test splits.`);
  }
  if (totalMissingCells > 0) {
    warnings.push(`Detected ${totalMissingCells} missing values across ${Object.keys(missingValuesByColumn).length} columns. Median imputation was applied during preprocessing.`);
  }
  if (negativeMonetaryFixes > 0) {
    warnings.push(`Clamped ${negativeMonetaryFixes} negative monetary entries to ₦0 for financial validity.`);
  }
  if (defaultCount === 0 || defaultCount === records.length) {
    warnings.push('Target column Default_Next_Month has only one class. Machine learning evaluation requires both 0 and 1 outcomes.');
  }

  const quality: DataQualityReport = {
    sourceType: isCsv ? 'uploaded-csv' : 'uploaded-excel',
    fileName,
    sheetName: targetSheet,
    availableSheets,
    loadedAt: new Date().toISOString(),
    totalRows: rawRows.length,
    validRows: records.length,
    duplicateIdsRemoved,
    missingValuesByColumn,
    totalMissingCells,
    negativeMonetaryFixes,
    invalidRowsSkipped,
    detectedColumns,
    missingRequiredColumns,
    excludedFromModel: EXCLUDED_FROM_MODEL,
    fairnessAuditOnlyColumns: FAIRNESS_AUDIT_ONLY,
    classDistribution: {
      nonDefault: records.length - defaultCount,
      default: defaultCount,
      defaultRate: Number((defaultCount / records.length).toFixed(4)),
    },
    warnings,
  };

  return { records, quality };
}

export function buildExportWorkbook(
  records: CustomerRecord[],
  predictions: Array<{
    Customer_ID: string;
    lrPd: number;
    rfPd: number;
    selectedPd: number;
    riskCategory: string;
    ead: number;
    ecl: number;
  }>,
  summaryRows: Array<Record<string, string | number>>
): Buffer {
  const wb = XLSX.utils.book_new();
  const wsPortfolio = XLSX.utils.json_to_sheet(records);
  XLSX.utils.book_append_sheet(wb, wsPortfolio, 'Customer_Portfolio');

  const wsPreds = XLSX.utils.json_to_sheet(
    predictions.map((p) => ({
      Customer_ID: p.Customer_ID,
      Logistic_Regression_PD: Number(p.lrPd.toFixed(5)),
      Random_Forest_PD: Number(p.rfPd.toFixed(5)),
      Selected_Model_PD: Number(p.selectedPd.toFixed(5)),
      Risk_Category: p.riskCategory,
      EAD_NGN: Math.round(p.ead),
      Illustrative_ECL_NGN: Math.round(p.ecl),
    }))
  );
  XLSX.utils.book_append_sheet(wb, wsPreds, 'Model_Predictions');

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Executive_Summary');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function generateSampleWorkbookBuffer(count = 5000): Buffer {
  const { records } = generateSyntheticNigerianPortfolio(count);
  const wb = XLSX.utils.book_new();
  // Export raw dataset columns (excluding computed helper fields) matching the exact workbook schema
  const exportRows = records.map((r) => ({
    Customer_ID: r.Customer_ID,
    Snapshot_Date: r.Snapshot_Date,
    State_or_FCT: r.State_or_FCT,
    Employment_Category: r.Employment_Category,
    Industry_or_Sector: r.Industry_or_Sector,
    Loan_Product: r.Loan_Product,
    Acquisition_Channel: r.Acquisition_Channel,
    Account_Tenure_Months: r.Account_Tenure_Months,
    Monthly_Net_Income_NGN: r.Monthly_Net_Income_NGN,
    Monthly_Living_Expenses_NGN: r.Monthly_Living_Expenses_NGN,
    Credit_Facility_Limit_NGN: r.Credit_Facility_Limit_NGN,
    Annual_Interest_Rate_Assumption: r.Annual_Interest_Rate_Assumption,
    AGE: r.AGE,
    Gender_Audit_Only: r.Gender_Audit_Only,
    DPD_1M: r.DPD_1M,
    DPD_2M: r.DPD_2M,
    DPD_3M: r.DPD_3M,
    DPD_4M: r.DPD_4M,
    DPD_5M: r.DPD_5M,
    DPD_6M: r.DPD_6M,
    OUTSTANDING_BALANCE_1_NGN: r.OUTSTANDING_BALANCE_1_NGN,
    OUTSTANDING_BALANCE_2_NGN: r.OUTSTANDING_BALANCE_2_NGN,
    OUTSTANDING_BALANCE_3_NGN: r.OUTSTANDING_BALANCE_3_NGN,
    OUTSTANDING_BALANCE_4_NGN: r.OUTSTANDING_BALANCE_4_NGN,
    OUTSTANDING_BALANCE_5_NGN: r.OUTSTANDING_BALANCE_5_NGN,
    OUTSTANDING_BALANCE_6_NGN: r.OUTSTANDING_BALANCE_6_NGN,
    AMOUNT_REPAID_1_NGN: r.AMOUNT_REPAID_1_NGN,
    AMOUNT_REPAID_2_NGN: r.AMOUNT_REPAID_2_NGN,
    AMOUNT_REPAID_3_NGN: r.AMOUNT_REPAID_3_NGN,
    AMOUNT_REPAID_4_NGN: r.AMOUNT_REPAID_4_NGN,
    AMOUNT_REPAID_5_NGN: r.AMOUNT_REPAID_5_NGN,
    AMOUNT_REPAID_6_NGN: r.AMOUNT_REPAID_6_NGN,
    Current_Credit_Utilisation_Ratio: r.Current_Credit_Utilisation_Ratio,
    Repayment_to_Balance_Ratio: r.Repayment_to_Balance_Ratio,
    Income_to_Expense_Ratio: r.Income_to_Expense_Ratio,
    Income_Volatility_Index: r.Income_Volatility_Index,
    Months_Past_Due_in_Last_6_Months: r.Months_Past_Due_in_Last_6_Months,
    Default_Next_Month: r.Default_Next_Month,
    Synthetic_Default_Probability_Reference: r.Synthetic_Default_Probability_Reference ?? 0,
  }));
  const ws = XLSX.utils.json_to_sheet(exportRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Customer_Portfolio');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

