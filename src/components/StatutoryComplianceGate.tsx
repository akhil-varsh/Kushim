import React, { useState } from 'react';
import { Check, ChevronDown, Copy } from 'lucide-react';
import type { AuditRunResult, ComplianceStatus } from '../types/kushim';

interface Props {
  run: AuditRunResult | null;
  onLaunchInfosysBenchmark: () => Promise<void>;
}

const PLAIN_ENGLISH_RULE_DESCRIPTIONS: Record<string, string> = {
  'SEBI-LODR-33-3E':
    'Ensures fourth-quarter filings explicitly state that Q4 figures are balancing figures between audited full-year and published nine-month numbers.',
  'SEBI-IF-AE':
    'Checks that required SEBI Integrated Filing governance, investor grievance, and statement-of-deviation annexures accompany the quarterly results.',
  'SEBI-XBRL-PARITY':
    'Verifies zero rupee drift across headline revenue, profit, and EPS figures between the Board PDF, exchange XBRL XML, press release, and investor deck.',
  'INDAS-24-RPT':
    'Confirms that related-party transactions, subsidiary balances, and key managerial compensation schedules are disclosed in the notes.',
  'INDAS-108-SEG':
    'Checks that operating segment revenue and segment profit reconcile cleanly to consolidated profit before tax.',
  'MCA-V3-ABS-INR':
    'Validates that monetary tags in the XBRL XML instance are reported in exact absolute Indian Rupees (decimals="0") rather than rounded crores or lakhs.',
  'SA230-WORM-LOCK':
    'Tracks ICAI SA 230 audit working-paper retention status and optional 60-day immutable WORM sign-off with preparer, reviewer, and UDIN.',
};

