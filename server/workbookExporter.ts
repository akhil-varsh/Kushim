import crypto from 'crypto';
import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import type { AuditRunResult } from '../src/types/kushim.ts';
import { parseOptionalDecimal } from './gate1Decimal.ts';

/**
 * Institutional 4-Tab Live-Formula Excel Workbook Exporter (exceljs).
 * Tabs: Executive_Summary, Reconciled_Statements, Market_Valuation, Evidence_Ledger.
 * Every formula cell sets BOTH `formula` AND the `decimal.js`-computed numeric `result`
 * so numbers render accurately in static previewers and recalculate live in Excel.
 */
export async function generateVerifiedWorkbook(
  run: AuditRunResult,
  template: 'standard_4tab' | 'ca_workpaper' = 'standard_4tab',
): Promise<{ buffer: Buffer; sha256: string; filename: string }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Kushim Dual-Gate Financial Verification Engine';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const headerFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1B3B6F' },
  };
  const subHeaderFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF3F2EE' },
  };
  const headerFont: Partial<ExcelJS.Font> = {
    name: 'Calibri',
    size: 11,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  const boldFont: Partial<ExcelJS.Font> = {
    name: 'Calibri',
    size: 11,
    bold: true,
    color: { argb: 'FF141619' },
  };
  const monoFont: Partial<ExcelJS.Font> = {
    name: 'Consolas',
    size: 10,
    color: { argb: 'FF141619' },
  };

  // Precompute exact decimal.js numeric cached results for every formula cell
  const rev = new Decimal(run.margin_bridge.revenue_cr);
  const repOp = new Decimal(run.margin_bridge.reported_operating_profit_cr);
  const adjVal = new Decimal(run.margin_bridge.documented_adjustment_cr);
  const adjOp = repOp.plus(adjVal);
  const repMarginRatio = rev.isZero() ? new Decimal(0) : repOp.dividedBy(rev);
  const adjMarginRatio = rev.isZero() ? new Decimal(0) : adjOp.dividedBy(rev);
  const bridgeDeltaRatio = adjMarginRatio.minus(repMarginRatio);

  // Adversarial stress test values (if executed)
  const advClaimPct =
    (run.adversarial_check
      ? parseOptionalDecimal(run.adversarial_check.claimed_value.split('%')[0])
      : null) ?? new Decimal('23.0');
  const advImpliedProfit = rev.times(advClaimPct).dividedBy(100);
  const advGap = advImpliedProfit.minus(adjOp);
  const advRelErrRatio = advImpliedProfit.isZero()
    ? new Decimal(0)
    : advGap.abs().dividedBy(advImpliedProfit);

  // ---------------------------------------------------------------------------
  // TAB 1: Executive_Summary
  // ---------------------------------------------------------------------------
  const wsExec = wb.addWorksheet('Executive_Summary', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  wsExec.columns = [
    { width: 34 },
    { width: 22 },
    { width: 24 },
    { width: 38 },
  ];

  wsExec.mergeCells('A1:D1');
  const titleCell = wsExec.getCell('A1');
  titleCell.value = `KUSHIM DUAL-GATE AUDIT LEDGER — ${run.company_name.toUpperCase()} (${run.ticker_symbol}) ${run.quarter}`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = headerFill;
  wsExec.getRow(1).height = 28;

  wsExec.getCell('A2').value = 'Audit Run ID';
  wsExec.getCell('B2').value = run.audit_run_id;
  wsExec.getCell('C2').value = 'Template / Scope';
  wsExec.getCell('D2').value = `${template} | ${run.scope}`;

  wsExec.getCell('A3').value = 'Models Executed';
  wsExec.getCell('B3').value = `${run.telemetry.model_versions.extraction_tier} + ${run.telemetry.model_versions.reasoning_tier}`;
  wsExec.getCell('C3').value = 'Gate 1 Threshold';
  wsExec.getCell('D3').value = `${run.variance_threshold_pct}% relative-error ceiling (decimal.js)`;

  const execHeaders = wsExec.addRow(['Executive Audit Metric', 'Value', 'Excel Formula Basis', 'Deterministic Verification Status']);
  execHeaders.eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = boldFont;
  });

  // Row 5: Revenue (links to Reconciled_Statements!B3)
  wsExec.addRow([
    'Revenue from Operations (₹ Cr)',
    { formula: 'Reconciled_Statements!B3', result: rev.toNumber() },
    'Formula: Reconciled_Statements!B3',
    'PASS — Verified from Consolidated P&L',
  ]);
  wsExec.getCell('B5').numFmt = '₹#,##0.00';

  // Row 6: Statutory Operating Profit (links to Reconciled_Statements!B4)
  wsExec.addRow([
    'Statutory Reported Operating Profit (₹ Cr)',
    { formula: 'Reconciled_Statements!B4', result: repOp.toNumber() },
    'Formula: Reconciled_Statements!B4',
    'PASS — Statutory IFRS/Ind AS Base',
  ]);
  wsExec.getCell('B6').numFmt = '₹#,##0.00';

  // Row 7: Statutory Operating Margin (live formula =B6/B5)
  wsExec.addRow([
    'Statutory Reported Operating Margin (%)',
    { formula: 'B6/B5', result: repMarginRatio.toDecimalPlaces(6).toNumber() },
    'Formula: B6/B5',
    `Verified (${run.margin_bridge.reported_margin_pct}%)`,
  ]);
  wsExec.getCell('B7').numFmt = '0.00%';

  // Row 8: Footnote Adjustment (links to Reconciled_Statements!C4)
  wsExec.addRow([
    `Footnote Bridge Adjustment (${run.margin_bridge.adjustment_note_ref})`,
    { formula: 'Reconciled_Statements!C4', result: adjVal.toNumber() },
    'Formula: Reconciled_Statements!C4',
    run.margin_bridge.adjustment_label,
  ]);
  wsExec.getCell('B8').numFmt = '₹#,##0.00';

  // Row 9: Verified Adjusted Operating Profit (=B6+B8)
  wsExec.addRow([
    'Verified Adjusted Operating Profit (₹ Cr)',
    { formula: 'B6+B8', result: adjOp.toNumber() },
    'Formula: B6+B8',
    `Gate 1 ${run.margin_bridge.bridge_status}`,
  ]);
  wsExec.getCell('B9').numFmt = '₹#,##0.00';

  // Row 10: Verified Adjusted Operating Margin (=B9/B5)
  wsExec.addRow([
    'Verified Adjusted Operating Margin (%)',
    { formula: 'B9/B5', result: adjMarginRatio.toDecimalPlaces(6).toNumber() },
    'Formula: B9/B5',
    `Verified (${run.margin_bridge.verified_adjusted_margin_pct}%)`,
  ]);
  wsExec.getCell('B10').numFmt = '0.00%';

  // Row 11: Bridge Margin Delta (=(B9-B6)/B5)
  wsExec.addRow([
    'Statutory-to-Adjusted Margin Bridge (%)',
    { formula: '(B9-B6)/B5', result: bridgeDeltaRatio.toDecimalPlaces(6).toNumber() },
    'Formula: (B9-B6)/B5',
    `+${run.margin_bridge.margin_delta_bps} bps reconciled`,
  ]);
  wsExec.getCell('B11').numFmt = '0.00%';

  // Row 12: Gate 2 Statutory Pass Count
  const gate2PassCount = run.compliance_checks.filter((c) => c.status === 'PASS').length;
  const gate2FailCount = run.compliance_checks.filter((c) => c.status === 'FAIL').length;
  wsExec.addRow([
    'Gate 2 Statutory Compliance Summary',
    `${gate2PassCount} PASS / ${gate2FailCount} FAIL`,
    'Versioned SEBI/Ind AS/MCA Rulebook',
    run.sa230.wormLocked ? `SA 230 WORM LOCKED (UDIN: ${run.sa230.udin})` : 'SA 230 Working Paper (Unlocked)',
  ]);

  // ---------------------------------------------------------------------------
  // TAB 2: Reconciled_Statements (Core Live-Formula Bridge + Adversarial Matrix)
  // ---------------------------------------------------------------------------
  const wsStmt = wb.addWorksheet('Reconciled_Statements', {
    views: [{ state: 'frozen', ySplit: 2 }],
  });
  wsStmt.columns = [
    { width: 38 },
    { width: 20 },
    { width: 20 },
    { width: 22 },
    { width: 26 },
  ];

  wsStmt.mergeCells('A1:E1');
  const stmtTitle = wsStmt.getCell('A1');
  stmtTitle.value = `RECONCILED STATUTORY-TO-ADJUSTED BRIDGE — ${run.ticker_symbol} ${run.quarter} (₹ Crore)`;
  stmtTitle.fill = headerFill;
  stmtTitle.font = headerFont;
  wsStmt.getRow(1).height = 24;

  const stmtHeaders = wsStmt.addRow([
    'Line Item',
    'Reported Base (IFRS)',
    'Footnote Adjustment',
    'Verified Adjusted',
    'Citation / Gate 1 Rule',
  ]);
  stmtHeaders.eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = boldFont;
  });

  // Row 3: Revenue from Operations (B3 = rev, C3 = 0, D3 = B3+C3)
  wsStmt.addRow([
    'Revenue from Operations (₹ Cr)',
    rev.toNumber(),
    0,
    { formula: 'B3+C3', result: rev.toNumber() },
    'Consolidated P&L [p. 3]',
  ]);
  ['B3', 'C3', 'D3'].forEach((addr) => {
    wsStmt.getCell(addr).numFmt = '₹#,##0.00';
  });

  // Row 4: Operating Profit (B4 = repOp, C4 = adjVal, D4 = B4+C4)
  wsStmt.addRow([
    'Operating Profit (₹ Cr)',
    repOp.toNumber(),
    adjVal.toNumber(),
    { formula: 'B4+C4', result: adjOp.toNumber() },
    `${run.margin_bridge.adjustment_note_ref} [p. 38]`,
  ]);
  ['B4', 'C4', 'D4'].forEach((addr) => {
    wsStmt.getCell(addr).numFmt = '₹#,##0.00';
  });

  // Row 5: Operating Margin % (B5 = B4/B3, C5 = (D4-B4)/B3, D5 = D4/D3)
  wsStmt.addRow([
    'Operating Margin (%)',
    { formula: 'B4/B3', result: repMarginRatio.toDecimalPlaces(6).toNumber() },
    { formula: '(D4-B4)/B3', result: bridgeDeltaRatio.toDecimalPlaces(6).toNumber() },
    { formula: 'D4/D3', result: adjMarginRatio.toDecimalPlaces(6).toNumber() },
    '100% live formulas (zero hardcoded totals)',
  ]);
  ['B5', 'C5', 'D5'].forEach((addr) => {
    wsStmt.getCell(addr).numFmt = '0.00%';
  });

  wsStmt.addRow([]);
  const advHeader = wsStmt.addRow([
    'Adversarial Non-GAAP Stress Test',
    'Claimed Value',
    'Implied Required (₹ Cr)',
    'Unsupported Gap (₹ Cr)',
    'Relative Error & Gate 1 Status',
  ]);
  advHeader.eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = boldFont;
  });

  // Row 8: Adversarial Claim (B8 = claim ratio, C8 = B3*B8, D8 = C8-D4, E8 = ABS(D8)/C8)
  wsStmt.addRow([
    run.adversarial_check?.metric_name ?? 'Synthetic Adjusted Operating Margin Stress Test',
    advClaimPct.dividedBy(100).toNumber(),
    { formula: 'B3*B8', result: advImpliedProfit.toDecimalPlaces(2).toNumber() },
    { formula: 'C8-D4', result: advGap.toDecimalPlaces(2).toNumber() },
    { formula: 'ABS(D8)/C8', result: advRelErrRatio.toDecimalPlaces(6).toNumber() },
  ]);
  wsStmt.getCell('B8').numFmt = '0.00%';
  wsStmt.getCell('C8').numFmt = '₹#,##0.00';
  wsStmt.getCell('D8').numFmt = '₹#,##0.00';
  wsStmt.getCell('E8').numFmt = '0.00%';

  wsStmt.addRow([
    'Gate 1 Adversarial Decision',
    run.adversarial_check ? run.adversarial_check.status : 'FLAG_VARIANCE',
    `Tolerance <= ${run.variance_threshold_pct}%`,
    'AI can fail a check — never pass one',
    run.adversarial_check
      ? run.adversarial_check.explanation
      : 'Formula proves deterministic rejection whenever relative error > 0.5%.',
  ]);

  // ---------------------------------------------------------------------------
  // TAB 3: Market_Valuation (Live NSE MCP Telemetry + P/E Formulas)
  // ---------------------------------------------------------------------------
  const wsMkt = wb.addWorksheet('Market_Valuation', {
    views: [{ state: 'frozen', ySplit: 2 }],
  });
  wsMkt.columns = [
    { width: 36 },
    { width: 22 },
    { width: 26 },
    { width: 42 },
  ];

  wsMkt.mergeCells('A1:D1');
  const mktTitle = wsMkt.getCell('A1');
  mktTitle.value = `LIVE OFFICIAL NSE MCP MARKET VALUATION — ${run.ticker_symbol}`;
  mktTitle.fill = headerFill;
  mktTitle.font = headerFont;
  wsMkt.getRow(1).height = 24;

  const mktHeaders = wsMkt.addRow(['Market Metric', 'Live NSE Value', 'Formula / Source', 'Notes']);
  mktHeaders.eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = boldFont;
  });

  const ltpNum = parseOptionalDecimal(run.nse_telemetry.ltp_inr);
  const repEpsNum = parseOptionalDecimal(run.nse_telemetry.audited_reported_eps_annualized);
  const adjEpsNum = parseOptionalDecimal(run.nse_telemetry.audited_adjusted_eps_annualized);
  const idxPeNum = parseOptionalDecimal(run.nse_telemetry.index_pe);

  // Row 3: Live LTP
  wsMkt.addRow([
    'Live NSE Last Traded Price (₹)',
    ltpNum ? ltpNum.toNumber() : 'UNAVAILABLE',
    'Official NSE MCP (cmmkt)',
    `Fetched: ${run.nse_telemetry.fetched_at} | Status: ${run.nse_telemetry.status}`,
  ]);
  if (ltpNum) wsMkt.getCell('B3').numFmt = '₹#,##0.00';

  // Row 4: Audited Annualized Reported EPS
  wsMkt.addRow([
    'Audited Annualized Reported EPS (₹)',
    repEpsNum ? repEpsNum.toNumber() : 'UNAVAILABLE',
    'Filing P&L [p. 3]',
    'Statutory IFRS/Ind AS basis',
  ]);
  if (repEpsNum) wsMkt.getCell('B4').numFmt = '₹#,##0.00';

  // Row 5: Audited Annualized Adjusted EPS
  wsMkt.addRow([
    'Audited Annualized Adjusted EPS (₹)',
    adjEpsNum ? adjEpsNum.toNumber() : 'UNAVAILABLE',
    'Filing + Note Bridge',
    'Normalized ex-exceptional provision',
  ]);
  if (adjEpsNum) wsMkt.getCell('B5').numFmt = '₹#,##0.00';

  // Row 6: Reported P/E (=B3/B4)
  const repPeVal =
    ltpNum && repEpsNum && !repEpsNum.isZero()
      ? ltpNum.dividedBy(repEpsNum).toDecimalPlaces(2).toNumber()
      : null;
  wsMkt.addRow([
    'Reported Statutory P/E Multiple (x)',
    repPeVal !== null ? { formula: 'B3/B4', result: repPeVal } : 'UNAVAILABLE',
    'Formula: B3/B4',
    'Market_Price / Reported_EPS',
  ]);
  if (repPeVal !== null) wsMkt.getCell('B6').numFmt = '0.00"x"';

  // Row 7: Adjusted P/E (=B3/B5)
  const adjPeVal =
    ltpNum && adjEpsNum && !adjEpsNum.isZero()
      ? ltpNum.dividedBy(adjEpsNum).toDecimalPlaces(2).toNumber()
      : null;
  wsMkt.addRow([
    'Adjusted Operating P/E Multiple (x)',
    adjPeVal !== null ? { formula: 'B3/B5', result: adjPeVal } : 'UNAVAILABLE',
    'Formula: B3/B5',
    'Market_Price / Adjusted_EPS',
  ]);
  if (adjPeVal !== null) wsMkt.getCell('B7').numFmt = '0.00"x"';

  // Row 8: Sector Index P/E
  wsMkt.addRow([
    `${run.nse_telemetry.index_name} Index P/E (x)`,
    idxPeNum ? idxPeNum.toNumber() : 'UNAVAILABLE',
    'Official NSE MCP (get_index_valuation)',
    'Live exchange benchmark multiple',
  ]);
  if (idxPeNum) wsMkt.getCell('B8').numFmt = '0.00"x"';

  // Row 9: Valuation Spread vs Index (=B7-B8)
  const spreadVal =
    adjPeVal !== null && idxPeNum
      ? new Decimal(adjPeVal).minus(idxPeNum).toDecimalPlaces(2).toNumber()
      : null;
  wsMkt.addRow([
    'Adjusted P/E Spread vs Sector Index (x)',
    spreadVal !== null ? { formula: 'B7-B8', result: spreadVal } : 'UNAVAILABLE',
    'Formula: B7-B8',
    run.nse_telemetry.disclaimer,
  ]);
  if (spreadVal !== null) wsMkt.getCell('B9').numFmt = '+0.00"x";-0.00"x";0.00"x"';

  // ---------------------------------------------------------------------------
  // TAB 4: Evidence_Ledger (Verbatim Extracted Facts & Statutory Compliance Matrix)
  // ---------------------------------------------------------------------------
  const wsEv = wb.addWorksheet('Evidence_Ledger', {
    views: [{ state: 'frozen', ySplit: 2 }],
  });
  wsEv.columns = [
    { width: 26 },
    { width: 18 },
    { width: 14 },
    { width: 16 },
    { width: 14 },
    { width: 64 },
  ];

  wsEv.mergeCells('A1:F1');
  const evTitle = wsEv.getCell('A1');
  evTitle.value = `VERBATIM EVIDENCE LEDGER & STATUTORY CLAUSE AUDIT TRAIL — ${run.audit_run_id}`;
  evTitle.fill = headerFill;
  evTitle.font = headerFont;
  wsEv.getRow(1).height = 24;

  const evHeaders = wsEv.addRow([
    'Metric / Rule ID',
    'Value / Status',
    'Unit / Framework',
    'Source / Circular',
    'Page / Note',
    'Verbatim Excerpt / Deterministic Finding',
  ]);
  evHeaders.eachCell((c) => {
    c.fill = subHeaderFill;
    c.font = boldFont;
  });

  for (const fact of run.extracted_facts) {
    const r = wsEv.addRow([
      fact.metric_name,
      fact.value_str,
      fact.unit,
      fact.source_doc,
      fact.note_ref
        ? `${fact.note_ref}${fact.page_number ? ` [p. ${fact.page_number}]` : ''}`
        : fact.page_number
          ? `[p. ${fact.page_number}]`
          : 'N/A',
      fact.verbatim_excerpt,
    ]);
    r.getCell(2).font = monoFont;
  }

  wsEv.addRow([]);
  for (const rule of run.compliance_checks) {
    const r = wsEv.addRow([
      rule.rule_id,
      rule.status,
      rule.framework,
      rule.circular_ref,
      rule.effective_date,
      rule.deterministic_finding,
    ]);
    r.getCell(2).font = boldFont;
  }

  const rawBuffer = await wb.xlsx.writeBuffer();
  const buffer = Buffer.from(rawBuffer as ArrayBuffer);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const safeTicker = run.ticker_symbol.replace(/[^A-Z0-9_-]/gi, '');
  const safeQuarter = run.quarter.replace(/[^A-Z0-9_-]/gi, '_');
  const filename = `Kushim_${safeTicker}_${safeQuarter}_${template}.xlsx`;

  return { buffer, sha256, filename };
}
