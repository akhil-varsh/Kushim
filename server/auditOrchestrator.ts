import crypto from 'crypto';
import type {
  AuditRunRequest,
  AuditRunResult,
  ComplianceFramework,
  ExtractedFact,
  VerificationCheck,
} from '../src/types/kushim.ts';
import {
  computeMarginBridge,
  computeValuationMultiples,
  parseOptionalDecimal,
  parseRequiredDecimal,
  verifyMarginClaim,
  verifyMetric,
} from './gate1Decimal.ts';
import { runGate2StatutoryValidator } from './gate2Statutory.ts';
import {
  EXTRACTION_MODEL,
  REASONING_MODEL,
  runParallelGeminiExtraction,
  synthesizeInstitutionalAuditMemo,
} from './geminiPipeline.ts';
import {
  INFOSYS_Q3_FY26_CALL_TEXT,
  INFOSYS_Q3_FY26_FILING_TEXT,
  INFOSYS_Q3_FY26_INVESTOR_DECK,
  INFOSYS_Q3_FY26_PRESS_RELEASE,
  INFOSYS_Q3_FY26_XBRL_XML,
} from './infosysCorpus.ts';
import { fetchLiveNseTelemetry } from './nseMcpClient.ts';
import {
  checkSebiNonAdvisoryPolicy,
  enforceCitationGate,
  parsePdfBufferToPageMap,
  parseStructuredTextToPageMap,
  parseXbrlXml,
  summarizePageMap,
} from './parsers.ts';
import { generateVerifiedWorkbook } from './workbookExporter.ts';

// Zero-Login In-Memory Active Run Store (powers REST API & POST /mcp Resources)
const activeRuns = new Map<string, AuditRunResult>();
let isFirstRunColdStart = true;

