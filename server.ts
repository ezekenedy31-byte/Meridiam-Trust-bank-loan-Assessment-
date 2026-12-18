import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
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
  generateSampleWorkbookBuffer,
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

// Uniform strict JSON response helpers (no undefined, NaN, Infinity, HTML, or plain text)
function sanitizeJsonValue(_key: string, value: unknown): unknown {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return value;
  }
  if (value === undefined) return null;
  return value;
}

function sendSuccess<T>(
  res: Response,
  message: string,
  data: T,
  totalRecords?: number,
  status = 200
): void {
  const payload: {
    success: true;
    message: string;
    data: T;
    totalRecords?: number;
  } = {
    success: true,
    message,
    data,
  };
  if (typeof totalRecords === 'number') {
    payload.totalRecords = totalRecords;
  }
  res.status(status);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.send(JSON.stringify(payload, sanitizeJsonValue));
}

function sendError(
  res: Response,
  message: string,
  error: string,
  status = 400
): void {
  const payload = {
    success: false as const,
    message,
    error: error || 'An unexpected error occurred.',
  };
  res.status(status);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.send(JSON.stringify(payload));
}

// Workspace state starts unloaded — KPIs are NEVER rendered until a valid dataset is loaded & validated
let datasetLoaded = false;
let currentRecords: CustomerRecord[] = [];
let currentQuality: DataQualityReport | null = null;
let currentPipeline: TrainedPipeline | null = null;
let currentModelId: 'logistic_regression' | 'random_forest' = 'logistic_regression';
let currentThresholds: RiskThresholds = { lowMax: 0.15, moderateMax: 0.35, highMax: 0.6 };
let currentClassThreshold = 0.35;
let currentLgd = 0.45;
let currentEadMult = 1.0;
let lastStressResults: StressScenarioResult[] | null = null;

function requireLoadedDataset(res: Response): res is Response {
  if (!datasetLoaded || !currentPipeline || !currentQuality || currentRecords.length === 0) {
    sendError(
      res,
      'Dataset has not been loaded yet',
      'Upload a valid Meridian Trust Bank Excel (.xlsx) workbook containing the Customer_Portfolio worksheet before viewing KPIs or running predictions.',
      409
    );
    return false;
  }
  return true;
}

function buildGroundingContext(filters?: PortfolioFilters): string {
  if (!datasetLoaded || !currentPipeline || !currentQuality) {
    throw new Error('No validated dataset is currently loaded.');
  }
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

  return JSON.stringify(ctx, sanitizeJsonValue);
}

const app = express();
app.use(express.json({ limit: '5mb' }));

