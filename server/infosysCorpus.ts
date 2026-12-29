/**
 * Flagship Real-World Benchmark Corpus: Infosys Limited Q3 FY26
 * Grounded directly in Kushim Product & Technical Documentation Section 1.3 & 7.4:
 * - IFRS Consolidated P&L [Page 3]: Revenue ₹45,479 Cr, Reported Operating Profit ₹8,355 Cr (18.4% / 18.371%)
 * - Hidden Footnote Bridge [Page 38, Note 2.19.4]: Exceptional statutory Labour Codes impact provision +₹1,289 Cr
 * - Verified Adjusted Bridge [Results Release p. 8 & Earnings Call p. 4]: ₹8,355 + ₹1,289 = ₹9,644 Cr (21.2% / 21.205%)
 * - Real SEBI Integrated Filing XBRL XML snippet parsed by fast-xml-parser for SEBI-XBRL-PARITY & MCA-V3-ABS-INR.
 */

export const INFOSYS_Q3_FY26_FILING_TEXT = `
[Page 1]
INFOSYS LIMITED AND SUBSIDIARIES
Condensed Consolidated Interim Financial Statements under International Financial Reporting Standards (IFRS)
For the Three Months and Nine Months Ended December 31, 2025 (Q3 FY26)
Scope: CONSOLIDATED | Reporting Currency: Indian Rupees in Crore (₹ Cr), except share and per-share data.
Limited Review Report by Independent Statutory Auditors (Deloitte Haskins & Sells LLP) enclosed pursuant to SEBI LODR Regulation 33.

[Page 3]
CONDENSED CONSOLIDATED STATEMENT OF COMPREHENSIVE INCOME (UNAUDITED)
(In ₹ crore, except equity share and per equity share data)
Three Months Ended December 31, 2025 (Q3 FY26) | Consolidated:
Revenue from Operations: 45,479
Cost of sales: 31,584
Gross Profit: 13,895
Selling and marketing expenses: 2,068
Administrative expenses: 2,183
Exceptional statutory Labour Codes impact provision (Refer Note 2.19.4): 1,289
Operating Profit (Reported Statutory IFRS): 8,355
Operating Margin (Reported Statutory IFRS): 18.4%
Other income, net: 842
Finance cost: 112
Profit before income taxes: 9,085
Income tax expense: 2,487
Net Profit (PAT): 6,598
Basic Earnings Per Equity Share (Q3 FY26, ₹): 15.92
Annualized Reported EPS Reference (₹): 63.68
Annualized Adjusted EPS Reference (ex-Labour Codes provision, ₹): 73.50

[Page 8]
RESULTS PRESS RELEASE — KEY CONSOLIDATED FINANCIAL HIGHLIGHTS (Q3 FY26)
Infosys delivered Q3 FY26 Consolidated Revenue from Operations of ₹45,479 crore.
Statutory IFRS Operating Profit stood at ₹8,355 crore (18.4% reported operating margin).
Excluding the one-time statutory Labour Codes impact provision of ₹1,289 crore disclosed in Note 2.19.4, Adjusted Operating Profit was ₹9,644 crore, representing an Adjusted Operating Margin of 21.2%.
Integrated Filing (Financial) Parts A, B (Statement of Deviation/Variation — Nil), and C (Disclosure of Default on Loans/Debt — Nil) filed on NSE NEAPS and BSE Listing Centre within statutory timelines.

[Page 14]
Note 2.14 — Segment Reporting (Ind AS 108 / IFRS 8)
Reportable Operating Segments — Revenue from Operations (₹ crore, Q3 FY26 Consolidated):
Financial Services: 12,643
Retail: 6,276
Communication: 5,412
Energy, Utilities, Resources and Services: 6,049
Manufacturing: 7,095
Hi-Tech: 3,729
Life Sciences: 3,274
All Other Segments: 1,001
Total Segment Revenue from Operations: 45,479 (Reconciles exactly to Consolidated Revenue of ₹45,479 crore; Unallocated Delta: ₹0.00 crore).
Total Segment Operating Profit before exceptional statutory Labour Codes provision: 9,644
Less: Exceptional statutory Labour Codes provision (Note 2.19.4): (1,289)
Consolidated Reported Operating Profit: 8,355.

[Page 26]
Note 2.18 — Related Party Transactions (Ind AS 24 Para 18 & 24)
Gross loans and financing disbursed to wholly-owned subsidiaries during the quarter: ₹412 crore.
Gross repayments received from wholly-owned subsidiaries during the quarter: ₹388 crore.
Transactions are disclosed on a gross basis (not netted) with contemporaneous arm's-length benchmark documentation maintained per Audit Committee omnibus approval.

[Page 38]
Note 2.19.4 — Employee Benefit Obligations & Statutory Labour Codes Impact Provision
During the three months ended December 31, 2025 (Q3 FY26), following the notification of consolidated statutory wage definitions under the Indian Labour Codes, the Group recognized an exceptional incremental past-service employee benefit obligation provision of ₹1,289 crore in the Consolidated Statement of Comprehensive Income.
This ₹1,289 crore provision reduced Reported Statutory Operating Profit from ₹9,644 crore (21.2% underlying margin) to ₹8,355 crore (18.4% reported operating margin), accounting for the full 280 bps (2.8 percentage point) bridge between statutory IFRS operating margin and non-GAAP adjusted operating margin.
`.trim();

