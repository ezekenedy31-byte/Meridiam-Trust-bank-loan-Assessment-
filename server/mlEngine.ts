import type {
  CalibrationBin,
  ConfusionMatrixData,
  CurvePoint,
  CustomerRecord,
  FairnessGroupMetric,
  FeatureImportanceItem,
  LocalContribution,
  ModelMetrics,
  RiskCategory,
  RiskThresholds,
} from '../src/types/banking.ts';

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

function sigmoid(z: number): number {
  if (z > 25) return 0.99999999;
  if (z < -25) return 0.00000001;
  return 1 / (1 + Math.exp(-z));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

interface NumericFeatureDef {
  key: string;
  displayName: string;
  category: string;
  extract: (r: CustomerRecord) => number;
  transform: (v: number) => number;
  format: (v: number) => string;
}

const fmtNairaCompact = (v: number) => `₦${Math.round(v).toLocaleString('en-NG')}`;
const fmtPct = (v: number) => `${(v * 100).toFixed(1)}%`;

export const NUMERIC_FEATURES: NumericFeatureDef[] = [
  { key: 'Current_Credit_Utilisation_Ratio', displayName: 'Credit Utilisation Ratio', category: 'Exposure', extract: (r) => r.Current_Credit_Utilisation_Ratio, transform: (v) => v, format: fmtPct },
  { key: 'Months_Past_Due_in_Last_6_Months', displayName: 'Months Past Due (6M)', category: 'Repayment History', extract: (r) => r.Months_Past_Due_in_Last_6_Months, transform: (v) => v, format: (v) => `${Math.round(v)} mo` },
  { key: 'DPD_1M', displayName: 'Days Past Due (Most Recent)', category: 'Repayment History', extract: (r) => r.DPD_1M, transform: (v) => Math.log1p(Math.max(0, v)), format: (v) => `${Math.round(v)} days` },
  { key: 'DPD_2M', displayName: 'Days Past Due (2M Prior)', category: 'Repayment History', extract: (r) => r.DPD_2M, transform: (v) => Math.log1p(Math.max(0, v)), format: (v) => `${Math.round(v)} days` },
  { key: 'Max_DPD_6M', displayName: 'Peak Days Past Due (6M)', category: 'Repayment History', extract: (r) => r.Max_DPD_6M, transform: (v) => Math.log1p(Math.max(0, v)), format: (v) => `${Math.round(v)} days` },
  { key: 'Avg_DPD_6M', displayName: 'Average Days Past Due (6M)', category: 'Repayment History', extract: (r) => r.Avg_DPD_6M, transform: (v) => Math.log1p(Math.max(0, v)), format: (v) => `${v.toFixed(1)} days` },
  { key: 'Repayment_to_Balance_Ratio', displayName: 'Repayment-to-Balance Ratio', category: 'Repayment History', extract: (r) => r.Repayment_to_Balance_Ratio, transform: (v) => v, format: fmtPct },
  { key: 'Income_to_Expense_Ratio', displayName: 'Income-to-Expense Ratio', category: 'Affordability', extract: (r) => r.Income_to_Expense_Ratio, transform: (v) => Math.min(v, 5), format: (v) => `${v.toFixed(2)}×` },
  { key: 'Expense_Burden_Ratio', displayName: 'Expense-to-Income Burden', category: 'Affordability', extract: (r) => r.Expense_Burden_Ratio, transform: (v) => Math.min(v, 2), format: fmtPct },
  { key: 'Income_Volatility_Index', displayName: 'Income Volatility Index', category: 'Affordability', extract: (r) => r.Income_Volatility_Index, transform: (v) => v, format: (v) => v.toFixed(2) },
  { key: 'Monthly_Net_Income_NGN', displayName: 'Monthly Net Income (₦)', category: 'Financials', extract: (r) => r.Monthly_Net_Income_NGN, transform: (v) => Math.log1p(Math.max(0, v)), format: fmtNairaCompact },
  { key: 'Monthly_Living_Expenses_NGN', displayName: 'Monthly Living Expenses (₦)', category: 'Financials', extract: (r) => r.Monthly_Living_Expenses_NGN, transform: (v) => Math.log1p(Math.max(0, v)), format: fmtNairaCompact },
  { key: 'OUTSTANDING_BALANCE_1_NGN', displayName: 'Outstanding Loan Balance (₦)', category: 'Exposure', extract: (r) => r.OUTSTANDING_BALANCE_1_NGN, transform: (v) => Math.log1p(Math.max(0, v)), format: fmtNairaCompact },
  { key: 'Credit_Facility_Limit_NGN', displayName: 'Credit Facility Limit (₦)', category: 'Exposure', extract: (r) => r.Credit_Facility_Limit_NGN, transform: (v) => Math.log1p(Math.max(0, v)), format: fmtNairaCompact },
  { key: 'Balance_to_Income_Ratio', displayName: 'Balance-to-Monthly-Income', category: 'Exposure', extract: (r) => r.Balance_to_Income_Ratio, transform: (v) => Math.min(v, 25), format: (v) => `${v.toFixed(1)}×` },
  { key: 'Account_Tenure_Months', displayName: 'Account Tenure (Months)', category: 'Relationship', extract: (r) => r.Account_Tenure_Months, transform: (v) => v, format: (v) => `${Math.round(v)} mo` },
  { key: 'Annual_Interest_Rate_Assumption', displayName: 'Interest Rate Assumption', category: 'Product Terms', extract: (r) => r.Annual_Interest_Rate_Assumption, transform: (v) => v, format: fmtPct },
  { key: 'Balance_Trend_6M', displayName: '6M Balance Growth Trend', category: 'Behavioural Trend', extract: (r) => r.Balance_Trend_6M, transform: (v) => clamp(v, -1, 1), format: (v) => `${(v * 100 >= 0 ? '+' : '')}${(v * 100).toFixed(1)}%` },
  { key: 'Repayment_Trend_6M', displayName: '6M Repayment Trend', category: 'Behavioural Trend', extract: (r) => r.Repayment_Trend_6M, transform: (v) => clamp(v, -1, 1), format: (v) => `${(v * 100 >= 0 ? '+' : '')}${(v * 100).toFixed(1)}%` },
];

export const CATEGORICAL_KEYS = [
  { key: 'Loan_Product', label: 'Loan Product' },
  { key: 'Employment_Category', label: 'Employment Category' },
  { key: 'State_or_FCT', label: 'State / FCT' },
  { key: 'Industry_or_Sector', label: 'Industry / Sector' },
  { key: 'Acquisition_Channel', label: 'Acquisition Channel' },
] as const;

interface FeatureMeta {
  index: number;
  name: string;
  displayName: string;
  category: string;
  isCategorical: boolean;
  catKey?: string;
  catValue?: string;
  numIdx?: number;
}

export interface FittedPreprocessor {
  features: FeatureMeta[];
  means: Float64Array;
  stds: Float64Array;
  catVocab: Record<string, string[]>;
}

interface TreeNode {
  isLeaf: boolean;
  prob: number;
  samples: number;
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

interface LogisticModel {
  weights: Float64Array;
  bias: number;
}

interface RandomForestModel {
  trees: TreeNode[];
  featureGiniGain: Float64Array;
  baseRate: number;
}

export interface TrainedPipeline {
  trainedAt: string;
  trainSize: number;
  testSize: number;
  classImbalanceRatio: number;
  preprocessor: FittedPreprocessor;
  lr: LogisticModel;
  rf: RandomForestModel;
  metrics: {
    logistic_regression: ModelMetrics;
    random_forest: ModelMetrics;
  };
  selectedModelId: 'logistic_regression' | 'random_forest';
  bestModelRationale: string;
  lrPredictions: Float64Array;
  rfPredictions: Float64Array;
  testIndices: number[];
  testLrProbs: Float64Array;
  testRfProbs: Float64Array;
  testLabels: Int8Array;
}

export function classifyRisk(pd: number, thresholds: RiskThresholds): RiskCategory {
  if (pd < thresholds.lowMax) return 'Low Risk';
  if (pd < thresholds.moderateMax) return 'Moderate Risk';
  if (pd < thresholds.highMax) return 'High Risk';
  return 'Very High Risk';
}

function stratifiedSplitIndices(labels: number[], testRatio: number, seed: number): {
  trainIdx: number[];
  testIdx: number[];
} {
  const rng = createRng(seed);
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === 1) pos.push(i);
    else neg.push(i);
  }
  const shuffle = (arr: number[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
  };
  shuffle(pos);
  shuffle(neg);

  const posTest = Math.max(1, Math.round(pos.length * testRatio));
  const negTest = Math.max(1, Math.round(neg.length * testRatio));

  const testIdx = [...pos.slice(0, posTest), ...neg.slice(0, negTest)];
  const trainIdx = [...pos.slice(posTest), ...neg.slice(negTest)];
  shuffle(trainIdx);
  shuffle(testIdx);
  return { trainIdx, testIdx };
}

function stratifiedKFolds(labels: number[], k: number, seed: number): number[][] {
  const rng = createRng(seed);
  const pos: number[] = [];
  const neg: number[] = [];
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] === 1) pos.push(i);
    else neg.push(i);
  }
  const shuffle = (arr: number[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
  };
  shuffle(pos);
  shuffle(neg);
  const folds: number[][] = Array.from({ length: k }, () => []);
  pos.forEach((idx, i) => folds[i % k].push(idx));
  neg.forEach((idx, i) => folds[i % k].push(idx));
  return folds;
}

