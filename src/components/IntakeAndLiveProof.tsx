import React, { useState } from 'react';
import {
  ArrowRight,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Play,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  AuditRunResult,
  ComplianceFramework,
  FinancialScope,
  QuarterType,
} from '../types/kushim';

interface Props {
  isRunning: boolean;
  runningStageIndex: number;
  error: string | null;
  onLaunchInfosysBenchmark: () => Promise<void>;
  onRunCustomAudit: (formData: FormData) => Promise<void>;
  latestRun: AuditRunResult | null;
  onNavigateToLedger: () => void;
}

const PIPELINE_STAGES = [
  {
    id: 1,
    title: '01. Structural Indexing',
    detail: 'Page-level PDF Map<page, text> (unpdf) + XBRL XML tags (fast-xml-parser)',
  },
  {
    id: 2,
    title: '02. 4-Way Parallel Fan-Out',
    detail: '3× Gemini 4 Hydrogen extraction workers + Live Official NSE MCP (20s timeout)',
  },
  {
    id: 3,
    title: '03. Dual-Gate Enforcement',
    detail: 'Gate 1 fixed-point decimal.js (0.5% threshold) + Gate 2 SEBI/Ind AS/MCA rulebook',
  },
  {
    id: 4,
    title: '04. Synthesis & Citation Gate',
    detail: 'Gemini 4 Carbon Audit Memo + deterministic [p. X] & Note X.X regex verifier',
  },
  {
    id: 5,
    title: '05. Live-Formula .xlsx & Digest',
    detail: '4-tab exceljs workbook (formula + decimal.js cached results) + SHA-256 hash',
  },
];

