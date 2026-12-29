export type FinancialScope = 'CONSOLIDATED' | 'STANDALONE';
export type MonetaryUnit = 'INR_CRORE' | 'INR_LAKH' | 'ABSOLUTE_INR' | 'PERCENT' | 'INR_PER_SHARE';
export type QuarterType = 'Q1' | 'Q2' | 'Q3' | 'Q4_FY';
export type ComplianceFramework = 'SEBI_LODR' | 'IND_AS' | 'MCA_SCH_III' | 'ICDR_DRHP';

export type VerificationStatus = 'PASS' | 'FLAG_VARIANCE' | 'NEEDS_REVIEW';
export type ComplianceStatus = 'PASS' | 'FAIL' | 'NOT_APPLICABLE';

export interface AuditRunRequest {
  ticker_symbol: string;
  company_name?: string;
  quarter: string;
  quarter_type: QuarterType;
  scope: FinancialScope;
  variance_threshold_pct: number;
  compliance_frameworks: ComplianceFramework[];
  use_infosys_benchmark?: boolean;
  filing_text?: string;
  call_text?: string;
  xbrl_xml?: string;
  press_release_text?: string;
  investor_deck_text?: string;
}

export interface PageCoordinateEntry {
  page_number: number;
  char_count: number;
  detected_notes: string[];
  preview_excerpt: string;
}

export interface ExtractedFact {
  metric_name: string;
  value_str: string;
  unit: MonetaryUnit;
  period: string;
  scope: FinancialScope;
  source_doc: 'FILING_PDF' | 'FOOTNOTES' | 'EARNINGS_CALL' | 'PRESS_RELEASE' | 'XBRL_XML' | 'INVESTOR_DECK';
  page_number: number | null;
  note_ref: string | null;
  verbatim_excerpt: string;
  confidence: number;
}

export interface ParsedXbrlFact {
  tag: string;
  label: string;
  raw_value: string;
  normalized_crore: string;
  decimals_attr: string | null;
  context_ref: string | null;
  unit_ref: string | null;
  is_absolute_rupee: boolean;
}

export interface XbrlParityRow {
  metric: string;
  pdf_value_cr: string;
  xbrl_value_cr: string | null;
  press_release_value_cr: string | null;
  deck_value_cr: string | null;
  delta_cr: string;
  status: 'PASS' | 'FAIL';
  note: string;
}

export interface VerificationCheck {
  id: string;
  metric_name: string;
  claimed_value: string;
  base_value: string;
  adjustment_value: string;
  computed_decimal_value: string;
  implied_profit_gap_cr: string;
  relative_error_pct: string;
  tolerance_pct: string;
  unit: MonetaryUnit;
  status: VerificationStatus;
  source_citation: string;
  explanation: string;
  is_adversarial?: boolean;
}

export interface ComplianceRuleCheck {
  rule_id: string;
  title: string;
  framework: ComplianceFramework | 'SA_230';
  circular_ref: string;
  effective_date: string;
  status: ComplianceStatus;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  missing_section: string | null;
  verbatim_clause: string;
  deterministic_finding: string;
  suggested_fix_note: string;
}

export interface NsePeerSnapshot {
  symbol: string;
  company_name?: string;
  ltp?: string | null;
  change_pct?: string | null;
  pe_ratio?: string | null;
  volume?: string | null;
  raw?: Record<string, unknown>;
}

export interface NseCorporateAction {
  symbol: string;
  subject: string;
  ex_date: string;
  record_date?: string;
  series?: string;
}

export interface NseHistoryPoint {
  date: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
}

export interface NseToolCallTrace {
  server: 'bhavcopy' | 'cmmkt';
  tool: string;
  duration_ms: number;
  ok: boolean;
  error?: string;
}

export interface NseMarketTelemetry {
  ticker: string;
  status: 'LIVE' | 'PARTIAL' | 'ERROR';
  fetched_at: string;
  timeout_ms: number;
  data_freshness: string;
  ltp_inr: string | null;
  day_change_inr: string | null;
  day_change_pct: string | null;
  week_52_high: string | null;
  week_52_low: string | null;
  index_name: string;
  index_pe: string | null;
  audited_reported_eps_annualized: string | null;
  audited_adjusted_eps_annualized: string | null;
  reported_pe: string | null;
  adjusted_pe: string | null;
  pe_spread_vs_index: string | null;
  earnings_window_history: NseHistoryPoint[];
  volume_analysis_summary: string | null;
  corporate_actions: NseCorporateAction[];
  peers: NsePeerSnapshot[];
  tool_traces: NseToolCallTrace[];
  error_message?: string;
  disclaimer: string;
}

export interface CitationValidationSummary {
  total_citations_found: number;
  verified_count: number;
  unverified_count: number;
  verified_tokens: string[];
  unverified_tokens: string[];
}

export interface RunTelemetry {
  total_ms: number;
  sla_target_ms: number;
  within_sla: boolean;
  cold_start_bool: boolean;
  stage_timings_ms: {
    stage1_indexing: number;
    stage2_parallel_fanout: number;
    stage3_dual_gate: number;
    stage4_synthesis_citation: number;
    stage5_packaging: number;
  };
  nse_data_freshness: string;
  model_versions: {
    extraction_tier: string;
    reasoning_tier: string;
  };
  sha256_artifact_hash: string;
  policy_filter_status: 'CLEAR' | 'BLOCKED';
}

export interface MarginBridgeSummary {
  revenue_cr: string;
  reported_operating_profit_cr: string;
  reported_margin_pct: string;
  documented_adjustment_cr: string;
  adjustment_label: string;
  adjustment_note_ref: string;
  verified_adjusted_profit_cr: string;
  verified_adjusted_margin_pct: string;
  margin_delta_bps: string;
  claimed_adjusted_margin_pct: string;
  bridge_status: VerificationStatus;
}

export interface SA230LockState {
  wormLocked: boolean;
  lockedAt: string | null;
  lockExpiresAt: string | null;
  preparerName: string;
  reviewerName: string;
  udin: string;
  ownerUid?: string;
  ownerEmail?: string;
  firestoreDocId?: string;
}

export interface SA230SignOffEvent {
  id: string;
  auditRunId: string;
  eventType: 'INITIAL_SEAL' | 'CONTEMPORANEOUS_JUSTIFICATION';
  actorUid: string;
  actorName: string;
  actorEmail: string;
  udin: string;
  justificationNote: string;
  createdAt: string;
}

export interface AuditRunResult {
  audit_run_id: string;
  created_at: string;
  ticker_symbol: string;
  company_name: string;
  quarter: string;
  quarter_type: QuarterType;
  scope: FinancialScope;
  variance_threshold_pct: number;
  page_index_summary: PageCoordinateEntry[];
  page_texts: Record<string, string>;
  extracted_facts: ExtractedFact[];
  xbrl_facts: ParsedXbrlFact[];
  xbrl_parity_rows: XbrlParityRow[];
  margin_bridge: MarginBridgeSummary;
  verification_checks: VerificationCheck[];
  adversarial_check: VerificationCheck | null;
  compliance_checks: ComplianceRuleCheck[];
  nse_telemetry: NseMarketTelemetry;
  audit_memo_markdown: string;
  citation_validation: CitationValidationSummary;
  telemetry: RunTelemetry;
  sa230: SA230LockState;
  omitted_artifacts: string[];
}

export interface McpToolSchema {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpResourceDescriptor {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}