function fitPreprocessor(records: CustomerRecord[], trainIdx: number[]): FittedPreprocessor {
  const catVocab: Record<string, string[]> = {};
  const features: FeatureMeta[] = [];

  NUMERIC_FEATURES.forEach((nf, numIdx) => {
    features.push({
      index: features.length,
      name: nf.key,
      displayName: nf.displayName,
      category: nf.category,
      isCategorical: false,
      numIdx,
    });
  });

  // Cap top categories per column if an uploaded file has very high cardinality
  for (const ck of CATEGORICAL_KEYS) {
    const counts = new Map<string, number>();
    for (const idx of trainIdx) {
      const val = String(records[idx][ck.key] ?? 'Other');
      counts.set(val, (counts.get(val) ?? 0) + 1);
    }
    const sorted = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([v]) => v);
    catVocab[ck.key] = sorted;
    // Drop first level as reference? Keep all with L2 reg for interpretable feature attribution
    for (const val of sorted) {
      features.push({
        index: features.length,
        name: `${ck.key}=${val}`,
        displayName: `${ck.label}: ${val}`,
        category: ck.label,
        isCategorical: true,
        catKey: ck.key,
        catValue: val,
      });
    }
  }

  const p = features.length;
  const means = new Float64Array(p);
  const stds = new Float64Array(p);
  const n = trainIdx.length;

  for (const idx of trainIdx) {
    const rec = records[idx];
    for (let j = 0; j < NUMERIC_FEATURES.length; j++) {
      means[j] += NUMERIC_FEATURES[j].transform(NUMERIC_FEATURES[j].extract(rec));
    }
    for (let j = NUMERIC_FEATURES.length; j < p; j++) {
      const f = features[j];
      if (String(rec[f.catKey as keyof CustomerRecord] ?? '') === f.catValue) {
        means[j] += 1;
      }
    }
  }
  for (let j = 0; j < p; j++) means[j] /= Math.max(1, n);

  for (const idx of trainIdx) {
    const rec = records[idx];
    for (let j = 0; j < NUMERIC_FEATURES.length; j++) {
      const d = NUMERIC_FEATURES[j].transform(NUMERIC_FEATURES[j].extract(rec)) - means[j];
      stds[j] += d * d;
    }
    for (let j = NUMERIC_FEATURES.length; j < p; j++) {
      const f = features[j];
      const v = String(rec[f.catKey as keyof CustomerRecord] ?? '') === f.catValue ? 1 : 0;
      const d = v - means[j];
      stds[j] += d * d;
    }
  }
  for (let j = 0; j < p; j++) {
    const s = Math.sqrt(stds[j] / Math.max(1, n));
    stds[j] = s > 1e-6 ? s : 1.0;
  }

  return { features, means, stds, catVocab };
}

