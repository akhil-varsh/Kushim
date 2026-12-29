import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  FileCheck2,
  FileSearch,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Scale,
  Terminal,
} from 'lucide-react';
import { IntakeAndLiveProof } from './components/IntakeAndLiveProof';
import { LandingPage } from './components/LandingPage';
import { McpGatewayConsole } from './components/McpGatewayConsole';
import { ReconciliationLedger } from './components/ReconciliationLedger';
import { SA230ArchivePanel } from './components/SA230ArchivePanel';
import { StatutoryComplianceGate } from './components/StatutoryComplianceGate';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import type { AuditRunResult, NseMarketTelemetry } from './types/kushim';

type WorkspaceTab = 'intake' | 'ledger' | 'compliance' | 'archive' | 'mcp';
type AppRoute = 'landing' | 'workspace';

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'intake',
    label: 'New Verification',
    breadcrumb: 'New Financial Verification',
    icon: FileSearch,
  },
  {
    id: 'ledger',
    label: 'Reconciliation & NSE',
    breadcrumb: 'Reconciliation & NSE Tape',
    icon: Scale,
  },
  {
    id: 'compliance',
    label: 'Statutory Gate 2',
    breadcrumb: 'Statutory Compliance Gate',
    icon: FileCheck2,
  },
  {
    id: 'archive',
    label: 'SA 230 & Exports',
    breadcrumb: 'Deliverables & SA 230 Lock',
    icon: Lock,
  },
  { id: 'mcp', label: 'MCP Server Gateway', breadcrumb: 'MCP Gateway (POST /mcp)', icon: Terminal },
];

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    window.location.pathname.startsWith('/workspace') ? 'workspace' : 'landing',
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('intake');
  const [activeRun, setActiveRun] = useState<AuditRunResult | null>(null);
  const [sessionRuns, setSessionRuns] = useState<AuditRunResult[]>([]);

  const [isRunning, setIsRunning] = useState(false);
  const [runningStageIndex, setRunningStageIndex] = useState(0);
  const [runError, setRunError] = useState<string | null>(null);
  const [isVerifyingClaim, setIsVerifyingClaim] = useState(false);
  const [isRefreshingNse, setIsRefreshingNse] = useState(false);
  const [isExportingWorkbook, setIsExportingWorkbook] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Optional Firebase Auth state (never blocks Zero-Login Demo Mode)
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Sync client route with browser history (/ vs /workspace)
  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname.startsWith('/workspace') ? 'workspace' : 'landing');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Hydrate session runs list in sidebar (e.g. from POST /mcp) without auto-dumping results
  useEffect(() => {
    fetch('/api/audits')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.runs) && data.runs.length > 0) {
          setSessionRuns(data.runs);
        }
      })
      .catch(() => undefined);
  }, []);

  const navigateToLanding = () => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setRoute('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToWorkspace = (initialTab: WorkspaceTab = 'intake') => {
    if (!window.location.pathname.startsWith('/workspace')) {
      window.history.pushState({}, '', '/workspace');
    }
    setActiveTab(initialTab);
    setRoute('workspace');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const executePipelineRequest = async (fetchInit: RequestInit) => {
    setIsRunning(true);
    setRunError(null);
    setRunningStageIndex(1);

    const stageTimer = setInterval(() => {
      setRunningStageIndex((prev) => (prev < 5 ? prev + 1 : prev));
    }, 3500);

    try {
      const res = await fetch('/api/audits/run', fetchInit);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Server returned HTTP ${res.status}`);
      }
      const completedRun = data as AuditRunResult;
      setActiveRun(completedRun);
      setSessionRuns((prev) => [
        completedRun,
        ...prev.filter((r) => r.audit_run_id !== completedRun.audit_run_id),
      ]);
      setActiveTab('ledger');
      showToast(
        `Verified ${completedRun.ticker_symbol} ${completedRun.quarter} in ${(completedRun.telemetry.total_ms / 1000).toFixed(2)}s.`,
      );
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Dual-Gate audit execution failed.');
    } finally {
      clearInterval(stageTimer);
      setIsRunning(false);
      setRunningStageIndex(0);
    }
  };

  const handleLaunchInfosysBenchmark = async () => {
    await executePipelineRequest({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticker_symbol: 'INFY',
        company_name: 'Infosys Limited',
        quarter: 'Q3 FY26',
        quarter_type: 'Q3',
        scope: 'CONSOLIDATED',
        variance_threshold_pct: 0.5,
        compliance_frameworks: ['SEBI_LODR', 'IND_AS', 'MCA_SCH_III'],
        use_infosys_benchmark: true,
      }),
    });
  };

  const handleRunCustomAudit = async (formData: FormData) => {
    await executePipelineRequest({
      method: 'POST',
      body: formData,
    });
  };

  const handleInjectAdversarialClaim = async (payload: {
    claim_text: string;
    claimed_metric: string;
    claimed_value: string;
    tolerance_pct: number;
  }) => {
    if (!activeRun) return;
    setIsVerifyingClaim(true);
    try {
      const res = await fetch(
        `/api/audits/${encodeURIComponent(activeRun.audit_run_id)}/verify-claim`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Claim verification failed.');
      }
      const updatedRun: AuditRunResult = {
        ...activeRun,
        adversarial_check: data.check,
      };
      setActiveRun(updatedRun);
      setSessionRuns((prev) =>
        prev.map((r) => (r.audit_run_id === updatedRun.audit_run_id ? updatedRun : r)),
      );
      showToast(
        `Gate 1 Decimal Engine verdict: ${data.check.status} (${data.check.relative_error_pct}% rel. error).`,
      );
    } finally {
      setIsVerifyingClaim(false);
    }
  };

  const handleRefreshNse = async (ticker: string) => {
    if (!activeRun) return;
    setIsRefreshingNse(true);
    try {
      const repEps = activeRun.nse_telemetry.audited_reported_eps_annualized;
      const adjEps = activeRun.nse_telemetry.audited_adjusted_eps_annualized;
      const qs = new URLSearchParams();
      if (repEps) qs.set('repEps', repEps);
      if (adjEps) qs.set('adjEps', adjEps);
      const res = await fetch(
        `/api/nse/telemetry/${encodeURIComponent(ticker)}?${qs.toString()}`,
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Live NSE telemetry refresh failed.');
      }
      const updatedNse = data as NseMarketTelemetry;
      const updatedRun: AuditRunResult = {
        ...activeRun,
        nse_telemetry: updatedNse,
      };
      setActiveRun(updatedRun);
      showToast(`Live NSE MCP tape refreshed (${updatedNse.status}).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'NSE refresh failed.');
    } finally {
      setIsRefreshingNse(false);
    }
  };

  const handleDownloadWorkbook = async (
    template: 'standard_4tab' | 'ca_workpaper' = 'standard_4tab',
  ) => {
    if (!activeRun) return;
    setIsExportingWorkbook(true);
    try {
      const res = await fetch(
        `/api/audits/${encodeURIComponent(activeRun.audit_run_id)}/export-workbook`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ template, audit_run: activeRun }),
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Workbook export failed.' }));
        throw new Error(err.error || 'Workbook export failed.');
      }
      const sha256 = res.headers.get('X-Kushim-SHA256') || activeRun.telemetry.sha256_artifact_hash;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Kushim_${activeRun.ticker_symbol}_${activeRun.quarter.replace(/\s+/g, '_')}_${template}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`4-tab live-formula .xlsx downloaded (SHA-256: ${sha256.slice(0, 12)}…).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Workbook download failed.');
    } finally {
      setIsExportingWorkbook(false);
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google. SA 230 Firestore WORM locking enabled.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google Sign-In cancelled.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    showToast('Signed out. Workspace remains active in Zero-Login mode.');
  };

  const handleRunInfosysFromLanding = () => {
    navigateToWorkspace('intake');
    void handleLaunchInfosysBenchmark();
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  if (route === 'landing') {
    return (
      <LandingPage
        onOpenWorkspace={(tab = 'intake') => navigateToWorkspace(tab)}
        onRunInfosysLiveProof={handleRunInfosysFromLanding}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-[#141619] flex">
      {/* Left Workspace Sidebar (Fixed 256px) */}
      <aside className="w-64 shrink-0 bg-[#F3F2EE] border-r border-[#E4E2DC] hidden md:flex flex-col justify-between sticky top-0 h-screen">
        <div>
          <div className="h-16 px-6 flex items-center justify-between border-b border-[#E4E2DC]">
            <button
              type="button"
              onClick={navigateToLanding}
              title="Back to Kushim Overview"
              className="font-serif text-2xl font-medium tracking-tight text-[#141619] whitespace-nowrap cursor-pointer"
            >
              Kushim
            </button>
          </div>

          <nav className="p-4 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-white text-[#1B3B6F] font-semibold border border-[#E4E2DC]'
                      : 'text-[#5C626B] hover:text-[#141619] hover:bg-white/60 font-medium border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Session Runs Switcher */}
          {sessionRuns.length > 0 && (
            <div className="px-4 pt-4 mt-4 border-t border-[#E4E2DC]">
              <p className="px-3 text-[11px] font-mono text-[#5C626B] mb-2">SESSION RUNS</p>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {sessionRuns.map((sr) => (
                  <button
                    key={sr.audit_run_id}
                    type="button"
                    onClick={() => {
                      setActiveRun(sr);
                      setActiveTab('ledger');
                    }}
                    className={`w-full text-left px-3 py-2 text-xs transition-colors cursor-pointer ${
                      activeRun?.audit_run_id === sr.audit_run_id
                        ? 'bg-white border border-[#E4E2DC] text-[#141619] font-medium'
                        : 'text-[#5C626B] hover:text-[#141619]'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span>{sr.ticker_symbol}</span>
                      <span className="text-[11px]">{sr.quarter}</span>
                    </div>
                    <p className="text-[11px] text-[#5C626B] truncate mt-0.5">{sr.audit_run_id}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Quiet Sidebar Footer: Optional Auth Account */}
        <div className="p-4 border-t border-[#E4E2DC] text-xs">
          {user ? (
            <div className="space-y-2">
              <div className="truncate">
                <p className="font-medium text-[#141619] truncate">{user.displayName}</p>
                <p className="text-[11px] text-[#5C626B] truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs bg-white border border-[#E4E2DC] hover:bg-[#FAFAF8] text-[#141619] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-[#5C626B] leading-snug">
                Zero-Login Demo active. Sign in only for SA 230 Firestore WORM locks.
              </p>
              <button
                type="button"
                onClick={handleSignIn}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs bg-white border border-[#E4E2DC] hover:bg-[#FAFAF8] text-[#1B3B6F] font-medium cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Google Sign-In
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar (Contextual Breadcrumb + Single Contextual Action) */}
        <header className="h-16 bg-white border-b border-[#E4E2DC] px-6 lg:px-10 flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <button
              type="button"
              onClick={navigateToLanding}
              className="font-serif font-medium text-[#141619] md:hidden whitespace-nowrap cursor-pointer"
            >
              Kushim
            </button>
            <button
              type="button"
              onClick={navigateToLanding}
              className="text-[#5C626B] hover:text-[#141619] hidden md:inline whitespace-nowrap cursor-pointer transition-colors"
            >
              Overview
            </button>
            <span className="text-[#CFCBC2]">/</span>
            <span className="font-medium text-[#141619] truncate">{currentNav.breadcrumb}</span>
            {activeRun && activeTab !== 'intake' && (
              <>
                <span className="text-[#CFCBC2] hidden sm:inline">/</span>
                <span className="font-mono text-xs text-[#5C626B] hidden sm:inline truncate">
                  {activeRun.ticker_symbol} {activeRun.quarter}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'intake' && (
              <button
                type="button"
                onClick={() => setActiveTab('intake')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Verification</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="md:hidden flex overflow-x-auto bg-[#F3F2EE] border-b border-[#E4E2DC] px-4 py-2 gap-2">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === item.id
                  ? 'bg-white text-[#1B3B6F] font-semibold border border-[#E4E2DC]'
                  : 'text-[#5C626B]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Workspace Canvas */}
        <main className="flex-1 w-full max-w-[1220px] mx-auto px-6 lg:px-10 py-8">
          {activeTab === 'intake' && (
            <IntakeAndLiveProof
              isRunning={isRunning}
              runningStageIndex={runningStageIndex}
              error={runError}
              onLaunchInfosysBenchmark={handleLaunchInfosysBenchmark}
              onRunCustomAudit={handleRunCustomAudit}
              latestRun={activeRun}
              onNavigateToLedger={() => setActiveTab('ledger')}
            />
          )}

          {activeTab === 'ledger' && (
            <ReconciliationLedger
              run={activeRun}
              onLaunchInfosysBenchmark={handleLaunchInfosysBenchmark}
              onInjectAdversarialClaim={handleInjectAdversarialClaim}
              onRefreshNse={handleRefreshNse}
              onDownloadWorkbook={handleDownloadWorkbook}
              isVerifyingClaim={isVerifyingClaim}
              isRefreshingNse={isRefreshingNse}
              isExportingWorkbook={isExportingWorkbook}
            />
          )}

          {activeTab === 'compliance' && (
            <StatutoryComplianceGate
              run={activeRun}
              onLaunchInfosysBenchmark={handleLaunchInfosysBenchmark}
            />
          )}

          {activeTab === 'archive' && (
            <SA230ArchivePanel
              run={activeRun}
              user={user}
              authReady={authReady}
              onSignIn={handleSignIn}
              onDownloadWorkbook={handleDownloadWorkbook}
              onSyncLockedRun={(updated) => {
                setActiveRun(updated);
                setSessionRuns((prev) =>
                  prev.map((r) => (r.audit_run_id === updated.audit_run_id ? updated : r)),
                );
              }}
              onNotify={showToast}
              isExportingWorkbook={isExportingWorkbook}
            />
          )}

          {activeTab === 'mcp' && <McpGatewayConsole activeRun={activeRun} />}
        </main>

        {/* Subtle Editorial Footer */}
        <footer className="border-t border-[#E4E2DC] px-6 lg:px-10 py-4 text-xs text-[#5C626B] flex flex-wrap items-center justify-between gap-3">
          <span>
            Kushim · Deterministic Financial Verification &amp; Filing MCP Server · SEBI Reg 2(1)(u)
            Non-Advisory Infrastructure
          </span>
          <span className="font-mono">Gate 1: decimal.js · Gate 2: SEBI/Ind AS/MCA</span>
        </footer>
      </div>

      {/* Completion Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md bg-[#141619] text-white px-4 py-3 text-xs border border-[#2B2F36] shadow-md">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
