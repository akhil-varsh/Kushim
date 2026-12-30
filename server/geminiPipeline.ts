import { GoogleGenAI } from '@google/genai';
import type {
  ComplianceRuleCheck,
  ExtractedFact,
  FinancialScope,
  MarginBridgeSummary,
  NseMarketTelemetry,
  VerificationCheck,
} from '../src/types/kushim.ts';

export const EXTRACTION_MODEL = process.env.GEMINI_EXTRACTION_MODEL || 'gemini-2.5-flash';
export const REASONING_MODEL = process.env.GEMINI_SYNTHESIS_MODEL || 'gemini-2.5-flash';

let sharedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please configure your Gemini API key in Settings > Secrets.',
    );
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedClient;
}

export interface CoreStatementsExtraction {
  company_name: string;
  revenue_from_operations_cr: string;
  reported_operating_profit_cr: string;
  reported_operating_margin_pct: string | null;
  net_profit_pat_cr: string | null;
  basic_eps_inr: string | null;
  annualized_reported_eps_inr: string | null;
  annualized_adjusted_eps_inr: string | null;
  scope: FinancialScope;
  primary_page_number: number;
  facts: ExtractedFact[];
}

export interface FootnotesExtraction {
  documented_adjustment_cr: string | null;
  adjustment_label: string | null;
  adjustment_note_ref: string | null;
  adjustment_page_number: number | null;
  facts: ExtractedFact[];
}

export interface ManagementClaimsExtraction {
  claimed_adjusted_operating_profit_cr: string | null;
  claimed_adjusted_margin_pct: string | null;
  claim_page_number: number | null;
  facts: ExtractedFact[];
}

const NULLABLE_STRING = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const NULLABLE_INT = { anyOf: [{ type: 'integer' }, { type: 'null' }] };

const EXTRACTED_FACT_SCHEMA = {
  type: 'object',
  properties: {
    metric_name: { type: 'string' },
    value_str: { type: 'string' },
    unit: {
      type: 'string',
      enum: ['INR_CRORE', 'INR_LAKH', 'ABSOLUTE_INR', 'PERCENT', 'INR_PER_SHARE'],
    },
    period: { type: 'string' },
    scope: { type: 'string', enum: ['CONSOLIDATED', 'STANDALONE'] },
    source_doc: {
      type: 'string',
      enum: ['FILING_PDF', 'FOOTNOTES', 'EARNINGS_CALL', 'PRESS_RELEASE', 'XBRL_XML', 'INVESTOR_DECK'],
    },
    page_number: NULLABLE_INT,
    note_ref: NULLABLE_STRING,
    verbatim_excerpt: { type: 'string' },
    confidence: { type: 'number' },
  },
  required: [
    'metric_name',
    'value_str',
    'unit',
    'period',
    'scope',
    'source_doc',
    'verbatim_excerpt',
    'confidence',
  ],
};

/**
 * Worker A — Extracts Core Statutory P&L Statements using gemini-4-hydrogen.
 * Supports both Corporate (Ind AS / IFRS) and Banking/NBFC (RBI) financial result formats.
 */