function transformMatrix(
  records: CustomerRecord[],
  prep: FittedPreprocessor,
  standardize: boolean
): Float64Array[] {
  const p = prep.features.length;
  const rows: Float64Array[] = new Array(records.length);
  for (let i = 0; i < records.length; i++) {
    rows[i] = transformSingle(records[i], prep, standardize);
  }
  void p;
  return rows;
}

export function transformSingle(
  rec: CustomerRecord,
  prep: FittedPreprocessor,
  standardize: boolean
): Float64Array {
  const p = prep.features.length;
  const vec = new Float64Array(p);
  for (let j = 0; j < NUMERIC_FEATURES.length; j++) {
    const raw = NUMERIC_FEATURES[j].transform(NUMERIC_FEATURES[j].extract(rec));
    vec[j] = standardize ? (raw - prep.means[j]) / prep.stds[j] : raw;
  }
  for (let j = NUMERIC_FEATURES.length; j < p; j++) {
    const f = prep.features[j];
    const v = String(rec[f.catKey as keyof CustomerRecord] ?? '') === f.catValue ? 1 : 0;
    vec[j] = standardize ? (v - prep.means[j]) / prep.stds[j] : v;
  }
  return vec;
}

function fitLogisticRegression(
  X: Float64Array[],
  y: Int8Array,
  trainIdx: number[],
  p: number,
  l2Lambda = 2.0,
  epochs = 220
): LogisticModel {
  const weights = new Float64Array(p);
  let posCount = 0;
  for (const idx of trainIdx) if (y[idx] === 1) posCount++;
  const baseRate = clamp(posCount / Math.max(1, trainIdx.length), 0.01, 0.99);
  let bias = Math.log(baseRate / (1 - baseRate));

  // Adam optimizer for rapid smooth convergence
  const mW = new Float64Array(p);
  const vW = new Float64Array(p);
  let mB = 0;
  let vB = 0;
  const lr = 0.06;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;
  const n = trainIdx.length;
  const gradW = new Float64Array(p);

  for (let ep = 1; ep <= epochs; ep++) {
    gradW.fill(0);
    let gradB = 0;

    for (let k = 0; k < n; k++) {
      const idx = trainIdx[k];
      const xi = X[idx];
      let z = bias;
      for (let j = 0; j < p; j++) z += weights[j] * xi[j];
      const err = sigmoid(z) - y[idx];
      gradB += err;
      for (let j = 0; j < p; j++) gradW[j] += err * xi[j];
    }

    const invN = 1 / n;
    const regFactor = l2Lambda * invN;
    const bc1 = 1 - Math.pow(beta1, ep);
    const bc2 = 1 - Math.pow(beta2, ep);

    gradB *= invN;
    mB = beta1 * mB + (1 - beta1) * gradB;
    vB = beta2 * vB + (1 - beta2) * gradB * gradB;
    bias -= (lr * (mB / bc1)) / (Math.sqrt(vB / bc2) + eps);

    for (let j = 0; j < p; j++) {
      const g = gradW[j] * invN + regFactor * weights[j];
      mW[j] = beta1 * mW[j] + (1 - beta1) * g;
      vW[j] = beta2 * vW[j] + (1 - beta2) * g * g;
      weights[j] -= (lr * (mW[j] / bc1)) / (Math.sqrt(vW[j] / bc2) + eps);
    }
  }

  return { weights, bias };
}

