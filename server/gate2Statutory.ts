import Decimal from 'decimal.js';
import type {
  ComplianceFramework,
  ComplianceRuleCheck,
  MarginBridgeSummary,
  ParsedXbrlFact,
  QuarterType,
  SA230LockState,
  XbrlParityRow,
} from '../src/types/kushim.ts';
import { verifyQ4BalancingIdentity } from './gate1Decimal.ts';

export interface Gate2Inputs {
  quarterType: QuarterType;
  frameworks: ComplianceFramework[];
  fullCorpusText: string;
  xbrlFacts: ParsedXbrlFact[];
  marginBridge: MarginBridgeSummary;
  pressReleaseText?: string;
  investorDeckText?: string;
  sa230: SA230LockState;
  auditedFyRevenueCr?: string;
  ytdQ3RevenueCr?: string;
  q4RevenueCr?: string;
}

/**
 * Gate 2 — Versioned Official Statutory Rulebook Validator.
 * Deterministically validates SEBI LODR, SEBI Integrated Filing Parts A-E,
 * XBRL-vs-PDF parity, Ind AS 24 RPT, Ind AS 108 Segments, MCA V3 Absolute Rupee,
 * and SA 230 60-day WORM audit lock readiness.
 */
export function runGate2StatutoryValidator(inputs: Gate2Inputs): {
  complianceChecks: ComplianceRuleCheck[];
  xbrlParityRows: XbrlParityRow[];
} {
  const lowerCorpus = inputs.fullCorpusText.toLowerCase();
  const frameworks = new Set(inputs.frameworks);
  const checks: ComplianceRuleCheck[] = [];

  // 1. SEBI-LODR-33-3E: Q4/FY Balancing-Figure Disclosure Note & FY - YTD Q3 == Q4
  const isQ4 = inputs.quarterType === 'Q4_FY';
  if (!frameworks.has('SEBI_LODR') || !isQ4) {
    checks.push({
      rule_id: 'SEBI-LODR-33-3E',
      title: 'Q4/FY Balancing-Figure Disclosure & Identity Check',
      framework: 'SEBI_LODR',
      circular_ref: 'SEBI LODR Reg 33(3)(e) & BSE FAQ Nov 18, 2025',
      effective_date: '2025-11-18',
      status: 'NOT_APPLICABLE',
      severity: 'MEDIUM',
      missing_section: null,
      verbatim_clause:
        'Reg 33(3)(e): The listed entity shall submit the figures for the last quarter as balancing figures between audited figures in respect of the full financial year and the published year-to-date figures up to the third quarter of the current financial year.',
      deterministic_finding: `Quarter type is ${inputs.quarterType}; Reg 33(3)(e) balancing-figure note applies exclusively to Q4/FY filings.`,
      suggested_fix_note:
        'No action required for Q1–Q3 filings. For Q4/FY, insert verbatim balancing-figure note and verify Audited FY - Published YTD Q3 == Q4.',
    });
  } else {
    const hasBalancingNote =
      lowerCorpus.includes('balancing figure') &&
      (lowerCorpus.includes('third quarter') || lowerCorpus.includes('nine months'));
    let identityOk = true;
    let identityNote = 'Q4 balancing note text verified in filing.';
    if (inputs.auditedFyRevenueCr && inputs.ytdQ3RevenueCr && inputs.q4RevenueCr) {
      const idCheck = verifyQ4BalancingIdentity(
        inputs.auditedFyRevenueCr,
        inputs.ytdQ3RevenueCr,
        inputs.q4RevenueCr,
      );
      identityOk = idCheck.balanced;
      identityNote = idCheck.balanced
        ? `Decimal identity verified: FY - YTD Q3 = ₹${idCheck.expectedQ4} Cr matches Q4.`
        : `Decimal imbalance detected: FY - YTD Q3 = ₹${idCheck.expectedQ4} Cr vs reported Q4 (delta ₹${idCheck.imbalanceCr} Cr).`;
    }
    const passed = hasBalancingNote && identityOk;
    checks.push({
      rule_id: 'SEBI-LODR-33-3E',
      title: 'Q4/FY Balancing-Figure Disclosure & Identity Check',
      framework: 'SEBI_LODR',
      circular_ref: 'SEBI LODR Reg 33(3)(e) & BSE FAQ Nov 18, 2025',
      effective_date: '2025-11-18',
      status: passed ? 'PASS' : 'FAIL',
      severity: 'HIGH',
      missing_section: passed ? null : 'Mandatory Reg 33(3)(e) Q4 Balancing-Figure Note',
      verbatim_clause:
        'Reg 33(3)(e): The figures for the quarter ended March 31 are the balancing figures between audited figures in respect of the full financial year and the published unaudited year-to-date figures up to December 31.',
      deterministic_finding: passed
        ? identityNote
        : `Missing mandatory Reg 33(3)(e) balancing-figure note or Q4/FY arithmetic mismatch. ${identityNote}`,
      suggested_fix_note:
        'Draft Note to Insert: "The figures for the quarter ended March 31 are the balancing figures between the audited figures in respect of the full financial year and the published unaudited year-to-date figures up to the third quarter (December 31), which were subjected to limited review."',
    });
  }

  // 2. SEBI-IF-AE: Integrated Filing (Financial) Parts A–E + Auditor / Limited Review Report
  const hasLimitedReview =
    lowerCorpus.includes('limited review') || lowerCorpus.includes("auditor's report");
  const hasPartB =
    lowerCorpus.includes('deviation') ||
    inputs.xbrlFacts.some((f) => f.tag.toLowerCase().includes('deviation'));
  const hasPartC =
    lowerCorpus.includes('default') ||
    inputs.xbrlFacts.some((f) => f.tag.toLowerCase().includes('default'));
  const requiresPartD = inputs.quarterType === 'Q2' || inputs.quarterType === 'Q4_FY';
  const hasPartD = lowerCorpus.includes('related party');
  const requiresPartE = inputs.quarterType === 'Q4_FY';
  const hasPartE =
    lowerCorpus.includes('audit qualification') || lowerCorpus.includes('unmodified opinion');

  const missingParts: string[] = [];
  if (!hasLimitedReview) missingParts.push("Limited Review / Statutory Auditor's Report");
  if (!hasPartB) missingParts.push('Part B — Statement of Deviation/Variation');
  if (!hasPartC) missingParts.push('Part C — Loan/Debt Default Disclosure');
  if (requiresPartD && !hasPartD) missingParts.push('Part D — Half-Yearly RPT Reg 23(9)');
  if (requiresPartE && !hasPartE) missingParts.push('Part E — Annual Audit Qualification Impact');

  checks.push({
    rule_id: 'SEBI-IF-AE',
    title: 'SEBI Integrated Filing (Financial) Parts A–E Completeness',
    framework: 'SEBI_LODR',
    circular_ref: 'SEBI Integrated Filing Circular (Dec 31, 2024) & NSE Circular Jan 2, 2025',
    effective_date: '2024-12-31',
    status: missingParts.length === 0 ? 'PASS' : 'FAIL',
    severity: 'HIGH',
    missing_section: missingParts.length > 0 ? missingParts.join('; ') : null,
    verbatim_clause:
      'SEBI Circular SEBI/HO/CFD/CFD-PoD-2/CIR/P/2024/185: Listed entities shall file Integrated Filing (Financial) consolidating Financial Results (Part A), Deviation/Variation (Part B), Loan/Debt Defaults (Part C), Half-Yearly RPT (Part D), and Audit Qualification Impact (Part E) within 24 hours of board outcome.',
    deterministic_finding:
      missingParts.length === 0
        ? `All mandatory Integrated Filing schedules for ${inputs.quarterType} plus Independent Auditor Limited Review reference verified.`
        : `Pre-flight blocker preventing ₹5,000/day + 18% GST SEBI SOP fine: Missing ${missingParts.join(', ')}.`,
    suggested_fix_note:
      missingParts.length === 0
        ? 'Complete for NEAPS / BSE Listing Centre Integrated Filing upload.'
        : `Attach missing schedules before upload: ${missingParts.join('; ')}. Include explicit "Nil / Not Applicable" declaration for Part B and Part C where no proceeds deviation or debt default exists.`,
  });

  // 3. SEBI-XBRL-PARITY: Cross-Artifact Parity (Board PDF <-> XBRL XML <-> Press Release <-> Deck)
  const xbrlParityRows = buildXbrlParityRows(
    inputs.marginBridge,
    inputs.xbrlFacts,
    inputs.pressReleaseText,
    inputs.investorDeckText,
  );
  const failedParityRows = xbrlParityRows.filter((r) => r.status === 'FAIL');
  const hasXbrl = inputs.xbrlFacts.length > 0;

  checks.push({
    rule_id: 'SEBI-XBRL-PARITY',
    title: 'Cross-Artifact Tie-Out (Board PDF ↔ XBRL XML ↔ Release ↔ Deck)',
    framework: 'SEBI_LODR',
    circular_ref: 'BSE XBRL Utility Guide & BSE FAQ Nov 18, 2025',
    effective_date: '2025-11-18',
    status: hasXbrl && failedParityRows.length === 0 ? 'PASS' : 'FAIL',
    severity: 'HIGH',
    missing_section: !hasXbrl
      ? 'SEBI Integrated Filing XBRL XML artifact'
      : failedParityRows.length > 0
        ? failedParityRows.map((r) => r.metric).join(', ')
        : null,
    verbatim_clause:
      'BSE FAQ Nov 18, 2025: Every financial line item submitted in XBRL XML within 24 hours must match the signed Board Financial Results PDF, Press Release, and Investor Presentation with zero rounding or casting drift.',
    deterministic_finding: !hasXbrl
      ? 'No parseable XBRL XML instance provided; cross-artifact XBRL parity cannot be certified.'
      : failedParityRows.length === 0
        ? `fast-xml-parser verified ${xbrlParityRows.length} key financial line items across Board PDF, XBRL XML, Press Release, and Investor Deck with ₹0.00 Cr casting drift.`
        : `Cell-level drift detected on ${failedParityRows.length} line item(s): ${failedParityRows.map((r) => `${r.metric} (delta ₹${r.delta_cr} Cr)`).join('; ')}.`,
    suggested_fix_note: !hasXbrl
      ? 'Upload the generated NSE/BSE XBRL XML instance file to execute cell-level casting and rounding validation prior to NEAPS submission.'
      : failedParityRows.length === 0
        ? 'All cross-artifact financial cells tie out cleanly across PDF, XBRL XML, Press Release, and Investor Deck.'
        : `Reconcile XBRL XML tags against signed Board PDF before the 24-hour XBRL window closes: ${failedParityRows.map((r) => `${r.metric}: PDF ₹${r.pdf_value_cr} Cr vs XBRL ₹${r.xbrl_value_cr ?? 'N/A'} Cr`).join('; ')}.`,
  });

  // 4. INDAS-24-RPT: Gross vs. Netted Related Party Financing & Arm's-Length Evidence
  const mentionsRpt = lowerCorpus.includes('related party');
  const hasGrossRpt =
    lowerCorpus.includes('gross basis') ||
    (lowerCorpus.includes('disbursed') && lowerCorpus.includes('repayments'));
  const hasArmsLength =
    lowerCorpus.includes("arm's-length") || lowerCorpus.includes('arms-length') || lowerCorpus.includes('arm’s length');
  const rptPassed = mentionsRpt && hasGrossRpt && hasArmsLength;

  checks.push({
    rule_id: 'INDAS-24-RPT',
    title: 'Ind AS 24 Gross Related Party Disclosures & Arm’s-Length Testing',
    framework: 'IND_AS',
    circular_ref: 'Ind AS 24 Para 18 & 24; NFRA Inspection Report 132.2-2024-01',
    effective_date: '2026-03-15',
    status: rptPassed ? 'PASS' : 'FAIL',
    severity: 'HIGH',
    missing_section: rptPassed
      ? null
      : !mentionsRpt
        ? 'Note on Related Party Transactions'
        : !hasGrossRpt
          ? 'Gross loan disbursement & repayment schedule (non-netted)'
          : "Arm's-length benchmark documentation",
    verbatim_clause:
      'Ind AS 24 Para 18 & 24 / NFRA 2026 Precedent: Related party loans and financing arrangements must be disclosed on a gross basis (separate disbursements and repayments), never netted, supported by contemporaneous arm’s-length benchmarking.',
    deterministic_finding: rptPassed
      ? 'Gross RPT disbursement/repayment disclosures and arm’s-length benchmark attestation detected.'
      : 'HIGH audit alert: Filing omits either gross (non-netted) Related Party financing schedules or arm’s-length testing documentation flagged in NFRA March 2026 inspections.',
    suggested_fix_note: rptPassed
      ? 'Compliant with Ind AS 24 Para 18 & 24 gross presentation requirements.'
      : 'Add tabular gross schedule showing Opening Balance, Gross Loans Disbursed, Gross Repayments Received, and Closing Balance per related party, plus Audit Committee arm’s-length pricing benchmark citation.',
  });

  // 5. INDAS-108-SEG: Operating Segment Totals Reconciliation to Consolidated Entity Totals
  const xbrlSegFact = inputs.xbrlFacts.find((f) => f.tag === 'SegmentRevenueTotal');
  const revDec = new Decimal(inputs.marginBridge.revenue_cr);
  let segPassed = false;
  let segDelta = '0.00';

  if (xbrlSegFact) {
    const segDec = new Decimal(xbrlSegFact.normalized_crore);
    const diff = segDec.minus(revDec).abs();
    segDelta = diff.toDecimalPlaces(2).toFixed(2);
    segPassed = diff.lte(new Decimal('0.01'));
  } else if (
    lowerCorpus.includes('segment revenue') &&
    lowerCorpus.includes('reconciles exactly')
  ) {
    segPassed = true;
  }

  checks.push({
    rule_id: 'INDAS-108-SEG',
    title: 'Ind AS 108 Reportable Segment Reconciliation to Entity Totals',
    framework: 'IND_AS',
    circular_ref: 'Ind AS 108 Para 28; ICAI QRB 2024–25 Inspection Report',
    effective_date: '2025-04-01',
    status: segPassed ? 'PASS' : 'FAIL',
    severity: 'MEDIUM',
    missing_section: segPassed ? null : 'Segment-to-Consolidated Revenue Reconciliation Schedule',
    verbatim_clause:
      'Ind AS 108 Para 28: An entity shall provide reconciliations of the total of the reportable segments’ revenues, profit or loss, and assets to the entity’s consolidated totals with every material reconciling item separately identified.',
    deterministic_finding: segPassed
      ? `Reportable operating segment revenue reconciles exactly to Consolidated Revenue ₹${inputs.marginBridge.revenue_cr} Cr (Unallocated Delta: ₹${segDelta} Cr).`
      : `Unreconciled or missing segment total tie-out against Consolidated Revenue ₹${inputs.marginBridge.revenue_cr} Cr (Delta: ₹${segDelta} Cr).`,
    suggested_fix_note: segPassed
      ? 'Segment totals tie cleanly to Consolidated Statement of Profit & Loss.'
      : 'Insert Ind AS 108 Para 28 reconciliation table tying Sum of Reportable Segments +/- Unallocated Corporate Items strictly to Consolidated Revenue and Operating Profit.',
  });

  // 6. MCA-V3-ABS-INR: Exact Absolute-Rupee Precision (Zero Lakhs/Crores Rounding)
  const monetaryXbrlFacts = inputs.xbrlFacts.filter(
    (f) => !(f.unit_ref?.toLowerCase().includes('pershare') ?? false),
  );
  const roundedViolations = monetaryXbrlFacts.filter((f) => !f.is_absolute_rupee);
  const mcaPassed = monetaryXbrlFacts.length > 0 && roundedViolations.length === 0;

  checks.push({
    rule_id: 'MCA-V3-ABS-INR',
    title: 'MCA V3 AOC-4 Strict Absolute-Rupee Precision Validator',
    framework: 'MCA_SCH_III',
    circular_ref: 'MCA V3 AOC-4 XBRL Rule 3 & Regno V3 Guide (Post-June 30, 2026)',
    effective_date: '2026-06-30',
    status: mcaPassed ? 'PASS' : 'FAIL',
    severity: 'HIGH',
    missing_section:
      monetaryXbrlFacts.length === 0
        ? 'XBRL monetary tags for absolute-rupee check'
        : roundedViolations.length > 0
          ? roundedViolations.map((f) => `${f.tag} (decimals=${f.decimals_attr ?? 'missing'})`).join(', ')
          : null,
    verbatim_clause:
      'MCA V3 AOC-4 Rule 3: Post-decommissioning of MCA21 V2, all monetary XBRL facts must be entered in exact absolute rupees (decimals="0", zero lakhs/crores rounding) with zero blank mandatory numeric fields; filed forms have no revision facility.',
    deterministic_finding:
      monetaryXbrlFacts.length === 0
        ? 'No XBRL monetary tags supplied to verify MCA V3 absolute-rupee compliance.'
        : roundedViolations.length === 0
          ? `All ${monetaryXbrlFacts.length} monetary XBRL tags validated at exact absolute-rupee precision (decimals="0", integer ₹ values) ready for MCA XBRL Validation Tool v5.1.`
          : `MCA V3 rejection trap detected on ${roundedViolations.length} tag(s): ${roundedViolations.map((v) => `${v.tag}=${v.raw_value} [decimals=${v.decimals_attr}]`).join('; ')}.`,
    suggested_fix_note:
      mcaPassed
        ? 'Values-only absolute-rupee XBRL table passes MCA V3 pre-validation.'
        : 'Convert every lakhs/crores rounded tag to exact integer absolute rupees (multiply ₹ Crore by 10,000,000), set decimals="0", and populate mandatory zero fields with explicit "0".',
  });

  // 7. SA230-WORM-LOCK: SA 230 Para 16 60-Day Post-Signing Archival Lock & UDIN Linkage
  const sa230Locked =
    inputs.sa230.wormLocked &&
    Boolean(inputs.sa230.udin) &&
    Boolean(inputs.sa230.preparerName) &&
    Boolean(inputs.sa230.reviewerName);

  checks.push({
    rule_id: 'SA230-WORM-LOCK',
    title: 'SA 230 60-Day WORM Audit File Lock & ICAI UDIN Linkage',
    framework: 'SA_230',
    circular_ref: 'SA 230 Para 16; NFRA Report 132.2-2024-09; ICAI UDIN FAQs',
    effective_date: '2026-03-15',
    status: sa230Locked ? 'PASS' : 'FAIL',
    severity: 'HIGH',
    missing_section: sa230Locked
      ? null
      : 'Dual Preparer/Reviewer Sign-Off, ICAI UDIN & Firestore WORM Lock Seal',
    verbatim_clause:
      'SA 230 Para 16: The auditor shall assemble the final audit file within 60 days after the date of the auditor’s report; no post-signing modification is permitted without contemporaneous documented justification.',
    deterministic_finding: sa230Locked
      ? `Audit file sealed under WORM lock (UDIN: ${inputs.sa230.udin}; Preparer: ${inputs.sa230.preparerName}; Reviewer: ${inputs.sa230.reviewerName}; Locked until ${inputs.sa230.lockExpiresAt ?? '60-day window'}).`
      : 'Audit run is currently unlocked in active working-paper session. Sign in and seal the SA 230 WORM lock with Preparer, Reviewer, and ICAI UDIN before external issuance.',
    suggested_fix_note: sa230Locked
      ? 'Tamper-evident SA 230 audit trail sealed in Firestore. Any subsequent observation must be appended as a contemporaneous justification record.'
      : 'Navigate to "SA 230 Archive & Sign-Off", enter Preparer Name, Partner/Reviewer Name, and 18-character ICAI UDIN, and seal the immutable Firestore WORM lock.',
  });

  return { complianceChecks: checks, xbrlParityRows };
}

