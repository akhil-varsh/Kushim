import Decimal from 'decimal.js';
import type {
  FinancialScope,
  MarginBridgeSummary,
  MonetaryUnit,
  VerificationCheck,
  VerificationStatus,
} from '../src/types/kushim.ts';

// Configure fixed-point precision and ROUND_HALF_UP matching Python decimal.Decimal
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export interface DecimalMetricResult {
  claimed: string;
  verified: string;
  gap: string;
  error_pct: string;
  status: VerificationStatus;
}

const ABSENT_NUMERIC_TOKENS = new Set([
  '',
  '-',
  '–',
  '—',
  '--',
  'nil',
  'n/a',
  'na',
  'n.a.',
  'none',
  'null',
  'undefined',
  'not applicable',
  'not available',
  'unavailable',
]);

/**
 * Normalizes a raw extracted numeric input by stripping currency symbols, commas,
 * percent signs, crore/lakh labels, and whitespace, and converting accounting
 * parentheses `(1,289.50)` into signed strings `-1289.50`.
 * Returns `null` for empty/absent placeholders (`""`, `null`, `undefined`, `"-"`, `"—"`, `"Nil"`, `"N/A"`).
 */
export function sanitizeNumericString(
  input: string | number | null | undefined,
): string | null {
  if (input === null || input === undefined) {
    return null;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return String(input);
  }

  const trimmed = input.trim();
  if (!trimmed || ABSENT_NUMERIC_TOKENS.has(trimmed.toLowerCase())) {
    return null;
  }

  let normalized = trimmed;

  // Handle accounting parentheses negative format e.g. "(1,289.50)" or "(₹ 1,289 Cr)"
  let isAccountingNegative = false;
  if (normalized.startsWith('(') && normalized.endsWith(')')) {
    isAccountingNegative = true;
    normalized = normalized.slice(1, -1).trim();
  }

  // Strip currency markers, unit suffixes, commas, percent signs, multiple markers, and spaces
  normalized = normalized
    .replace(/\b(?:inr|rs\.?|crores?|cr\.?|lakhs?|lacs?)\b/gi, '')
    .replace(/[₹,\s%x]/gi, '')
    .replace(/[−–—]/g, '-')
    .trim();

  if (!normalized || ABSENT_NUMERIC_TOKENS.has(normalized.toLowerCase())) {
    return null;
  }

  if (isAccountingNegative && !normalized.startsWith('-') && !normalized.startsWith('+')) {
    normalized = `-${normalized}`;
  }

  if (!/^[+-]?\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }

  return normalized;
}

/**
 * Safely parses an optional numeric value into a fixed-point `Decimal`, returning `null`
 * when the value is empty, absent, or non-numeric. Never passes `""` into `new Decimal()`.
 */
export function parseOptionalDecimal(
  input: string | number | null | undefined,
): Decimal | null {
  const cleaned = sanitizeNumericString(input);
  if (cleaned === null) return null;
  try {
    return new Decimal(cleaned);
  } catch {
    return null;
  }
}

/**
 * Parses a required baseline numeric field into a fixed-point `Decimal`.
 * Throws a clear error identifying the exact field name and raw extracted string if invalid.
 */
export function parseRequiredDecimal(
  input: string | number | null | undefined,
  fieldName: string,
): Decimal {
  const cleaned = sanitizeNumericString(input);
  if (cleaned === null) {
    throw new Error(
      `Invalid numeric value for required field "${fieldName}" in fixed-point Decimal parser: raw value=${JSON.stringify(input ?? null)}`,
    );
  }
  try {
    return new Decimal(cleaned);
  } catch {
    throw new Error(
      `Invalid numeric value for required field "${fieldName}" in fixed-point Decimal parser: raw value=${JSON.stringify(input ?? null)}`,
    );
  }
}

export function cleanNumericString(
  input: string | number | null | undefined,
  fieldName = 'value',
): string {
  const cleaned = sanitizeNumericString(input);
  if (cleaned === null) {
    throw new Error(
      `Invalid numeric value for required field "${fieldName}" in fixed-point Decimal parser: raw value=${JSON.stringify(input ?? null)}`,
    );
  }
  return cleaned;
}

/**
 * Exact TypeScript decimal.js equivalent of Kushim Section 7.2 Python Decimal verify_metric().
 * Strictly executes outside the LLM with fixed-point arithmetic and 0.5% default tolerance.
 */
