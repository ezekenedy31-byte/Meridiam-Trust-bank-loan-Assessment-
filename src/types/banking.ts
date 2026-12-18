export interface CustomerRecord {
  Customer_ID: string;
  Snapshot_Date: string;
  State_or_FCT: string;
  Employment_Category: string;
  Industry_or_Sector: string;
  Loan_Product: string;
  Acquisition_Channel: string;
  Account_Tenure_Months: number;
  Monthly_Net_Income_NGN: number;
  Monthly_Living_Expenses_NGN: number;
  Credit_Facility_Limit_NGN: number;
  Annual_Interest_Rate_Assumption: number;
  AGE: number;
  Gender_Audit_Only: string;
  DPD_1M: number;
  DPD_2M: number;
  DPD_3M: number;
  DPD_4M: number;
  DPD_5M: number;
  DPD_6M: number;
  OUTSTANDING_BALANCE_1_NGN: number;
  OUTSTANDING_BALANCE_2_NGN: number;
  OUTSTANDING_BALANCE_3_NGN: number;
  OUTSTANDING_BALANCE_4_NGN: number;
  OUTSTANDING_BALANCE_5_NGN: number;
  OUTSTANDING_BALANCE_6_NGN: number;
  AMOUNT_REPAID_1_NGN: number;
  AMOUNT_REPAID_2_NGN: number;
  AMOUNT_REPAID_3_NGN: number;
  AMOUNT_REPAID_4_NGN: number;
  AMOUNT_REPAID_5_NGN: number;
  AMOUNT_REPAID_6_NGN: number;
  Current_Credit_Utilisation_Ratio: number;
  Repayment_to_Balance_Ratio: number;
  Income_to_Expense_Ratio: number;
  Income_Volatility_Index: number;
  Months_Past_Due_in_Last_6_Months: number;
  Default_Next_Month: number;
  // Derived indicators calculated during preprocessing
  Balance_to_Income_Ratio: number;
  Disposable_Income_NGN: number;
  Max_DPD_6M: number;
  Avg_DPD_6M: number;
  Balance_Trend_6M: number;
  Repayment_Trend_6M: number;
  Expense_Burden_Ratio: number;
  // Optional reference column excluded from model training
  Synthetic_Default_Probability_Reference?: number;
}

export interface DataQualityReport {
  sourceType: 'built-in-synthetic' | 'uploaded-excel' | 'uploaded-csv';
  fileName: string;
  sheetName: string;
  availableSheets: string[];
  loadedAt: string;
  totalRows: number;
  validRows: number;
  duplicateIdsRemoved: number;
  missingValuesByColumn: Record<string, number>;
  totalMissingCells: number;
  negativeMonetaryFixes: number;
  invalidRowsSkipped: number;
  detectedColumns: string[];
  missingRequiredColumns: string[];
  excludedFromModel: string[];
  fairnessAuditOnlyColumns: string[];
  classDistribution: {
    nonDefault: number;
    default: number;
    defaultRate: number;
  };
  warnings: string[];
}

export interface PortfolioFilters {
  state?: string;
  employment?: string;
  industry?: string;
  product?: string;
  channel?: string;
  minLimit?: number;
  maxLimit?: number;
  minIncome?: number;
  maxIncome?: number;
  repaymentStatus?: string; // 'all' | 'current' | 'delayed' | 'repeated'
  minTenure?: number;
  maxTenure?: number;
}

export interface RiskThresholds {
  lowMax: number; // default 0.15
  moderateMax: number; // default 0.35
  highMax: number; // default 0.60
}

export type RiskCategory = 'Low Risk' | 'Moderate Risk' | 'High Risk' | 'Very High Risk';

export interface GroupBreakdown {
  label: string;
  count: number;
  sharePct: number;
  totalExposure: number;
  totalLimit: number;
  avgIncome: number;
  avgExpense: number;
  avgUtilisation: number;
  defaultCount: number;
  defaultRate: number;
  avgPd: number;
  expectedDefaults: number;
  ecl: number;
}

export interface MonthlyRepaymentPoint {
  month: string;
  monthIndex: number;
  totalOutstanding: number;
  totalRepaid: number;
  repaymentRate: number;
  delayedCustomers: number;
  avgDpd: number;
}