// Catch malformed JSON request bodies immediately and respond with valid JSON
app.use((err: Error & { status?: number; type?: string }, req: Request, res: Response, next: NextFunction) => {
  if (err && err.type === 'entity.parse.failed' && req.path.startsWith('/api/')) {
    sendError(res, 'Invalid JSON request', 'The request body did not contain valid JSON.', 400);
    return;
  }
  next(err);
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function parseNumberParam(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

app.get('/api/health', (_req, res) => {
  sendSuccess(
    res,
    'Meridian Trust Bank API is available',
    {
      status: 'ok',
      datasetLoaded,
      totalRecords: currentRecords.length,
    },
    currentRecords.length
  );
});

app.get('/api/dataset/info', (_req, res) => {
  sendSuccess(
    res,
    datasetLoaded ? 'Dataset loaded successfully' : 'Awaiting Excel workbook upload',
    {
      loaded: datasetLoaded,
      quality: currentQuality,
      activeModelId: datasetLoaded ? currentModelId : null,
      activeModelName:
        datasetLoaded && currentPipeline ? currentPipeline.metrics[currentModelId].name : null,
      thresholds: currentThresholds,
      lgdAssumption: currentLgd,
      eadMultiplier: currentEadMult,
    },
    currentRecords.length
  );
});

app.post('/api/dataset/upload', (req, res, next) => {
  upload.single('file')(req, res, (uploadErr: unknown) => {
    if (uploadErr) {
      const msg =
        uploadErr instanceof Error ? uploadErr.message : 'File upload could not be processed.';
      sendError(res, 'Dataset could not be loaded', msg, 400);
      return;
    }

    try {
      if (!req.file) {
        sendError(
          res,
          'Dataset could not be loaded',
          'Please select an Excel (.xlsx or .xls) or CSV file to upload.',
          400
        );
        return;
      }

      const { originalname, buffer } = req.file;
      const ext = path.extname(originalname).toLowerCase();
      if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
        sendError(
          res,
          'Dataset could not be loaded',
          `Unsupported file format "${ext || 'unknown'}". Upload a valid .xlsx, .xls, or .csv workbook containing Customer_Portfolio.`,
          400
        );
        return;
      }

      const parsed = parseUploadedWorkbook(buffer, originalname);
      const retrained = trainModels(parsed.records, 0.2, currentClassThreshold);

      datasetLoaded = true;
      currentRecords = parsed.records;
      currentQuality = parsed.quality;
      currentPipeline = retrained;
      currentModelId = retrained.selectedModelId;
      lastStressResults = null;

      sendSuccess(
        res,
        'Dataset loaded successfully',
        {
          quality: currentQuality,
          activeModelId: currentModelId,
          activeModelName: retrained.metrics[currentModelId].name,
          samplePreview: parsed.records.slice(0, 5),
        },
        parsed.records.length
      );
    } catch (err) {
      console.error('/api/dataset/upload error:', err);
      sendError(
        res,
        'Dataset could not be loaded',
        err instanceof Error ? err.message : 'Failed to parse and validate the uploaded workbook.',
        400
      );
      void next;
    }
  });
});

// Explicit opt-in endpoint that builds a real .xlsx buffer with SheetJS Customer_Portfolio sheet and runs it through the exact same parser & validator
app.post('/api/dataset/load-sample', (_req, res) => {
  try {
    const sampleBuffer = generateSampleWorkbookBuffer(5000);
    const parsed = parseUploadedWorkbook(
      sampleBuffer,
      'Meridian_Trust_Bank_Nigerian_Credit_Risk_Dataset.xlsx'
    );
    parsed.quality.sourceType = 'built-in-synthetic';
    parsed.quality.warnings.unshift(
      'Synthetic practice workbook (5,000 Nigerian customer accounts) parsed from the Customer_Portfolio worksheet via SheetJS. Upload your own .xlsx file anytime to replace it.'
    );
    const retrained = trainModels(parsed.records, 0.2, currentClassThreshold);

    datasetLoaded = true;
    currentRecords = parsed.records;
    currentQuality = parsed.quality;
    currentPipeline = retrained;
    currentModelId = retrained.selectedModelId;
    lastStressResults = null;

    sendSuccess(
      res,
      'Dataset loaded successfully',
      {
        quality: currentQuality,
        activeModelId: currentModelId,
        activeModelName: retrained.metrics[currentModelId].name,
      },
      parsed.records.length
    );
  } catch (err) {
    console.error('/api/dataset/load-sample error:', err);
    sendError(
      res,
      'Dataset could not be loaded',
      err instanceof Error ? err.message : 'Failed to generate and parse the practice workbook.',
      500
    );
  }
});

app.post('/api/dataset/clear', (_req, res) => {
  datasetLoaded = false;
  currentRecords = [];
  currentQuality = null;
  currentPipeline = null;
  lastStressResults = null;
  sendSuccess(res, 'Active dataset cleared', { loaded: false }, 0);
});

app.get('/api/dataset/template', (_req, res) => {
  try {
    const buffer = generateSampleWorkbookBuffer(5000);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Meridian_Trust_Bank_Nigerian_Credit_Risk_Dataset.xlsx"'
    );
    res.send(buffer);
  } catch (err) {
    sendError(
      res,
      'Template could not be generated',
      err instanceof Error ? err.message : 'Unable to generate Excel template.',
      500
    );
  }
});

app.get('/api/dataset/export', (_req, res) => {
  if (!datasetLoaded || !currentPipeline || !currentQuality || currentRecords.length === 0) {
    sendError(
      res,
      'Report cannot be exported yet',
      'Upload and validate a Customer_Portfolio Excel workbook before exporting predictions.',
      409
    );
    return;
  }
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
        lrPd: currentPipeline!.lrPredictions[i],
        rfPd: currentPipeline!.rfPredictions[i],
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
      { Metric: 'Worksheet', Value: currentQuality.sheetName },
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
    sendError(
      res,
      'Report export failed',
      err instanceof Error ? err.message : 'Unable to serialize Excel report.',
      500
    );
  }
});