export function verifyMetric(
  claimedStr: string | number | null | undefined,
  baseStr: string | number | null | undefined,
  adjustmentStr: string | number | null | undefined = '0.0',
  toleranceStr: string | number | null | undefined = '0.5',
): DecimalMetricResult {
  const base = parseRequiredDecimal(baseStr, 'base_value');
  const adj = parseOptionalDecimal(adjustmentStr) ?? new Decimal(0);
  const tolerance = parseOptionalDecimal(toleranceStr) ?? new Decimal('0.5');
  const verifiedSum = base.plus(adj);

  // If no external claimed figure was provided, treat the verified statutory sum as the baseline
  const claimed = parseOptionalDecimal(claimedStr) ?? verifiedSum;
  const absDiff = claimed.minus(verifiedSum).abs();

  let relativeError: Decimal;
  if (claimed.isZero()) {
    relativeError = absDiff.isZero() ? new Decimal(0) : new Decimal(100);
  } else {
    relativeError = absDiff.dividedBy(claimed.abs()).times(100);
  }

  const status: VerificationStatus = relativeError.lte(tolerance)
    ? 'PASS'
    : 'FLAG_VARIANCE';

  return {
    claimed: claimed.toFixed(2),
    verified: verifiedSum.toFixed(2),
    gap: absDiff.toFixed(2),
    error_pct: relativeError.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
    status,
  };
}

/**
 * Verifies a claimed operating/adjusted margin percentage against audited revenue,
 * reported operating profit, and documented footnote adjustments.
 * Computes exact implied required profit, rupee gap in ₹ crore, and relative error %.
 */
export function verifyMarginClaim(params: {
  id: string;
  metricName: string;
  claimedMarginPctStr: string | number | null | undefined;
  revenueCrStr: string | number | null | undefined;
  reportedProfitCrStr: string | number | null | undefined;
  documentedAdjustmentCrStr?: string | number | null | undefined;
  tolerancePctStr?: string | number | null | undefined;
  sourceCitation: string;
  isAdversarial?: boolean;
}): VerificationCheck {
  const tolerance = parseOptionalDecimal(params.tolerancePctStr) ?? new Decimal('0.5');
  const revenue = parseRequiredDecimal(params.revenueCrStr, 'revenue_from_operations_cr');
  const reportedProfit = parseRequiredDecimal(
    params.reportedProfitCrStr,
    'reported_operating_profit_cr',
  );
  const documentedAdj = parseOptionalDecimal(params.documentedAdjustmentCrStr) ?? new Decimal(0);

  const verifiedAdjustedProfit = reportedProfit.plus(documentedAdj);
  const verifiedMarginPct = revenue.isZero()
    ? new Decimal(0)
    : verifiedAdjustedProfit.dividedBy(revenue).times(100);

  const parsedClaimedMargin = parseOptionalDecimal(params.claimedMarginPctStr);

  // For adversarial/explicit checks, an unparseable claim is an error; for pipeline checks with no
  // uploaded transcript/non-GAAP claim, verify directly against the statutory PDF margin baseline.
  if (parsedClaimedMargin === null && params.isAdversarial) {
    parseRequiredDecimal(params.claimedMarginPctStr, 'claimed_margin_pct');
  }

  const hasExternalClaim = parsedClaimedMargin !== null;
  const claimedMargin = parsedClaimedMargin ?? verifiedMarginPct;

  // Implied profit required to substantiate the claimed margin %
  const impliedProfit = revenue.times(claimedMargin).dividedBy(100);
  const profitGap = impliedProfit.minus(verifiedAdjustedProfit);
  const absGap = profitGap.abs();

  const relativeErrorPct = !hasExternalClaim
    ? new Decimal(0)
    : impliedProfit.isZero()
      ? absGap.isZero()
        ? new Decimal(0)
        : new Decimal(100)
      : absGap.dividedBy(impliedProfit.abs()).times(100);

  const status: VerificationStatus = relativeErrorPct.lte(tolerance)
    ? 'PASS'
    : 'FLAG_VARIANCE';

  const signedGap = profitGap.gte(0)
    ? `+${profitGap.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)}`
    : profitGap.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

  const explanation = !hasExternalClaim
    ? `Verified directly against uploaded PDF statutory schedule in fixed-point Decimal: ₹${reportedProfit.toFixed(2)} Cr + ₹${documentedAdj.toFixed(2)} Cr = ₹${verifiedAdjustedProfit.toFixed(2)} Cr (${verifiedMarginPct.toDecimalPlaces(3).toFixed(3)}% on ₹${revenue.toFixed(2)} Cr revenue). No separate non-GAAP transcript claim uploaded.`
    : status === 'PASS'
      ? `Verified in fixed-point Decimal: ₹${reportedProfit.toFixed(2)} Cr + ₹${documentedAdj.toFixed(2)} Cr = ₹${verifiedAdjustedProfit.toFixed(2)} Cr (${verifiedMarginPct.toDecimalPlaces(3).toFixed(3)}% vs claimed ${claimedMargin.toFixed(2)}%, relative error ${relativeErrorPct.toDecimalPlaces(2).toFixed(2)}% <= ${tolerance.toFixed(2)}%).`
      : `Rejected by Gate 1 Decimal Engine: Claimed ${claimedMargin.toFixed(2)}% margin implies ₹${impliedProfit.toDecimalPlaces(2).toFixed(2)} Cr operating profit vs ₹${verifiedAdjustedProfit.toDecimalPlaces(2).toFixed(2)} Cr verified (${signedGap} Cr unsupported gap; ${relativeErrorPct.toDecimalPlaces(2).toFixed(2)}% relative error > ${tolerance.toFixed(2)}% threshold).`;

  return {
    id: params.id,
    metric_name: params.metricName,
    claimed_value: hasExternalClaim
      ? `${claimedMargin.toDecimalPlaces(2).toFixed(2)}% (Implied ₹${impliedProfit.toDecimalPlaces(2).toFixed(2)} Cr)`
      : `${verifiedMarginPct.toDecimalPlaces(2).toFixed(2)}% (Reported PDF Baseline)`,
    base_value: `₹${reportedProfit.toDecimalPlaces(2).toFixed(2)} Cr`,
    adjustment_value: `₹${documentedAdj.toDecimalPlaces(2).toFixed(2)} Cr`,
    computed_decimal_value: `${verifiedMarginPct.toDecimalPlaces(3).toFixed(3)}% (₹${verifiedAdjustedProfit.toDecimalPlaces(2).toFixed(2)} Cr)`,
    implied_profit_gap_cr: hasExternalClaim ? signedGap : '0.00',
    relative_error_pct: relativeErrorPct.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
    tolerance_pct: tolerance.toFixed(2),
    unit: 'PERCENT',
    status,
    source_citation: params.sourceCitation,
    explanation,
    is_adversarial: params.isAdversarial ?? false,
  };
}

