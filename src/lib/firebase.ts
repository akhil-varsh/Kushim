import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AuditRunResult, SA230SignOffEvent } from '../types/kushim';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup Firestore connectivity validation (does not block Zero-Login Demo Mode)
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  const user = cred.user;
  await ensureUserProfile(user);
  return user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: (user.displayName || 'Auditor').slice(0, 120),
        email: (user.email || '').slice(0, 180),
        role: 'analyst',
        firmName: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface ArchivedAuditSummary {
  id: string;
  auditRunId: string;
  ownerUid: string;
  ownerEmail: string;
  tickerSymbol: string;
  companyName: string;
  quarter: string;
  quarterType: string;
  scope: string;
  revenueCr: string;
  reportedOperatingProfitCr: string;
  reportedMarginPct: string;
  documentedAdjustmentCr: string;
  verifiedAdjustedProfitCr: string;
  verifiedAdjustedMarginPct: string;
  bridgeStatus: string;
  gate2PassCount: number;
  gate2FailCount: number;
  nseLtpInr: string;
  nseStatus: string;
  sha256ArtifactHash: string;
  extractionModel: string;
  reasoningModel: string;
  totalMs: number;
  auditMemoPreview: string;
  wormLocked: boolean;
  preparerName: string;
  reviewerName: string;
  udin: string;
  lockedAt: string;
  lockExpiresAt: string;
  createdAtIso: string;
}

/**
 * Atomically saves an audit run and seals its SA 230 60-day WORM lock in Firestore
 * alongside the initial append-only sign-off event.
 */