export interface ExecutiveDashboardData {
  kpis: {
    totalCustomers: number;
    totalFacilityLimits: number;
    totalOutstandingBalance: number;
    avgMonthlyIncome: number;
    avgMonthlyExpenses: number;
    customersWithDelays: number;
    delaySharePct: number;
    historicalDefaultRate: number;
    historicalDefaultsCount: number;
    avgCreditUtilisation: number;
    highExposureCustomers: number;
    highExposureThresholdNgn: number;
    expectedDefaults: number;
    illustrativeEcl: number;
    lgdAssumption: number;
    eadMultiplier: number;
  };
  filterOptions: {
    states: string[];
    employments: string[];
    industries: string[];
    products: string[];
    channels: string[];
    limitRange: [number, number];
    incomeRange: [number, number];
    tenureRange: [number, number];
  };
  charts: {
    byState: GroupBreakdown[];
    byEmployment: GroupBreakdown[];
    byProduct: GroupBreakdown[];
    byIndustry: GroupBreakdown[];
    byChannel: GroupBreakdown[];
    monthlyPerformance: MonthlyRepaymentPoint[];
    delayBuckets: { label: string; count: number; defaultRate: number; exposure: number }[];
    incomeExpenseBuckets: { label: string; avgIncome: number; avgExpense: number; defaultRate: number; count: number }[];
    utilisationBuckets: { label: string; count: number; defaultRate: number; avgBalance: number }[];
    volatilityBuckets: { label: string; count: number; defaultRate: number; avgPd: number }[];
    balanceToIncomeBuckets: { label: string; count: number; defaultRate: number; exposure: number }[];
  };
  sampleCustomers: Array<{
    Customer_ID: string;
    State_or_FCT: string;
    Employment_Category: string;
    Industry_or_Sector: string;
    Loan_Product: string;
    Monthly_Net_Income_NGN: number;
    OUTSTANDING_BALANCE_1_NGN: number;
    Current_Credit_Utilisation_Ratio: number;
    Months_Past_Due_in_Last_6_Months: number;
    predictedPd: number;
    riskCategory: RiskCategory;
    Default_Next_Month: number;
  }>;
  dataQuality: DataQualityReport;
  activeModelName: string;
  economicPressureStats: {
    highCommitmentCount: number;
    highCommitmentPct: number;
    highCommitmentDefaultRate: number;
    irregularIncomeCount: number;
    irregularIncomePct: number;
    irregularIncomeDefaultRate: number;
    repeatedDelayCount: number;
    repeatedDelayPct: number;
    repeatedDelayDefaultRate: number;
    highUtilCount: number;
    highUtilDefaultRate: number;
  };
}

export interface CurvePoint {
  x: number;
  y: number;
}

export interface CalibrationBin {
  binLabel: string;
  meanPredicted: number;
  observedRate: number;
  count: number;
}

export interface ConfusionMatrixData {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  threshold: number;
}

export interface FeatureImportanceItem {
  feature: string;
  displayName: string;
  category: string;
  importance: number;
  normalizedImportance: number;
  direction: 'increases_risk' | 'decreases_risk' | 'mixed';
  standardizedWeight?: number;
}

export interface ModelMetrics {
  id: 'logistic_regression' | 'random_forest';
  name: string;
  description: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  rocAuc: number;
  prAuc: number;
  brierScore: number;
  confusionMatrix: ConfusionMatrixData;
  rocCurve: CurvePoint[];
  prCurve: CurvePoint[];
  calibrationCurve: CalibrationBin[];
  cvSummary: {
    folds: number;
    rocAucMean: number;
    rocAucStd: number;
    prAucMean: number;
    prAucStd: number;
    f1Mean: number;
    f1Std: number;
    accuracyMean: number;
    accuracyStd: number;
    brierMean: number;
    brierStd: number;
  };
  featureImportance: FeatureImportanceItem[];
  trainingTimeMs: number;
}

export interface FairnessGroupMetric {
  group: string;
  attribute: 'AGE_Band' | 'Gender_Audit_Only';
  count: number;
  actualDefaultRate: number;
  avgPredictedPd: number;
  flaggedHighRiskRate: number;
  tpr: number;
  fpr: number;
  calibrationGap: number;
}

export interface RiskTierSummary {
  category: RiskCategory;
  count: number;
  sharePct: number;
  totalOutstanding: number;
  avgFacilityLimit: number;
  historicalDefaultRate: number;
  avgPredictedPd: number;
  expectedDefaults: number;
  ecl: number;
  minPd: number;
  maxPd: number;
}

export interface MLOverviewData {
  trainedAt: string;
  trainSize: number;
  testSize: number;
  featureCount: number;
  categoricalFeatures: string[];
  numericFeatures: string[];
  classImbalanceRatio: number;
  selectedModelId: 'logistic_regression' | 'random_forest';
  bestModelRationale: string;
  validationMethod: string;
  models: {
    logistic_regression: ModelMetrics;
    random_forest: ModelMetrics;
  };
  thresholds: RiskThresholds;
  classificationThreshold: number;
  lgdAssumption: number;
  eadMultiplier: number;
  riskTiers: RiskTierSummary[];
  eclByProduct: GroupBreakdown[];
  eclByState: GroupBreakdown[];
  totalIllustrativeEcl: number;
  totalExpectedDefaults: number;
  totalPortfolioExposure: number;
  fairnessAudit: FairnessGroupMetric[];
  dataQuality: DataQualityReport;
}