/**
 * Builds the deterministic statutory-to-adjusted margin bridge in fixed-point Decimal.
 * Gracefully handles absent adjustments (defaults to 0.00) and absent external margin claims
 * (uses verified statutory/adjusted margin and marks Gate 1 PASS).
 */
export function computeMarginBridge(params: {
  revenueCrStr: string | number | null | undefined;
  reportedProfitCrStr: string | number | null | undefined;
  documentedAdjustmentCrStr?: string | number | null | undefined;
  claimedAdjustedMarginPctStr?: string | number | null | undefined;
  adjustmentLabel?: string | null;
  adjustmentNoteRef?: string | null;
  tolerancePctStr?: string | number | null | undefined;
}): MarginBridgeSummary {
  const rev = parseRequiredDecimal(params.revenueCrStr, 'revenue_from_operations_cr');
  const rep = parseRequiredDecimal(params.reportedProfitCrStr, 'reported_operating_profit_cr');
  const adj = parseOptionalDecimal(params.documentedAdjustmentCrStr) ?? new Decimal(0);
  const tol = parseOptionalDecimal(params.tolerancePctStr) ?? new Decimal('0.5');

  const repMargin = rev.isZero() ? new Decimal(0) : rep.dividedBy(rev).times(100);
  const adjProfit = rep.plus(adj);
  const adjMargin = rev.isZero() ? new Decimal(0) : adjProfit.dividedBy(rev).times(100);
  const deltaBps = adjMargin.minus(repMargin).times(100);

  const parsedClaimed = parseOptionalDecimal(params.claimedAdjustedMarginPctStr);
  const claimed = parsedClaimed ?? adjMargin;

  const impliedProfit = rev.times(claimed).dividedBy(100);
  const relErr =
    parsedClaimed === null || impliedProfit.isZero()
      ? new Decimal(0)
      : impliedProfit.minus(adjProfit).abs().dividedBy(impliedProfit.abs()).times(100);

  const hasAdjustment = !adj.isZero();

  return {
    revenue_cr: rev.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    reported_operating_profit_cr: rep.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    reported_margin_pct: repMargin.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3),
    documented_adjustment_cr: adj.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    adjustment_label:
      params.adjustmentLabel?.trim() ||
      (hasAdjustment ? 'Documented Footnote Adjustment' : 'No Exceptional Adjustment (Reported Base)'),
    adjustment_note_ref:
      params.adjustmentNoteRef?.trim() || (hasAdjustment ? 'Footnote Schedule' : 'Statutory P&L'),
    verified_adjusted_profit_cr: adjProfit.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    verified_adjusted_margin_pct: adjMargin.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3),
    margin_delta_bps: deltaBps.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0),
    claimed_adjusted_margin_pct: claimed.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    bridge_status: relErr.lte(tol) ? 'PASS' : 'FLAG_VARIANCE',
  };
}