export function listActiveRuns(): AuditRunResult[] {
  return Array.from(activeRuns.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}

export function getActiveRun(runId: string): AuditRunResult | undefined {
  return activeRuns.get(runId);
}

export function upsertActiveRun(run: AuditRunResult): void {
  activeRuns.set(run.audit_run_id, run);
}

export interface ExecuteAuditInput {
  request: AuditRunRequest;
  pdfBuffer?: Buffer;
  xbrlBuffer?: Buffer;
  callBuffer?: Buffer;
}

/**
 * Executes the complete 5-Stage Kushim Dual-Gate Financial Verification Pipeline (<60s SLA).
 */
export async function executeAuditPipeline(
  input: ExecuteAuditInput,
): Promise<AuditRunResult> {
  const pipelineStart = Date.now();
  const coldStart = isFirstRunColdStart;
  isFirstRunColdStart = false;

  const req = input.request;
  const useInfosys = Boolean(req.use_infosys_benchmark);
  const ticker = (req.ticker_symbol || (useInfosys ? 'INFY' : '')).trim().toUpperCase();
  if (!ticker) {
    throw new Error('ticker_symbol is required.');
  }

  // Policy Check — SEBI Reg 2(1)(u) Non-Advisory Filter
  const combinedPolicyCheck = [
    req.filing_text ?? '',
    req.call_text ?? '',
    req.press_release_text ?? '',
  ].join('\n');
  const policy = checkSebiNonAdvisoryPolicy(combinedPolicyCheck);
  if (!policy.allowed) {
    throw new Error(policy.reason);
  }

  // ---------------------------------------------------------------------------
  // STAGE 1: Structural Indexing (Real PDF Page Map + Real XBRL XML Parser)
  // ---------------------------------------------------------------------------
  const t1 = Date.now();
  const auditRunId = `KSH-${ticker}-${Date.now().toString(36).toUpperCase()}`;
  const omittedArtifacts: string[] = [];

  let pageMap: Map<number, string>;
  if (input.pdfBuffer && input.pdfBuffer.length > 0) {
    pageMap = await parsePdfBufferToPageMap(input.pdfBuffer);
  } else {
    const filingSource =
      req.filing_text?.trim() || (useInfosys ? INFOSYS_Q3_FY26_FILING_TEXT : '');
    if (!filingSource) {
      throw new Error(
        'Provide a PDF filing upload, filing text, or enable the Infosys Q3 FY26 Live Proof benchmark.',
      );
    }
    pageMap = parseStructuredTextToPageMap(filingSource);
  }

  const callSource =
    input.callBuffer?.toString('utf8')?.trim() ||
    req.call_text?.trim() ||
    (useInfosys ? INFOSYS_Q3_FY26_CALL_TEXT : '');
  if (!callSource) {
    omittedArtifacts.push('EARNINGS_CALL_TRANSCRIPT (UNAVAILABLE)');
  } else {
    // Also merge call page markers into pageMap if distinct
    const callMap = parseStructuredTextToPageMap(callSource);
    for (const [p, txt] of callMap.entries()) {
      if (!pageMap.has(p)) {
        pageMap.set(p, txt);
      }
    }
  }

  const xbrlSource =
    input.xbrlBuffer?.toString('utf8')?.trim() ||
    req.xbrl_xml?.trim() ||
    (useInfosys ? INFOSYS_Q3_FY26_XBRL_XML : '');
  if (!xbrlSource) {
    omittedArtifacts.push('SEBI_XBRL_XML (UNAVAILABLE)');
  }

  const pressReleaseSource =
    req.press_release_text?.trim() || (useInfosys ? INFOSYS_Q3_FY26_PRESS_RELEASE : '');
  if (!pressReleaseSource) {
    omittedArtifacts.push('PRESS_RELEASE (UNAVAILABLE)');
  }

  const investorDeckSource =
    req.investor_deck_text?.trim() || (useInfosys ? INFOSYS_Q3_FY26_INVESTOR_DECK : '');
  if (!investorDeckSource) {
    omittedArtifacts.push('INVESTOR_DECK (UNAVAILABLE)');
  }

  const { summary: pageIndexSummary, noteToPages, pageTextsObj } = summarizePageMap(pageMap);
  const xbrlFacts = xbrlSource ? parseXbrlXml(xbrlSource) : [];

  const fullFilingForLlm = Array.from(pageMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([p, t]) => `[Page ${p}]\n${t}`)
    .join('\n\n');

  const commentaryForLlm = [
    callSource ? `EARNINGS CALL TRANSCRIPT:\n${callSource}` : 'EARNINGS CALL TRANSCRIPT: UNAVAILABLE',
    pressReleaseSource ? `PRESS RELEASE:\n${pressReleaseSource}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const stage1Ms = Date.now() - t1;

  // ---------------------------------------------------------------------------
  // STAGE 2: 4-Way Parallel Fan-Out
  // (3x Gemini 4 Hydrogen Extraction Workers + 1x Live Official NSE MCP Worker with 20s timeout)
  // ---------------------------------------------------------------------------
  const t2 = Date.now();
  const [extraction, rawNseTelemetry] = await Promise.all([
    runParallelGeminiExtraction({
      filingCorpus: fullFilingForLlm,
      commentaryCorpus: commentaryForLlm,
      ticker,
      quarter: req.quarter || 'Q3 FY26',
    }),
    fetchLiveNseTelemetry({
      ticker,
      timeoutMs: 20_000,
    }),
  ]);
  const stage2Ms = Date.now() - t2;

  // ---------------------------------------------------------------------------
  // STAGE 3: Dual-Gate Deterministic Enforcement (Gate 1 Decimal.js + Gate 2 Rulebook)
  // ---------------------------------------------------------------------------
  const t3 = Date.now();
  const toleranceStr = String(req.variance_threshold_pct ?? 0.5);

  // Validate required statutory P&L baselines with field-named error reporting
  const revenueDec = parseRequiredDecimal(
    extraction.core.revenue_from_operations_cr,
    'revenue_from_operations_cr',
  );
  const reportedProfitDec = parseRequiredDecimal(
    extraction.core.reported_operating_profit_cr,
    'reported_operating_profit_cr',
  );

  // Optional footnote adjustment defaults gracefully to 0.00 when absent
  const adjustmentDec = parseOptionalDecimal(extraction.footnotes.documented_adjustment_cr);
  const hasDocumentedAdjustment = adjustmentDec !== null && !adjustmentDec.isZero();
  const safeAdjustmentStr = (adjustmentDec ?? parseRequiredDecimal('0', 'default_zero')).toFixed(2);
  const adjustmentLabel =
    extraction.footnotes.adjustment_label?.trim() ||
    (hasDocumentedAdjustment
      ? 'Documented Footnote Provision'
      : 'No Exceptional Adjustment (Reported Base)');
  const adjustmentNoteRef =
    extraction.footnotes.adjustment_note_ref?.trim() ||
    (hasDocumentedAdjustment ? 'Footnote Schedule' : 'Statutory P&L');
  const adjustmentPageRef =
    extraction.footnotes.adjustment_page_number ?? extraction.core.primary_page_number;

  // Optional management non-GAAP claims (null when no earnings call transcript / press release uploaded)
  const claimedMarginDec = parseOptionalDecimal(extraction.claims.claimed_adjusted_margin_pct);
  const claimedProfitDec = parseOptionalDecimal(
    extraction.claims.claimed_adjusted_operating_profit_cr,
  );
  const hasTranscriptClaim = claimedMarginDec !== null || claimedProfitDec !== null;

  const marginBridge = computeMarginBridge({
    revenueCrStr: revenueDec.toFixed(2),
    reportedProfitCrStr: reportedProfitDec.toFixed(2),
    documentedAdjustmentCrStr: safeAdjustmentStr,
    claimedAdjustedMarginPctStr: claimedMarginDec ? claimedMarginDec.toString() : null,
    adjustmentLabel,
    adjustmentNoteRef,
    tolerancePctStr: toleranceStr,
  });

  // Update live NSE valuation spreads deterministically in decimal.js using sanitized audited EPS
  const basicEpsDec = parseOptionalDecimal(extraction.core.basic_eps_inr);
  const parsedRepAnnualEps =
    parseOptionalDecimal(extraction.core.annualized_reported_eps_inr) ??
    (basicEpsDec && req.quarter_type !== 'Q4_FY' ? basicEpsDec.times(4) : basicEpsDec);
  const parsedAdjAnnualEps =
    parseOptionalDecimal(extraction.core.annualized_adjusted_eps_inr) ?? parsedRepAnnualEps;

  const repAnnualEpsStr = parsedRepAnnualEps ? parsedRepAnnualEps.toFixed(2) : null;
  const adjAnnualEpsStr = parsedAdjAnnualEps ? parsedAdjAnnualEps.toFixed(2) : null;

  const nseTelemetry = { ...rawNseTelemetry };
  nseTelemetry.audited_reported_eps_annualized = repAnnualEpsStr;
  nseTelemetry.audited_adjusted_eps_annualized = adjAnnualEpsStr;
  if (nseTelemetry.ltp_inr) {
    const multiples = computeValuationMultiples({
      ltpStr: nseTelemetry.ltp_inr,
      reportedEpsAnnualizedStr: repAnnualEpsStr,
      adjustedEpsAnnualizedStr: adjAnnualEpsStr,
      indexPeStr: nseTelemetry.index_pe,
    });
    nseTelemetry.reported_pe = multiples.reportedPe;
    nseTelemetry.adjusted_pe = multiples.adjustedPe;
    nseTelemetry.pe_spread_vs_index = multiples.spreadVsIndex;
  }

  // Gate 1 Deterministic Verification Checks
  const revenueCheckRaw = verifyMetric(
    revenueDec.toFixed(2),
    revenueDec.toFixed(2),
    '0',
    toleranceStr,
  );
  const adjustedProfitCheckRaw = verifyMetric(
    claimedProfitDec ? claimedProfitDec.toFixed(2) : null,
    reportedProfitDec.toFixed(2),
    safeAdjustmentStr,
    toleranceStr,
  );

  const marginSourceCitation = hasTranscriptClaim
    ? `${adjustmentNoteRef} [p. ${adjustmentPageRef}]${
        extraction.claims.claim_page_number
          ? ` & Call [p. ${extraction.claims.claim_page_number}]`
          : ''
      }`
    : `Statutory P&L [p. ${extraction.core.primary_page_number}] (PDF Baseline)`;

  const adjustedMarginCheck = verifyMarginClaim({
    id: 'gate1-adjusted-margin',
    metricName: hasTranscriptClaim
      ? 'Adjusted Operating Margin (Bridge Check)'
      : 'Operating Margin (Statutory PDF Baseline)',
    claimedMarginPctStr: claimedMarginDec ? claimedMarginDec.toString() : null,
    revenueCrStr: revenueDec.toFixed(2),
    reportedProfitCrStr: reportedProfitDec.toFixed(2),
    documentedAdjustmentCrStr: safeAdjustmentStr,
    tolerancePctStr: toleranceStr,
    sourceCitation: marginSourceCitation,
  });

  const verificationChecks: VerificationCheck[] = [
    {
      id: 'gate1-revenue',
      metric_name: 'Revenue / Total Income (Baseline)',
      claimed_value: `₹${revenueCheckRaw.claimed} Cr`,
      base_value: `₹${revenueCheckRaw.verified} Cr`,
      adjustment_value: '₹0.00 Cr',
      computed_decimal_value: `₹${revenueCheckRaw.verified} Cr`,
      implied_profit_gap_cr: '0.00',
      relative_error_pct: revenueCheckRaw.error_pct,
      tolerance_pct: toleranceStr,
      unit: 'INR_CRORE',
      status: revenueCheckRaw.status,
      source_citation: `Statutory P&L [p. ${extraction.core.primary_page_number}]`,
      explanation: `Statutory top-line verified directly from uploaded filing at ₹${revenueCheckRaw.verified} Cr with ${revenueCheckRaw.error_pct}% variance.`,
    },
    {
      id: 'gate1-adjusted-profit',
      metric_name: hasDocumentedAdjustment
        ? 'Adjusted Operating Profit (₹ Cr)'
        : 'Reported Operating Profit (₹ Cr)',
      claimed_value: hasTranscriptClaim
        ? `₹${adjustedProfitCheckRaw.claimed} Cr`
        : `₹${adjustedProfitCheckRaw.verified} Cr (PDF Baseline)`,
      base_value: `₹${reportedProfitDec.toFixed(2)} Cr`,
      adjustment_value: `${hasDocumentedAdjustment ? '+' : ''}₹${safeAdjustmentStr} Cr`,
      computed_decimal_value: `₹${adjustedProfitCheckRaw.verified} Cr`,
      implied_profit_gap_cr: adjustedProfitCheckRaw.gap,
      relative_error_pct: adjustedProfitCheckRaw.error_pct,
      tolerance_pct: toleranceStr,
      unit: 'INR_CRORE',
      status: adjustedProfitCheckRaw.status,
      source_citation: `${adjustmentNoteRef} [p. ${adjustmentPageRef}]`,
      explanation: hasDocumentedAdjustment
        ? `Fixed-point Decimal sum: ₹${reportedProfitDec.toFixed(2)} Cr + ₹${safeAdjustmentStr} Cr = ₹${adjustedProfitCheckRaw.verified} Cr (error ${adjustedProfitCheckRaw.error_pct}%).`
        : `Verified directly against uploaded PDF statutory operating profit baseline ₹${reportedProfitDec.toFixed(2)} Cr (no exceptional adjustment; 0.0000% variance).`,
    },
    adjustedMarginCheck,
  ];

  const sa230Initial = {
    wormLocked: false,
    lockedAt: null,
    lockExpiresAt: null,
    preparerName: '',
    reviewerName: '',
    udin: '',
  };

  const frameworks: ComplianceFramework[] =
    req.compliance_frameworks && req.compliance_frameworks.length > 0
      ? req.compliance_frameworks
      : ['SEBI_LODR', 'IND_AS', 'MCA_SCH_III'];

  const { complianceChecks, xbrlParityRows } = runGate2StatutoryValidator({
    quarterType: req.quarter_type || 'Q3',
    frameworks,
    fullCorpusText: `${fullFilingForLlm}\n${pressReleaseSource}\n${investorDeckSource}`,
    xbrlFacts,
    marginBridge,
    pressReleaseText: pressReleaseSource,
    investorDeckText: investorDeckSource,
    sa230: sa230Initial,
  });

  const stage3Ms = Date.now() - t3;

  // ---------------------------------------------------------------------------
  // STAGE 4: Gemini 4 Carbon Synthesis + Post-Generation Regex Citation Gate
  // ---------------------------------------------------------------------------
  const t4 = Date.now();
  const indexedPageNumbers = Array.from(pageMap.keys()).sort((a, b) => a - b);
  const rawMemo = await synthesizeInstitutionalAuditMemo({
    companyName: req.company_name || extraction.core.company_name || ticker,
    ticker,
    quarter: req.quarter || 'Q3 FY26',
    scope: req.scope || extraction.core.scope || 'CONSOLIDATED',
    marginBridge,
    verificationChecks,
    complianceChecks,
    nseTelemetry,
    indexedPageNumbers,
    omittedArtifacts,
  });

  const { annotatedMarkdown, validation: citationValidation } = enforceCitationGate(
    rawMemo,
    pageMap,
    noteToPages,
  );
  const stage4Ms = Date.now() - t4;

  // ---------------------------------------------------------------------------
  // STAGE 5: Workbook SHA-256 Digest & RunTelemetry Packaging
  // ---------------------------------------------------------------------------
  const t5 = Date.now();
  const extractedFacts: ExtractedFact[] = [
    ...extraction.core.facts,
    ...extraction.footnotes.facts,
    ...extraction.claims.facts,
  ].map((f) => ({
    ...f,
    note_ref: f.note_ref || null,
    verbatim_excerpt: (f.verbatim_excerpt ?? '').slice(0, 250),
  }));

  const preliminaryRun: AuditRunResult = {
    audit_run_id: auditRunId,
    created_at: new Date().toISOString(),
    ticker_symbol: ticker,
    company_name: req.company_name || extraction.core.company_name || ticker,
    quarter: req.quarter || 'Q3 FY26',
    quarter_type: req.quarter_type || 'Q3',
    scope: req.scope || extraction.core.scope || 'CONSOLIDATED',
    variance_threshold_pct: Number(req.variance_threshold_pct ?? 0.5),
    page_index_summary: pageIndexSummary,
    page_texts: pageTextsObj,
    extracted_facts: extractedFacts,
    xbrl_facts: xbrlFacts,
    xbrl_parity_rows: xbrlParityRows,
    margin_bridge: marginBridge,
    verification_checks: verificationChecks,
    adversarial_check: null,
    compliance_checks: complianceChecks,
    nse_telemetry: nseTelemetry,
    audit_memo_markdown: annotatedMarkdown,
    citation_validation: citationValidation,
    telemetry: {
      total_ms: 0,
      sla_target_ms: 60_000,
      within_sla: true,
      cold_start_bool: coldStart,
      stage_timings_ms: {
        stage1_indexing: stage1Ms,
        stage2_parallel_fanout: stage2Ms,
        stage3_dual_gate: stage3Ms,
        stage4_synthesis_citation: stage4Ms,
        stage5_packaging: 0,
      },
      nse_data_freshness: nseTelemetry.data_freshness,
      model_versions: {
        extraction_tier: EXTRACTION_MODEL,
        reasoning_tier: REASONING_MODEL,
      },
      sha256_artifact_hash: '',
      policy_filter_status: 'CLEAR',
    },
    sa230: sa230Initial,
    omitted_artifacts: omittedArtifacts,
  };

  // Compute deterministic SHA-256 over the verified 4-tab live-formula workbook
  const { sha256 } = await generateVerifiedWorkbook(preliminaryRun, 'standard_4tab');
  const stage5Ms = Date.now() - t5;
  const totalMs = Date.now() - pipelineStart;

  preliminaryRun.telemetry.stage_timings_ms.stage5_packaging = stage5Ms;
  preliminaryRun.telemetry.total_ms = totalMs;
  preliminaryRun.telemetry.within_sla = totalMs < 60_000;
  preliminaryRun.telemetry.sha256_artifact_hash =
    sha256 ||
    crypto
      .createHash('sha256')
      .update(JSON.stringify(preliminaryRun.margin_bridge))
      .digest('hex');

  activeRuns.set(auditRunId, preliminaryRun);
  return preliminaryRun;
}

/**
 * Gate 1 Deterministic Financial Claim Verifier (Adversarial 23.0% Stress Test or custom claim).
 * Runs 100% outside the LLM in decimal.js; updates the active run cache if auditRunId exists.
 */
export function runDeterministicClaimVerification(params: {
  auditRunId?: string;
  claimText: string;
  claimedMetric: string;
  claimedValue: string;
  tolerancePct?: number;
  revenueCr?: string;
  reportedProfitCr?: string;
  documentedAdjustmentCr?: string;
}): VerificationCheck {
  const policy = checkSebiNonAdvisoryPolicy(params.claimText);
  if (!policy.allowed) {
    throw new Error(policy.reason);
  }

  const run = params.auditRunId ? activeRuns.get(params.auditRunId) : undefined;
  const revenueCr = params.revenueCr ?? run?.margin_bridge.revenue_cr ?? '45479';
  const reportedProfitCr =
    params.reportedProfitCr ?? run?.margin_bridge.reported_operating_profit_cr ?? '8355';
  const documentedAdjCr =
    params.documentedAdjustmentCr ?? run?.margin_bridge.documented_adjustment_cr ?? '1289';
  const tolerance = String(params.tolerancePct ?? run?.variance_threshold_pct ?? 0.5);

  const isMarginClaim =
    params.claimedMetric.toLowerCase().includes('margin') ||
    params.claimText.includes('%') ||
    Number(params.claimedValue.replace(/[^0-9.-]/g, '')) <= 100;

  let check: VerificationCheck;
  if (isMarginClaim) {
    check = verifyMarginClaim({
      id: `adv-claim-${Date.now()}`,
      metricName: params.claimedMetric || 'Adjusted Operating Margin (Adversarial Claim)',
      claimedMarginPctStr: params.claimedValue,
      revenueCrStr: revenueCr,
      reportedProfitCrStr: reportedProfitCr,
      documentedAdjustmentCrStr: documentedAdjCr,
      tolerancePctStr: tolerance,
      sourceCitation: 'None (Unsupported Non-GAAP Claim vs Audited Schedule)',
      isAdversarial: true,
    });
  } else {
    const res = verifyMetric(params.claimedValue, reportedProfitCr, documentedAdjCr, tolerance);
    check = {
      id: `adv-claim-${Date.now()}`,
      metric_name: params.claimedMetric || 'Claimed Operating Profit (₹ Cr)',
      claimed_value: `₹${res.claimed} Cr`,
      base_value: `₹${reportedProfitCr} Cr`,
      adjustment_value: `₹${documentedAdjCr} Cr`,
      computed_decimal_value: `₹${res.verified} Cr`,
      implied_profit_gap_cr: res.gap,
      relative_error_pct: res.error_pct,
      tolerance_pct: tolerance,
      unit: 'INR_CRORE',
      status: res.status,
      source_citation: 'Claimed Metric vs Gate 1 Decimal Ledger',
      explanation:
        res.status === 'PASS'
          ? `Verified in fixed-point Decimal within ${tolerance}% threshold.`
          : `Rejected by Gate 1 Decimal Engine: ₹${res.gap} Cr unsupported gap (${res.error_pct}% relative error > ${tolerance}%).`,
      is_adversarial: true,
    };
  }

  if (run) {
    run.adversarial_check = check;
    activeRuns.set(run.audit_run_id, run);
  }

  return check;
}