app.get('/api/portfolio/summary', (req, res) => {
  if (!requireLoadedDataset(res)) return;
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
      currentPipeline!,
      currentQuality!,
      filters,
      currentThresholds,
      lgd,
      eadMult,
      currentModelId
    );
    sendSuccess(
      res,
      'Portfolio summary calculated successfully',
      data,
      data.kpis.totalCustomers
    );
  } catch (err) {
    console.error('/api/portfolio/summary error:', err);
    sendError(
      res,
      'Portfolio summary could not be calculated',
      err instanceof Error ? err.message : 'Error computing dashboard KPIs.',
      500
    );
  }
});

app.get('/api/ml/overview', (req, res) => {
  if (!requireLoadedDataset(res)) return;
  try {
    const q = req.query;
    const modelId: 'logistic_regression' | 'random_forest' =
      q.modelId === 'logistic_regression' || q.modelId === 'random_forest'
        ? q.modelId
        : currentModelId;
    const lgd = parseNumberParam(q.lgd) ?? currentLgd;
    const eadMult = parseNumberParam(q.eadMult) ?? currentEadMult;
    const classThresh = parseNumberParam(q.classificationThreshold) ?? currentClassThreshold;
    const lowMax = parseNumberParam(q.lowMax) ?? currentThresholds.lowMax;
    const modMax = parseNumberParam(q.moderateMax) ?? currentThresholds.moderateMax;
    const highMax = parseNumberParam(q.highMax) ?? currentThresholds.highMax;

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
      currentPipeline!,
      currentQuality!,
      currentModelId,
      currentThresholds,
      currentClassThreshold,
      currentLgd,
      currentEadMult
    );
    sendSuccess(res, 'Model evaluation loaded successfully', overview, currentRecords.length);
  } catch (err) {
    console.error('/api/ml/overview error:', err);
    sendError(
      res,
      'Model analytics could not be loaded',
      err instanceof Error ? err.message : 'Error retrieving machine learning metrics.',
      500
    );
  }
});

app.post('/api/ml/retrain', (req, res) => {
  if (!requireLoadedDataset(res)) return;
  try {
    const testRatio = Math.max(0.1, Math.min(0.4, Number(req.body?.testRatio) || 0.2));
    const thresh = Math.max(
      0.05,
      Math.min(0.95, Number(req.body?.classificationThreshold) || currentClassThreshold)
    );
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
      currentQuality!,
      currentModelId,
      currentThresholds,
      currentClassThreshold,
      currentLgd,
      currentEadMult
    );
    sendSuccess(res, 'Models retrained successfully', overview, currentRecords.length);
  } catch (err) {
    console.error('/api/ml/retrain error:', err);
    sendError(
      res,
      'Model retraining failed',
      err instanceof Error ? err.message : 'Unable to retrain ML pipelines.',
      500
    );
  }
});