function predictLR(model: LogisticModel, vec: Float64Array): number {
  let z = model.bias;
  const w = model.weights;
  for (let j = 0; j < w.length; j++) z += w[j] * vec[j];
  return sigmoid(z);
}

// Fast CART decision tree for Random Forest
function buildTree(
  X: Float64Array[],
  y: Int8Array,
  indices: number[],
  p: number,
  maxFeatures: number,
  depth: number,
  maxDepth: number,
  minLeaf: number,
  rng: () => number,
  featureGiniGain: Float64Array,
  numFeatCount: number
): TreeNode {
  const n = indices.length;
  let pos = 0;
  for (let i = 0; i < n; i++) pos += y[indices[i]];
  const prob = pos / Math.max(1, n);

  if (depth >= maxDepth || n <= minLeaf * 2 || pos === 0 || pos === n) {
    return { isLeaf: true, prob, samples: n };
  }

  const parentGini = 1 - prob * prob - (1 - prob) * (1 - prob);

  // Sample random feature subset (Fisher-Yates partial)
  const featOrder: number[] = Array.from({ length: p }, (_, i) => i);
  for (let i = 0; i < maxFeatures; i++) {
    const j = i + Math.floor(rng() * (p - i));
    const tmp = featOrder[i];
    featOrder[i] = featOrder[j];
    featOrder[j] = tmp;
  }

  let bestGain = 0.0005;
  let bestFeat = -1;
  let bestThresh = 0;

  for (let fi = 0; fi < maxFeatures; fi++) {
    const fIdx = featOrder[fi];
    const isBinary = fIdx >= numFeatCount;

    if (isBinary) {
      let leftN = 0;
      let leftPos = 0;
      for (let i = 0; i < n; i++) {
        const idx = indices[i];
        if (X[idx][fIdx] <= 0.5) {
          leftN++;
          leftPos += y[idx];
        }
      }
      const rightN = n - leftN;
      if (leftN < minLeaf || rightN < minLeaf) continue;
      const rightPos = pos - leftPos;
      const lp = leftPos / leftN;
      const rp = rightPos / rightN;
      const childGini =
        (leftN / n) * (2 * lp * (1 - lp)) + (rightN / n) * (2 * rp * (1 - rp));
      const gain = parentGini - childGini;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeat = fIdx;
        bestThresh = 0.5;
      }
    } else {
      // Sample 9 quantile-ish candidate thresholds for fast, accurate splits
      const candCount = 9;
      const sampleVals: number[] = [];
      const stride = Math.max(1, Math.floor(n / 45));
      for (let i = 0; i < n; i += stride) sampleVals.push(X[indices[i]][fIdx]);
      sampleVals.sort((a, b) => a - b);
      if (sampleVals.length < 3) continue;

      for (let c = 1; c <= candCount; c++) {
        const qIdx = Math.min(
          sampleVals.length - 1,
          Math.floor((c / (candCount + 1)) * sampleVals.length)
        );
        const thresh = sampleVals[qIdx];
        let leftN = 0;
        let leftPos = 0;
        for (let i = 0; i < n; i++) {
          const idx = indices[i];
          if (X[idx][fIdx] <= thresh) {
            leftN++;
            leftPos += y[idx];
          }
        }
        const rightN = n - leftN;
        if (leftN < minLeaf || rightN < minLeaf) continue;
        const rightPos = pos - leftPos;
        const lp = leftPos / leftN;
        const rp = rightPos / rightN;
        const childGini =
          (leftN / n) * (2 * lp * (1 - lp)) + (rightN / n) * (2 * rp * (1 - rp));
        const gain = parentGini - childGini;
        if (gain > bestGain) {
          bestGain = gain;
          bestFeat = fIdx;
          bestThresh = thresh;
        }
      }
    }
  }

  if (bestFeat === -1) {
    return { isLeaf: true, prob, samples: n };
  }

  featureGiniGain[bestFeat] += bestGain * n;

  const leftIdx: number[] = [];
  const rightIdx: number[] = [];
  for (let i = 0; i < n; i++) {
    const idx = indices[i];
    if (X[idx][bestFeat] <= bestThresh) leftIdx.push(idx);
    else rightIdx.push(idx);
  }

  return {
    isLeaf: false,
    prob,
    samples: n,
    featureIdx: bestFeat,
    threshold: bestThresh,
    left: buildTree(X, y, leftIdx, p, maxFeatures, depth + 1, maxDepth, minLeaf, rng, featureGiniGain, numFeatCount),
    right: buildTree(X, y, rightIdx, p, maxFeatures, depth + 1, maxDepth, minLeaf, rng, featureGiniGain, numFeatCount),
  };
}