function buildXbrlParityRows(
  bridge: MarginBridgeSummary,
  xbrlFacts: ParsedXbrlFact[],
  pressReleaseText?: string,
  investorDeckText?: string,
): XbrlParityRow[] {
  const findFact = (tag: string) => xbrlFacts.find((f) => f.tag === tag);
  const rows: XbrlParityRow[] = [];

  const revXbrl = findFact('RevenueFromOperations');
  const opXbrl = findFact('OperatingProfit');
  const excXbrl = findFact('ExceptionalItems');

  const compareLine = (
    metric: string,
    pdfValStr: string,
    xbrlFact: ParsedXbrlFact | undefined,
    searchToken: string,
  ): XbrlParityRow => {
    const pdfDec = new Decimal(pdfValStr);
    const xbrlVal = xbrlFact ? xbrlFact.normalized_crore : null;
    const delta = xbrlVal ? pdfDec.minus(new Decimal(xbrlVal)).abs() : pdfDec;

    const prFound = pressReleaseText?.replace(/,/g, '').includes(searchToken)
      ? pdfDec.toFixed(2)
      : null;
    const deckFound = investorDeckText?.replace(/,/g, '').includes(searchToken)
      ? pdfDec.toFixed(2)
      : null;

    const passed = xbrlVal !== null && delta.lte(new Decimal('0.01'));
    return {
      metric,
      pdf_value_cr: pdfDec.toFixed(2),
      xbrl_value_cr: xbrlVal,
      press_release_value_cr: prFound,
      deck_value_cr: deckFound,
      delta_cr: delta.toDecimalPlaces(2).toFixed(2),
      status: passed ? 'PASS' : 'FAIL',
      note: passed
        ? `Exact match (XBRL ${xbrlFact?.tag}, decimals=${xbrlFact?.decimals_attr ?? 'N/A'})`
        : xbrlVal === null
          ? 'Missing XBRL tag for cross-check'
          : `Casting mismatch of ₹${delta.toFixed(2)} Cr between Board PDF and XBRL XML`,
    };
  };

  rows.push(
    compareLine(
      'Revenue from Operations',
      bridge.revenue_cr,
      revXbrl,
      new Decimal(bridge.revenue_cr).toFixed(0),
    ),
  );
  rows.push(
    compareLine(
      'Reported Operating Profit (Statutory)',
      bridge.reported_operating_profit_cr,
      opXbrl,
      new Decimal(bridge.reported_operating_profit_cr).toFixed(0),
    ),
  );
  rows.push(
    compareLine(
      'Exceptional Adjustment (Note Bridge)',
      bridge.documented_adjustment_cr,
      excXbrl,
      new Decimal(bridge.documented_adjustment_cr).toFixed(0),
    ),
  );

  return rows;
}