app.get('/api/ml/customers', (req, res) => {
  if (!requireLoadedDataset(res)) return;
  try {
    const q = req.query;
    const modelId: 'logistic_regression' | 'random_forest' =
      q.modelId === 'logistic_regression' || q.modelId === 'random_forest'
        ? q.modelId
        : currentModelId;
    const resp = getPaginatedPredictions(
      currentRecords,
      currentPipeline!,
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
    sendSuccess(res, 'Customer predictions retrieved successfully', resp, resp.total);
  } catch (err) {
    console.error('/api/ml/customers error:', err);
    sendError(
      res,
      'Customer predictions could not be loaded',
      err instanceof Error ? err.message : 'Unable to retrieve customer predictions.',
      500
    );
  }
});

app.post('/api/simulator/assess', (req, res) => {
  if (!requireLoadedDataset(res)) return;
  try {
    const input = req.body as IndividualAssessmentInput;
    if (!input || !Number.isFinite(Number(input.Monthly_Net_Income_NGN))) {
      sendError(
        res,
        'Invalid simulation input',
        'Valid numeric customer income and exposure inputs in Naira (₦) are required.',
        400
      );
      return;
    }
    const result = assessIndividualProfile(
      {
        ...input,
        Model_Id:
          input.Model_Id === 'logistic_regression' || input.Model_Id === 'random_forest'
            ? input.Model_Id
            : currentModelId,
      },
      currentPipeline!,
      currentThresholds
    );
    sendSuccess(res, 'Individual credit assessment completed', result, 1);
  } catch (err) {
    console.error('/api/simulator/assess error:', err);
    sendError(
      res,
      'Assessment could not be completed',
      err instanceof Error ? err.message : 'Unable to score customer profile.',
      500
    );
  }
});

app.post('/api/simulator/stress-test', (req, res) => {
  if (!requireLoadedDataset(res)) return;
  try {
    const scenarios = req.body?.scenarios as StressScenarioParams[];
    const modelId: 'logistic_regression' | 'random_forest' =
      req.body?.modelId === 'logistic_regression' || req.body?.modelId === 'random_forest'
        ? req.body.modelId
        : currentModelId;
    if (!Array.isArray(scenarios) || scenarios.length === 0) {
      sendError(
        res,
        'Invalid stress test request',
        'At least one stress scenario configuration is required.',
        400
      );
      return;
    }
    const results = runPortfolioStressTests(
      currentRecords,
      currentPipeline!,
      scenarios,
      modelId,
      currentThresholds
    );
    lastStressResults = results;
    sendSuccess(
      res,
      'Portfolio stress tests completed successfully',
      {
        modelUsed: currentPipeline!.metrics[modelId].name,
        scenarios: results,
      },
      currentRecords.length
    );
  } catch (err) {
    console.error('/api/simulator/stress-test error:', err);
    sendError(
      res,
      'Stress test could not be executed',
      err instanceof Error ? err.message : 'Unable to run portfolio stress test.',
      500
    );
  }
});

app.post('/api/ai/insights', async (req, res) => {
  if (!requireLoadedDataset(res)) return;
  try {
    const filters = (req.body?.filters ?? {}) as PortfolioFilters;
    const contextJson = buildGroundingContext(filters);
    const insight = await generateExecutiveInsights(contextJson);
    sendSuccess(
      res,
      'Executive AI insights generated successfully',
      { insight, generatedAt: new Date().toISOString() },
      currentRecords.length
    );
  } catch (err) {
    console.error('/api/ai/insights error:', err);
    sendError(
      res,
      'Executive briefing could not be generated',
      err instanceof Error
        ? err.message
        : 'Unable to reach AI advisory service. Verify GEMINI_API_KEY configuration.',
      500
    );
  }
});

app.post('/api/ai/chat', async (req, res) => {
  if (!requireLoadedDataset(res)) return;
  try {
    const question = String(req.body?.question ?? '').trim();
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const filters = (req.body?.filters ?? {}) as PortfolioFilters;
    if (!question) {
      sendError(
        res,
        'Question required',
        'Please enter a banking or credit risk question.',
        400
      );
      return;
    }
    const contextJson = buildGroundingContext(filters);
    const answer = await askBankingAssistant(question, contextJson, history);
    sendSuccess(
      res,
      'Assistant response generated successfully',
      { answer, generatedAt: new Date().toISOString() },
      currentRecords.length
    );
  } catch (err) {
    console.error('/api/ai/chat error:', err);
    sendError(
      res,
      'Assistant response unavailable',
      err instanceof Error
        ? err.message
        : 'Unable to reach AI advisory service. Verify GEMINI_API_KEY configuration.',
      500
    );
  }
});

// Strict JSON 404 handler for any unmatched /api/* route (never return SPA HTML for API calls)
app.use('/api', (req, res) => {
  sendError(
    res,
    'API endpoint not found',
    `No endpoint exists for ${req.method} ${req.originalUrl}.`,
    404
  );
});

// Global Express JSON error handler for /api/* routes
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api/')) {
    console.error('Unhandled API error:', err);
    sendError(
      res,
      'Unexpected server error',
      err instanceof Error ? err.message : 'Internal server error.',
      500
    );
    return;
  }
  next(err);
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
    console.log(
      `[Meridian Trust Bank PLC] Server listening on http://localhost:${port} (awaiting Excel Customer_Portfolio dataset)`
    );
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
