import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import type {
  CustomerRecord,
  DataQualityReport,
  IndividualAssessmentInput,
  PortfolioFilters,
  RiskThresholds,
  StressScenarioParams,
  StressScenarioResult,
} from './src/types/banking.ts';
import {
  buildExportWorkbook,
  generateSyntheticNigerianPortfolio,
  parseUploadedWorkbook,
} from './server/dataEngine.ts';
import { classifyRisk, trainModels, type TrainedPipeline } from './server/mlEngine.ts';
import {
  assessIndividualProfile,
  buildExecutiveDashboard,
  buildMLOverview,
  getPaginatedPredictions,
  runPortfolioStressTests,
} from './server/analyticsEngine.ts';
import { askBankingAssistant, generateExecutiveInsights } from './server/geminiClient.ts';

// Shared in-memory analytical workspace state
let currentRecords: CustomerRecord[] = [];
let currentQuality: DataQualityReport;
let currentPipeline: TrainedPipeline;
let currentModelId: 'logistic_regression' | 'random_forest' = 'logistic_regression';
let currentThresholds: RiskThresholds = { lowMax: 0.15, moderateMax: 0.35, highMax: 0.6 };
let currentClassThreshold = 0.35;
let currentLgd = 0.45;
let currentEadMult = 1.0;
let lastStressResults: StressScenarioResult[] | null = null;

function initWorkspace() {
  const start = Date.now();
  const synthetic = generateSyntheticNigerianPortfolio(5000);
  currentRecords = synthetic.records;
  currentQuality = synthetic.quality;
  currentPipeline = trainModels(currentRecords, 0.2, currentClassThreshold);
  currentModelId = currentPipeline.selectedModelId;
  lastStressResults = null;
  console.log(
    `[Meridian Trust Bank] Loaded ${currentRecords.length} synthetic NGN accounts & trained LR + RF pipelines in ${Date.now() - start}ms (selected: ${currentModelId})`
  );
}

initWorkspace();

function buildGroundingContext(filters?: PortfolioFilters): string {
  const dash = buildExecutiveDashboard(
    currentRecords,
    currentPipeline,
    currentQuality,
    filters ?? {},
    currentThresholds,
    currentLgd,
    currentEadMult,
    currentModelId
  );
  const ml = buildMLOverview(
    currentRecords,
    currentPipeline,
    currentQuality,
    currentModelId,
    currentThresholds,
    currentClassThreshold,
    currentLgd,
    currentEadMult
  );
  const lr = ml.models.logistic_regression;
  const rf = ml.models.random_forest;

  const ctx = {
    bank: 'Meridian Trust Bank PLC (Nigeria)',
    currency: 'NGN (₦)',
    reportingPeriod: 'September 2026',
    dataSource: currentQuality.fileName,
    activeModel: ml.models[currentModelId].name,
    filtersApplied: filters ?? {},
    kpis: dash.kpis,
    economicPressureStats: dash.economicPressureStats,
    topStatesByDefaultRate: [...dash.charts.byState]
      .sort((a, b) => b.defaultRate - a.defaultRate)
      .slice(0, 6)
      .map((s) => ({
        state: s.label,
        customers: s.count,
        exposureNgn: s.totalExposure,
        defaultRatePct: Number((s.defaultRate * 100).toFixed(1)),
        avgPdPct: Number((s.avgPd * 100).toFixed(1)),
        eclNgn: s.ecl,
      })),
    employmentBreakdown: dash.charts.byEmployment.map((e) => ({
      category: e.label,
      customers: e.count,
      avgIncomeNgn: e.avgIncome,
      exposureNgn: e.totalExposure,
      defaultRatePct: Number((e.defaultRate * 100).toFixed(1)),
      eclNgn: e.ecl,
    })),
    productBreakdown: dash.charts.byProduct.map((p) => ({
      product: p.label,
      customers: p.count,
      exposureNgn: p.totalExposure,
      avgUtilisationPct: Number((p.avgUtilisation * 100).toFixed(1)),
      defaultRatePct: Number((p.defaultRate * 100).toFixed(1)),
      eclNgn: p.ecl,
    })),
    modelComparison: {
      logisticRegression: {
        rocAuc: lr.rocAuc,
        prAuc: lr.prAuc,
        f1: lr.f1Score,
        accuracy: lr.accuracy,
        precision: lr.precision,
        recall: lr.recall,
        brier: lr.brierScore,
        cvRocAuc: `${lr.cvSummary.rocAucMean} ± ${lr.cvSummary.rocAucStd}`,
      },
      randomForest: {
        rocAuc: rf.rocAuc,
        prAuc: rf.prAuc,
        f1: rf.f1Score,
        accuracy: rf.accuracy,
        precision: rf.precision,
        recall: rf.recall,
        brier: rf.brierScore,
        cvRocAuc: `${rf.cvSummary.rocAucMean} ± ${rf.cvSummary.rocAucStd}`,
      },
    },
    topRiskFactors: ml.models[currentModelId].featureImportance.slice(0, 8).map((f) => ({
      feature: f.displayName,
      normalizedImportance: f.normalizedImportance,
      direction: f.direction,
    })),
    riskTiers: ml.riskTiers,
    stressTests: lastStressResults
      ? lastStressResults.map((s) => ({
          name: s.name,
          assumptions: s.params,
          avgPredictedPdPct: Number((s.avgPredictedPd * 100).toFixed(2)),
          expectedDefaults: s.expectedDefaults,
          illustrativeEclNgn: s.illustrativeEcl,
          deltaEclPct: s.deltaEclPct,
        }))
      : 'No stress test run yet in this session; advise user to visit Credit Risk Decision Simulator to execute scenarios.',
  };

  return JSON.stringify(ctx);
}