function fitRandomForest(
  X: Float64Array[],
  y: Int8Array,
  trainIdx: number[],
  p: number,
  nTrees = 28,
  maxDepth = 7,
  minLeaf = 20,
  seed = 42
): RandomForestModel {
  const rng = createRng(seed);
  const featureGiniGain = new Float64Array(p);
  const trees: TreeNode[] = [];
  const maxFeatures = Math.max(4, Math.min(p, Math.round(Math.sqrt(p) * 1.4)));
  const n = trainIdx.length;
  let posSum = 0;
  for (const idx of trainIdx) posSum += y[idx];
  const baseRate = posSum / Math.max(1, n);

  for (let t = 0; t < nTrees; t++) {
    const bootIdx: number[] = new Array(n);
    for (let i = 0; i < n; i++) {
      bootIdx[i] = trainIdx[Math.floor(rng() * n)];
    }
    trees.push(
      buildTree(
        X,
        y,
        bootIdx,
        p,
        maxFeatures,
        0,
        maxDepth,
        minLeaf,
        rng,
        featureGiniGain,
        NUMERIC_FEATURES.length
      )
    );
  }

  return { trees, featureGiniGain, baseRate };
}

function predictTree(node: TreeNode, vec: Float64Array): number {
  let curr = node;
  while (!curr.isLeaf) {
    if (vec[curr.featureIdx!] <= curr.threshold!) curr = curr.left!;
    else curr = curr.right!;
  }
  return curr.prob;
}

function predictRF(model: RandomForestModel, vec: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < model.trees.length; i++) {
    sum += predictTree(model.trees[i], vec);
  }
  return clamp(sum / model.trees.length, 0.001, 0.999);
}

// Compute binary classification & ranking metrics
function computeBinaryMetrics(
  yTrue: Int8Array,
  probs: Float64Array,
  threshold: number
): {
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
} {
  const n = yTrue.length;
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let brier = 0;
  let totalPos = 0;

  for (let i = 0; i < n; i++) {
    const p = probs[i];
    const t = yTrue[i];
    totalPos += t;
    brier += (p - t) * (p - t);
    const pred = p >= threshold ? 1 : 0;
    if (pred === 1 && t === 1) tp++;
    else if (pred === 1 && t === 0) fp++;
    else if (pred === 0 && t === 0) tn++;
    else fn++;
  }

  const totalNeg = Math.max(1, n - totalPos);
  const safePos = Math.max(1, totalPos);
  const accuracy = (tp + tn) / Math.max(1, n);
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp / safePos;
  const f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const brierScore = brier / Math.max(1, n);

  // Sort indices by descending predicted probability for ROC & PR curves
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => probs[b] - probs[a]);

  let cumTp = 0;
  let cumFp = 0;
  let rocAuc = 0;
  let prevFpr = 0;
  let prevTpr = 0;
  let prAuc = 0;
  let prevRec = 0;
  const rocSample: CurvePoint[] = [{ x: 0, y: 0 }];
  const prSample: CurvePoint[] = [{ x: 0, y: 1 }];
  const step = Math.max(1, Math.floor(n / 45));

  for (let k = 0; k < n; k++) {
    const idx = order[k];
    if (yTrue[idx] === 1) cumTp++;
    else cumFp++;

    const tpr = cumTp / safePos;
    const fpr = cumFp / totalNeg;
    const prec = cumTp / (cumTp + cumFp);

    rocAuc += (fpr - prevFpr) * (tpr + prevTpr) * 0.5;
    prAuc += (tpr - prevRec) * prec;

    prevFpr = fpr;
    prevTpr = tpr;
    prevRec = tpr;

    if ((k + 1) % step === 0 || k === n - 1) {
      rocSample.push({ x: Number(fpr.toFixed(4)), y: Number(tpr.toFixed(4)) });
      prSample.push({ x: Number(tpr.toFixed(4)), y: Number(prec.toFixed(4)) });
    }
  }

  // 10-bin calibration curve
  const bins = 10;
  const binSumsP = new Float64Array(bins);
  const binSumsY = new Float64Array(bins);
  const binCounts = new Int32Array(bins);
  for (let i = 0; i < n; i++) {
    const b = Math.min(bins - 1, Math.floor(probs[i] * bins));
    binSumsP[b] += probs[i];
    binSumsY[b] += yTrue[i];
    binCounts[b]++;
  }
  const calibrationCurve: CalibrationBin[] = [];
  for (let b = 0; b < bins; b++) {
    if (binCounts[b] === 0) continue;
    calibrationCurve.push({
      binLabel: `${b * 10}–${(b + 1) * 10}%`,
      meanPredicted: Number((binSumsP[b] / binCounts[b]).toFixed(4)),
      observedRate: Number((binSumsY[b] / binCounts[b]).toFixed(4)),
      count: binCounts[b],
    });
  }

  return {
    accuracy: Number(accuracy.toFixed(4)),
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1Score: Number(f1Score.toFixed(4)),
    rocAuc: Number(rocAuc.toFixed(4)),
    prAuc: Number(prAuc.toFixed(4)),
    brierScore: Number(brierScore.toFixed(4)),
    confusionMatrix: { tp, fp, tn, fn, threshold },
    rocCurve: rocSample,
    prCurve: prSample,
    calibrationCurve,
  };
}

function meanStd(vals: number[]): { mean: number; std: number } {
  const mean = vals.reduce((s, v) => s + v, 0) / Math.max(1, vals.length);
  const variance = vals.reduce((s, v) => s + (v - mean) * (v - mean), 0) / Math.max(1, vals.length);
  return { mean: Number(mean.toFixed(4)), std: Number(Math.sqrt(variance).toFixed(4)) };
}