export async function saveAndSealAuditRunInFirestore(
  run: AuditRunResult,
  params: {
    preparerName: string;
    reviewerName: string;
    udin: string;
    justificationNote?: string;
  },
): Promise<{ docId: string; lockedAt: string; lockExpiresAt: string }> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Google Sign-In is required to archive and seal an SA 230 WORM lock.');
  }

  const sanitizedId = run.audit_run_id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const now = new Date();
  const lockExpires = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
  const lockedAt = now.toISOString();
  const lockExpiresAt = lockExpires.toISOString();

  const preparer = params.preparerName.trim().slice(0, 120);
  const reviewer = params.reviewerName.trim().slice(0, 120);
  const udin = params.udin.trim().toUpperCase().slice(0, 32);
  if (preparer.length < 2 || reviewer.length < 2 || udin.length < 6) {
    throw new Error(
      'Enter valid Preparer Name, Reviewer/Partner Name, and ICAI UDIN (min 6 characters) before sealing.',
    );
  }

  const gate2Pass = run.compliance_checks.filter((c) => c.status === 'PASS').length + 1;
  const gate2Fail = Math.max(
    0,
    run.compliance_checks.filter((c) => c.status === 'FAIL' && c.rule_id !== 'SA230-WORM-LOCK').length,
  );

  const hashHex = /^[a-f0-9]{64}$/.test(run.telemetry.sha256_artifact_hash)
    ? run.telemetry.sha256_artifact_hash
    : '0'.repeat(64);

  const auditRef = doc(db, 'auditRuns', sanitizedId);
  const eventId = `seal_${Date.now().toString(36)}`;
  const eventRef = doc(db, 'auditRuns', sanitizedId, 'signOffEvents', eventId);

  const path = `auditRuns/${sanitizedId}`;
  try {
    const batch = writeBatch(db);

    batch.set(auditRef, {
      auditRunId: sanitizedId,
      ownerUid: user.uid,
      ownerEmail: user.email.slice(0, 180),
      tickerSymbol: run.ticker_symbol.replace(/[^A-Z0-9&-]/g, '').slice(0, 24) || 'INFY',
      companyName: run.company_name.slice(0, 160),
      quarter: run.quarter.slice(0, 32),
      quarterType: run.quarter_type,
      scope: run.scope,
      revenueCr: run.margin_bridge.revenue_cr.slice(0, 32),
      reportedOperatingProfitCr: run.margin_bridge.reported_operating_profit_cr.slice(0, 32),
      reportedMarginPct: run.margin_bridge.reported_margin_pct.slice(0, 24),
      documentedAdjustmentCr: run.margin_bridge.documented_adjustment_cr.slice(0, 32),
      verifiedAdjustedProfitCr: run.margin_bridge.verified_adjusted_profit_cr.slice(0, 32),
      verifiedAdjustedMarginPct: run.margin_bridge.verified_adjusted_margin_pct.slice(0, 24),
      bridgeStatus: run.margin_bridge.bridge_status,
      gate2PassCount: gate2Pass,
      gate2FailCount: gate2Fail,
      nseLtpInr: (run.nse_telemetry.ltp_inr ?? 'UNAVAILABLE').slice(0, 32),
      nseStatus: run.nse_telemetry.status,
      sha256ArtifactHash: hashHex,
      extractionModel: run.telemetry.model_versions.extraction_tier.slice(0, 64),
      reasoningModel: run.telemetry.model_versions.reasoning_tier.slice(0, 64),
      totalMs: Math.max(0, Math.round(run.telemetry.total_ms)),
      auditMemoPreview: run.audit_memo_markdown.slice(0, 8000),
      wormLocked: true,
      preparerName: preparer,
      reviewerName: reviewer,
      udin,
      lockedAt,
      lockExpiresAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(eventRef, {
      auditRunId: sanitizedId,
      eventType: 'INITIAL_SEAL',
      actorUid: user.uid,
      actorName: (user.displayName || reviewer).slice(0, 120),
      actorEmail: user.email.slice(0, 180),
      udin,
      justificationNote: (
        params.justificationNote?.trim() ||
        `SA 230 Para 16 60-day WORM audit file sealed by Preparer ${preparer} and Reviewer ${reviewer} under UDIN ${udin}.`
      ).slice(0, 2000),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { docId: sanitizedId, lockedAt, lockExpiresAt };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function appendContemporaneousJustification(
  auditRunId: string,
  udin: string,
  justificationNote: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Sign in with Google to append a contemporaneous SA 230 justification.');
  }
  const cleanNote = justificationNote.trim().slice(0, 2000);
  if (cleanNote.length < 5) {
    throw new Error('Contemporaneous justification note must be at least 5 characters.');
  }

  const sanitizedId = auditRunId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const eventId = `note_${Date.now().toString(36)}`;
  const path = `auditRuns/${sanitizedId}/signOffEvents/${eventId}`;

  try {
    await setDoc(doc(db, 'auditRuns', sanitizedId, 'signOffEvents', eventId), {
      auditRunId: sanitizedId,
      eventType: 'CONTEMPORANEOUS_JUSTIFICATION',
      actorUid: user.uid,
      actorName: (user.displayName || 'Reviewer').slice(0, 120),
      actorEmail: user.email.slice(0, 180),
      udin: udin.trim().toUpperCase().slice(0, 32),
      justificationNote: cleanNote,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchArchivedRunsForUser(uid: string): Promise<ArchivedAuditSummary[]> {
  const path = 'auditRuns';
  try {
    const q = query(
      collection(db, 'auditRuns'),
      where('ownerUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt as Timestamp | undefined;
      return {
        id: d.id,
        auditRunId: String(data.auditRunId ?? d.id),
        ownerUid: String(data.ownerUid ?? ''),
        ownerEmail: String(data.ownerEmail ?? ''),
        tickerSymbol: String(data.tickerSymbol ?? ''),
        companyName: String(data.companyName ?? ''),
        quarter: String(data.quarter ?? ''),
        quarterType: String(data.quarterType ?? ''),
        scope: String(data.scope ?? ''),
        revenueCr: String(data.revenueCr ?? ''),
        reportedOperatingProfitCr: String(data.reportedOperatingProfitCr ?? ''),
        reportedMarginPct: String(data.reportedMarginPct ?? ''),
        documentedAdjustmentCr: String(data.documentedAdjustmentCr ?? ''),
        verifiedAdjustedProfitCr: String(data.verifiedAdjustedProfitCr ?? ''),
        verifiedAdjustedMarginPct: String(data.verifiedAdjustedMarginPct ?? ''),
        bridgeStatus: String(data.bridgeStatus ?? ''),
        gate2PassCount: Number(data.gate2PassCount ?? 0),
        gate2FailCount: Number(data.gate2FailCount ?? 0),
        nseLtpInr: String(data.nseLtpInr ?? ''),
        nseStatus: String(data.nseStatus ?? ''),
        sha256ArtifactHash: String(data.sha256ArtifactHash ?? ''),
        extractionModel: String(data.extractionModel ?? ''),
        reasoningModel: String(data.reasoningModel ?? ''),
        totalMs: Number(data.totalMs ?? 0),
        auditMemoPreview: String(data.auditMemoPreview ?? ''),
        wormLocked: Boolean(data.wormLocked),
        preparerName: String(data.preparerName ?? ''),
        reviewerName: String(data.reviewerName ?? ''),
        udin: String(data.udin ?? ''),
        lockedAt: String(data.lockedAt ?? ''),
        lockExpiresAt: String(data.lockExpiresAt ?? ''),
        createdAtIso: ts ? ts.toDate().toISOString() : String(data.lockedAt ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSignOffEvents(auditRunId: string): Promise<SA230SignOffEvent[]> {
  const sanitizedId = auditRunId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  const path = `auditRuns/${sanitizedId}/signOffEvents`;
  try {
    const q = query(
      collection(db, 'auditRuns', sanitizedId, 'signOffEvents'),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt as Timestamp | undefined;
      return {
        id: d.id,
        auditRunId: String(data.auditRunId ?? sanitizedId),
        eventType:
          data.eventType === 'CONTEMPORANEOUS_JUSTIFICATION'
            ? 'CONTEMPORANEOUS_JUSTIFICATION'
            : 'INITIAL_SEAL',
        actorUid: String(data.actorUid ?? ''),
        actorName: String(data.actorName ?? ''),
        actorEmail: String(data.actorEmail ?? ''),
        udin: String(data.udin ?? ''),
        justificationNote: String(data.justificationNote ?? ''),
        createdAt: ts ? ts.toDate().toISOString() : new Date().toISOString(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