const app = express();
app.use(express.json({ limit: '5mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function parseNumberParam(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

app.get('/api/portfolio/summary', (req, res) => {
  try {
    const q = req.query;
    const filters: PortfolioFilters = {
      state: q.state ? String(q.state) : undefined,
      employment: q.employment ? String(q.employment) : undefined,
      industry: q.industry ? String(q.industry) : undefined,
      product: q.product ? String(q.product) : undefined,
      channel: q.channel ? String(q.channel) : undefined,
      minLimit: parseNumberParam(q.minLimit),
      maxLimit: parseNumberParam(q.maxLimit),
      minIncome: parseNumberParam(q.minIncome),
      maxIncome: parseNumberParam(q.maxIncome),
      repaymentStatus: q.repaymentStatus ? String(q.repaymentStatus) : undefined,
      minTenure: parseNumberParam(q.minTenure),
      maxTenure: parseNumberParam(q.maxTenure),
    };
    const lgd = parseNumberParam(q.lgd) ?? currentLgd;
    const eadMult = parseNumberParam(q.eadMult) ?? currentEadMult;
    const data = buildExecutiveDashboard(
      currentRecords,
      currentPipeline,
      currentQuality,
      filters,
      currentThresholds,
      lgd,
      eadMult,
      currentModelId
    );
    res.json(data);
  } catch (err) {
    console.error('/api/portfolio/summary error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/dataset/info', (_req, res) => {
  res.json({
    quality: currentQuality,
    activeModelId: currentModelId,
    activeModelName: currentPipeline.metrics[currentModelId].name,
    thresholds: currentThresholds,
    lgdAssumption: currentLgd,
    eadMultiplier: currentEadMult,
  });
});

app.post('/api/dataset/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Please select an Excel (.xlsx, .xls) or CSV file to upload.' });
      return;
    }
    const { originalname, buffer } = req.file;
    const ext = path.extname(originalname).toLowerCase();
    if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
      res.status(400).json({ error: 'Unsupported file format. Upload .xlsx, .xls, or .csv.' });
      return;
    }

    const parsed = parseUploadedWorkbook(buffer, originalname);
    const retrained = trainModels(parsed.records, 0.2, currentClassThreshold);

    currentRecords = parsed.records;
    currentQuality = parsed.quality;
    currentPipeline = retrained;
    currentModelId = retrained.selectedModelId;
    lastStressResults = null;

    res.json({
      message: `Successfully validated ${parsed.records.length.toLocaleString('en-NG')} records from "${parsed.quality.sheetName}" and retrained both ML models.`,
      quality: currentQuality,
      activeModelId: currentModelId,
    });
  } catch (err) {
    console.error('/api/dataset/upload error:', err);
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/dataset/reset', (_req, res) => {
  initWorkspace();
  res.json({
    message: 'Restored built-in 5,000-account synthetic Nigerian banking portfolio.',
    quality: currentQuality,
    activeModelId: currentModelId,
  });
});

app.get('/api/dataset/export', (_req, res) => {
  try {
    const probs =
      currentModelId === 'logistic_regression'
        ? currentPipeline.lrPredictions
        : currentPipeline.rfPredictions;
    const predictions = currentRecords.map((r, i) => {
      const selectedPd = probs[i];
      const ead = r.OUTSTANDING_BALANCE_1_NGN * currentEadMult;
      const ecl = selectedPd * ead * currentLgd;
      return {
        Customer_ID: r.Customer_ID,
        lrPd: currentPipeline.lrPredictions[i],
        rfPd: currentPipeline.rfPredictions[i],
        selectedPd,
        riskCategory: classifyRisk(selectedPd, currentThresholds),
        ead,
        ecl,
      };
    });

    const dash = buildExecutiveDashboard(
      currentRecords,
      currentPipeline,
      currentQuality,
      {},
      currentThresholds,
      currentLgd,
      currentEadMult,
      currentModelId
    );
    const summaryRows = [
      { Metric: 'Bank', Value: 'Meridian Trust Bank PLC (Nigeria)' },
      { Metric: 'Currency', Value: 'NGN (₦)' },
      { Metric: 'Reporting Period', Value: 'September 2026' },
      { Metric: 'Data Source', Value: currentQuality.fileName },
      { Metric: 'Total Customers', Value: dash.kpis.totalCustomers },
      { Metric: 'Total Credit Facility Limits (NGN)', Value: dash.kpis.totalFacilityLimits },
      { Metric: 'Total Outstanding Balance (NGN)', Value: dash.kpis.totalOutstandingBalance },
      { Metric: 'Historical Default Rate (%)', Value: dash.kpis.historicalDefaultRate },
      { Metric: 'Active ML Model', Value: currentPipeline.metrics[currentModelId].name },
      { Metric: 'Model ROC-AUC (Holdout)', Value: currentPipeline.metrics[currentModelId].rocAuc },
      { Metric: 'Expected Defaults (Next Month)', Value: dash.kpis.expectedDefaults },
      { Metric: 'Illustrative Expected Credit Loss (NGN)', Value: dash.kpis.illustrativeEcl },
      { Metric: 'LGD Assumption (%)', Value: Number((currentLgd * 100).toFixed(1)) },
      { Metric: 'EAD Multiplier', Value: currentEadMult },
    ];

    const buffer = buildExportWorkbook(currentRecords, predictions, summaryRows);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Meridian_Trust_Bank_Credit_Risk_Report.xlsx"'
    );
    res.send(buffer);
  } catch (err) {
    console.error('/api/dataset/export error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/ml/overview', (req, res) => {
  try {
    const q = req.query;
    const modelId =
      q.modelId === 'logistic_regression' || q.modelId === 'random_forest'
        ? q.modelId
        : currentModelId;
    const lgd = parseNumberParam(q.lgd) ?? currentLgd;
    const eadMult = parseNumberParam(q.eadMult) ?? currentEadMult;
    const classThresh = parseNumberParam(q.classificationThreshold) ?? currentClassThreshold;
    const lowMax = parseNumberParam(q.lowMax) ?? currentThresholds.lowMax;
    const modMax = parseNumberParam(q.moderateMax) ?? currentThresholds.moderateMax;
    const highMax = parseNumberParam(q.highMax) ?? currentThresholds.highMax;

    // Persist active settings across all 3 pages
    currentModelId = modelId;
    currentLgd = Math.max(0.05, Math.min(1.0, lgd));
    currentEadMult = Math.max(0.5, Math.min(1.5, eadMult));
    currentClassThreshold = Math.max(0.05, Math.min(0.95, classThresh));
    currentThresholds = {
      lowMax: Math.max(0.05, Math.min(0.4, lowMax)),
      moderateMax: Math.max(Math.min(0.4, lowMax) + 0.05, Math.min(0.65, modMax)),
      highMax: Math.max(Math.min(0.65, modMax) + 0.05, Math.min(0.9, highMax)),
    };

    const overview = buildMLOverview(
      currentRecords,
      currentPipeline,
      currentQuality,
      currentModelId,
      currentThresholds,
      currentClassThreshold,
      currentLgd,
      currentEadMult
    );
    res.json(overview);
  } catch (err) {
    console.error('/api/ml/overview error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/ml/retrain', (req, res) => {
  try {
    const testRatio = Math.max(0.1, Math.min(0.4, Number(req.body?.testRatio) || 0.2));
    const thresh = Math.max(0.05, Math.min(0.95, Number(req.body?.classificationThreshold) || currentClassThreshold));
    currentClassThreshold = thresh;
    currentPipeline = trainModels(currentRecords, testRatio, thresh);
    if (req.body?.modelId === 'logistic_regression' || req.body?.modelId === 'random_forest') {
      currentModelId = req.body.modelId;
    } else {
      currentModelId = currentPipeline.selectedModelId;
    }
    const overview = buildMLOverview(
      currentRecords,
      currentPipeline,
      currentQuality,
      currentModelId,
      currentThresholds,
      currentClassThreshold,
      currentLgd,
      currentEadMult
    );
    res.json(overview);
  } catch (err) {
    console.error('/api/ml/retrain error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/ml/customers', (req, res) => {
  try {
    const q = req.query;
    const modelId =
      q.modelId === 'logistic_regression' || q.modelId === 'random_forest'
        ? q.modelId
        : currentModelId;
    const resp = getPaginatedPredictions(
      currentRecords,
      currentPipeline,
      modelId,
      currentThresholds,
      currentLgd,
      currentEadMult,
      {
        search: q.search ? String(q.search) : '',
        tier: q.tier ? String(q.tier) : 'All',
        sortBy: q.sortBy ? String(q.sortBy) : 'predictedPd',
        sortDir: q.sortDir === 'asc' ? 'asc' : 'desc',
        page: parseNumberParam(q.page) ?? 1,
        pageSize: parseNumberParam(q.pageSize) ?? 15,
      }
    );
    res.json(resp);
  } catch (err) {
    console.error('/api/ml/customers error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/simulator/assess', (req, res) => {
  try {
    const input = req.body as IndividualAssessmentInput;
    if (!input || !Number.isFinite(Number(input.Monthly_Net_Income_NGN))) {
      res.status(400).json({ error: 'Valid numeric customer income and exposure inputs are required.' });
      return;
    }
    const result = assessIndividualProfile(
      {
        ...input,
        Model_Id: input.Model_Id ?? currentModelId,
      },
      currentPipeline,
      currentThresholds
    );
    res.json(result);
  } catch (err) {
    console.error('/api/simulator/assess error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/simulator/stress-test', (req, res) => {
  try {
    const scenarios = req.body?.scenarios as StressScenarioParams[];
    const modelId: 'logistic_regression' | 'random_forest' =
      req.body?.modelId === 'logistic_regression' || req.body?.modelId === 'random_forest'
        ? req.body.modelId
        : currentModelId;
    if (!Array.isArray(scenarios) || scenarios.length === 0) {
      res.status(400).json({ error: 'At least one stress scenario configuration is required.' });
      return;
    }
    const results = runPortfolioStressTests(
      currentRecords,
      currentPipeline,
      scenarios,
      modelId,
      currentThresholds
    );
    lastStressResults = results;
    res.json({
      modelUsed: currentPipeline.metrics[modelId].name,
      scenarios: results,
    });
  } catch (err) {
    console.error('/api/simulator/stress-test error:', err);
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/ai/insights', async (req, res) => {
  try {
    const filters = (req.body?.filters ?? {}) as PortfolioFilters;
    const contextJson = buildGroundingContext(filters);
    const insight = await generateExecutiveInsights(contextJson);
    res.json({ insight, generatedAt: new Date().toISOString() });
  } catch (err) {
    console.error('/api/ai/insights error:', err);
    res.status(500).json({
      error: (err as Error).message || 'Unable to generate AI executive insights. Please check GEMINI_API_KEY configuration.',
    });
  }
});

app.post('/api/ai/chat', async (req, res) => {
  try {
    const question = String(req.body?.question ?? '').trim();
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const filters = (req.body?.filters ?? {}) as PortfolioFilters;
    if (!question) {
      res.status(400).json({ error: 'Please enter a banking or credit risk question.' });
      return;
    }
    const contextJson = buildGroundingContext(filters);
    const answer = await askBankingAssistant(question, contextJson, history);
    res.json({ answer, generatedAt: new Date().toISOString() });
  } catch (err) {
    console.error('/api/ai/chat error:', err);
    res.status(500).json({
      error: (err as Error).message || 'Assistant request failed. Please check GEMINI_API_KEY configuration.',
    });
  }
});

async function startServer() {
  const port = 3000;
  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (isProd) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`[Meridian Trust Bank PLC] Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