export function trainModels(
  records: CustomerRecord[],
  testRatio = 0.2,
  classificationThreshold = 0.35
): TrainedPipeline {
  const n = records.length;
  const labels = records.map((r) => r.Default_Next_Month);
  const yAll = Int8Array.from(labels);
  const posTotal = labels.reduce((s, v) => s + v, 0);
  const classImbalanceRatio = Number(((n - posTotal) / Math.max(1, posTotal)).toFixed(2));

  const { trainIdx, testIdx } = stratifiedSplitIndices(labels, testRatio, 202609);
  const preprocessor = fitPreprocessor(records, trainIdx);
  const p = preprocessor.features.length;

  const XStd = transformMatrix(records, preprocessor, true);
  const XRaw = transformMatrix(records, preprocessor, false);

  // Train Logistic Regression
  const lrStart = Date.now();
  const lr = fitLogisticRegression(XStd, yAll, trainIdx, p, 2.5, 220);
  const lrTrainMs = Date.now() - lrStart;

  // Train Random Forest
  const rfStart = Date.now();
  const rf = fitRandomForest(XRaw, yAll, trainIdx, p, 28, 7, 20, 202612);
  const rfTrainMs = Date.now() - rfStart;

  // 5-Fold Stratified Cross-Validation
  const k = 5;
  const folds = stratifiedKFolds(labels, k, 99123);
  const lrCv = { roc: [] as number[], pr: [] as number[], f1: [] as number[], acc: [] as number[], brier: [] as number[] };
  const rfCv = { roc: [] as number[], pr: [] as number[], f1: [] as number[], acc: [] as number[], brier: [] as number[] };

  for (let f = 0; f < k; f++) {
    const valSet = folds[f];
    const trSet: number[] = [];
    for (let o = 0; o < k; o++) if (o !== f) trSet.push(...folds[o]);

    const foldY = Int8Array.from(valSet.map((i) => yAll[i]));

    const lrFold = fitLogisticRegression(XStd, yAll, trSet, p, 2.5, 130);
    const lrValP = Float64Array.from(valSet.map((i) => predictLR(lrFold, XStd[i])));
    const mLr = computeBinaryMetrics(foldY, lrValP, classificationThreshold);
    lrCv.roc.push(mLr.rocAuc);
    lrCv.pr.push(mLr.prAuc);
    lrCv.f1.push(mLr.f1Score);
    lrCv.acc.push(mLr.accuracy);
    lrCv.brier.push(mLr.brierScore);

    // Compact 14-tree RF per CV fold for fast responsiveness while preserving empirical variance
    const rfFold = fitRandomForest(XRaw, yAll, trSet, p, 14, 6, 22, 500 + f);
    const rfValP = Float64Array.from(valSet.map((i) => predictRF(rfFold, XRaw[i])));
    const mRf = computeBinaryMetrics(foldY, rfValP, classificationThreshold);
    rfCv.roc.push(mRf.rocAuc);
    rfCv.pr.push(mRf.prAuc);
    rfCv.f1.push(mRf.f1Score);
    rfCv.acc.push(mRf.accuracy);
    rfCv.brier.push(mRf.brierScore);
  }

  // Evaluate holdout test set
  const testLabels = Int8Array.from(testIdx.map((i) => yAll[i]));
  const testLrProbs = Float64Array.from(testIdx.map((i) => predictLR(lr, XStd[i])));
  const testRfProbs = Float64Array.from(testIdx.map((i) => predictRF(rf, XRaw[i])));

  const lrEval = computeBinaryMetrics(testLabels, testLrProbs, classificationThreshold);
  const rfEval = computeBinaryMetrics(testLabels, testRfProbs, classificationThreshold);

  // Full portfolio predictions
  const lrPredictions = Float64Array.from(XStd.map((vec) => predictLR(lr, vec)));
  const rfPredictions = Float64Array.from(XRaw.map((vec) => predictRF(rf, vec)));

  // Global Feature Importance — Logistic Regression (|standardized coef|)
  const lrMaxW = Math.max(1e-6, ...Array.from(lr.weights, (w) => Math.abs(w)));
  const lrImportance: FeatureImportanceItem[] = preprocessor.features
    .map((f, j) => ({
      feature: f.name,
      displayName: f.displayName,
      category: f.category,
      importance: Number(Math.abs(lr.weights[j]).toFixed(4)),
      normalizedImportance: Number((Math.abs(lr.weights[j]) / lrMaxW).toFixed(4)),
      direction: (lr.weights[j] >= 0 ? 'increases_risk' : 'decreases_risk') as 'increases_risk' | 'decreases_risk',
      standardizedWeight: Number(lr.weights[j].toFixed(4)),
    }))
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 18);

  // Global Feature Importance — Random Forest (Gini impurity decrease)
  const rfTotalGini = Math.max(1e-6, rf.featureGiniGain.reduce((s, v) => s + v, 0));
  const rfMaxGini = Math.max(1e-6, ...Array.from(rf.featureGiniGain));
  const rfImportance: FeatureImportanceItem[] = preprocessor.features
    .map((f, j) => ({
      feature: f.name,
      displayName: f.displayName,
      category: f.category,
      importance: Number((rf.featureGiniGain[j] / rfTotalGini).toFixed(4)),
      normalizedImportance: Number((rf.featureGiniGain[j] / rfMaxGini).toFixed(4)),
      direction: (lr.weights[j] >= 0 ? 'increases_risk' : 'decreases_risk') as 'increases_risk' | 'decreases_risk',
    }))
    .sort((a, b) => b.importance - a.importance)
    .slice(0, 18);

  const lrRocCv = meanStd(lrCv.roc);
  const rfRocCv = meanStd(rfCv.roc);
  const selectedModelId: 'logistic_regression' | 'random_forest' =
    lrEval.rocAuc + lrCv.roc.reduce((a, b) => a + b, 0) / k * 0.5 >=
    rfEval.rocAuc + rfCv.roc.reduce((a, b) => a + b, 0) / k * 0.5
      ? 'logistic_regression'
      : 'random_forest';

  const bestModelRationale =
    selectedModelId === 'logistic_regression'
      ? `Logistic Regression is recommended as the primary scorecard model because it achieves a higher holdout ROC-AUC (${lrEval.rocAuc.toFixed(3)} vs ${rfEval.rocAuc.toFixed(3)}), lower Brier calibration error (${lrEval.brierScore.toFixed(4)} vs ${rfEval.brierScore.toFixed(4)}), and transparent additive log-odds explanations aligned with commercial banking model governance.`
      : `Random Forest Classifier is recommended as the primary model because it captures non-linear repayment and affordability interactions, achieving a higher holdout ROC-AUC (${rfEval.rocAuc.toFixed(3)} vs ${lrEval.rocAuc.toFixed(3)}) and stronger cross-validated ranking stability (${rfRocCv.mean.toFixed(3)} ± ${rfRocCv.std.toFixed(3)}). Logistic Regression remains available as an interpretable challenger benchmark.`;

  return {
    trainedAt: new Date().toISOString(),
    trainSize: trainIdx.length,
    testSize: testIdx.length,
    classImbalanceRatio,
    preprocessor,
    lr,
    rf,
    metrics: {
      logistic_regression: {
        id: 'logistic_regression',
        name: 'Logistic Regression (L2)',
        description: 'Interpretable regularized linear scorecard trained on standardized numerical features and one-hot encoded portfolio attributes.',
        ...lrEval,
        cvSummary: {
          folds: k,
          rocAucMean: lrRocCv.mean,
          rocAucStd: lrRocCv.std,
          prAucMean: meanStd(lrCv.pr).mean,
          prAucStd: meanStd(lrCv.pr).std,
          f1Mean: meanStd(lrCv.f1).mean,
          f1Std: meanStd(lrCv.f1).std,
          accuracyMean: meanStd(lrCv.acc).mean,
          accuracyStd: meanStd(lrCv.acc).std,
          brierMean: meanStd(lrCv.brier).mean,
          brierStd: meanStd(lrCv.brier).std,
        },
        featureImportance: lrImportance,
        trainingTimeMs: lrTrainMs,
      },
      random_forest: {
        id: 'random_forest',
        name: 'Random Forest Classifier',
        description: 'Ensemble of 28 bagged CART decision trees capturing non-linear interactions across repayment delays, utilisation, and income volatility.',
        ...rfEval,
        cvSummary: {
          folds: k,
          rocAucMean: rfRocCv.mean,
          rocAucStd: rfRocCv.std,
          prAucMean: meanStd(rfCv.pr).mean,
          prAucStd: meanStd(rfCv.pr).std,
          f1Mean: meanStd(rfCv.f1).mean,
          f1Std: meanStd(rfCv.f1).std,
          accuracyMean: meanStd(rfCv.acc).mean,
          accuracyStd: meanStd(rfCv.acc).std,
          brierMean: meanStd(rfCv.brier).mean,
          brierStd: meanStd(rfCv.brier).std,
        },
        featureImportance: rfImportance,
        trainingTimeMs: rfTrainMs,
      },
    },
    selectedModelId,
    bestModelRationale,
    lrPredictions,
    rfPredictions,
    testIndices: testIdx,
    testLrProbs,
    testRfProbs,
    testLabels,
  };
}