export const StatutoryComplianceGate: React.FC<Props> = ({
  run,
  onLaunchInfosysBenchmark,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | ComplianceStatus>('ALL');
  const [copiedRuleId, setCopiedRuleId] = useState<string | null>(null);

  if (!run) {
    return (
      <div className="bg-white border border-[#E4E2DC] p-12 text-center">
        <h2 className="font-serif text-2xl font-medium text-[#141619]">
          Gate 2 Statutory Rulebook awaiting filing run
        </h2>
        <p className="text-sm text-[#5C626B] mt-2 max-w-lg mx-auto">
          Run the Infosys Q3 FY26 Live Proof or upload a custom filing + XBRL XML instance to
          validate SEBI LODR, Integrated Filing Parts A–E, Ind AS 24/108, MCA V3 absolute-rupee
          rules, and SA 230 lock readiness.
        </p>
        <button
          type="button"
          onClick={onLaunchInfosysBenchmark}
          className="mt-6 px-5 py-2.5 text-sm font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] transition-colors cursor-pointer"
        >
          Run Infosys Q3 FY26 Live Proof
        </button>
      </div>
    );
  }

  const filteredRules =
    statusFilter === 'ALL'
      ? run.compliance_checks
      : run.compliance_checks.filter((r) => r.status === statusFilter);

  const passCount = run.compliance_checks.filter((r) => r.status === 'PASS').length;
  const failCount = run.compliance_checks.filter((r) => r.status === 'FAIL').length;
  const naCount = run.compliance_checks.filter((r) => r.status === 'NOT_APPLICABLE').length;

  const handleCopyFix = async (ruleId: string, fixNote: string) => {
    try {
      await navigator.clipboard.writeText(fixNote);
      setCopiedRuleId(ruleId);
      setTimeout(() => setCopiedRuleId(null), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="space-y-8">
      {/* Header + Filter Controls */}
      <section className="bg-white border border-[#E4E2DC] p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#5C626B]">
              Gate 2 · Versioned Official Statutory Rulebook · {run.ticker_symbol} ({run.quarter})
            </p>
            <h1 className="font-serif text-2xl font-medium text-[#141619] mt-1">
              Pre-Filing Statutory Compliance &amp; XBRL Parity Matrix
            </h1>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F3F2EE] border border-[#E4E2DC] self-start">
            {(['ALL', 'FAIL', 'PASS', 'NOT_APPLICABLE'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-white text-[#141619] border border-[#E4E2DC]'
                    : 'text-[#5C626B] hover:text-[#141619]'
                }`}
              >
                {tab === 'ALL'
                  ? `All (${run.compliance_checks.length})`
                  : tab === 'PASS'
                    ? `Pass (${passCount})`
                    : tab === 'FAIL'
                      ? `Fail (${failCount})`
                      : `N/A (${naCount})`}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Cross-Artifact XBRL Parity Table (fast-xml-parser) */}
      <section className="bg-white border border-[#E4E2DC] p-6">
        <div className="pb-4 border-b border-[#E4E2DC]">
          <h2 className="font-serif text-xl font-medium text-[#141619]">
            SEBI-XBRL-PARITY Cross-Artifact Tie-Out (₹ Crore)
          </h2>
          <p className="text-xs text-[#5C626B] mt-1">
            Deterministic comparison of Board PDF figures against live{' '}
            <span className="font-mono">fast-xml-parser</span> XBRL tags, Press Release, and
            Investor Presentation.
          </p>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F3F2EE] border-y border-[#E4E2DC] text-[#5C626B]">
                <th className="py-2.5 px-3 font-medium">Line Item</th>
                <th className="py-2.5 px-3 font-medium text-right">Board PDF (₹ Cr)</th>
                <th className="py-2.5 px-3 font-medium text-right">XBRL XML (₹ Cr)</th>
                <th className="py-2.5 px-3 font-medium text-right">Press Release</th>
                <th className="py-2.5 px-3 font-medium text-right">Investor Deck</th>
                <th className="py-2.5 px-3 font-medium text-right">Delta (₹ Cr)</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E2DC]">
              {run.xbrl_parity_rows.map((row) => (
                <tr key={row.metric} className="hover:bg-[#FAFAF8]">
                  <td className="py-3 px-3">
                    <p className="font-medium text-[#141619]">{row.metric}</p>
                    <p className="text-[11px] font-mono text-[#5C626B] mt-0.5">{row.note}</p>
                  </td>
                  <td className="py-3 px-3 text-right tabular-figure">{row.pdf_value_cr}</td>
                  <td className="py-3 px-3 text-right tabular-figure">
                    {row.xbrl_value_cr ?? 'MISSING'}
                  </td>
                  <td className="py-3 px-3 text-right tabular-figure">
                    {row.press_release_value_cr ?? '—'}
                  </td>
                  <td className="py-3 px-3 text-right tabular-figure">
                    {row.deck_value_cr ?? '—'}
                  </td>
                  <td className="py-3 px-3 text-right tabular-figure font-medium">
                    {row.delta_cr}
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold">
                    <span className={row.status === 'PASS' ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Parsed MCA V3 Absolute-Rupee XBRL Tag Inspector */}
        {run.xbrl_facts.length > 0 && (
          <details className="mt-5 border border-[#E4E2DC] bg-[#FAFAF8]">
            <summary className="px-4 py-2.5 text-xs font-mono text-[#141619] cursor-pointer select-none">
              Inspect {run.xbrl_facts.length} Parsed XBRL XML Tags (MCA V3 Absolute-Rupee Precision
              Audit)
            </summary>
            <div className="border-t border-[#E4E2DC] bg-white overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F3F2EE] border-b border-[#E4E2DC] text-[#5C626B]">
                    <th className="py-2 px-3 font-medium">XBRL Tag</th>
                    <th className="py-2 px-3 font-medium text-right">Raw XBRL Value</th>
                    <th className="py-2 px-3 font-medium text-right">Normalized (₹ Cr)</th>
                    <th className="py-2 px-3 font-medium">decimals</th>
                    <th className="py-2 px-3 font-medium">MCA V3 Abs-INR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E2DC] font-mono tabular-figure">
                  {run.xbrl_facts.map((fact, idx) => (
                    <tr key={`${fact.tag}-${idx}`}>
                      <td className="py-2 px-3 text-[#141619]">{fact.tag}</td>
                      <td className="py-2 px-3 text-right">{fact.raw_value}</td>
                      <td className="py-2 px-3 text-right">{fact.normalized_crore}</td>
                      <td className="py-2 px-3">{fact.decimals_attr ?? '—'}</td>
                      <td className="py-2 px-3">
                        <span
                          className={
                            fact.is_absolute_rupee
                              ? 'text-[#15803D] font-semibold'
                              : 'text-[#B91C1C] font-semibold'
                          }
                        >
                          {fact.is_absolute_rupee ? 'PASS (Exact ₹)' : 'FAIL (Rounded)'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>

      {/* Rule-by-Rule Statutory Matrix with 1-Line Plain-English Summaries & Collapsed Clauses */}
      <section className="space-y-3">
        {filteredRules.map((rule) => {
          const plainSummary =
            PLAIN_ENGLISH_RULE_DESCRIPTIONS[rule.rule_id] ??
            `Validates pre-filing statutory compliance under ${rule.framework} (${rule.circular_ref}).`;

          return (
            <article key={rule.rule_id} className="bg-white border border-[#E4E2DC] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-3xl">
                  <p className="text-xs font-mono text-[#5C626B]">
                    {rule.rule_id} · {rule.framework} · Effective {rule.effective_date}
                  </p>
                  <h3 className="font-serif text-lg font-medium text-[#141619] mt-0.5">
                    {rule.title}
                  </h3>
                  <p className="text-xs text-[#5C626B] mt-1 leading-relaxed">{plainSummary}</p>
                </div>

                <div className="text-xs font-mono font-semibold shrink-0">
                  <span
                    className={
                      rule.status === 'PASS'
                        ? 'text-[#15803D]'
                        : rule.status === 'FAIL'
                          ? 'text-[#B91C1C]'
                          : 'text-[#5C626B]'
                    }
                  >
                    {rule.status}
                  </span>
                  <span className="text-[#5C626B] font-normal ml-2">· {rule.circular_ref}</span>
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-[#E4E2DC] text-xs text-[#141619] leading-relaxed">
                <span className="font-mono text-[11px] text-[#5C626B] mr-2">FINDING:</span>
                <span>{rule.deterministic_finding}</span>
              </div>

              {/* Collapsed Verbose Statutory Clause & Draft Fix Note */}
              <details className="group mt-3 border border-[#E4E2DC] bg-[#FAFAF8]">
                <summary className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium text-[#141619] cursor-pointer select-none list-none">
                  <span>Authoritative Statutory Clause &amp; Actionable Disclosure Note</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#5C626B] transition-transform group-open:rotate-180 shrink-0" />
                </summary>

                <div className="p-4 border-t border-[#E4E2DC] bg-white grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs leading-relaxed">
                  <div>
                    <p className="font-mono text-[11px] text-[#5C626B] mb-1">
                      AUTHORITATIVE VERBATIM CLAUSE
                    </p>
                    <p className="text-[#5C626B] italic">{rule.verbatim_clause}</p>
                  </div>

                  <div className="bg-[#FAFAF8] border border-[#E4E2DC] p-3.5 flex flex-col justify-between gap-3">
                    <div>
                      <p className="font-mono text-[11px] text-[#1B3B6F] font-semibold mb-1">
                        ACTIONABLE FIX / DISCLOSURE NOTE
                      </p>
                      <p className="text-[#141619]">{rule.suggested_fix_note}</p>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleCopyFix(rule.rule_id, rule.suggested_fix_note)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E4E2DC] hover:bg-[#F3F2EE] transition-colors cursor-pointer"
                      >
                        {copiedRuleId === rule.rule_id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                            Copied Fix Note
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy Draft Note
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </details>
            </article>
          );
        })}
      </section>
    </div>
  );
};
