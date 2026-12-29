import type { Request, Response } from 'express';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  executeAuditPipeline,
  getActiveRun,
  listActiveRuns,
  runDeterministicClaimVerification,
} from './auditOrchestrator.ts';
import { runGate2StatutoryValidator } from './gate2Statutory.ts';
import { generateVerifiedWorkbook } from './workbookExporter.ts';
import type { ComplianceFramework, QuarterType } from '../src/types/kushim.ts';

/**
 * Constructs a fresh stateless McpServer instance wired to Kushim's Dual-Gate Engine.
 * Exposes all 4 deterministic tools + 3 read-only MCP Resources per Section 5.1.
 */
export function createKushimMcpServer(): McpServer {
  const server = new McpServer({
    name: 'kushim-financial-verification-mcp',
    version: '1.0.0',
  });

  // ---------------------------------------------------------------------------
  // TOOL 1: reconcile_filing
  // ---------------------------------------------------------------------------
  server.tool(
    'reconcile_filing',
    'Runs 4-way parallel extraction (3x Gemini 4 Hydrogen + live Official NSE MCP) + Gate 1 fixed-point Decimal bridge + Gate 2 statutory check + Gemini 4 Carbon synthesis; returns verified JSON ledger and variance flags.',
    {
      ticker: z.string().min(1).max(20).describe('NSE ticker symbol, e.g. INFY'),
      quarter: z.string().min(2).max(20).default('Q3 FY26').describe('Reporting quarter, e.g. Q3 FY26'),
      quarter_type: z.enum(['Q1', 'Q2', 'Q3', 'Q4_FY']).default('Q3'),
      use_infosys_benchmark: z
        .boolean()
        .default(true)
        .describe('Use the grounded Infosys Q3 FY26 4-way corpus if no raw filing text is supplied'),
      filing_text: z.string().optional().describe('Optional raw/page-indexed filing text'),
      call_text: z.string().optional().describe('Optional earnings call transcript text'),
      xbrl_xml: z.string().optional().describe('Optional SEBI/MCA XBRL XML instance content'),
      tolerance_pct: z.number().min(0.01).max(10).default(0.5),
    },
    async (args) => {
      const run = await executeAuditPipeline({
        request: {
          ticker_symbol: args.ticker,
          quarter: args.quarter,
          quarter_type: args.quarter_type as QuarterType,
          scope: 'CONSOLIDATED',
          variance_threshold_pct: args.tolerance_pct,
          compliance_frameworks: ['SEBI_LODR', 'IND_AS', 'MCA_SCH_III'],
          use_infosys_benchmark: args.use_infosys_benchmark && !args.filing_text,
          filing_text: args.filing_text,
          call_text: args.call_text,
          xbrl_xml: args.xbrl_xml,
        },
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                audit_run_id: run.audit_run_id,
                ticker: run.ticker_symbol,
                quarter: run.quarter,
                margin_bridge: run.margin_bridge,
                verification_checks: run.verification_checks,
                nse_live_status: run.nse_telemetry.status,
                nse_ltp_inr: run.nse_telemetry.ltp_inr,
                reported_pe: run.nse_telemetry.reported_pe,
                adjusted_pe: run.nse_telemetry.adjusted_pe,
                citation_validation: run.citation_validation,
                telemetry: run.telemetry,
                resources: [
                  `audit://${run.audit_run_id}/citations`,
                  `audit://${run.audit_run_id}/compliance_diff`,
                  `audit://${run.audit_run_id}/workbook.xlsx`,
                ],
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // ---------------------------------------------------------------------------
  // TOOL 2: verify_financial_claim
  // ---------------------------------------------------------------------------
  server.tool(
    'verify_financial_claim',
    'Deterministically tests any single management/headline claim (e.g., "23.0% adjusted operating margin") in fixed-point Decimal outside the LLM; returns PASS or FLAG_VARIANCE with exact implied profit gap in ₹ crore and relative error %.',
    {
      claim_text: z
        .string()
        .min(3)
        .max(500)
        .default('Management claims 23.0% adjusted operating margin for Q3 FY26.'),
      claimed_metric: z.string().min(2).max(120).default('Adjusted Operating Margin'),
      claimed_value: z.string().min(1).max(40).default('23.0'),
      filing_id: z.string().optional().describe('Optional existing audit_run_id to validate against'),
      tolerance_pct: z.number().min(0.01).max(10).default(0.5),
    },
    async (args) => {
      const check = runDeterministicClaimVerification({
        auditRunId: args.filing_id,
        claimText: args.claim_text,
        claimedMetric: args.claimed_metric,
        claimedValue: args.claimed_value,
        tolerancePct: args.tolerance_pct,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                gate: 'GATE_1_DECIMAL_JS_FIXED_POINT',
                invariant: 'AI can fail a check — never pass one.',
                result: check,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // ---------------------------------------------------------------------------
  // TOOL 3: validate_statutory_compliance
  // ---------------------------------------------------------------------------
  server.tool(
    'validate_statutory_compliance',
    'Runs Gate 2 against Kushim’s versioned SEBI LODR, Ind AS, MCA Schedule III, and SA 230 statutory rulebook; returns clause-by-clause Pass/Fail matrix with verbatim circular citations and ready-to-insert fix notes.',
    {
      filing_id: z.string().optional().describe('Existing audit_run_id; uses latest active run if omitted'),
      framework: z
        .enum(['SEBI_LODR', 'IND_AS', 'MCA_SCH_III', 'ICDR_DRHP', 'ALL'])
        .default('ALL'),
      quarter_type: z.enum(['Q1', 'Q2', 'Q3', 'Q4_FY']).default('Q3'),
    },
    async (args) => {
      const run = args.filing_id ? getActiveRun(args.filing_id) : listActiveRuns()[0];
      if (!run) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error:
                  'No active audit run found. Call reconcile_filing first or pass a valid filing_id.',
              }),
            },
          ],
        };
      }

      const frameworks: ComplianceFramework[] =
        args.framework === 'ALL'
          ? ['SEBI_LODR', 'IND_AS', 'MCA_SCH_III']
          : [args.framework as ComplianceFramework];

      const { complianceChecks, xbrlParityRows } = runGate2StatutoryValidator({
        quarterType: args.quarter_type as QuarterType,
        frameworks,
        fullCorpusText: Object.values(run.page_texts).join('\n'),
        xbrlFacts: run.xbrl_facts,
        marginBridge: run.margin_bridge,
        sa230: run.sa230,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                audit_run_id: run.audit_run_id,
                quarter_type: args.quarter_type,
                framework_filter: args.framework,
                compliance_checks: complianceChecks,
                xbrl_parity_rows: xbrlParityRows,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // ---------------------------------------------------------------------------
  // TOOL 4: export_verified_workbook
  // ---------------------------------------------------------------------------
  server.tool(
    'export_verified_workbook',
    'Generates the 4-tab live-formula Excel workbook (.xlsx with both live Excel formulas and decimal.js cached results) and returns download URI + cryptographic SHA-256 checksum.',
    {
      audit_run_id: z.string().optional().describe('Audit run ID; uses latest active run if omitted'),
      template: z.enum(['standard_4tab', 'ca_workpaper']).default('standard_4tab'),
    },
    async (args) => {
      const run = args.audit_run_id ? getActiveRun(args.audit_run_id) : listActiveRuns()[0];
      if (!run) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: 'No active audit run found. Run reconcile_filing before exporting a workbook.',
              }),
            },
          ],
        };
      }

      const { buffer, sha256, filename } = await generateVerifiedWorkbook(run, args.template);
      const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL.replace(/\/$/, '')
        : '';

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                audit_run_id: run.audit_run_id,
                template: args.template,
                filename,
                byte_size: buffer.length,
                sha256_checksum: sha256,
                download_uri: `${baseUrl}/api/audits/${run.audit_run_id}/export-workbook?template=${args.template}`,
                tabs: [
                  'Executive_Summary',
                  'Reconciled_Statements',
                  'Market_Valuation',
                  'Evidence_Ledger',
                ],
                formula_guarantee:
                  'Every calculated cell embeds both live Excel formula and decimal.js cached numeric result.',
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // ---------------------------------------------------------------------------
  // MCP RESOURCES: audit://{id}/citations, compliance_diff, workbook.xlsx
  // ---------------------------------------------------------------------------
  server.resource(
    'audit-citations',
    new ResourceTemplate('audit://{id}/citations', {
      list: async () => ({
        resources: listActiveRuns().map((r) => ({
          uri: `audit://${r.audit_run_id}/citations`,
          name: `${r.ticker_symbol} ${r.quarter} Evidence & Page Citations`,
          description: `Verified coordinate-indexed facts and citation gate summary for ${r.audit_run_id}`,
          mimeType: 'application/json',
        })),
      }),
    }),
    async (uri, vars) => {
      const id = String(vars.id ?? '');
      const run = getActiveRun(id);
      if (!run) {
        throw new Error(`Audit run "${id}" not found in active session cache.`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(
              {
                audit_run_id: run.audit_run_id,
                page_index_summary: run.page_index_summary,
                extracted_facts: run.extracted_facts,
                citation_validation: run.citation_validation,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.resource(
    'audit-compliance-diff',
    new ResourceTemplate('audit://{id}/compliance_diff', {
      list: async () => ({
        resources: listActiveRuns().map((r) => ({
          uri: `audit://${r.audit_run_id}/compliance_diff`,
          name: `${r.ticker_symbol} ${r.quarter} Statutory Compliance Diff`,
          description: `Gate 2 SEBI/Ind AS/MCA/SA 230 Pass/Fail matrix and XBRL parity diff for ${r.audit_run_id}`,
          mimeType: 'application/json',
        })),
      }),
    }),
    async (uri, vars) => {
      const id = String(vars.id ?? '');
      const run = getActiveRun(id);
      if (!run) {
        throw new Error(`Audit run "${id}" not found in active session cache.`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(
              {
                audit_run_id: run.audit_run_id,
                compliance_checks: run.compliance_checks,
                xbrl_parity_rows: run.xbrl_parity_rows,
                xbrl_facts: run.xbrl_facts,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.resource(
    'audit-workbook',
    new ResourceTemplate('audit://{id}/workbook.xlsx', {
      list: async () => ({
        resources: listActiveRuns().map((r) => ({
          uri: `audit://${r.audit_run_id}/workbook.xlsx`,
          name: `${r.ticker_symbol} ${r.quarter} Verified Live-Formula Workbook`,
          description: `4-tab live-formula Excel workbook (.xlsx) for ${r.audit_run_id}`,
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        })),
      }),
    }),
    async (uri, vars) => {
      const id = String(vars.id ?? '');
      const run = getActiveRun(id);
      if (!run) {
        throw new Error(`Audit run "${id}" not found in active session cache.`);
      }
      const { buffer } = await generateVerifiedWorkbook(run, 'standard_4tab');
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            blob: buffer.toString('base64'),
          },
        ],
      };
    },
  );

  return server;
}

/**
 * Express handler for Streamable HTTP JSON-RPC 2.0 MCP endpoint (POST /mcp).
 * Stateless per-request transport supports full MCP handshake (initialize,
 * notifications/initialized, tools/list, tools/call, resources/list, resources/read)
 * seamlessly for Gemini CLI, Google ADK, Claude Desktop, and Kushim's UI Inspector.
 */
export async function handleMcpPostRequest(req: Request, res: Response): Promise<void> {
  // Ensure Accept header satisfies StreamableHTTPServerTransport strict content negotiation
  // even when simple HTTP/browser JSON clients post directly to /mcp
  const accept = req.headers.accept ?? '';
  if (!accept.includes('text/event-stream') || !accept.includes('application/json')) {
    req.headers.accept = 'application/json, text/event-stream';
  }

  const server = createKushimMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    transport.close().catch(() => undefined);
    server.close().catch(() => undefined);
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : 'Internal MCP server error',
        },
        id: req.body?.id ?? null,
      });
    }
  }
}