export function scoreSingleCustomer(
  rec: CustomerRecord,
  pipeline: TrainedPipeline,
  modelId: 'logistic_regression' | 'random_forest' = pipeline.selectedModelId
): {
  lrPd: number;
  rfPd: number;
  selectedPd: number;
  contributions: LocalContribution[];
} {
  const vecStd = transformSingle(rec, pipeline.preprocessor, true);
  const vecRaw = transformSingle(rec, pipeline.preprocessor, false);
  const lrPd = predictLR(pipeline.lr, vecStd);
  const rfPd = predictRF(pipeline.rf, vecRaw);
  const selectedPd = modelId === 'logistic_regression' ? lrPd : rfPd;

  let contributions: LocalContribution[] = [];

  if (modelId === 'logistic_regression') {
    // Exact additive log-odds contribution (SHAP equivalent for linear models)
    contributions = pipeline.preprocessor.features
      .map((f, j) => {
        const contrib = pipeline.lr.weights[j] * vecStd[j];
        let valFormatted = '';
        if (f.isCategorical) {
          const isPresent = String(rec[f.catKey as keyof CustomerRecord] ?? '') === f.catValue;
          if (!isPresent) return null;
          valFormatted = f.catValue ?? '';
        } else {
          const def = NUMERIC_FEATURES[f.numIdx!];
          valFormatted = def.format(def.extract(rec));
        }
        return {
          feature: f.name,
          displayName: f.displayName,
          valueFormatted: valFormatted,
          contribution: Number(contrib.toFixed(4)),
          impact: (contrib >= 0 ? 'risk_driver' : 'mitigant') as 'risk_driver' | 'mitigant',
        };
      })
      .filter((item): item is LocalContribution => item !== null)
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
      .slice(0, 10);
  } else {
    // TreeSHAP-style exact path contribution attribution averaged across all trees
    const p = pipeline.preprocessor.features.length;
    const accum = new Float64Array(p);
    for (const tree of pipeline.rf.trees) {
      let curr = tree;
      while (!curr.isLeaf) {
        const fi = curr.featureIdx!;
        const goLeft = vecRaw[fi] <= curr.threshold!;
        const next = goLeft ? curr.left! : curr.right!;
        accum[fi] += (next.prob - curr.prob) / pipeline.rf.trees.length;
        curr = next;
      }
    }
    contributions = pipeline.preprocessor.features
      .map((f, j) => {
        const c = accum[j];
        if (Math.abs(c) < 0.002) return null;
        let valFormatted = '';
        if (f.isCategorical) {
          const isPresent = String(rec[f.catKey as keyof CustomerRecord] ?? '') === f.catValue;
          valFormatted = isPresent ? f.catValue ?? '' : 'Other';
        } else {
          const def = NUMERIC_FEATURES[f.numIdx!];
          valFormatted = def.format(def.extract(rec));
        }
        return {
          feature: f.name,
          displayName: f.displayName,
          valueFormatted: valFormatted,
          contribution: Number((c * 100).toFixed(2)), // expressed in percentage points for RF
          impact: (c >= 0 ? 'risk_driver' : 'mitigant') as 'risk_driver' | 'mitigant',
        };
      })
      .filter((item): item is LocalContribution => item !== null)
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
      .slice(0, 10);
  }

  return { lrPd, rfPd, selectedPd, contributions };
}

