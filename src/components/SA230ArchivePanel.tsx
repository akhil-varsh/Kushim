import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  Loader2,
  Lock,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import {
  appendContemporaneousJustification,
  fetchArchivedRunsForUser,
  fetchSignOffEvents,
  saveAndSealAuditRunInFirestore,
  type ArchivedAuditSummary,
} from '../lib/firebase';
import type { AuditRunResult, SA230SignOffEvent } from '../types/kushim';

interface Props {
  run: AuditRunResult | null;
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  onDownloadWorkbook: (template?: 'standard_4tab' | 'ca_workpaper') => Promise<void>;
  onSyncLockedRun: (updated: AuditRunResult) => void;
  onNotify: (msg: string) => void;
  isExportingWorkbook: boolean;
}

export const SA230ArchivePanel: React.FC<Props> = ({
  run,
  user,
  authReady,
  onSignIn,
  onDownloadWorkbook,
  onSyncLockedRun,
  onNotify,
  isExportingWorkbook,
}) => {
  const [preparerName, setPreparerName] = useState('');
  const [reviewerName, setReviewerName] = useState('');
  const [udin, setUdin] = useState('');
  const [sealNote, setSealNote] = useState('');
  const [isSealing, setIsSealing] = useState(false);
  const [sealError, setSealError] = useState<string | null>(null);

  const [archivedRuns, setArchivedRuns] = useState<ArchivedAuditSummary[]>([]);
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(null);
  const [signOffEvents, setSignOffEvents] = useState<SA230SignOffEvent[]>([]);
  const [newJustification, setNewJustification] = useState('');
  const [isAppending, setIsAppending] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);

  useEffect(() => {
    if (user?.displayName && !preparerName) {
      setPreparerName(user.displayName);
    }
  }, [user, preparerName]);

  useEffect(() => {
    if (!authReady || !user) {
      setArchivedRuns([]);
      return;
    }
    let cancelled = false;
    setIsLoadingArchive(true);
    fetchArchivedRunsForUser(user.uid)
      .then((rows) => {
        if (!cancelled) {
          setArchivedRuns(rows);
          if (rows.length > 0 && !selectedArchiveId) {
            setSelectedArchiveId(rows[0].auditRunId);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSealError(err instanceof Error ? err.message : 'Failed to load Firestore archive.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingArchive(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !selectedArchiveId) {
      setSignOffEvents([]);
      return;
    }
    let cancelled = false;
    fetchSignOffEvents(selectedArchiveId)
      .then((events) => {
        if (!cancelled) setSignOffEvents(events);
      })
      .catch(() => {
        if (!cancelled) setSignOffEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, selectedArchiveId]);

  const handleDownloadMemoMarkdown = () => {
    if (!run) return;
    const blob = new Blob([run.audit_memo_markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Kushim_${run.ticker_symbol}_${run.quarter.replace(/\s+/g, '_')}_Audit_Memo.md`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Institutional Audit Memo (.md) downloaded.');
  };

  const handleDownloadWormJson = () => {
    if (!run) return;
    const blob = new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Kushim_${run.audit_run_id}_SA230_Attestation.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('SA 230 WORM JSON attestation log exported.');
  };

  const handleSealWormLock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!run) return;
    setSealError(null);
    setIsSealing(true);
    try {
      const { docId, lockedAt, lockExpiresAt } = await saveAndSealAuditRunInFirestore(run, {
        preparerName,
        reviewerName,
        udin,
        justificationNote: sealNote,
      });

      // Sync lock back to active in-memory run so Gate 2 SA230-WORM-LOCK updates to PASS
      const res = await fetch(`/api/audits/${encodeURIComponent(run.audit_run_id)}/lock-sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preparerName,
          reviewerName,
          udin: udin.trim().toUpperCase(),
          lockedAt,
          lockExpiresAt,
          ownerUid: user?.uid,
          ownerEmail: user?.email,
          firestoreDocId: docId,
        }),
      });
      if (res.ok) {
        const updated = (await res.json()) as AuditRunResult;
        onSyncLockedRun(updated);
      }

      if (user) {
        const refreshed = await fetchArchivedRunsForUser(user.uid);
        setArchivedRuns(refreshed);
        setSelectedArchiveId(docId);
        const events = await fetchSignOffEvents(docId);
        setSignOffEvents(events);
      }
      onNotify(`SA 230 60-day WORM lock sealed in Firestore under UDIN ${udin.trim().toUpperCase()}.`);
    } catch (err) {
      setSealError(err instanceof Error ? err.message : 'Failed to seal SA 230 WORM lock.');
    } finally {
      setIsSealing(false);
    }
  };

  const handleAppendJustification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedArchiveId) return;
    const selected = archivedRuns.find((r) => r.auditRunId === selectedArchiveId);
    if (!selected) return;
    setIsAppending(true);
    setSealError(null);
    try {
      await appendContemporaneousJustification(
        selected.auditRunId,
        selected.udin,
        newJustification,
      );
      const events = await fetchSignOffEvents(selected.auditRunId);
      setSignOffEvents(events);
      setNewJustification('');
      onNotify('Contemporaneous post-signing justification appended to immutable trail.');
    } catch (err) {
      setSealError(err instanceof Error ? err.message : 'Failed to append justification note.');
    } finally {
      setIsAppending(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Zero-Login Auditable Deliverables Export Strip */}
      <section className="bg-white border border-[#E4E2DC] p-6">
        <div className="pb-4 border-b border-[#E4E2DC]">
          <p className="text-xs font-mono text-[#5C626B]">
            Zero-Login Deliverable Packaging · 100% Live Formulas + Cached decimal.js Results
          </p>
          <h1 className="font-serif text-2xl font-medium text-[#141619] mt-1">
            Auditable Deliverables &amp; SA 230 WORM Lock
          </h1>
        </div>

        {run ? (
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                type="button"
                disabled={isExportingWorkbook}
                onClick={() => onDownloadWorkbook('standard_4tab')}
                className="text-left p-4 border border-[#E4E2DC] bg-[#FAFAF8] hover:border-[#1B3B6F] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-[#1B3B6F]">
                  <span className="inline-flex items-center gap-1.5">
                    <Download className="w-4 h-4" />
                    4-Tab Live-Formula .xlsx
                  </span>
                  {isExportingWorkbook && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                </div>
                <p className="text-xs text-[#5C626B] mt-1.5 leading-relaxed">
                  Executive_Summary, Reconciled_Statements, Market_Valuation, Evidence_Ledger with
                  formula + cached decimal.js results.
                </p>
              </button>

              <button
                type="button"
                onClick={handleDownloadMemoMarkdown}
                className="text-left p-4 border border-[#E4E2DC] bg-[#FAFAF8] hover:border-[#1B3B6F] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141619]">
                  <FileText className="w-4 h-4 text-[#1B3B6F]" />
                  Institutional Audit Memo (.md)
                </div>
                <p className="text-xs text-[#5C626B] mt-1.5 leading-relaxed">
                  Page-cited Gemini 4 Carbon verdict, statutory bridge, NSE valuation spread, and
                  Gate 2 posture.
                </p>
              </button>

              <button
                type="button"
                onClick={handleDownloadWormJson}
                className="text-left p-4 border border-[#E4E2DC] bg-[#FAFAF8] hover:border-[#1B3B6F] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141619]">
                  <FileJson className="w-4 h-4 text-[#1B3B6F]" />
                  SA 230 Attestation Log (.json)
                </div>
                <p className="text-xs text-[#5C626B] mt-1.5 leading-relaxed">
                  Full machine-readable Dual-Gate payload, model stamps, NSE traces, and SHA-256
                  checksum.
                </p>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E4E2DC] text-xs font-mono">
              <div className="truncate">
                <span className="text-[#5C626B] mr-2">SHA-256 WORKBOOK DIGEST:</span>
                <span className="text-[#141619]">{run.telemetry.sha256_artifact_hash}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(run.telemetry.sha256_artifact_hash).catch(() => {});
                  setCopiedHash(true);
                  setTimeout(() => setCopiedHash(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#E4E2DC] bg-[#FAFAF8] hover:bg-[#F3F2EE] cursor-pointer shrink-0"
              >
                {copiedHash ? (
                  <>
                    <Check className="w-3 h-3 text-[#15803D]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy Hash
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-4 text-sm text-[#5C626B]">
            Run an audit from New Verification first to generate downloadable{' '}
            <span className="font-mono text-xs text-[#141619]">.xlsx</span>, Memo, and WORM
            attestation artifacts.
          </p>
        )}
      </section>

      {/* Firebase Auth Gated SA 230 60-Day WORM Lock & Cloud Archive */}
      <section className="bg-white border border-[#E4E2DC] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E4E2DC]">
          <div>
            <p className="text-xs font-mono text-[#5C626B]">
              SA 230 Para 16 · NFRA Inspection Readiness · Firestore Security Rule WORM Enforcement
            </p>
            <h2 className="font-serif text-xl font-medium text-[#141619] mt-0.5">
              Cloud Archive &amp; 60-Day Immutable Sign-Off
            </h2>
          </div>

          {!user && (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In with Google to Archive &amp; Seal
            </button>
          )}
        </div>

        {sealError && (
          <div className="mt-4 p-3.5 border border-[#B91C1C] bg-[#FEF2F2] text-xs text-[#B91C1C]">
            {sealError}
          </div>
        )}

        {!user ? (
          <div className="mt-5 p-6 bg-[#FAFAF8] border border-[#E4E2DC] text-sm text-[#5C626B] leading-relaxed">
            Kushim runs 100% without login for live reconciliation, stress testing,{' '}
            <span className="font-mono text-xs text-[#141619]">.xlsx</span> export, and MCP calls.
            Sign in with Google only when you want to persist this working paper to Firebase
            Firestore and cryptographically seal its 60-day SA 230 WORM lock.
          </div>
        ) : (
          <div className="mt-6 space-y-8">
            {/* Seal Active Run Form */}
            {run && !run.sa230.wormLocked && (
              <form
                onSubmit={handleSealWormLock}
                className="p-5 bg-[#FAFAF8] border border-[#E4E2DC] space-y-4"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#141619]">
                    Seal Active Run ({run.audit_run_id}) into Immutable Firestore Ledger
                  </p>
                  <span className="text-xs font-mono text-[#B45309]">UNLOCKED WORKING PAPER</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-[#5C626B] mb-1">Preparer Name</label>
                    <input
                      type="text"
                      required
                      value={preparerName}
                      onChange={(e) => setPreparerName(e.target.value)}
                      placeholder="CA Arjun Rao"
                      className="w-full px-3 py-2 text-xs bg-white border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#5C626B] mb-1">
                      Engagement Partner / Reviewer
                    </label>
                    <input
                      type="text"
                      required
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="CA Meera Nair, FCA"
                      className="w-full px-3 py-2 text-xs bg-white border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#5C626B] mb-1">ICAI UDIN Reference</label>
                    <input
                      type="text"
                      required
                      value={udin}
                      onChange={(e) => setUdin(e.target.value.toUpperCase())}
                      placeholder="26123456ABCDEF1234"
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[#5C626B] mb-1">
                    Contemporaneous Sign-Off Attestation Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={sealNote}
                    onChange={(e) => setSealNote(e.target.value)}
                    placeholder="Verified IFRS P&L p.3, Note 2.19.4 Labour Codes bridge, and XBRL parity prior to Reg 33 filing."
                    className="w-full px-3 py-2 text-xs bg-white border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSealing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {isSealing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    Archive &amp; Seal SA 230 WORM Lock
                  </button>
                </div>
              </form>
            )}

            {run && run.sa230.wormLocked && (
              <div className="p-5 bg-[#F0FDF4] border border-[#15803D] text-xs space-y-1.5">
                <div className="flex items-center gap-2 text-[#15803D] font-mono font-semibold">
                  <ShieldCheck className="w-4 h-4" />
                  SA 230 WORM LOCK SEALED — IMMUTABLE IN FIRESTORE
                </div>
                <p className="text-[#141619]">
                  Preparer: <strong>{run.sa230.preparerName}</strong> · Reviewer:{' '}
                  <strong>{run.sa230.reviewerName}</strong> · UDIN:{' '}
                  <span className="font-mono">{run.sa230.udin}</span>
                </p>
                <p className="text-[#5C626B] font-mono">
                  Locked At: {run.sa230.lockedAt} · 60-Day Lock Window Until:{' '}
                  {run.sa230.lockExpiresAt}
                </p>
              </div>
            )}

            {/* Archived Firestore Runs + Append-Only Justification Trail */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7">
                <h3 className="text-xs font-semibold text-[#141619] mb-3">
                  Your Sealed SA 230 Cloud Archive ({archivedRuns.length})
                </h3>
                {isLoadingArchive ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="h-14 bg-[#F3F2EE] animate-pulse" />
                    ))}
                  </div>
                ) : archivedRuns.length === 0 ? (
                  <p className="text-xs text-[#5C626B] border border-[#E4E2DC] p-4 bg-[#FAFAF8]">
                    No sealed audit runs archived yet for {user.email}. Seal an active run above to
                    create your first WORM ledger record.
                  </p>
                ) : (
                  <div className="border border-[#E4E2DC] divide-y divide-[#E4E2DC]">
                    {archivedRuns.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedArchiveId(item.auditRunId)}
                        className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                          selectedArchiveId === item.auditRunId
                            ? 'bg-[#F3F2EE]'
                            : 'hover:bg-[#FAFAF8]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono font-semibold text-[#141619]">
                            {item.tickerSymbol} · {item.quarter} · {item.auditRunId}
                          </span>
                          <span className="font-mono text-[#15803D] font-semibold">
                            WORM LOCKED
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-[#5C626B] mt-1 tabular-figure">
                          Rev ₹{item.revenueCr} Cr · Adj Margin {item.verifiedAdjustedMarginPct}% ·
                          UDIN {item.udin}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5">
                <h3 className="text-xs font-semibold text-[#141619] mb-3">
                  Append-Only Contemporaneous Trail ({signOffEvents.length})
                </h3>
                {selectedArchiveId ? (
                  <div className="space-y-4">
                    <div className="border border-[#E4E2DC] divide-y divide-[#E4E2DC] max-h-64 overflow-y-auto">
                      {signOffEvents.map((ev) => (
                        <div key={ev.id} className="p-3 text-xs">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="font-semibold text-[#1B3B6F]">{ev.eventType}</span>
                            <span className="text-[#5C626B]">
                              {new Date(ev.createdAt).toLocaleDateString('en-IN')}
                            </span>
                          </div>
                          <p className="text-[#141619] mt-1 leading-relaxed">
                            {ev.justificationNote}
                          </p>
                          <p className="text-[11px] text-[#5C626B] mt-1">
                            {ev.actorName} ({ev.actorEmail}) · UDIN {ev.udin}
                          </p>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleAppendJustification} className="space-y-2">
                      <label className="block text-xs text-[#5C626B]">
                        Append Post-Signing Contemporaneous Note (SA 230 Para 16)
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={newJustification}
                        onChange={(e) => setNewJustification(e.target.value)}
                        placeholder="Record contemporaneous post-signing observation without modifying locked working papers…"
                        className="w-full p-2.5 text-xs bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
                      />
                      <button
                        type="submit"
                        disabled={isAppending}
                        className="w-full py-2 text-xs font-semibold bg-[#141619] text-white hover:bg-[#2B2F36] disabled:opacity-60 cursor-pointer"
                      >
                        {isAppending ? 'Appending…' : 'Append Immutable Justification'}
                      </button>
                    </form>
                  </div>
                ) : (
                  <p className="text-xs text-[#5C626B] border border-[#E4E2DC] p-4 bg-[#FAFAF8]">
                    Select a sealed run to view or append contemporaneous SA 230 trail entries.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