async function extractCoreStatements(
  filingCorpus: string,
  ticker: string,
  quarter: string,
): Promise<CoreStatementsExtraction> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: EXTRACTION_MODEL,
    store: false,
    system_instruction: `You are Kushim Extraction Worker A. Extract exact statutory P&L numbers verbatim from the provided Indian financial filing into strict JSON.

FORMAT MAPPING (SUPPORT BOTH CORPORATE AND BANKING/NBFC FILINGS):
1. Corporate (Ind AS / IFRS):
   - Map "Revenue from Operations" to revenue_from_operations_cr.
   - Map "Operating Profit" (or EBIT / Profit before exceptional items and tax if operating profit is absent) to reported_operating_profit_cr.
2. Banking & NBFC (RBI Schedule / SEBI Reg 33 Bank Format — e.g., HDFCBANK, ICICIBANK, SBIN, KOTAKBANK, AXISBANK):
   - Map "Total Income" (Interest Earned + Other Income) to revenue_from_operations_cr.
   - Map "Operating Profit before Provisions & Contingencies" (or "Operating Profit" / "Profit Before Tax" if operating profit is absent) to reported_operating_profit_cr.

UNITS & NULL DISCIPLINE:
- Normalize all monetary baselines into INR Crore (if the filing table is in ₹ Lakhs, divide by 100; if in ₹ Millions, divide by 10; if in exact ₹, divide by 10,000,000).
- Return pure numeric strings with no commas, currency symbols, or unit suffixes (e.g., "45479", "8355", "18.4").
- For any optional field NOT present in the uploaded PDF (such as reported_operating_margin_pct, net_profit_pat_cr, basic_eps_inr, annualized_reported_eps_inr, annualized_adjusted_eps_inr), return JSON null. NEVER return "", "N/A", "Nil", or "-".
- Never invent numbers; cite exact primary_page_number and verbatim_excerpt (<=240 chars).`,
    input: `Ticker: ${ticker}\nQuarter: ${quarter}\n\nFILING TEXT:\n${filingCorpus.slice(0, 65000)}`,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          company_name: { type: 'string' },
          revenue_from_operations_cr: { type: 'string' },
          reported_operating_profit_cr: { type: 'string' },
          reported_operating_margin_pct: NULLABLE_STRING,
          net_profit_pat_cr: NULLABLE_STRING,
          basic_eps_inr: NULLABLE_STRING,
          annualized_reported_eps_inr: NULLABLE_STRING,
          annualized_adjusted_eps_inr: NULLABLE_STRING,
          scope: { type: 'string', enum: ['CONSOLIDATED', 'STANDALONE'] },
          primary_page_number: { type: 'integer' },
          facts: { type: 'array', items: EXTRACTED_FACT_SCHEMA },
        },
        required: [
          'company_name',
          'revenue_from_operations_cr',
          'reported_operating_profit_cr',
          'scope',
          'primary_page_number',
          'facts',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini 4 Hydrogen Worker A returned empty structured output.');
  }
  const parsed = JSON.parse(text) as Partial<CoreStatementsExtraction>;
  return {
    company_name: parsed.company_name || ticker,
    revenue_from_operations_cr: parsed.revenue_from_operations_cr ?? '',
    reported_operating_profit_cr: parsed.reported_operating_profit_cr ?? '',
    reported_operating_margin_pct: parsed.reported_operating_margin_pct ?? null,
    net_profit_pat_cr: parsed.net_profit_pat_cr ?? null,
    basic_eps_inr: parsed.basic_eps_inr ?? null,
    annualized_reported_eps_inr: parsed.annualized_reported_eps_inr ?? null,
    annualized_adjusted_eps_inr: parsed.annualized_adjusted_eps_inr ?? null,
    scope: parsed.scope === 'STANDALONE' ? 'STANDALONE' : 'CONSOLIDATED',
    primary_page_number:
      typeof parsed.primary_page_number === 'number' && parsed.primary_page_number > 0
        ? parsed.primary_page_number
        : 1,
    facts: Array.isArray(parsed.facts) ? parsed.facts : [],
  };
}

/**
 * Worker B — Extracts Hidden Footnote Bridges & Exceptional Provisions using gemini-4-hydrogen.
 */
