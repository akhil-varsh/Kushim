import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  AuditRunResult,
  NseMarketTelemetry,
  VerificationCheck,
} from '../types/kushim';

interface Props {
  run: AuditRunResult | null;
  onLaunchInfosysBenchmark: () => Promise<void>;
  onInjectAdversarialClaim: (payload: {
    claim_text: string;
    claimed_metric: string;
    claimed_value: string;
    tolerance_pct: number;
  }) => Promise<void>;
  onRefreshNse: (ticker: string) => Promise<void>;
  onDownloadWorkbook: (template?: 'standard_4tab' | 'ca_workpaper') => Promise<void>;
  isVerifyingClaim: boolean;
  isRefreshingNse: boolean;
  isExportingWorkbook: boolean;
}

export const ReconciliationLedger: React.FC<Props> = ({
  run,
  onLaunchInfosysBenchmark,
  onInjectAdversarialClaim,
  onRefreshNse,
  onDownloadWorkbook,
  isVerifyingClaim,
  isRefreshingNse,
  isExportingWorkbook,
}) => {
  const [customMetric, setCustomMetric] = useState('Adjusted Operating Margin');
  const [customValue, setCustomValue] = useState('23.0');
  const [customClaimText, setCustomClaimText] = useState(
    'Synthetic Adversarial Transcript: "Our underlying adjusted operating margin reached 23.0% in Q3 FY26."',
  );
  const [selectedPage, setSelectedPage] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  if (!run) {
    return (
      <div className="bg-white border border-[#E4E2DC] p-12 text-center">
        <h2 className="font-serif text-2xl font-medium text-[#141619]">
          No active reconciliation ledger in session
        </h2>
        <p className="text-sm text-[#5C626B] mt-2 max-w-lg mx-auto">
          Launch the flagship Infosys Q3 FY26 Live Proof to inspect the 4-way statutory-to-adjusted
          bridge, live Official NSE MCP market data, and the 23.0% adversarial claim stress test.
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

  const bridge = run.margin_bridge;
  const nse: NseMarketTelemetry = run.nse_telemetry;

  const handleRunAdversarial23 = async () => {
    setClaimError(null);
    setCustomMetric('Adjusted Operating Margin');
    setCustomValue('23.0');
    try {
      await onInjectAdversarialClaim({
        claim_text:
          'Synthetic Adversarial Transcript Injection: "Our underlying adjusted operating margin reached 23.0% in Q3 FY26."',
        claimed_metric: 'Adjusted Operating Margin',
        claimed_value: '23.0',
        tolerance_pct: run.variance_threshold_pct,
      });
    } catch (e) {
      setClaimError(e instanceof Error ? e.message : 'Claim verification failed.');
    }
  };

  const handleCustomClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    try {
      await onInjectAdversarialClaim({
        claim_text: customClaimText,
        claimed_metric: customMetric,
        claimed_value: customValue,
        tolerance_pct: run.variance_threshold_pct,
      });
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Claim verification failed.');
    }
  };

  const statusColorClass = (status: VerificationCheck['status']) => {
    if (status === 'PASS') return 'text-[#15803D]';
    if (status === 'FLAG_VARIANCE') return 'text-[#B91C1C]';
    return 'text-[#B45309]';
  };

  return (
    <div className="space-y-8">
      {/* Ledger Header Strip */}
      <section className="bg-white border border-[#E4E2DC] p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#5C626B]">
              {run.audit_run_id} · {run.ticker_symbol} · {run.quarter} · {run.scope} ·{' '}
              {(run.telemetry.total_ms / 1000).toFixed(2)}s
            </p>
            <h1 className="font-serif text-2xl lg:text-3xl font-medium text-[#141619] mt-1">
              {run.company_name} — Verified Earnings Reconciliation
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onDownloadWorkbook('standard_4tab')}
              disabled={isExportingWorkbook}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isExportingWorkbook ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Download 4-Tab Live-Formula .xlsx
            </button>
          </div>
        </div>

        {/* Statutory-to-Adjusted Bridge 4-Column Ledger Metrics */}
        <div className="mt-6 pt-6 border-t border-[#E4E2DC] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-xs text-[#5C626B]">Revenue from Operations</p>
            <p className="mt-1 text-2xl font-medium tabular-figure text-[#141619]">
              ₹{Number(bridge.revenue_cr).toLocaleString('en-IN')} Cr
            </p>
            <p className="text-xs text-[#5C626B] mt-1">Statutory Consolidated Base</p>
          </div>

          <div>
            <p className="text-xs text-[#5C626B]">Reported Operating Profit (IFRS)</p>
            <p className="mt-1 text-2xl font-medium tabular-figure text-[#141619]">
              ₹{Number(bridge.reported_operating_profit_cr).toLocaleString('en-IN')} Cr
            </p>
            <p className="text-xs font-mono text-[#5C626B] mt-1 tabular-figure">
              Statutory Margin: {bridge.reported_margin_pct}%
            </p>
          </div>

          <div>
            <p className="text-xs text-[#5C626B]">
              Documented Bridge ({bridge.adjustment_note_ref})
            </p>
            <p className="mt-1 text-2xl font-medium tabular-figure text-[#1B3B6F]">
              +₹{Number(bridge.documented_adjustment_cr).toLocaleString('en-IN')} Cr
            </p>
            <p className="text-xs text-[#5C626B] mt-1 truncate" title={bridge.adjustment_label}>
              {bridge.adjustment_label}
            </p>
          </div>

          <div>
            <p className="text-xs text-[#5C626B]">Verified Adjusted Profit &amp; Margin</p>
            <p className="mt-1 text-2xl font-medium tabular-figure text-[#15803D]">
              ₹{Number(bridge.verified_adjusted_profit_cr).toLocaleString('en-IN')} Cr
            </p>
            <p className="text-xs font-mono text-[#15803D] mt-1 tabular-figure">
              {bridge.verified_adjusted_margin_pct}% (+{bridge.margin_delta_bps} bps) ·{' '}
              {bridge.bridge_status}
            </p>
          </div>
        </div>
      </section>

      {/* Adversarial 23.0% False-Claim Stress Test (Gate 1 Proof) */}
      <section className="bg-white border border-[#E4E2DC] p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-[#E4E2DC]">
          <div>
            <p className="text-xs font-mono text-[#5C626B]">
              Gate 1 · Fixed-Point decimal.js · Strict {run.variance_threshold_pct}% Relative-Error
              Threshold
            </p>
            <h2 className="font-serif text-xl font-medium text-[#141619] mt-0.5">
              Adversarial Non-GAAP Claim Stress Test
            </h2>
          </div>

          <button
            type="button"
            disabled={isVerifyingClaim}
            onClick={handleRunAdversarial23}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isVerifyingClaim ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5" />
            )}
            Inject 23.0% Adjusted Margin Claim
          </button>
        </div>

        {/* Rendered Adversarial Verdict Banner */}
        {run.adversarial_check && (
          <div
            className={`mt-5 p-5 border ${
              run.adversarial_check.status === 'FLAG_VARIANCE'
                ? 'border-[#B91C1C] bg-[#FEF2F2]'
                : 'border-[#15803D] bg-[#F0FDF4]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {run.adversarial_check.status === 'FLAG_VARIANCE' ? (
                  <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                )}
                <span
                  className={`text-xs font-mono font-semibold ${statusColorClass(
                    run.adversarial_check.status,
                  )}`}
                >
                  GATE 1 DETERMINISTIC VERDICT: {run.adversarial_check.status}
                </span>
              </div>
              <span className="text-xs font-mono tabular-figure text-[#141619]">
                Relative Error: {run.adversarial_check.relative_error_pct}% (Ceiling:{' '}
                {run.adversarial_check.tolerance_pct}%)
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E4E2DC]">
              <div>
                <p className="text-xs text-[#5C626B]">Claimed / Implied Required</p>
                <p className="text-sm font-mono font-semibold tabular-figure text-[#141619] mt-0.5">
                  {run.adversarial_check.claimed_value}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5C626B]">Verified Decimal Value</p>
                <p className="text-sm font-mono font-semibold tabular-figure text-[#141619] mt-0.5">
                  {run.adversarial_check.computed_decimal_value}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5C626B]">Unsupported Profit Gap</p>
                <p
                  className={`text-sm font-mono font-semibold tabular-figure mt-0.5 ${statusColorClass(
                    run.adversarial_check.status,
                  )}`}
                >
                  {run.adversarial_check.implied_profit_gap_cr} Cr
                </p>
              </div>
            </div>

            <p className="mt-3 text-xs text-[#141619] leading-relaxed">
              {run.adversarial_check.explanation}
            </p>
          </div>
        )}

        {claimError && (
          <div className="mt-4 p-3 border border-[#B91C1C] text-xs text-[#B91C1C] bg-white">
            {claimError}
          </div>
        )}

        {/* Custom Claim Verifier Form */}
        <form
          onSubmit={handleCustomClaimSubmit}
          className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-3">
            <label className="block text-xs text-[#5C626B] mb-1">Claimed Metric</label>
            <input
              type="text"
              value={customMetric}
              onChange={(e) => setCustomMetric(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-[#5C626B] mb-1">Claimed Value (% or Cr)</label>
            <input
              type="text"
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono tabular-figure bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-xs text-[#5C626B] mb-1">
              Claim Transcript / Headline Statement
            </label>
            <input
              type="text"
              value={customClaimText}
              onChange={(e) => setCustomClaimText(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={isVerifyingClaim}
              className="w-full px-3 py-2 text-xs font-semibold bg-[#141619] text-white hover:bg-[#2B2F36] disabled:opacity-60 transition-colors cursor-pointer"
            >
              Test in Gate 1
            </button>
          </div>
        </form>

        {/* Full Gate 1 Verification Matrix Table */}
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-y border-[#E4E2DC] bg-[#F3F2EE] text-xs text-[#5C626B]">
                <th className="py-2.5 px-3 font-medium">Metric</th>
                <th className="py-2.5 px-3 font-medium text-right">Reported Base</th>
                <th className="py-2.5 px-3 font-medium text-right">Adjustment</th>
                <th className="py-2.5 px-3 font-medium text-right">Claimed</th>
                <th className="py-2.5 px-3 font-medium text-right">Decimal Verified</th>
                <th className="py-2.5 px-3 font-medium text-right">Rel. Error</th>
                <th className="py-2.5 px-3 font-medium">Gate 1 Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E2DC] text-xs">
              {[...run.verification_checks, ...(run.adversarial_check ? [run.adversarial_check] : [])].map(
                (chk) => (
                  <tr
                    key={chk.id}
                    className={
                      chk.status === 'FLAG_VARIANCE'
                        ? 'bg-[#FEF2F2]/60'
                        : 'hover:bg-[#FAFAF8]'
                    }
                  >
                    <td className="py-3 px-3">
                      <p className="font-medium text-[#141619]">{chk.metric_name}</p>
                      <p className="text-[11px] font-mono text-[#5C626B] mt-0.5">
                        {chk.source_citation}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right tabular-figure text-[#141619]">
                      {chk.base_value}
                    </td>
                    <td className="py-3 px-3 text-right tabular-figure text-[#141619]">
                      {chk.adjustment_value}
                    </td>
                    <td className="py-3 px-3 text-right tabular-figure text-[#141619]">
                      {chk.claimed_value}
                    </td>
                    <td className="py-3 px-3 text-right tabular-figure font-medium text-[#141619]">
                      {chk.computed_decimal_value}
                    </td>
                    <td className="py-3 px-3 text-right tabular-figure">
                      {chk.relative_error_pct}%
                    </td>
                    <td className="py-3 px-3">
                      <span className={`font-mono font-semibold ${statusColorClass(chk.status)}`}>
                        {chk.status}
                      </span>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* LIVE OFFICIAL NSE MCP MARKET REALITY CHECK (NO FALLBACKS) */}
      <section className="bg-white border border-[#E4E2DC] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#E4E2DC]">
          <div>
            <p className="text-xs font-mono text-[#5C626B]">
              Official NSE MCP Servers (mcp.nseindia.in) · {nse.status} · {nse.data_freshness} ·
              Timeout Budget: {nse.timeout_ms / 1000}s
            </p>
            <h2 className="font-serif text-xl font-medium text-[#141619] mt-0.5">
              Live NSE Exchange Reality Check &amp; Valuation Spreads ({nse.ticker})
            </h2>
          </div>

          <button
            type="button"
            disabled={isRefreshingNse}
            onClick={() => onRefreshNse(run.ticker_symbol)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#141619] bg-[#FAFAF8] border border-[#E4E2DC] hover:bg-[#F3F2EE] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNse ? 'animate-spin' : ''}`} />
            Refresh Live NSE Tape
          </button>
        </div>

        {nse.error_message && (
          <div className="mt-4 p-4 border border-[#B45309] bg-[#FFFBEB] text-xs text-[#92400E]">
            <p className="font-mono font-semibold">LIVE NSE MCP TELEMETRY NOTICE</p>
            <p className="mt-1 leading-relaxed">{nse.error_message}</p>
          </div>
        )}

        {/* Primary Live NSE Valuation Strip */}
        <div className="mt-5 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-5">
          <div>
            <p className="text-xs text-[#5C626B]">Live NSE LTP</p>
            <p className="mt-1 text-lg font-medium tabular-figure text-[#141619]">
              {nse.ltp_inr ? `₹${Number(nse.ltp_inr).toLocaleString('en-IN')}` : '—'}
            </p>
            <p className="text-xs font-mono tabular-figure text-[#5C626B] mt-0.5">
              {nse.day_change_pct ? `${nse.day_change_pct}%` : 'Live cmmkt/bhavcopy'}
            </p>
          </div>

          <div>
            <p className="text-xs text-[#5C626B]">52-Week Range</p>
            <p className="mt-1 text-sm font-medium tabular-figure text-[#141619]">
              {nse.week_52_low ? `₹${Number(nse.week_52_low).toLocaleString('en-IN')}` : '—'} –{' '}
              {nse.week_52_high ? `₹${Number(nse.week_52_high).toLocaleString('en-IN')}` : '—'}
            </p>
            <p className="text-xs text-[#5C626B] mt-0.5">Low – High</p>
          </div>

          <div>
            <p className="text-xs text-[#5C626B]">Reported P/E</p>
            <p className="mt-1 text-lg font-medium tabular-figure text-[#141619]">
              {nse.reported_pe ? `${nse.reported_pe}x` : '—'}
            </p>
            <p className="text-xs font-mono text-[#5C626B] mt-0.5">
              EPS ₹{nse.audited_reported_eps_annualized ?? '—'}
            </p>
          </div>

          <div>
            <p className="text-xs text-[#5C626B]">Adjusted P/E</p>
            <p className="mt-1 text-lg font-medium tabular-figure text-[#1B3B6F]">
              {nse.adjusted_pe ? `${nse.adjusted_pe}x` : '—'}
            </p>
            <p className="text-xs font-mono text-[#5C626B] mt-0.5">
              Adj EPS ₹{nse.audited_adjusted_eps_annualized ?? '—'}
            </p>
          </div>

          <div>
            <p className="text-xs text-[#5C626B]">{nse.index_name} P/E</p>
            <p className="mt-1 text-lg font-medium tabular-figure text-[#141619]">
              {nse.index_pe ? `${nse.index_pe}x` : '—'}
            </p>
            <p className="text-xs text-[#5C626B] mt-0.5">Sector Multiple</p>
          </div>

          <div>
            <p className="text-xs text-[#5C626B]">Spread vs Index</p>
            <p className="mt-1 text-lg font-medium tabular-figure text-[#141619]">
              {nse.pe_spread_vs_index ?? '—'}
            </p>
            <p className="text-xs text-[#5C626B] mt-0.5">Adjusted P/E Delta</p>
          </div>
        </div>

        {nse.volume_analysis_summary && (
          <div className="mt-5 pt-4 border-t border-[#E4E2DC] text-xs text-[#141619]">
            <span className="font-mono text-[#5C626B] mr-2">VOLUME ANALYSIS:</span>
            <span className="font-mono tabular-figure">{nse.volume_analysis_summary}</span>
          </div>
        )}

        {/* Two-Column Live NSE Details: EOD Bhavcopy History & Peer / Corporate Actions */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 pt-5 border-t border-[#E4E2DC]">
          <div>
            <h3 className="text-xs font-semibold text-[#141619] mb-3">
              Recent EOD Bhavcopy Tape ({nse.earnings_window_history.length} Sessions)
            </h3>
            {nse.earnings_window_history.length > 0 ? (
              <div className="overflow-x-auto border border-[#E4E2DC]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F3F2EE] border-b border-[#E4E2DC] text-[#5C626B]">
                      <th className="py-2 px-2.5 font-medium">Date</th>
                      <th className="py-2 px-2.5 font-medium text-right">Open</th>
                      <th className="py-2 px-2.5 font-medium text-right">High</th>
                      <th className="py-2 px-2.5 font-medium text-right">Close</th>
                      <th className="py-2 px-2.5 font-medium text-right">Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E2DC] tabular-figure">
                    {nse.earnings_window_history.slice(-6).map((pt) => (
                      <tr key={pt.date}>
                        <td className="py-1.5 px-2.5">{pt.date}</td>
                        <td className="py-1.5 px-2.5 text-right">{pt.open}</td>
                        <td className="py-1.5 px-2.5 text-right">{pt.high}</td>
                        <td className="py-1.5 px-2.5 text-right font-medium">{pt.close}</td>
                        <td className="py-1.5 px-2.5 text-right">
                          {Number(pt.volume).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-[#5C626B] border border-[#E4E2DC] p-3 bg-[#FAFAF8]">
                No EOD Bhavcopy sessions returned in current NSE MCP response window.
              </p>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-semibold text-[#141619] mb-3">
                NSE Peer Benchmark ({nse.peers.length} Peers)
              </h3>
              {nse.peers.length > 0 ? (
                <div className="overflow-x-auto border border-[#E4E2DC]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F3F2EE] border-b border-[#E4E2DC] text-[#5C626B]">
                        <th className="py-2 px-2.5 font-medium">Ticker</th>
                        <th className="py-2 px-2.5 font-medium text-right">Close / LTP</th>
                        <th className="py-2 px-2.5 font-medium text-right">1D Change %</th>
                        <th className="py-2 px-2.5 font-medium text-right">Period Return %</th>
                        <th className="py-2 px-2.5 font-medium text-right">Volume</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E2DC] tabular-figure">
                      {nse.peers.map((p) => {
                        const rawDayPct =
                          p.raw && typeof p.raw.pct_change !== 'undefined'
                            ? Number(p.raw.pct_change)
                            : null;
                        const periodPct = p.change_pct !== null && p.change_pct !== undefined ? Number(p.change_pct) : null;
                        return (
                          <tr key={p.symbol}>
                            <td className="py-1.5 px-2.5 font-semibold text-[#141619]">
                              {p.symbol}
                            </td>
                            <td className="py-1.5 px-2.5 text-right">{p.ltp ?? '—'}</td>
                            <td
                              className={`py-1.5 px-2.5 text-right ${
                                rawDayPct !== null && Number.isFinite(rawDayPct)
                                  ? rawDayPct >= 0
                                    ? 'text-[#15803D]'
                                    : 'text-[#B91C1C]'
                                  : 'text-[#5C626B]'
                              }`}
                            >
                              {rawDayPct !== null && Number.isFinite(rawDayPct)
                                ? `${rawDayPct > 0 ? '+' : ''}${rawDayPct.toFixed(2)}%`
                                : '—'}
                            </td>
                            <td
                              className={`py-1.5 px-2.5 text-right ${
                                periodPct !== null && Number.isFinite(periodPct)
                                  ? periodPct >= 0
                                    ? 'text-[#15803D]'
                                    : 'text-[#B91C1C]'
                                  : 'text-[#5C626B]'
                              }`}
                            >
                              {periodPct !== null && Number.isFinite(periodPct)
                                ? `${periodPct > 0 ? '+' : ''}${periodPct.toFixed(2)}%`
                                : p.change_pct
                                  ? `${p.change_pct}%`
                                  : '—'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right">
                              {p.volume ? Number(p.volume).toLocaleString('en-IN') : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-[#5C626B] border border-[#E4E2DC] p-3 bg-[#FAFAF8]">
                  Peer comparison rows not populated from live NSE MCP `compare_stocks`.
                </p>
              )}
            </div>

            {nse.corporate_actions.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-[#141619] mb-2">
                  Corporate Actions &amp; Dividend Ex-Dates
                </h3>
                <div className="border border-[#E4E2DC] divide-y divide-[#E4E2DC] text-xs">
                  {nse.corporate_actions.slice(0, 4).map((ca, i) => (
                    <div key={`${ca.ex_date}-${i}`} className="px-3 py-2 flex justify-between gap-3">
                      <span className="text-[#141619]">{ca.subject}</span>
                      <span className="font-mono text-[#5C626B] shrink-0">Ex: {ca.ex_date}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Live NSE MCP Tool Execution Traces */}
        <details className="mt-5 border border-[#E4E2DC] bg-[#FAFAF8]">
          <summary className="px-3.5 py-2 text-xs font-mono text-[#5C626B] cursor-pointer select-none">
            Live NSE MCP Tool Traces ({nse.tool_traces.filter((t) => t.ok).length}/
            {nse.tool_traces.length} calls succeeded)
          </summary>
          <div className="p-3 border-t border-[#E4E2DC] bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] font-mono">
            {nse.tool_traces.map((tr, i) => (
              <div key={`${tr.tool}-${i}`} className="border border-[#E4E2DC] p-2">
                <div className="flex justify-between">
                  <span className="text-[#141619] font-semibold">{tr.tool}</span>
                  <span className={tr.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                    {tr.ok ? 'OK' : 'ERR'}
                  </span>
                </div>
                <p className="text-[#5C626B] mt-0.5">
                  {tr.server} · {tr.duration_ms}ms
                </p>
                {tr.error && <p className="text-[#B91C1C] mt-0.5 truncate">{tr.error}</p>}
              </div>
            ))}
          </div>
        </details>

        {/* Mandatory Persistent NSE Informational-Use Disclaimer */}
        <p className="mt-4 text-[11px] text-[#5C626B] leading-relaxed">{nse.disclaimer}</p>
      </section>

      {/* Page-Cited Institutional Audit Memo (GFM Markdown Tables + Interactive [p. X] Citations) */}
      <section className="bg-white border border-[#E4E2DC] p-6 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[#E4E2DC]">
          <div>
            <p className="text-xs font-mono text-[#5C626B]">
              Synthesized by {run.telemetry.model_versions.reasoning_tier} · Post-Generation Regex
              Citation Gate
            </p>
            <h2 className="font-serif text-xl font-medium text-[#141619] mt-0.5">
              Institutional Audit Memo
            </h2>
          </div>
          <div className="text-xs font-mono tabular-figure">
            <span className="text-[#15803D] font-semibold">
              {run.citation_validation.verified_count} verified citations
            </span>
            <span className="text-[#5C626B] mx-1.5">·</span>
            <span
              className={
                run.citation_validation.unverified_count > 0
                  ? 'text-[#B45309] font-semibold'
                  : 'text-[#5C626B]'
              }
            >
              {run.citation_validation.unverified_count} unverified
            </span>
          </div>
        </div>

        {/* Active Verbatim Page Excerpt Drawer (Revealed when clicking any [p. X] citation) */}
        {selectedPage && run.page_texts[selectedPage] && (
          <div className="mt-5 bg-[#FAFAF8] border border-[#1B3B6F] p-5">
            <div className="flex items-center justify-between pb-2.5 border-b border-[#E4E2DC]">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#1B3B6F]">
                <BookOpen className="w-3.5 h-3.5" />
                VERBATIM SOURCE [Page {selectedPage}]
              </span>
              <button
                type="button"
                onClick={() => setSelectedPage(null)}
                className="text-[#5C626B] hover:text-[#141619] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="mt-3 text-xs font-mono text-[#141619] whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
              {run.page_texts[selectedPage]}
            </pre>
          </div>
        )}

        <div className="mt-6 text-[15px] leading-[1.7] text-[#141619]">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              h1: ({ children }) => (
                <h3 className="font-serif text-xl font-medium text-[#141619] mt-6 mb-2 pb-1.5 border-b border-[#E4E2DC] first:mt-0">
                  {children}
                </h3>
              ),
              h2: ({ children }) => (
                <h3 className="font-serif text-lg font-medium text-[#141619] mt-6 mb-2 pb-1 border-b border-[#E4E2DC] first:mt-0">
                  {children}
                </h3>
              ),
              h3: ({ children }) => (
                <h4 className="font-serif text-base font-medium text-[#141619] mt-5 mb-1.5">
                  {children}
                </h4>
              ),
              p: ({ children }) => (
                <p className="my-3 max-w-[76ch] text-sm sm:text-[15px] leading-[1.72] text-[#141619]">
                  {enhanceNodeCitations(children, run.page_texts, setSelectedPage)}
                </p>
              ),
              ul: ({ children }) => (
                <ul className="my-3 pl-5 list-disc space-y-1.5 max-w-[76ch] text-sm sm:text-[15px] text-[#141619]">
                  {children}
                </ul>
              ),
              ol: ({ children }) => (
                <ol className="my-3 pl-5 list-decimal space-y-1.5 max-w-[76ch] text-sm sm:text-[15px] text-[#141619]">
                  {children}
                </ol>
              ),
              li: ({ children }) => (
                <li className="leading-[1.68]">
                  {enhanceNodeCitations(children, run.page_texts, setSelectedPage)}
                </li>
              ),
              blockquote: ({ children }) => (
                <blockquote className="my-4 p-4 bg-[#FAFAF8] border border-[#E4E2DC] text-sm italic text-[#5C626B] max-w-[76ch]">
                  {children}
                </blockquote>
              ),
              code: ({ children }) => (
                <code className="font-mono text-xs bg-[#F3F2EE] px-1.5 py-0.5 text-[#141619]">
                  {children}
                </code>
              ),
              table: ({ children }) => (
                <div className="my-5 overflow-x-auto border border-[#E4E2DC]">
                  <table className="w-full text-left border-collapse text-xs">{children}</table>
                </div>
              ),
              thead: ({ children }) => (
                <thead className="bg-[#F3F2EE] border-b border-[#E4E2DC] text-[#5C626B]">
                  {children}
                </thead>
              ),
              tbody: ({ children }) => <tbody className="divide-y divide-[#E4E2DC]">{children}</tbody>,
              tr: ({ children }) => <tr className="hover:bg-[#FAFAF8]">{children}</tr>,
              th: ({ children }) => (
                <th className="py-2.5 px-3 font-semibold text-[#141619] whitespace-nowrap">
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td className="py-2.5 px-3 text-[#141619] tabular-figure align-top">
                  {enhanceNodeCitations(children, run.page_texts, setSelectedPage)}
                </td>
              ),
            }}
          >
            {run.audit_memo_markdown}
          </ReactMarkdown>
        </div>
      </section>

      {/* Collapsed Supporting Audit Trail Accordions (Step 01 Page Map & 16-Fact Evidence Ledger) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Accordion 1: Step 01 Coordinate Page Map */}
        <details className="group bg-white border border-[#E4E2DC] self-start">
          <summary className="px-6 py-4 flex items-center justify-between gap-4 cursor-pointer select-none list-none">
            <div>
              <h3 className="font-serif text-base font-medium text-[#141619]">
                Step 01 Coordinate Page Map
              </h3>
              <p className="text-xs text-[#5C626B] mt-0.5">
                {run.page_index_summary.length} indexed source pages · Click any page to inspect
                verbatim text
              </p>
            </div>
            <ChevronDown className="w-4 h-4 text-[#5C626B] transition-transform group-open:rotate-180 shrink-0" />
          </summary>

          <div className="px-6 pb-5 pt-2 border-t border-[#E4E2DC] divide-y divide-[#E4E2DC] max-h-96 overflow-y-auto">
            {run.page_index_summary.map((pg) => (
              <button
                key={pg.page_number}
                type="button"
                onClick={() => setSelectedPage(String(pg.page_number))}
                className={`w-full text-left py-2.5 px-2 transition-colors cursor-pointer ${
                  selectedPage === String(pg.page_number) ? 'bg-[#F3F2EE]' : 'hover:bg-[#FAFAF8]'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-[#1B3B6F]">
                    [p. {pg.page_number}]
                  </span>
                  <span className="font-mono text-[#5C626B]">
                    {pg.detected_notes.length > 0
                      ? pg.detected_notes.join(', ')
                      : `${pg.char_count} chars`}
                  </span>
                </div>
                <p className="text-[11px] text-[#5C626B] mt-1 line-clamp-2">{pg.preview_excerpt}</p>
              </button>
            ))}
          </div>
        </details>

        {/* Accordion 2: Extracted Verbatim Evidence Ledger */}
        <details className="group bg-white border border-[#E4E2DC] self-start">
          <summary className="px-6 py-4 flex items-center justify-between gap-4 cursor-pointer select-none list-none">
            <div>
              <h3 className="font-serif text-base font-medium text-[#141619]">
                Verbatim Evidence Ledger ({run.extracted_facts.length} Facts)
              </h3>
              <p className="text-xs text-[#5C626B] mt-0.5">
                Structured candidate facts extracted across PDF, footnotes, XBRL, and call
              </p>
            </div>
            <ChevronDown className="w-4 h-4 text-[#5C626B] transition-transform group-open:rotate-180 shrink-0" />
          </summary>

          <div className="px-6 pb-5 pt-2 border-t border-[#E4E2DC] divide-y divide-[#E4E2DC] max-h-96 overflow-y-auto">
            {run.extracted_facts.map((fact, idx) => (
              <div key={`${fact.metric_name}-${idx}`} className="py-2.5 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-[#141619]">{fact.metric_name}</span>
                  <span className="font-mono font-semibold tabular-figure text-[#1B3B6F]">
                    {fact.value_str}
                  </span>
                </div>
                <p className="text-[11px] text-[#5C626B] mt-0.5 leading-snug">
                  {fact.verbatim_excerpt}
                </p>
                <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-[#5C626B]">
                  <span>{fact.source_doc}</span>
                  <span>·</span>
                  {fact.page_number ? (
                    <button
                      type="button"
                      onClick={() => setSelectedPage(String(fact.page_number))}
                      className="text-[#1B3B6F] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      [p. {fact.page_number}]
                      <ExternalLink className="w-2.5 h-2.5" />
                    </button>
                  ) : (
                    <span>N/A</span>
                  )}
                  {fact.note_ref && (
                    <>
                      <span>·</span>
                      <span>{fact.note_ref}</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </details>
      </section>
    </div>
  );
};

function enhanceNodeCitations(
  children: React.ReactNode,
  pageTexts: Record<string, string>,
  onSelectPage: (page: string) => void,
): React.ReactNode {
  return React.Children.map(children, (child) => {
    if (typeof child === 'string') {
      return renderCitationAwareText(child, pageTexts, onSelectPage);
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(child) && child.props.children) {
      return React.cloneElement(child, {
        children: enhanceNodeCitations(child.props.children, pageTexts, onSelectPage),
      });
    }
    return child;
  });
}

/**
 * Safely renders citation tokens ([p. X] and [UNVERIFIED CITATION: NEEDS_REVIEW]) as
 * interactive React buttons without raw HTML injection.
 */
function renderCitationAwareText(
  text: string,
  pageTexts: Record<string, string>,
  onSelectPage: (page: string) => void,
): React.ReactNode {
  const parts = text.split(/(\[(?:p\.|Page)\s*\d+\]|\[UNVERIFIED CITATION: NEEDS_REVIEW\])/gi);
  return parts.map((part, i) => {
    if (part === '[UNVERIFIED CITATION: NEEDS_REVIEW]') {
      return (
        <span key={i} className="font-mono text-xs font-semibold text-[#B45309] ml-1">
          {part}
        </span>
      );
    }
    const m = part.match(/^\[(?:p\.|Page)\s*(\d+)\]$/i);
    if (m) {
      const pNum = m[1];
      const exists = Boolean(pageTexts[pNum]);
      return (
        <button
          key={i}
          type="button"
          onClick={() => exists && onSelectPage(pNum)}
          className={`font-mono text-xs mx-0.5 ${
            exists
              ? 'text-[#1B3B6F] underline underline-offset-2 hover:text-[#132C54] cursor-pointer'
              : 'text-[#B45309]'
          }`}
        >
          {part}
        </button>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}
