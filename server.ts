import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  executeAuditPipeline,
  getActiveRun,
  listActiveRuns,
  runDeterministicClaimVerification,
  upsertActiveRun,
} from './server/auditOrchestrator.ts';
import { runGate2StatutoryValidator } from './server/gate2Statutory.ts';
import { handleMcpPostRequest } from './server/mcpServer.ts';
import { fetchLiveNseTelemetry, searchNseSymbols } from './server/nseMcpClient.ts';
import { generateVerifiedWorkbook } from './server/workbookExporter.ts';
import type {
  AuditRunRequest,
  ComplianceFramework,
  FinancialScope,
  QuarterType,
} from './src/types/kushim.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Safe in-memory multipart upload handling (20MB max per file, strict extension/MIME allowlist)
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.xml', '.txt', '.json', '.md']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 4 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_EXTENSIONS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type "${ext}". Allowed: .pdf, .xml, .txt, .json, .md`));
    }
  },
});

const app = express();

function registerRoutes() {
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  // ---------------------------------------------------------------------------
  // HEALTH & SERVER METADATA
  // ---------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'kushim-dual-gate-mcp',
      mcp_endpoint: '/mcp',
      active_runs_count: listActiveRuns().length,
      gemini_configured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
      ),
    });
  });

  // ---------------------------------------------------------------------------
  // STREAMABLE HTTP MCP SERVER (POST /mcp — JSON-RPC 2.0)
  // ---------------------------------------------------------------------------
  app.post('/mcp', handleMcpPostRequest);
  app.get('/mcp', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed. Send Streamable HTTP JSON-RPC 2.0 requests via POST /mcp.',
      },
      id: null,
    });
  });
  app.delete('/mcp', (_req, res) => {
    res.status(200).json({ ok: true, mode: 'stateless' });
  });

  // ---------------------------------------------------------------------------
  // LIVE OFFICIAL NSE MCP TELEMETRY ROUTES (20s Timeout, Zero Fallbacks)
  // ---------------------------------------------------------------------------
  app.get('/api/nse/telemetry/:ticker', async (req, res) => {
    try {
      const ticker = String(req.params.ticker || '').trim().toUpperCase();
      if (!ticker || !/^[A-Z0-9&-]{1,20}$/.test(ticker)) {
        return res.status(400).json({ error: 'Invalid NSE ticker symbol format.' });
      }
      const repEps = typeof req.query.repEps === 'string' ? req.query.repEps : null;
      const adjEps = typeof req.query.adjEps === 'string' ? req.query.adjEps : null;

      const telemetry = await fetchLiveNseTelemetry({
        ticker,
        auditedReportedEpsAnnualized: repEps,
        auditedAdjustedEpsAnnualized: adjEps,
        timeoutMs: 20_000,
      });
      res.json(telemetry);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch live NSE MCP telemetry.',
      });
    }
  });

  app.get('/api/nse/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q || q.length > 40) {
        return res.json({ matches: [] });
      }
      const matches = await searchNseSymbols(q);
      res.json({ matches });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'NSE symbol search failed.',
        matches: [],
      });
    }
  });

  // ---------------------------------------------------------------------------
  // DUAL-GATE AUDIT PIPELINE ROUTES (Zero-Login Ready)
  // ---------------------------------------------------------------------------
  app.get('/api/audits', (_req, res) => {
    res.json({ runs: listActiveRuns() });
  });

  app.get('/api/audits/:id', (req, res) => {
    const run = getActiveRun(req.params.id);
    if (!run) {
      return res.status(404).json({ error: `Audit run "${req.params.id}" not found.` });
    }
    res.json(run);
  });

  app.post(
    '/api/audits/run',
    upload.fields([
      { name: 'filing_pdf', maxCount: 1 },
      { name: 'xbrl_xml_file', maxCount: 1 },
      { name: 'call_file', maxCount: 1 },
    ]),
    async (req, res) => {
      try {
        const files = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
        const body = req.body ?? {};

        const frameworksRaw = body.compliance_frameworks;
        let frameworks: ComplianceFramework[] = ['SEBI_LODR', 'IND_AS', 'MCA_SCH_III'];
        if (Array.isArray(frameworksRaw)) {
          frameworks = frameworksRaw as ComplianceFramework[];
        } else if (typeof frameworksRaw === 'string' && frameworksRaw.trim()) {
          try {
            frameworks = JSON.parse(frameworksRaw) as ComplianceFramework[];
          } catch {
            frameworks = frameworksRaw.split(',').map((s) => s.trim()) as ComplianceFramework[];
          }
        }

        const auditRequest: AuditRunRequest = {
          ticker_symbol: String(body.ticker_symbol || 'INFY').trim().toUpperCase(),
          company_name: body.company_name ? String(body.company_name) : undefined,
          quarter: String(body.quarter || 'Q3 FY26').trim(),
          quarter_type: (['Q1', 'Q2', 'Q3', 'Q4_FY'].includes(body.quarter_type)
            ? body.quarter_type
            : 'Q3') as QuarterType,
          scope: (body.scope === 'STANDALONE' ? 'STANDALONE' : 'CONSOLIDATED') as FinancialScope,
          variance_threshold_pct: Number(body.variance_threshold_pct ?? 0.5) || 0.5,
          compliance_frameworks: frameworks,
          use_infosys_benchmark:
            body.use_infosys_benchmark === true || body.use_infosys_benchmark === 'true',
          filing_text: typeof body.filing_text === 'string' ? body.filing_text : undefined,
          call_text: typeof body.call_text === 'string' ? body.call_text : undefined,
          xbrl_xml: typeof body.xbrl_xml === 'string' ? body.xbrl_xml : undefined,
          press_release_text:
            typeof body.press_release_text === 'string' ? body.press_release_text : undefined,
          investor_deck_text:
            typeof body.investor_deck_text === 'string' ? body.investor_deck_text : undefined,
        };

        const run = await executeAuditPipeline({
          request: auditRequest,
          pdfBuffer: files.filing_pdf?.[0]?.buffer,
          xbrlBuffer: files.xbrl_xml_file?.[0]?.buffer,
          callBuffer: files.call_file?.[0]?.buffer,
        });

        res.json(run);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Audit execution failed.';
        const status = msg.includes('SEBI') && msg.includes('Blocked') ? 400 : 500;
        res.status(status).json({ error: msg });
      }
    },
  );

  // Gate 1 Deterministic Claim / Adversarial 23.0% Stress Test
  app.post('/api/audits/:id/verify-claim', (req, res) => {
    try {
      const { claim_text, claimed_metric, claimed_value, tolerance_pct, revenue_cr, reported_profit_cr, documented_adjustment_cr } =
        req.body ?? {};
      if (!claimed_value) {
        return res.status(400).json({ error: 'claimed_value is required.' });
      }

      const check = runDeterministicClaimVerification({
        auditRunId: req.params.id === 'standalone' ? undefined : req.params.id,
        claimText: String(claim_text || `Claimed ${claimed_metric || 'metric'}: ${claimed_value}`),
        claimedMetric: String(claimed_metric || 'Adjusted Operating Margin'),
        claimedValue: String(claimed_value),
        tolerancePct: tolerance_pct !== undefined ? Number(tolerance_pct) : undefined,
        revenueCr: revenue_cr ? String(revenue_cr) : undefined,
        reportedProfitCr: reported_profit_cr ? String(reported_profit_cr) : undefined,
        documentedAdjustmentCr: documented_adjustment_cr ? String(documented_adjustment_cr) : undefined,
      });

      res.json({ check });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Deterministic claim verification failed.',
      });
    }
  });

  // 4-Tab Live-Formula Excel Workbook Download (.xlsx with formula + decimal.js cached results)
  const exportWorkbookHandler = async (req: express.Request, res: express.Response) => {
    try {
      const run = getActiveRun(req.params.id) ?? req.body?.audit_run;
      if (!run) {
        return res
          .status(404)
          .json({ error: `Audit run "${req.params.id}" not found for workbook export.` });
      }
      const template =
        (req.query.template || req.body?.template) === 'ca_workpaper'
          ? 'ca_workpaper'
          : 'standard_4tab';

      const { buffer, sha256, filename } = await generateVerifiedWorkbook(run, template);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Kushim-SHA256', sha256);
      res.setHeader('Access-Control-Expose-Headers', 'X-Kushim-SHA256, Content-Disposition');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Excel workbook export failed.',
      });
    }
  };
  app.get('/api/audits/:id/export-workbook', exportWorkbookHandler);
  app.post('/api/audits/:id/export-workbook', exportWorkbookHandler);

  // Sync SA 230 WORM Lock state back to active in-memory run after Firestore seal
  app.post('/api/audits/:id/lock-sync', (req, res) => {
    const run = getActiveRun(req.params.id);
    if (!run) {
      return res.status(404).json({ error: 'Active run not found.' });
    }
    const { preparerName, reviewerName, udin, lockedAt, lockExpiresAt, ownerUid, ownerEmail, firestoreDocId } =
      req.body ?? {};
    run.sa230 = {
      wormLocked: true,
      lockedAt: String(lockedAt || new Date().toISOString()),
      lockExpiresAt: String(lockExpiresAt || ''),
      preparerName: String(preparerName || ''),
      reviewerName: String(reviewerName || ''),
      udin: String(udin || ''),
      ownerUid: ownerUid ? String(ownerUid) : undefined,
      ownerEmail: ownerEmail ? String(ownerEmail) : undefined,
      firestoreDocId: firestoreDocId ? String(firestoreDocId) : undefined,
    };

    // Re-evaluate Gate 2 so SA230-WORM-LOCK updates cleanly to PASS
    const { complianceChecks } = runGate2StatutoryValidator({
      quarterType: run.quarter_type,
      frameworks: ['SEBI_LODR', 'IND_AS', 'MCA_SCH_III'],
      fullCorpusText: Object.values(run.page_texts).join('\n'),
      xbrlFacts: run.xbrl_facts,
      marginBridge: run.margin_bridge,
      sa230: run.sa230,
    });
    run.compliance_checks = complianceChecks;
    upsertActiveRun(run);
    res.json(run);
  });
}

registerRoutes();

// ---------------------------------------------------------------------------
// VITE DEV MIDDLEWARE OR PRODUCTION STATIC ASSETS
// ---------------------------------------------------------------------------
if (!process.env.VERCEL) {
  void (async () => {
    if (!IS_PROD) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Kushim Dual-Gate Financial Verification & MCP Server listening on port ${PORT}`);
    });
  })().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}

export default app;