async function extractFootnotes(
  filingCorpus: string,
  ticker: string,
  quarter: string,
): Promise<FootnotesExtraction> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: EXTRACTION_MODEL,
    store: false,
    system_instruction: `You are Kushim Extraction Worker B (Accounting Footnotes). Locate explicit exceptional items, one-time regulatory provisions (e.g. New Labour Codes), non-GAAP reconciling bridge items, segment notes, and RPT notes.
- Return pure numeric string in INR Crore (e.g., "1289") ONLY when an explicit reconciling exceptional adjustment exists in the filing.
- If NO exceptional adjustment or non-GAAP reconciling item exists in the uploaded PDF (common in clean corporate or banking results), return JSON null for documented_adjustment_cr, adjustment_label, adjustment_note_ref, and adjustment_page_number. NEVER return "", "N/A", "Nil", or "-".
- Always capture exact Note X.X reference and page_number when present.`,
    input: `Ticker: ${ticker}\nQuarter: ${quarter}\n\nFILING FOOTNOTES:\n${filingCorpus.slice(0, 65000)}`,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          documented_adjustment_cr: NULLABLE_STRING,
          adjustment_label: NULLABLE_STRING,
          adjustment_note_ref: NULLABLE_STRING,
          adjustment_page_number: NULLABLE_INT,
          facts: { type: 'array', items: EXTRACTED_FACT_SCHEMA },
        },
        required: ['facts'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini 4 Hydrogen Worker B returned empty structured output.');
  }
  const parsed = JSON.parse(text) as Partial<FootnotesExtraction>;
  return {
    documented_adjustment_cr: parsed.documented_adjustment_cr ?? null,
    adjustment_label: parsed.adjustment_label ?? null,
    adjustment_note_ref: parsed.adjustment_note_ref ?? null,
    adjustment_page_number:
      typeof parsed.adjustment_page_number === 'number' ? parsed.adjustment_page_number : null,
    facts: Array.isArray(parsed.facts) ? parsed.facts : [],
  };
}

/**
 * Worker C — Extracts Management Commentary & Earnings Call Adjusted Claims using gemini-4-hydrogen.
 */
async function extractManagementClaims(
  commentaryCorpus: string,
  ticker: string,
  quarter: string,
): Promise<ManagementClaimsExtraction> {
  // If no earnings call transcript or press release was uploaded, return null fields cleanly without inventing claims
  if (!commentaryCorpus || commentaryCorpus.trim() === 'EARNINGS CALL TRANSCRIPT: UNAVAILABLE') {
    return {
      claimed_adjusted_operating_profit_cr: null,
      claimed_adjusted_margin_pct: null,
      claim_page_number: null,
      facts: [],
    };
  }

  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: EXTRACTION_MODEL,
    store: false,
    system_instruction: `You are Kushim Extraction Worker C (Management Claims). Extract headline non-GAAP / adjusted operating profit (in INR Crore) and adjusted operating margin % claimed by management in the earnings call or results release.
- Return pure numeric strings (e.g., "9644", "21.2") ONLY when management explicitly states an adjusted/non-GAAP figure.
- If no earnings call transcript or explicit management non-GAAP claim is present, return JSON null for claimed_adjusted_operating_profit_cr, claimed_adjusted_margin_pct, and claim_page_number. NEVER return "", "N/A", or invent quotes.`,
    input: `Ticker: ${ticker}\nQuarter: ${quarter}\n\nMANAGEMENT COMMENTARY / CALL:\n${commentaryCorpus.slice(0, 45000)}`,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          claimed_adjusted_operating_profit_cr: NULLABLE_STRING,
          claimed_adjusted_margin_pct: NULLABLE_STRING,
          claim_page_number: NULLABLE_INT,
          facts: { type: 'array', items: EXTRACTED_FACT_SCHEMA },
        },
        required: ['facts'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini 4 Hydrogen Worker C returned empty structured output.');
  }
  const parsed = JSON.parse(text) as Partial<ManagementClaimsExtraction>;
  return {
    claimed_adjusted_operating_profit_cr: parsed.claimed_adjusted_operating_profit_cr ?? null,
    claimed_adjusted_margin_pct: parsed.claimed_adjusted_margin_pct ?? null,
    claim_page_number:
      typeof parsed.claim_page_number === 'number' ? parsed.claim_page_number : null,
    facts: Array.isArray(parsed.facts) ? parsed.facts : [],
  };
}

/**
 * Dispatches all 3 Gemini 4 Hydrogen extraction workers concurrently.
 */
export async function runParallelGeminiExtraction(params: {
  filingCorpus: string;
  commentaryCorpus: string;
  ticker: string;
  quarter: string;
}): Promise<{
  core: CoreStatementsExtraction;
  footnotes: FootnotesExtraction;
  claims: ManagementClaimsExtraction;
}> {
  const [core, footnotes, claims] = await Promise.all([
    extractCoreStatements(params.filingCorpus, params.ticker, params.quarter),
    extractFootnotes(params.filingCorpus, params.ticker, params.quarter),
    extractManagementClaims(params.commentaryCorpus, params.ticker, params.quarter),
  ]);
  return { core, footnotes, claims };
}

