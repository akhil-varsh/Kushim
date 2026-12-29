import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useInView,
  useReducedMotion,
} from 'framer-motion';
import { ArrowRight, CheckCircle2, FileSpreadsheet, Play, ShieldAlert, Terminal } from 'lucide-react';

interface LandingPageProps {
  onOpenWorkspace: (initialTab?: 'intake' | 'mcp') => void;
  onRunInfosysLiveProof: () => void;
}

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  indianFormat?: boolean;
  duration?: number;
  triggerOnView?: boolean;
  className?: string;
}

const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  indianFormat = false,
  duration = 0.75,
  triggerOnView = false,
  className = '',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(spanRef, { once: true, margin: '-40px' });
  const prevValueRef = useRef<number>(triggerOnView ? 0 : value);
  const [displayValue, setDisplayValue] = useState<number>(
    prefersReducedMotion ? value : triggerOnView ? 0 : value,
  );

  useEffect(() => {
    if (prefersReducedMotion) {
      setDisplayValue(value);
      prevValueRef.current = value;
      return;
    }
    if (triggerOnView && !inView) return;

    const from = prevValueRef.current;
    const controls = animate(from, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => setDisplayValue(latest),
      onComplete: () => {
        prevValueRef.current = value;
      },
    });
    prevValueRef.current = value;
    return () => controls.stop();
  }, [value, inView, triggerOnView, duration, prefersReducedMotion]);

  const formatted = indianFormat
    ? displayValue.toLocaleString('en-IN', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    : displayValue.toFixed(decimals);

  return (
    <span ref={spanRef} className={`tabular-figure ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenWorkspace,
  onRunInfosysLiveProof,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [previewMode, setPreviewMode] = useState<'verified' | 'adversarial'>('verified');
  const [autoCyclePaused, setAutoCyclePaused] = useState(false);

  const flowRef = useRef<HTMLDivElement | null>(null);
  const flowInView = useInView(flowRef, { once: true, margin: '-80px' });

  const dualGateRef = useRef<HTMLDivElement | null>(null);
  const dualGateInView = useInView(dualGateRef, { once: true, margin: '-80px' });

  const mcpRef = useRef<HTMLDivElement | null>(null);
  const mcpInView = useInView(mcpRef, { once: true, margin: '-80px' });

  // Gentle auto-cycle on hero preview card until the visitor interacts or hovers
  useEffect(() => {
    if (prefersReducedMotion || autoCyclePaused) return;
    const id = window.setInterval(() => {
      setPreviewMode((prev) => (prev === 'verified' ? 'adversarial' : 'verified'));
    }, 5200);
    return () => window.clearInterval(id);
  }, [prefersReducedMotion, autoCyclePaused]);

  const isAdversarial = previewMode === 'adversarial';

  const heroSpring = {
    type: 'spring' as const,
    stiffness: 240,
    damping: 26,
    mass: 0.9,
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-[#141619] selection:bg-[#1B3B6F] selection:text-white">
      {/* Strict 3-Zone Sticky Top Navigation */}
      <header className="sticky top-0 z-30 h-16 bg-[#FAFAF8]/95 backdrop-blur-sm border-b border-[#E4E2DC]">
        <div className="max-w-[1220px] h-full mx-auto px-6 lg:px-10 flex items-center justify-between gap-8">
          {/* Zone 1: Single clean serif wordmark */}
          <a
            href="#top"
            className="font-serif text-2xl font-medium tracking-tight text-[#141619] whitespace-nowrap shrink-0"
          >
            Kushim
          </a>

          {/* Zone 2: Minimal single-line anchor links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-[#5C626B]"
          >
            <a
              href="#how-it-works"
              className="hover:text-[#141619] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#dual-gate"
              className="hover:text-[#141619] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Dual-Gate
            </a>
            <a
              href="#mcp"
              className="hover:text-[#141619] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              MCP
            </a>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onOpenWorkspace('intake')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3B6F]"
            >
              Open Workspace
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Split Kinetic Hero */}
        <section className="max-w-[1220px] mx-auto px-6 lg:px-10 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Hero Column */}
            <div className="lg:col-span-6 flex flex-col justify-center">
              <motion.p
                initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...heroSpring, delay: 0.04 }}
                className="text-xs font-mono text-[#5C626B]"
              >
                Uruk Tablet c. 3200 BCE · Dual-Gate Financial Verification · Indian Equities
              </motion.p>

              <h1 className="mt-4 font-serif text-[clamp(2.35rem,4.3vw,3.8rem)] leading-[1.08] font-medium tracking-tight text-[#141619]">
                <motion.span
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...heroSpring, delay: 0.1 }}
                  className="block"
                >
                  AI can fail a check.
                </motion.span>
                <motion.span
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...heroSpring, delay: 0.2 }}
                  className="block text-[#1B3B6F]"
                >
                  Never pass one.
                </motion.span>
              </h1>

              <motion.p
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...heroSpring, delay: 0.28 }}
                className="mt-5 text-base lg:text-[17px] leading-[1.65] text-[#5C626B] max-w-[54ch]"
              >
                Kushim reconciles board PDFs, hidden footnotes, earnings call claims, SEBI XBRL XML,
                and live Official NSE market feeds—enforcing every number in fixed-point{' '}
                <span className="font-mono text-sm text-[#141619]">decimal.js</span> before export.
              </motion.p>

              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...heroSpring, delay: 0.36 }}
                className="mt-8 flex flex-wrap items-center gap-3.5"
              >
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('intake')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B3B6F]"
                >
                  <span>Open Workspace</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onRunInfosysLiveProof}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#141619] bg-white border border-[#E4E2DC] hover:bg-[#F3F2EE] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141619]"
                >
                  <Play className="w-3.5 h-3.5 text-[#1B3B6F]" />
                  <span>Run Infosys Q3 FY26 Live Proof</span>
                </button>
              </motion.div>

              <motion.p
                initial={prefersReducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4, delay: 0.46 }}
                className="mt-5 text-xs text-[#5C626B]"
              >
                Zero-login workspace ready · Optional Google Sign-In strictly for SA 230 WORM locks
              </motion.p>
            </div>

            {/* Right Hero Column: Interactive Dual-Gate Verification Preview Card */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...heroSpring, delay: 0.22 }}
              onMouseEnter={() => setAutoCyclePaused(true)}
              onMouseLeave={() => setAutoCyclePaused(false)}
              className="lg:col-span-6 flex"
            >
              <div className="w-full bg-white border border-[#E4E2DC] p-6 sm:p-8 flex flex-col justify-between">
                {/* Preview Header + Interactive Mode Switch */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E4E2DC]">
                  <div>
                    <p className="text-xs font-mono text-[#5C626B]">
                      INFY · Q3 FY26 · Gate 1 Fixed-Point Bridge
                    </p>
                    <h2 className="font-serif text-lg font-medium text-[#141619] mt-0.5">
                      Live Statutory-to-Adjusted Verification
                    </h2>
                  </div>

                  {/* Interactive Segmented Control */}
                  <div
                    role="group"
                    aria-label="Preview Verification Scenario"
                    className="flex items-center p-0.5 bg-[#F3F2EE] border border-[#E4E2DC]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAutoCyclePaused(true);
                        setPreviewMode('verified');
                      }}
                      className={`px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        !isAdversarial
                          ? 'bg-white text-[#141619] border border-[#E4E2DC]'
                          : 'text-[#5C626B] hover:text-[#141619] border border-transparent'
                      }`}
                    >
                      21.2% Bridge
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoCyclePaused(true);
                        setPreviewMode('adversarial');
                      }}
                      className={`px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        isAdversarial
                          ? 'bg-white text-[#B91C1C] border border-[#E4E2DC] font-semibold'
                          : 'text-[#5C626B] hover:text-[#141619] border border-transparent'
                      }`}
                    >
                      23.0% False Claim
                    </button>
                  </div>
                </div>

                {/* 3-Step Margin Bridge Rows with Rolling Monospace Figures */}
                <div className="divide-y divide-[#E4E2DC] my-3">
                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-[#141619]">
                        Statutory Operating Profit (18.4%)
                      </p>
                      <p className="text-xs font-mono text-[#5C626B] mt-0.5">
                        IFRS Consolidated P&amp;L [p. 3] · Rev ₹45,479 Cr
                      </p>
                    </div>
                    <AnimatedNumber
                      value={8355}
                      decimals={2}
                      prefix="₹"
                      suffix=" Cr"
                      indianFormat
                      triggerOnView
                      className="text-sm font-semibold text-[#141619] shrink-0"
                    />
                  </div>

                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-[#141619]">
                        Hidden Footnote Provision (+283 bps)
                      </p>
                      <p className="text-xs font-mono text-[#1B3B6F] mt-0.5">
                        Note 2.19.4 [p. 38] · New Labour Codes Impact
                      </p>
                    </div>
                    <AnimatedNumber
                      value={1289}
                      decimals={2}
                      prefix="+₹"
                      suffix=" Cr"
                      indianFormat
                      triggerOnView
                      className="text-sm font-semibold text-[#1B3B6F] shrink-0"
                    />
                  </div>

                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-[#141619]">
                        Audited Adjusted Operating Ceiling
                      </p>
                      <p className="text-xs font-mono text-[#5C626B] mt-0.5">
                        (8,355 + 1,289) / 45,479 = 21.2054%
                      </p>
                    </div>
                    <AnimatedNumber
                      value={9644}
                      decimals={2}
                      prefix="₹"
                      suffix=" Cr"
                      indianFormat
                      triggerOnView
                      className="text-sm font-semibold text-[#15803D] shrink-0"
                    />
                  </div>
                </div>

                {/* Dynamic Gate 1 Claim Test Outcome Surface */}
                <div
                  className={`mt-2 p-4 border transition-colors relative ${
                    isAdversarial
                      ? 'bg-[#FEF2F2] border-[#B91C1C]'
                      : 'bg-[#FAFAF8] border-[#E4E2DC]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono text-[#5C626B]">
                        {isAdversarial
                          ? 'ADVERSARIAL TRANSCRIPT INJECTION: 23.0% MARGIN'
                          : 'MANAGEMENT TRANSCRIPT CLAIM: 21.2% MARGIN'}
                      </p>
                      <div className="mt-1.5 flex items-baseline gap-3">
                        <span className="text-xs text-[#5C626B]">Implied Profit:</span>
                        <AnimatedNumber
                          value={isAdversarial ? 10460.17 : 9641.55}
                          decimals={2}
                          prefix="₹"
                          suffix=" Cr"
                          indianFormat
                          duration={0.55}
                          className="text-base font-semibold text-[#141619]"
                        />
                      </div>
                      <div className="mt-1 flex items-baseline gap-3 text-xs font-mono">
                        <span className="text-[#5C626B]">Variance vs Audited:</span>
                        <AnimatedNumber
                          value={isAdversarial ? 816.17 : 2.45}
                          decimals={2}
                          prefix={isAdversarial ? '+₹' : '-₹'}
                          suffix=" Cr"
                          indianFormat
                          duration={0.55}
                          className={
                            isAdversarial
                              ? 'font-semibold text-[#B91C1C]'
                              : 'font-semibold text-[#15803D]'
                          }
                        />
                        <span className="text-[#5C626B]">·</span>
                        <AnimatedNumber
                          value={isAdversarial ? 7.8 : 0.03}
                          decimals={2}
                          suffix="% err"
                          duration={0.55}
                          className={isAdversarial ? 'text-[#B91C1C]' : 'text-[#15803D]'}
                        />
                      </div>
                    </div>

                    {/* Spring-Animated Gate 1 Stamp */}
                    <AnimatePresence mode="wait">
                      {isAdversarial ? (
                        <motion.div
                          key="stamp-variance"
                          initial={
                            prefersReducedMotion
                              ? false
                              : { opacity: 0, scale: 1.28, rotate: -6 }
                          }
                          animate={{ opacity: 1, scale: 1, rotate: -1.5 }}
                          exit={{ opacity: 0, scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                          className="border-2 border-[#B91C1C] bg-white px-3 py-1.5 text-right shrink-0"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-[#B91C1C]">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>FLAG_VARIANCE</span>
                          </div>
                          <p className="text-[11px] font-mono text-[#B91C1C] tabular-figure">
                            +₹816.17 Cr (&gt;0.5%)
                          </p>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="stamp-pass"
                          initial={
                            prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }
                          }
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 340, damping: 24 }}
                          className="border border-[#15803D] bg-white px-3 py-1.5 text-right shrink-0"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-mono font-semibold text-[#15803D]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>PASS · 21.2%</span>
                          </div>
                          <p className="text-[11px] font-mono text-[#5C626B] tabular-figure">
                            ≤ 0.50% ceiling
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Rolling Metrics Strip */}
        <section className="border-y border-[#E4E2DC] bg-white">
          <div className="max-w-[1220px] mx-auto px-6 lg:px-10 py-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6 lg:divide-x lg:divide-[#E4E2DC]">
            <div className="lg:pr-4">
              <p className="text-2xl lg:text-3xl font-medium text-[#141619]">
                <AnimatedNumber value={60} prefix="<" suffix="s" triggerOnView />
              </p>
              <p className="text-xs text-[#5C626B] mt-1">End-to-End Pipeline SLA</p>
            </div>

            <div className="lg:px-6">
              <p className="text-2xl lg:text-3xl font-medium text-[#141619]">
                <AnimatedNumber value={0} suffix="%" triggerOnView />
              </p>
              <p className="text-xs text-[#5C626B] mt-1">LLM Math Permitted</p>
            </div>

            <div className="lg:px-6">
              <p className="text-2xl lg:text-3xl font-medium text-[#1B3B6F]">
                <AnimatedNumber value={0.5} decimals={1} suffix="%" triggerOnView />
              </p>
              <p className="text-xs text-[#5C626B] mt-1">Relative-Error Tolerance</p>
            </div>

            <div className="lg:px-6">
              <p className="text-2xl lg:text-3xl font-medium text-[#141619]">
                <AnimatedNumber value={7} triggerOnView />
              </p>
              <p className="text-xs text-[#5C626B] mt-1">SEBI / Ind AS / MCA Rules</p>
            </div>

            <div className="lg:pl-6">
              <p className="text-2xl lg:text-3xl font-medium text-[#141619]">
                <AnimatedNumber value={4} triggerOnView />
              </p>
              <p className="text-xs text-[#5C626B] mt-1">JSON-RPC 2.0 MCP Tools</p>
            </div>
          </div>
        </section>

        {/* Plain-English "Why This Exists" 3-Column Strip */}
        <section className="max-w-[1220px] mx-auto px-6 lg:px-10 pt-14 lg:pt-20">
          <div className="mb-6">
            <p className="text-xs font-mono text-[#5C626B]">Why This Exists</p>
            <h2 className="mt-1.5 font-serif text-2xl lg:text-3xl font-medium text-[#141619]">
              Plain-English overview for finance, audit, and technical reviewers.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <article className="bg-white border border-[#E4E2DC] p-6">
              <p className="text-xs font-mono text-[#B91C1C]">01 · The Problem</p>
              <h3 className="mt-2 font-serif text-lg font-medium text-[#141619]">The Problem</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C626B]">
                Companies publish 40-page earnings PDFs, XML filings, and executive calls. Regular
                AI hallucinates math and misses buried footnotes, risking ₹800+ Cr errors or daily
                SEBI filing fines.
              </p>
            </article>

            <article className="bg-white border border-[#E4E2DC] p-6">
              <p className="text-xs font-mono text-[#1B3B6F]">02 · How Kushim Solves It</p>
              <h3 className="mt-2 font-serif text-lg font-medium text-[#141619]">
                How Kushim Solves It
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C626B]">
                Gemini 4 only reads and extracts facts. Strict code (Gate 1 math + Gate 2 Indian
                legal rules) verifies every number before anything can pass.
              </p>
            </article>

            <article className="bg-white border border-[#E4E2DC] p-6">
              <p className="text-xs font-mono text-[#15803D]">03 · Who Uses It</p>
              <h3 className="mt-2 font-serif text-lg font-medium text-[#141619]">Who Uses It</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C626B]">
                CFO teams checking filings before upload, Chartered Accountants signing audits, and
                AI agents (Gemini, Codex, Claude) calling Kushim via MCP.
              </p>
            </article>
          </div>
        </section>

        {/* Animated 3-Column Architecture Flow (#how-it-works) */}
        <section
          id="how-it-works"
          ref={flowRef}
          className="max-w-[1220px] mx-auto px-6 lg:px-10 py-16 lg:py-24 scroll-mt-16"
        >
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={flowInView ? { opacity: 1, y: 0 } : {}}
            transition={heroSpring}
            className="max-w-2xl"
          >
            <p className="text-xs font-mono text-[#5C626B]">
              01 · Deterministic Verification Pipeline
            </p>
            <h2 className="mt-2 font-serif text-2xl lg:text-4xl font-medium text-[#141619]">
              Probabilistic extraction in. Fixed-point proof out.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#5C626B]">
              Models parse messy unstructured pages in parallel, then hand raw candidate facts over
              to deterministic arithmetic and statutory rule gates that never hallucinate totals.
            </p>
          </motion.div>

          {/* Animated SVG Connector Rail (Desktop) */}
          <div className="hidden lg:block mt-10 mb-3" aria-hidden="true">
            <svg viewBox="0 0 1140 52" className="w-full h-13 overflow-visible">
              {/* Base Hairline Track */}
              <path
                d="M 180 26 L 570 26 L 960 26"
                fill="none"
                stroke="#E4E2DC"
                strokeWidth="1.5"
              />
              {/* Scroll-Revealed Lapis Signal Line */}
              <motion.path
                d="M 180 26 L 570 26 L 960 26"
                fill="none"
                stroke="#1B3B6F"
                strokeWidth="1.5"
                initial={{ pathLength: prefersReducedMotion ? 1 : 0 }}
                animate={flowInView ? { pathLength: 1 } : {}}
                transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
              />

              {/* Traveling Signal Packet 1: Extraction -> Dual-Gate */}
              {!prefersReducedMotion && flowInView && (
                <>
                  <motion.circle
                    r="4"
                    cy="26"
                    fill="#1B3B6F"
                    initial={{ cx: 180, opacity: 0 }}
                    animate={{
                      cx: [180, 570],
                      opacity: [0, 1, 1, 0],
                    }}
                    transition={{
                      duration: 2.4,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                  />
                  {/* Traveling Signal Packet 2: Dual-Gate -> Deliverables */}
                  <motion.circle
                    r="4"
                    cy="26"
                    fill="#15803D"
                    initial={{ cx: 570, opacity: 0 }}
                    animate={{
                      cx: [570, 960],
                      opacity: [0, 1, 1, 0],
                    }}
                    transition={{
                      duration: 2.4,
                      delay: 1.2,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                  />
                </>
              )}

              {/* Station Nodes */}
              <circle cx="180" cy="26" r="6" fill="#FFFFFF" stroke="#1B3B6F" strokeWidth="2" />
              <circle cx="570" cy="26" r="6" fill="#1B3B6F" />
              <circle cx="960" cy="26" r="6" fill="#FFFFFF" stroke="#15803D" strokeWidth="2" />
            </svg>
          </div>

          {/* 3-Column Flow Cards */}
          <div className="mt-6 lg:mt-0 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <motion.article
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
              animate={flowInView ? { opacity: 1, y: 0 } : {}}
              transition={{ ...heroSpring, delay: 0.08 }}
              className="bg-white border border-[#E4E2DC] p-7 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-mono text-[#1B3B6F]">STAGE 01–02 · PARALLEL INTAKE</p>
                <h3 className="mt-2 font-serif text-xl font-medium text-[#141619]">
                  01. Four-Way Extraction &amp; Live NSE
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#5C626B]">
                  Builds a genuine page-indexed PDF coordinate map via{' '}
                  <span className="font-mono text-xs text-[#141619]">unpdf</span>, extracts SEBI
                  XBRL tags via{' '}
                  <span className="font-mono text-xs text-[#141619]">fast-xml-parser</span>, fans
                  out 3 parallel Gemini 4 Hydrogen structured workers, and queries Official NSE MCP
                  feeds concurrently.
                </p>
              </div>
              <p className="mt-6 pt-4 border-t border-[#E4E2DC] text-xs font-mono text-[#5C626B]">
                PDF [p. X] · XBRL XML · Call Transcript · Live NSE Tape
              </p>
            </motion.article>

            <motion.article
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
              animate={flowInView ? { opacity: 1, y: 0 } : {}}
              transition={{ ...heroSpring, delay: 0.18 }}
              className="bg-white border border-[#1B3B6F] p-7 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-mono text-[#1B3B6F]">STAGE 03 · DETERMINISTIC CORE</p>
                <h3 className="mt-2 font-serif text-xl font-medium text-[#141619]">
                  02. Dual-Gate Verification Engine
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#5C626B]">
                  Gate 1 recomputes every margin bridge, EPS multiple, and non-GAAP claim in
                  fixed-point <span className="font-mono text-xs text-[#141619]">decimal.js</span>{' '}
                  with a strict 0.5% ceiling. Gate 2 audits all 7 SEBI LODR, Ind AS 24/108, MCA V3
                  absolute-rupee, and SA 230 rules.
                </p>
              </div>
              <p className="mt-6 pt-4 border-t border-[#E4E2DC] text-xs font-mono text-[#141619]">
                ROUND_HALF_UP · 0.5% Ceiling · 7 Statutory Rules
              </p>
            </motion.article>

            <motion.article
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
              animate={flowInView ? { opacity: 1, y: 0 } : {}}
              transition={{ ...heroSpring, delay: 0.28 }}
              className="bg-white border border-[#E4E2DC] p-7 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-mono text-[#15803D]">STAGE 04–05 · AUDIT ARTIFACTS</p>
                <h3 className="mt-2 font-serif text-xl font-medium text-[#141619]">
                  03. Live-Formula .xlsx, Memo &amp; MCP
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#5C626B]">
                  Synthesizes a citation-verified Gemini 4 Carbon Audit Memo, exports a 4-tab{' '}
                  <span className="font-mono text-xs text-[#141619]">exceljs</span> workbook with
                  live formulas + cached decimal values, and exposes every check over{' '}
                  <span className="font-mono text-xs text-[#141619]">POST /mcp</span>.
                </p>
              </div>
              <p className="mt-6 pt-4 border-t border-[#E4E2DC] text-xs font-mono text-[#5C626B]">
                4-Tab .xlsx · Regex [p. X] Gate · Streamable HTTP MCP
              </p>
            </motion.article>
          </div>
        </section>

        {/* Dual-Gate Deep Specification Band (#dual-gate) */}
        <section
          id="dual-gate"
          ref={dualGateRef}
          className="border-t border-[#E4E2DC] bg-[#F3F2EE] py-16 lg:py-24 scroll-mt-16"
        >
          <div className="max-w-[1220px] mx-auto px-6 lg:px-10">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              animate={dualGateInView ? { opacity: 1, y: 0 } : {}}
              transition={heroSpring}
              className="max-w-2xl"
            >
              <p className="text-xs font-mono text-[#5C626B]">02 · Dual-Gate Architecture</p>
              <h2 className="mt-2 font-serif text-2xl lg:text-4xl font-medium text-[#141619]">
                Two independent gates between raw filings and institutional sign-off.
              </h2>
            </motion.div>

            <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Gate 1 Card (Asymmetric 6 cols) */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
                animate={dualGateInView ? { opacity: 1, y: 0 } : {}}
                transition={{ ...heroSpring, delay: 0.1 }}
                className="lg:col-span-6 bg-white border border-[#E4E2DC] p-8"
              >
                <p className="text-xs font-mono text-[#1B3B6F]">
                  Gate 1 · Fixed-Point Decimal Engine
                </p>
                <p className="mt-1 text-xs font-medium text-[#141619]">
                  Code-only math check: verifies every profit &amp; margin claim with zero AI
                  arithmetic.
                </p>
                <h3 className="mt-3 font-serif text-2xl font-medium text-[#141619]">
                  Zero floating-point drift. Zero ungrounded bridges.
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#5C626B]">
                  Every numerical reconciliation executes outside the LLM in{' '}
                  <span className="font-mono text-xs text-[#141619]">decimal.js</span>. Any claim
                  exceeding the 0.5% relative-error ceiling triggers an immediate{' '}
                  <span className="font-mono text-xs text-[#B91C1C]">FLAG_VARIANCE</span> verdict.
                </p>

                <dl className="mt-6 divide-y divide-[#E4E2DC] border-t border-[#E4E2DC] text-xs">
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#5C626B]">Unit Normalization</dt>
                    <dd className="font-mono text-[#141619] text-right">
                      Absolute ₹ ↔ Lakh ↔ Crore (10^7)
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#5C626B]">Footnote Margin Bridge</dt>
                    <dd className="font-mono text-[#141619] text-right">
                      (Statutory + Cited Note) / Revenue
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#5C626B]">NSE Valuation Multiples</dt>
                    <dd className="font-mono text-[#141619] text-right">
                      Live NSE LTP / Audited Annualized EPS
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-[#5C626B]">Post-Gen Citation Gate</dt>
                    <dd className="font-mono text-[#141619] text-right">
                      Regex [p. X] &amp; Note X.X against PDF Map
                    </dd>
                  </div>
                </dl>
              </motion.div>

              {/* Gate 2 Card (Asymmetric 6 cols) */}
              <motion.div
                initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
                animate={dualGateInView ? { opacity: 1, y: 0 } : {}}
                transition={{ ...heroSpring, delay: 0.18 }}
                className="lg:col-span-6 bg-white border border-[#E4E2DC] p-8"
              >
                <p className="text-xs font-mono text-[#15803D]">
                  Gate 2 · Versioned Statutory Rulebook
                </p>
                <p className="mt-1 text-xs font-medium text-[#141619]">
                  Automated legal checklist: verifies 7 mandatory Indian stock-exchange (SEBI) and
                  government (MCA) filing rules.
                </p>
                <h3 className="mt-3 font-serif text-2xl font-medium text-[#141619]">
                  Seven Indian regulatory mandates checked pre-filing.
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#5C626B]">
                  Validates board PDF disclosures against SEBI LODR circulars, Ind AS footnote
                  schedules, MCA V3 XBRL precision rules, and ICAI SA 230 archival locks.
                </p>

                <dl className="mt-6 divide-y divide-[#E4E2DC] border-t border-[#E4E2DC] text-xs">
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="font-mono font-medium text-[#141619]">1. SEBI-LODR-33-3E</dt>
                    <dd className="text-[#5C626B] text-right">Q4 balancing figure note check</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="font-mono font-medium text-[#141619]">2. SEBI-IF-AE</dt>
                    <dd className="text-[#5C626B] text-right">Integrated Filing Parts A–E annexures</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="font-mono font-medium text-[#141619]">3. SEBI-XBRL-PARITY</dt>
                    <dd className="text-[#5C626B] text-right">Zero-delta PDF ↔ XBRL XML tie-out</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="font-mono font-medium text-[#141619]">4. INDAS-24-RPT</dt>
                    <dd className="text-[#5C626B] text-right">Gross related-party &amp; arm’s-length schedules</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="font-mono font-medium text-[#141619]">5. INDAS-108-SEG</dt>
                    <dd className="text-[#5C626B] text-right">Operating segment P&amp;L reconciliation</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="font-mono font-medium text-[#141619]">6. MCA-V3-ABS-INR</dt>
                    <dd className="text-[#5C626B] text-right">Exact absolute-rupee XBRL precision</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <dt className="font-mono font-medium text-[#141619]">7. SA230-WORM-LOCK</dt>
                    <dd className="text-[#5C626B] text-right">60-day immutable audit sign-off &amp; UDIN</dd>
                  </div>
                </dl>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Streamable HTTP MCP Gateway Showcase (#mcp) */}
        <section
          id="mcp"
          ref={mcpRef}
          className="border-t border-[#E4E2DC] bg-white py-16 lg:py-24 scroll-mt-16"
        >
          <div className="max-w-[1220px] mx-auto px-6 lg:px-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              animate={mcpInView ? { opacity: 1, y: 0 } : {}}
              transition={heroSpring}
              className="lg:col-span-6 space-y-4"
            >
              <p className="text-xs font-mono text-[#5C626B]">
                03 · Model Context Protocol · Streamable HTTP JSON-RPC 2.0
              </p>
              <h2 className="font-serif text-2xl lg:text-4xl font-medium text-[#141619]">
                Callable by any agent via POST /mcp.
              </h2>
              <p className="text-sm font-medium text-[#141619]">
                Not just a website: any AI assistant can plug into Kushim as a live financial
                fact-checking tool.
              </p>
              <p className="text-[15px] leading-relaxed text-[#5C626B]">
                Connect Gemini CLI, IDE agents, or institutional compliance pipelines directly to
                Kushim’s stateless JSON-RPC 2.0 endpoint for deterministic claim checks and base64
                live-formula <span className="font-mono text-xs text-[#141619]">.xlsx</span>{' '}
                workbooks.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('mcp')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#141619] hover:bg-[#2B2F36] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>Open Interactive MCP Console</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('intake')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-[#1B3B6F] bg-[#FAFAF8] border border-[#E4E2DC] hover:bg-[#F3F2EE] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Upload Custom Filing</span>
                </button>
              </div>
            </motion.div>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              animate={mcpInView ? { opacity: 1, y: 0 } : {}}
              transition={{ ...heroSpring, delay: 0.14 }}
              className="lg:col-span-6 bg-[#FAFAF8] border border-[#E4E2DC] p-6 font-mono text-xs"
            >
              <div className="flex items-center justify-between pb-3 border-b border-[#E4E2DC] text-[#5C626B]">
                <span>POST /mcp · JSON-RPC 2.0</span>
                <span>4 Tools · 3 Audit Resources</span>
              </div>
              <div className="mt-4 space-y-2.5 text-[#141619]">
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-[#1B3B6F]">reconcile_filing</span>
                  <span className="text-[#5C626B] text-right">4-way filing + live NSE run</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-[#1B3B6F]">verify_financial_claim</span>
                  <span className="text-[#5C626B] text-right">decimal.js 0.5% claim verifier</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-[#1B3B6F]">validate_statutory_compliance</span>
                  <span className="text-[#5C626B] text-right">7 SEBI / Ind AS / MCA checks</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="font-semibold text-[#1B3B6F]">export_verified_workbook</span>
                  <span className="text-[#5C626B] text-right">4-tab live-formula .xlsx + SHA-256</span>
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-[#E4E2DC] text-[11px] text-[#5C626B]">
                Resources: audit://&#123;id&#125;/citations · audit://&#123;id&#125;/compliance_diff ·
                audit://&#123;id&#125;/workbook.xlsx
              </div>
            </motion.div>
          </div>
        </section>

        {/* Final CTA Section */}
        <section className="border-t border-[#E4E2DC] bg-[#FAFAF8] py-16 lg:py-20">
          <div className="max-w-[1220px] mx-auto px-6 lg:px-10">
            <div className="bg-white border border-[#E4E2DC] p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
              <div className="max-w-xl">
                <p className="text-xs font-mono text-[#5C626B]">
                  Zero-Login Workspace · Instant PDF, XBRL &amp; Live NSE Verification
                </p>
                <h2 className="mt-2 font-serif text-2xl sm:text-3xl font-medium text-[#141619]">
                  Audit every non-GAAP bridge before filing day.
                </h2>
                <p className="mt-2 text-sm text-[#5C626B] leading-relaxed">
                  Upload any NSE issuer’s board results PDF, XBRL XML, and call transcript—or launch
                  the 1-click Infosys Q3 FY26 benchmark directly in your browser.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenWorkspace('intake')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Launch Kushim Workspace</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#E4E2DC] bg-[#FAFAF8] py-8">
        <div className="max-w-[1220px] mx-auto px-6 lg:px-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#5C626B]">
          <div>
            <span className="font-serif text-base font-medium text-[#141619] mr-2">Kushim</span>
            <span>
              · Dual-Gate Financial Verification &amp; Filing MCP Server · Non-Advisory under SEBI
              Reg 2(1)(u)
            </span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#how-it-works" className="hover:text-[#141619] transition-colors">
              How It Works
            </a>
            <a href="#dual-gate" className="hover:text-[#141619] transition-colors">
              Dual-Gate
            </a>
            <a href="#mcp" className="hover:text-[#141619] transition-colors">
              MCP
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