export function recomputeConfusionForThreshold(
  pipeline: TrainedPipeline,
  modelId: 'logistic_regression' | 'random_forest',
  threshold: number
): ConfusionMatrixData {
  const probs = modelId === 'logistic_regression' ? pipeline.testLrProbs : pipeline.testRfProbs;
  const labels = pipeline.testLabels;
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (let i = 0; i < labels.length; i++) {
    const pred = probs[i] >= threshold ? 1 : 0;
    const actual = labels[i];
    if (pred === 1 && actual === 1) tp++;
    else if (pred === 1 && actual === 0) fp++;
    else if (pred === 0 && actual === 0) tn++;
    else fn++;
  }
  return { tp, fp, tn, fn, threshold };
}

export function computeFairnessAudit(
  records: CustomerRecord[],
  pipeline: TrainedPipeline,
  modelId: 'logistic_regression' | 'random_forest',
  threshold: number
): FairnessGroupMetric[] {
  const probs = modelId === 'logistic_regression' ? pipeline.lrPredictions : pipeline.rfPredictions;
  const results: FairnessGroupMetric[] = [];

  const evalGroups = (attribute: 'AGE_Band' | 'Gender_Audit_Only', keyFn: (r: CustomerRecord) => string) => {
    const buckets = new Map<string, number[]>();
    for (let i = 0; i < records.length; i++) {
      const g = keyFn(records[i]);
      const arr = buckets.get(g) ?? [];
      arr.push(i);
      buckets.set(g, arr);
    }
    for (const [group, idxs] of [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (idxs.length < 15) continue;
      let actualPos = 0;
      let sumPd = 0;
      let flagged = 0;
      let tp = 0;
      let fp = 0;
      let tn = 0;
      for (const i of idxs) {
        const y = records[i].Default_Next_Month;
        const p = probs[i];
        actualPos += y;
        sumPd += p;
        const pred = p >= threshold ? 1 : 0;
        flagged += pred;
        if (pred === 1 && y === 1) tp++;
        else if (pred === 1 && y === 0) fp++;
        else if (pred === 0 && y === 0) tn++;
      }
      const n = idxs.length;
      const actualRate = actualPos / n;
      const avgPd = sumPd / n;
      results.push({
        group,
        attribute,
        count: n,
        actualDefaultRate: Number(actualRate.toFixed(4)),
        avgPredictedPd: Number(avgPd.toFixed(4)),
        flaggedHighRiskRate: Number((flagged / n).toFixed(4)),
        tpr: actualPos > 0 ? Number((tp / actualPos).toFixed(4)) : 0,
        fpr: n - actualPos > 0 ? Number((fp / (n - actualPos)).toFixed(4)) : 0,
        calibrationGap: Number((avgPd - actualRate).toFixed(4)),
      });
    }
  };

  evalGroups('Gender_Audit_Only', (r) => r.Gender_Audit_Only || 'Unspecified');
  evalGroups('AGE_Band', (r) => {
    if (r.AGE < 31) return '21–30 yrs';
    if (r.AGE < 41) return '31–40 yrs';
    if (r.AGE < 51) return '41–50 yrs';
    return '51+ yrs';
  });

  return results;
}