/**
 * Stage 4 — Deep Cross-Document Audit Memo Synthesis using gemini-4-carbon.
 * Receives ONLY deterministic Gate 1 & Gate 2 payloads + live NSE telemetry.
 * Strictly prohibited from issuing buy/sell/hold or price targets (SEBI Reg 2(1)(u)).
 */
export async function synthesizeInstitutionalAuditMemo(params: {
  companyName: string;
  ticker: string;
  quarter: string;
  scope: FinancialScope;
  marginBridge: MarginBridgeSummary;
  verificationChecks: VerificationCheck[];
  complianceChecks: ComplianceRuleCheck[];
  nseTelemetry: NseMarketTelemetry;
  indexedPageNumbers: number[];
  omittedArtifacts: string[];
}): Promise<string> {
  const ai = getAiClient();
  const payloadSummary = JSON.stringify(
    {
      company: params.companyName,
      ticker: params.ticker,
      quarter: params.quarter,
      scope: params.scope,
      indexed_pages_available: params.indexedPageNumbers,
      omitted_artifacts: params.omittedArtifacts,
      gate1_margin_bridge: params.marginBridge,
      gate1_verification_checks: params.verificationChecks,
      gate2_compliance_summary: params.complianceChecks.map((c) => ({
        rule_id: c.rule_id,
        circular_ref: c.circular_ref,
        status: c.status,
        finding: c.deterministic_finding,
      })),
      live_nse_telemetry: {
        status: params.nseTelemetry.status,
        ltp_inr: params.nseTelemetry.ltp_inr,
        week_52_high: params.nseTelemetry.week_52_high,
        week_52_low: params.nseTelemetry.week_52_low,
        reported_pe: params.nseTelemetry.reported_pe,
        adjusted_pe: params.nseTelemetry.adjusted_pe,
        index_name: params.nseTelemetry.index_name,
        index_pe: params.nseTelemetry.index_pe,
        pe_spread_vs_index: params.nseTelemetry.pe_spread_vs_index,
        volume_summary: params.nseTelemetry.volume_analysis_summary,
      },
    },
    null,
    2,
  );

  const interaction = await ai.interactions.create({
    model: REASONING_MODEL,
    store: false,
    system_instruction: `You are Kushim's Institutional Audit Memo Synthesizer powered by Gemini 4 Carbon.
STRICT RULES:
1. "AI can fail a check — never pass one." Report ONLY the deterministic numbers and PASS/FAIL/FLAG_VARIANCE statuses computed by Gate 1 (decimal.js) and Gate 2 (Statutory Rulebook). Never recalculate or alter any figure.
2. Cite pages strictly using [p. X] ONLY for page numbers present in indexed_pages_available (${params.indexedPageNumbers.join(', ')}), and cite exact Note X.X references from the filing.
3. Explicitly note any omitted_artifacts as UNAVAILABLE.
4. SEBI Reg 2(1)(u) Compliance: NEVER generate buy/sell/hold recommendations or price targets.
5. Structure cleanly in crisp institutional Markdown with 4 concise sections:
   - ## Executive Verification Verdict
   - ## Statutory-to-Adjusted Margin Bridge (Gate 1)
   - ## Live NSE Exchange Reality Check & Valuation Spread
   - ## Pre-Filing Statutory Compliance Posture (Gate 2)
Keep it authoritative, concise (~350-450 words), and table/bullet friendly.`,
    input: `Synthesize the Institutional Audit Memo from this verified Dual-Gate payload:\n\n${payloadSummary}`,
    generation_config: { thinking_level: 'medium' },
  });

  const memo = interaction.output_text?.trim();
  if (!memo) {
    throw new Error('Gemini 4 Carbon returned an empty Audit Memo synthesis.');
  }
  return memo;
}