export interface LocalContribution {
  feature: string;
  displayName: string;
  valueFormatted: string;
  contribution: number; // positive increases risk, negative decreases risk
  impact: 'risk_driver' | 'mitigant';
}

export interface CustomerPredictionRow {
  Customer_ID: string;
  State_or_FCT: string;
  Employment_Category: string;
  Industry_or_Sector: string;
  Loan_Product: string;
  Acquisition_Channel: string;
  Monthly_Net_Income_NGN: number;
  Monthly_Living_Expenses_NGN: number;
  Credit_Facility_Limit_NGN: number;
  OUTSTANDING_BALANCE_1_NGN: number;
  Current_Credit_Utilisation_Ratio: number;
  Income_to_Expense_Ratio: number;
  Months_Past_Due_in_Last_6_Months: number;
  Default_Next_Month: number;
  predictedPd: number;
  lrPd: number;
  rfPd: number;
  riskCategory: RiskCategory;
  ead: number;
  ecl: number;
  topDrivers: LocalContribution[];
}

export interface PaginatedPredictionsResponse {
  total: number;
  page: number;
  pageSize: number;
  rows: CustomerPredictionRow[];
}

export interface IndividualAssessmentInput {
  State_or_FCT: string;
  Employment_Category: string;
  Industry_or_Sector: string;
  Loan_Product: string;
  Acquisition_Channel: string;
  Account_Tenure_Months: number;
  Monthly_Net_Income_NGN: number;
  Monthly_Living_Expenses_NGN: number;
  Existing_Facility_Limit_NGN: number;
  Requested_Credit_Facility_NGN: number;
  Outstanding_Balance_NGN: number;
  Annual_Interest_Rate_Assumption: number;
  Income_Volatility_Index: number;
  DPD_1M: number;
  DPD_2M: number;
  DPD_3M: number;
  DPD_4M: number;
  DPD_5M: number;
  DPD_6M: number;
  Previous_Repayment_Amount_NGN: number;
  LGD_Assumption: number;
  EAD_Multiplier: number;
  Max_Acceptable_PD: number;
  Max_Credit_Utilisation: number;
  Min_Affordability_Ratio: number;
  Model_Id: 'logistic_regression' | 'random_forest';
}

export interface IndividualAssessmentResult {
  predictedPd: number;
  lrPd: number;
  rfPd: number;
  riskCategory: RiskCategory;
  proposedExposure: number;
  estimatedEad: number;
  illustrativeEcl: number;
  computedUtilisation: number;
  incomeToExpenseRatio: number;
  disposableIncome: number;
  estimatedMonthlyDebtService: number;
  affordabilityRatio: number;
  monthsPastDue6M: number;
  policyChecks: Array<{
    check: string;
    value: string;
    benchmark: string;
    status: 'within_guideline' | 'review_required' | 'elevated_concern';
  }>;
  contributions: LocalContribution[];
  considerations: string[];
  modelUsed: string;
}

export interface StressScenarioParams {
  id: string;
  name: string;
  expenseIncreasePct: number; // e.g., 0, 15, 30
  incomeShockPct: number; // e.g., 0, -10, -20
  selfEmployedVolatilityAdd: number; // e.g., 0, 0.15, 0.30
  dpdShiftDays: number; // e.g., 0, 15, 35
  utilisationAddPct: number; // e.g., 0, 8, 18
  lgdAssumption: number; // e.g., 0.45
  eadMultiplier: number; // e.g., 1.0
}

export interface StressScenarioResult {
  id: string;
  name: string;
  params: StressScenarioParams;
  totalExposure: number;
  avgPredictedPd: number;
  expectedDefaults: number;
  expectedDefaultRate: number;
  illustrativeEcl: number;
  deltaPdPts: number;
  deltaExpectedDefaults: number;
  deltaEclNgn: number;
  deltaEclPct: number;
  riskDistribution: Array<{
    category: RiskCategory;
    count: number;
    sharePct: number;
    exposure: number;
    ecl: number;
  }>;
  topAffectedProducts: Array<{
    label: string;
    baselinePd: number;
    scenarioPd: number;
    deltaEcl: number;
  }>;
  topAffectedStates: Array<{
    label: string;
    baselinePd: number;
    scenarioPd: number;
    deltaEcl: number;
  }>;
}