/**
 * Normalizes INR monetary units (crore, lakh, absolute INR) into ₹ Crore using exact Decimal division.
 */
export function normalizeToCrore(valueStr: string, unit: MonetaryUnit): string {
  const val = parseRequiredDecimal(valueStr, 'monetary_value');
  if (unit === 'INR_CRORE') return val.toDecimalPlaces(4).toFixed(4);
  if (unit === 'INR_LAKH') return val.dividedBy(100).toDecimalPlaces(4).toFixed(4);
  if (unit === 'ABSOLUTE_INR') return val.dividedBy('10000000').toDecimalPlaces(4).toFixed(4);
  return val.toFixed(4);
}

/**
 * Deterministic scope consistency invariant (CONSOLIDATED vs STANDALONE).
 */
export function verifyScopeConsistency(
  expectedScope: FinancialScope,
  comparedScopes: FinancialScope[],
): { ok: boolean; mismatches: FinancialScope[] } {
  const mismatches = comparedScopes.filter((s) => s !== expectedScope);
  return { ok: mismatches.length === 0, mismatches };
}

/**
 * Deterministic Q4 balancing figure identity check: Audited FY - Published YTD Q3 == Q4.
 */
export function verifyQ4BalancingIdentity(
  auditedFyStr: string,
  publishedYtdQ3Str: string,
  reportedQ4Str: string,
): { balanced: boolean; expectedQ4: string; imbalanceCr: string } {
  const fy = parseRequiredDecimal(auditedFyStr, 'audited_fy_revenue_cr');
  const ytd3 = parseRequiredDecimal(publishedYtdQ3Str, 'ytd_q3_revenue_cr');
  const q4 = parseRequiredDecimal(reportedQ4Str, 'reported_q4_revenue_cr');
  const expectedQ4 = fy.minus(ytd3);
  const imbalance = q4.minus(expectedQ4);
  return {
    balanced: imbalance.abs().lte(new Decimal('0.01')),
    expectedQ4: expectedQ4.toDecimalPlaces(2).toFixed(2),
    imbalanceCr: imbalance.toDecimalPlaces(2).toFixed(2),
  };
}

/**
 * Computes Reported P/E, Adjusted P/E, and Spread vs Index P/E using exact Decimal.
 * Gracefully skips missing/empty optional EPS or index multiples instead of throwing.
 */
export function computeValuationMultiples(params: {
  ltpStr: string | null | undefined;
  reportedEpsAnnualizedStr: string | null | undefined;
  adjustedEpsAnnualizedStr: string | null | undefined;
  indexPeStr: string | null | undefined;
}): {
  reportedPe: string | null;
  adjustedPe: string | null;
  spreadVsIndex: string | null;
} {
  const ltp = parseOptionalDecimal(params.ltpStr);
  if (!ltp || ltp.lte(0)) {
    return { reportedPe: null, adjustedPe: null, spreadVsIndex: null };
  }

  let reportedPe: string | null = null;
  let adjustedPe: string | null = null;
  let spreadVsIndex: string | null = null;

  const repEps = parseOptionalDecimal(params.reportedEpsAnnualizedStr);
  if (repEps && !repEps.isZero()) {
    reportedPe = ltp.dividedBy(repEps).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
  }

  const adjEps = parseOptionalDecimal(params.adjustedEpsAnnualizedStr) ?? repEps;
  if (adjEps && !adjEps.isZero()) {
    const adjPeDec = ltp.dividedBy(adjEps);
    adjustedPe = adjPeDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    const idxPe = parseOptionalDecimal(params.indexPeStr);
    if (idxPe) {
      const diff = adjPeDec.minus(idxPe);
      spreadVsIndex = `${diff.gte(0) ? '+' : ''}${diff.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)}x`;
    }
  }

  return { reportedPe, adjustedPe, spreadVsIndex };
}