export const IntakeAndLiveProof: React.FC<Props> = ({
  isRunning,
  runningStageIndex,
  error,
  onLaunchInfosysBenchmark,
  onRunCustomAudit,
  latestRun,
  onNavigateToLedger,
}) => {
  const [ticker, setTicker] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [quarter, setQuarter] = useState('Q3 FY26');
  const [quarterType, setQuarterType] = useState<QuarterType>('Q3');
  const [scope, setScope] = useState<FinancialScope>('CONSOLIDATED');
  const [tolerance, setTolerance] = useState('0.5');
  const [frameworks, setFrameworks] = useState<ComplianceFramework[]>([
    'SEBI_LODR',
    'IND_AS',
    'MCA_SCH_III',
  ]);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [xbrlFile, setXbrlFile] = useState<File | null>(null);
  const [callFile, setCallFile] = useState<File | null>(null);
  const [dragTarget, setDragTarget] = useState<'pdf' | 'xbrl' | 'call' | null>(null);

  const [filingText, setFilingText] = useState('');
  const [callText, setCallText] = useState('');
  const [xbrlText, setXbrlText] = useState('');
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const [searchResults, setSearchResults] = useState<Array<{ symbol: string; name?: string }>>([]);
  const [isSearchingNse, setIsSearchingNse] = useState(false);

  const toggleFramework = (fw: ComplianceFramework) => {
    setFrameworks((prev) =>
      prev.includes(fw) ? prev.filter((item) => item !== fw) : [...prev, fw],
    );
  };

  const handleNseLookup = async () => {
    if (!ticker.trim()) return;
    setIsSearchingNse(true);
    try {
      const res = await fetch(`/api/nse/search?q=${encodeURIComponent(ticker.trim())}`);
      const data = await res.json();
      setSearchResults(Array.isArray(data.matches) ? data.matches : []);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearchingNse(false);
    }
  };

  const handleDropFile = (
    e: React.DragEvent<HTMLLabelElement>,
    slot: 'pdf' | 'xbrl' | 'call',
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    setFormNotice(null);
    if (slot === 'pdf') setPdfFile(dropped);
    if (slot === 'xbrl') setXbrlFile(dropped);
    if (slot === 'call') setCallFile(dropped);
  };

  const handleSubmitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormNotice(null);

    if (!ticker.trim()) {
      setFormNotice('Enter an NSE ticker symbol (for example TCS, RELIANCE, or INFY).');
      return;
    }

    if (!pdfFile && !filingText.trim()) {
      setFormNotice(
        'Upload a Board Financial Results PDF (or paste page-marked filing text below), or click "Try 1-Click Infosys Q3 FY26 Sample" to test with the built-in benchmark.',
      );
      return;
    }

    const fd = new FormData();
    fd.append('ticker_symbol', ticker.trim().toUpperCase());
    if (companyName.trim()) fd.append('company_name', companyName.trim());
    fd.append('quarter', quarter.trim() || 'Q3 FY26');
    fd.append('quarter_type', quarterType);
    fd.append('scope', scope);
    fd.append('variance_threshold_pct', tolerance);
    fd.append('compliance_frameworks', JSON.stringify(frameworks));
    fd.append('use_infosys_benchmark', 'false');
    if (pdfFile) fd.append('filing_pdf', pdfFile);
    if (xbrlFile) fd.append('xbrl_xml_file', xbrlFile);
    if (callFile) fd.append('call_file', callFile);
    if (filingText.trim()) fd.append('filing_text', filingText.trim());
    if (callText.trim()) fd.append('call_text', callText.trim());
    if (xbrlText.trim()) fd.append('xbrl_xml', xbrlText.trim());

    await onRunCustomAudit(fd);
  };

  return (
    <div className="space-y-8">
      {/* Live 5-Stage Pipeline Progress Banner (Shown Actively While Running) */}
      {isRunning && (
        <section className="bg-white border border-[#1B3B6F] p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E4E2DC]">
            <div className="flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 text-[#1B3B6F] animate-spin shrink-0" />
              <div>
                <h2 className="font-serif text-lg font-medium text-[#141619]">
                  Executing Five-Stage Dual-Gate Pipeline…
                </h2>
                <p className="text-xs text-[#5C626B]">
                  Parallel Gemini 4 Hydrogen extraction, Official NSE MCP fetch, decimal.js Gate 1,
                  and SEBI/Ind AS Gate 2
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-[#1B3B6F]">Target SLA &lt; 60s</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-[#E4E2DC] mt-4">
            {PIPELINE_STAGES.map((stage) => {
              const active = runningStageIndex === stage.id;
              const complete = runningStageIndex > stage.id;
              return (
                <div key={stage.id} className="py-3 md:py-2 md:px-4 first:md:pl-0 last:md:pr-0">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        active
                          ? 'text-[#1B3B6F]'
                          : complete
                            ? 'text-[#15803D]'
                            : 'text-[#5C626B]'
                      }`}
                    >
                      {stage.title}
                    </span>
                    {active && <Loader2 className="w-3.5 h-3.5 text-[#1B3B6F] animate-spin" />}
                    {complete && (
                      <span className="text-[11px] font-mono text-[#15803D]">DONE</span>
                    )}
                  </div>
                  <p className="text-xs text-[#5C626B] mt-1 leading-relaxed">{stage.detail}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Upstream / Validation Error Surface */}
      {(error || formNotice) && (
        <div className="bg-white border border-[#B91C1C] p-5">
          <p className="text-xs font-mono font-semibold text-[#B91C1C]">
            {error ? 'EXECUTION HALTED — UPSTREAM OR VALIDATION ERROR' : 'PRE-FLIGHT INPUT REQUIRED'}
          </p>
          <p className="mt-1.5 text-sm text-[#141619] leading-relaxed">{error ?? formNotice}</p>
        </div>
      )}

      {/* Upload-First New Financial Verification Card */}
      <section className="bg-white border border-[#E4E2DC] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 pb-6 border-b border-[#E4E2DC]">
          <div>
            <p className="text-xs font-mono text-[#5C626B]">
              Zero-Login Verification · Fixed-Point decimal.js + Live Official NSE MCP
            </p>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#141619] mt-1">
              New Financial Verification
            </h1>
            <p className="text-sm text-[#5C626B] mt-1.5 max-w-2xl">
              Drop a board financial results PDF, optional SEBI/MCA XBRL XML instance, and earnings
              call commentary for any NSE-listed issuer—or try the 1-click Infosys Q3 FY26 sample.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={isRunning}
              onClick={onLaunchInfosysBenchmark}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#1B3B6F] bg-[#FAFAF8] border border-[#1B3B6F] hover:bg-[#F3F2EE] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Try 1-Click Infosys Q3 FY26 Sample</span>
            </button>

            {latestRun && !isRunning && (
              <button
                type="button"
                onClick={onNavigateToLedger}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-[#141619] bg-white border border-[#E4E2DC] hover:bg-[#FAFAF8] transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Results ({latestRun.ticker_symbol})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmitCustom} className="mt-6 space-y-7">
          {/* Primary Drag-and-Drop Artifact Zones */}
          <div>
            <p className="text-xs font-medium text-[#141619] mb-2.5">
              1. Drop Filing Artifacts (Drag &amp; Drop or Click to Browse)
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Slot 1: Board Results PDF */}
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget('pdf');
                }}
                onDragLeave={() => setDragTarget((curr) => (curr === 'pdf' ? null : curr))}
                onDrop={(e) => handleDropFile(e, 'pdf')}
                className={`relative flex flex-col justify-between border border-dashed p-5 transition-colors cursor-pointer min-h-[132px] ${
                  dragTarget === 'pdf'
                    ? 'border-[#1B3B6F] bg-[#F3F2EE]'
                    : pdfFile
                      ? 'border-[#15803D] bg-[#FAFAF8]'
                      : 'border-[#CFCBC2] bg-[#FAFAF8] hover:border-[#1B3B6F]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#141619]">
                    <FileText className="w-4 h-4 text-[#1B3B6F] shrink-0" />
                    <span>Board Results PDF *</span>
                  </div>
                  {pdfFile && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setPdfFile(null);
                      }}
                      title="Remove file"
                      className="text-[#5C626B] hover:text-[#141619] p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-3">
                  {pdfFile ? (
                    <>
                      <p className="text-xs font-mono font-semibold text-[#15803D] truncate">
                        {pdfFile.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#5C626B] mt-0.5">
                        {(pdfFile.size / 1024).toFixed(1)} KB · Ready for page indexing
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-[#141619] font-medium">
                        Drop .pdf statement or click to browse
                      </p>
                      <p className="text-[11px] text-[#5C626B] mt-0.5">
                        Indexed page-by-page via unpdf for [p. X] citations
                      </p>
                    </>
                  )}
                </div>
                <input
                  type="file"
                  accept=".pdf,.txt"
                  onChange={(e) => {
                    setFormNotice(null);
                    setPdfFile(e.target.files?.[0] ?? null);
                  }}
                  className="hidden"
                />
              </label>

              {/* Slot 2: SEBI / MCA XBRL XML (Optional) */}
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget('xbrl');
                }}
                onDragLeave={() => setDragTarget((curr) => (curr === 'xbrl' ? null : curr))}
                onDrop={(e) => handleDropFile(e, 'xbrl')}
                className={`relative flex flex-col justify-between border border-dashed p-5 transition-colors cursor-pointer min-h-[132px] ${
                  dragTarget === 'xbrl'
                    ? 'border-[#1B3B6F] bg-[#F3F2EE]'
                    : xbrlFile
                      ? 'border-[#15803D] bg-[#FAFAF8]'
                      : 'border-[#CFCBC2] bg-[#FAFAF8] hover:border-[#1B3B6F]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#141619]">
                    <FileCode2 className="w-4 h-4 text-[#1B3B6F] shrink-0" />
                    <span>SEBI / MCA XBRL XML</span>
                  </div>
                  {xbrlFile && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setXbrlFile(null);
                      }}
                      title="Remove file"
                      className="text-[#5C626B] hover:text-[#141619] p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-3">
                  {xbrlFile ? (
                    <>
                      <p className="text-xs font-mono font-semibold text-[#15803D] truncate">
                        {xbrlFile.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#5C626B] mt-0.5">
                        {(xbrlFile.size / 1024).toFixed(1)} KB · Ready for XBRL parity
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-[#141619] font-medium">
                        Optional .xml instance file
                      </p>
                      <p className="text-[11px] text-[#5C626B] mt-0.5">
                        Enables SEBI-XBRL-PARITY &amp; MCA V3 absolute-₹ audit
                      </p>
                    </>
                  )}
                </div>
                <input
                  type="file"
                  accept=".xml"
                  onChange={(e) => setXbrlFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>

              {/* Slot 3: Earnings Call Transcript (Optional) */}
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget('call');
                }}
                onDragLeave={() => setDragTarget((curr) => (curr === 'call' ? null : curr))}
                onDrop={(e) => handleDropFile(e, 'call')}
                className={`relative flex flex-col justify-between border border-dashed p-5 transition-colors cursor-pointer min-h-[132px] ${
                  dragTarget === 'call'
                    ? 'border-[#1B3B6F] bg-[#F3F2EE]'
                    : callFile
                      ? 'border-[#15803D] bg-[#FAFAF8]'
                      : 'border-[#CFCBC2] bg-[#FAFAF8] hover:border-[#1B3B6F]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#141619]">
                    <FileSpreadsheet className="w-4 h-4 text-[#1B3B6F] shrink-0" />
                    <span>Earnings Call Transcript</span>
                  </div>
                  {callFile && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCallFile(null);
                      }}
                      title="Remove file"
                      className="text-[#5C626B] hover:text-[#141619] p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-3">
                  {callFile ? (
                    <>
                      <p className="text-xs font-mono font-semibold text-[#15803D] truncate">
                        {callFile.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#5C626B] mt-0.5">
                        {(callFile.size / 1024).toFixed(1)} KB · Ready for claim audit
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-[#141619] font-medium">
                        Optional .txt, .md, or .pdf transcript
                      </p>
                      <p className="text-[11px] text-[#5C626B] mt-0.5">
                        Cross-checks management non-GAAP margin claims
                      </p>
                    </>
                  )}
                </div>
                <input
                  type="file"
                  accept=".txt,.md,.pdf"
                  onChange={(e) => setCallFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Issuer & Statutory Gate Parameters */}
          <div>
            <p className="text-xs font-medium text-[#141619] mb-2.5">
              2. Configure NSE Issuer &amp; Dual-Gate Parameters
            </p>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-6">
                <label className="block text-xs text-[#5C626B] mb-1.5">NSE Ticker Symbol *</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={ticker}
                    onChange={(e) => {
                      setFormNotice(null);
                      setTicker(e.target.value.toUpperCase());
                    }}
                    placeholder="e.g. TCS, RELIANCE, HDFCBANK, INFY"
                    className="w-full min-w-0 px-3 py-2 text-sm font-mono bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                  />
                  <button
                    type="button"
                    onClick={handleNseLookup}
                    disabled={isSearchingNse || !ticker.trim()}
                    title="Lookup symbol on Official NSE MCP"
                    className="px-3.5 py-2 text-xs font-medium bg-[#F3F2EE] border border-[#E4E2DC] hover:bg-[#E4E2DC] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    {isSearchingNse ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>Lookup</span>
                  </button>
                </div>
                {searchResults.length > 0 && (
                  <div className="mt-1.5 border border-[#E4E2DC] bg-white divide-y divide-[#E4E2DC] max-h-36 overflow-y-auto">
                    {searchResults.map((match) => (
                      <button
                        key={match.symbol}
                        type="button"
                        onClick={() => {
                          setTicker(match.symbol);
                          if (match.name) setCompanyName(match.name);
                          setSearchResults([]);
                        }}
                        className="w-full text-left px-3 py-1.5 text-xs hover:bg-[#F3F2EE] flex justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-mono font-semibold text-[#141619]">
                          {match.symbol}
                        </span>
                        <span className="text-[#5C626B] truncate">{match.name ?? ''}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:col-span-6">
                <label className="block text-xs text-[#5C626B] mb-1.5">
                  Issuer Legal Name (Optional)
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. HDFC Bank Limited or Tata Consultancy Services Ltd"
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-3">
                <label className="block text-xs text-[#5C626B] mb-1.5">Quarter Label</label>
                <input
                  type="text"
                  value={quarter}
                  onChange={(e) => setQuarter(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                />
              </div>

              <div className="md:col-span-5">
                <label className="block text-xs text-[#5C626B] mb-1.5">Statutory Window</label>
                <select
                  value={quarterType}
                  onChange={(e) => setQuarterType(e.target.value as QuarterType)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                >
                  <option value="Q1">Q1 (45-day window)</option>
                  <option value="Q2">Q2 (Half-Year + Part D)</option>
                  <option value="Q3">Q3 (45-day window)</option>
                  <option value="Q4_FY">Q4 / FY (Reg 33(3)(e) + Part E)</option>
                </select>
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs text-[#5C626B] mb-1.5">Consolidation Scope</label>
                <div className="flex border border-[#E4E2DC] bg-[#FAFAF8] p-0.5">
                  {(['CONSOLIDATED', 'STANDALONE'] as FinancialScope[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScope(s)}
                      className={`flex-1 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        scope === s
                          ? 'bg-white text-[#141619] border border-[#E4E2DC]'
                          : 'text-[#5C626B] hover:text-[#141619]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-4">
                <label className="block text-xs text-[#5C626B] mb-1.5">
                  Gate 1 Relative-Error Ceiling (%)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  max="5"
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-figure bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                />
              </div>

              <div className="md:col-span-8">
                <label className="block text-xs text-[#5C626B] mb-1.5">
                  Gate 2 Statutory Frameworks
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  {(['SEBI_LODR', 'IND_AS', 'MCA_SCH_III'] as ComplianceFramework[]).map((fw) => (
                    <button
                      key={fw}
                      type="button"
                      onClick={() => toggleFramework(fw)}
                      className={`px-3 py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                        frameworks.includes(fw)
                          ? 'bg-[#1B3B6F] text-white border-[#1B3B6F]'
                          : 'bg-[#FAFAF8] text-[#5C626B] border-[#E4E2DC] hover:text-[#141619]'
                      }`}
                    >
                      {fw}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Optional Direct Text Paste Accordion */}
          <details className="border border-[#E4E2DC] bg-[#FAFAF8]">
            <summary className="px-4 py-2.5 text-xs font-medium text-[#141619] cursor-pointer select-none">
              Or paste raw page-marked filing text, transcript, or XBRL XML directly (optional)
            </summary>
            <div className="p-4 border-t border-[#E4E2DC] grid grid-cols-1 lg:grid-cols-3 gap-4 bg-white">
              <div>
                <label className="block text-xs text-[#5C626B] mb-1">
                  Filing Text (use [Page 3], [Page 38] markers)
                </label>
                <textarea
                  rows={5}
                  value={filingText}
                  onChange={(e) => {
                    setFormNotice(null);
                    setFilingText(e.target.value);
                  }}
                  placeholder="[Page 3] Revenue from Operations: 45,479..."
                  className="w-full p-2.5 text-xs font-mono bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#5C626B] mb-1">
                  Earnings Call / Release Commentary
                </label>
                <textarea
                  rows={5}
                  value={callText}
                  onChange={(e) => setCallText(e.target.value)}
                  placeholder="[Page 4] Adjusted operating margin was 21.2%..."
                  className="w-full p-2.5 text-xs font-mono bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#5C626B] mb-1">
                  SEBI / MCA XBRL XML Snippet
                </label>
                <textarea
                  rows={5}
                  value={xbrlText}
                  onChange={(e) => setXbrlText(e.target.value)}
                  placeholder='<in-bse-fin:RevenueFromOperations decimals="0">454790000000</in-bse-fin:RevenueFromOperations>'
                  className="w-full p-2.5 text-xs font-mono bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                />
              </div>
            </div>
          </details>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#E4E2DC]">
            <p className="text-xs text-[#5C626B]">
              Max file size 20 MB · Live NSE market valuation fetched automatically for your NSE
              ticker.
            </p>
            <button
              type="submit"
              disabled={isRunning}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Run Dual-Gate Verification</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