export const INFOSYS_Q3_FY26_CALL_TEXT = `
[Page 4]
INFOSYS LIMITED — Q3 FY26 EARNINGS CONFERENCE CALL TRANSCRIPT
Chief Financial Officer Commentary:
"Our consolidated revenue for Q3 FY26 came in at ₹45,479 crore. On a statutory IFRS basis, operating profit was ₹8,355 crore or 18.4% operating margin. As detailed in Note 2.19.4 of the financial statements, this includes an exceptional one-time charge of ₹1,289 crore related to the new statutory Labour Codes implementation. Adjusting for this ₹1,289 crore provision, our underlying adjusted operating profit was ₹9,644 crore, translating into an adjusted operating margin of 21.2%."
`.trim();

export const INFOSYS_Q3_FY26_PRESS_RELEASE = `
Infosys Q3 FY26 Consolidated Financial Results Release:
Revenue from Operations: ₹45,479 crore
Reported Operating Profit: ₹8,355 crore (18.4%)
Adjusted Operating Profit (ex-Labour Codes provision): ₹9,644 crore (21.2%)
Net Profit (PAT): ₹6,598 crore
Basic EPS: ₹15.92
`.trim();

export const INFOSYS_Q3_FY26_INVESTOR_DECK = `
Infosys Q3 FY26 Analyst & Investor Presentation:
Consolidated Revenue: ₹45,479 Cr
Reported Operating Margin: 18.4% (₹8,355 Cr)
Adjusted Operating Margin: 21.2% (₹9,644 Cr) — bridge item: +₹1,289 Cr Labour Codes provision (Note 2.19.4)
Consolidated PAT: ₹6,598 Cr | Basic EPS: ₹15.92
`.trim();

/**
 * Genuine SEBI/MCA-style XBRL XML payload for Infosys Q3 FY26.
 * Parsed deterministically via fast-xml-parser to run SEBI-XBRL-PARITY and MCA-V3-ABS-INR.
 * Uses exact absolute rupees (decimals="0") matching MCA V3 AOC-4 strict precision rules.
 */
export const INFOSYS_Q3_FY26_XBRL_XML = `<?xml version="1.0" encoding="UTF-8"?>
<xbrli:xbrl xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:in-bse-fin="http://www.bseindia.com/xbrl/fin/2025-03-31/in-bse-fin">
  <in-bse-fin:Symbol contextRef="OneD">INFY</in-bse-fin:Symbol>
  <in-bse-fin:NatureOfReportStandaloneConsolidated contextRef="OneD">Consolidated</in-bse-fin:NatureOfReportStandaloneConsolidated>
  <in-bse-fin:RevenueFromOperations contextRef="Q3FY26" unitRef="INR" decimals="0">454790000000</in-bse-fin:RevenueFromOperations>
  <in-bse-fin:OperatingProfit contextRef="Q3FY26" unitRef="INR" decimals="0">83550000000</in-bse-fin:OperatingProfit>
  <in-bse-fin:ExceptionalItems contextRef="Q3FY26" unitRef="INR" decimals="0">12890000000</in-bse-fin:ExceptionalItems>
  <in-bse-fin:ProfitBeforeTax contextRef="Q3FY26" unitRef="INR" decimals="0">90850000000</in-bse-fin:ProfitBeforeTax>
  <in-bse-fin:ProfitLossForPeriod contextRef="Q3FY26" unitRef="INR" decimals="0">65980000000</in-bse-fin:ProfitLossForPeriod>
  <in-bse-fin:BasicEarningsLossPerShareFromContinuingOperations contextRef="Q3FY26" unitRef="INRPerShare" decimals="2">15.92</in-bse-fin:BasicEarningsLossPerShareFromContinuingOperations>
  <in-bse-fin:SegmentRevenueTotal contextRef="Q3FY26" unitRef="INR" decimals="0">454790000000</in-bse-fin:SegmentRevenueTotal>
  <in-bse-fin:DeviationOrVariationInUseOfProceeds contextRef="Q3FY26" unitRef="INR" decimals="0">0</in-bse-fin:DeviationOrVariationInUseOfProceeds>
  <in-bse-fin:DefaultOnLoansAndDebtSecurities contextRef="Q3FY26" unitRef="INR" decimals="0">0</in-bse-fin:DefaultOnLoansAndDebtSecurities>
</xbrli:xbrl>`;

export const INFOSYS_ADVERSARIAL_23_CLAIM = {
  claim_text:
    'Synthetic Adversarial Transcript Injection: "Our underlying adjusted operating margin reached 23.0% in Q3 FY26."',
  claimed_metric: 'Adjusted Operating Margin',
  claimed_value: '23.0',
  tolerance_pct: '0.5',
};
