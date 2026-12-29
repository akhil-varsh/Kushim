/**
 * Phase 0 Payload-First Security TDD Spec for Kushim Firestore SA 230 WORM Rules.
 * Enumerates the 12 "Dirty Dozen" adversarial payloads and expected PERMISSION_DENIED outcomes.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on auditRuns',
    operation: 'get',
    path: '/auditRuns/KSH-INFY-01',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email write attempt',
    operation: 'create',
    path: '/auditRuns/KSH-INFY-01',
    auth: { uid: 'user_a', email_verified: false },
    payload: { auditRunId: 'KSH-INFY-01', ownerUid: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity spoofing ownerUid mismatch',
    operation: 'create',
    path: '/auditRuns/KSH-INFY-02',
    auth: { uid: 'attacker', email_verified: true },
    payload: { auditRunId: 'KSH-INFY-02', ownerUid: 'victim_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-user PII profile read',
    operation: 'get',
    path: '/users/victim_uid',
    auth: { uid: 'attacker', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Self-assigned admin privilege escalation',
    operation: 'create',
    path: '/users/attacker',
    auth: { uid: 'attacker', email_verified: true },
    payload: { uid: 'attacker', role: 'admin', displayName: 'Attacker', email: 'a@test.com' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow ghost field injection on auditRuns',
    operation: 'create',
    path: '/auditRuns/KSH-INFY-03',
    auth: { uid: 'user_a', email_verified: true },
    payload: { auditRunId: 'KSH-INFY-03', ownerUid: 'user_a', isBypassed: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Path ID poisoning > 128 chars',
    operation: 'create',
    path: `/auditRuns/${'A'.repeat(150)}`,
    auth: { uid: 'user_a', email_verified: true },
    payload: { auditRunId: 'A'.repeat(150), ownerUid: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'SA 230 WORM tampering on locked audit run',
    operation: 'update',
    path: '/auditRuns/KSH-INFY-LOCKED',
    auth: { uid: 'user_a', email_verified: true },
    payload: { verifiedAdjustedMarginPct: '23.000' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'SA 230 WORM deletion of locked audit run',
    operation: 'delete',
    path: '/auditRuns/KSH-INFY-LOCKED',
    auth: { uid: 'user_a', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client-forged createdAt timestamp',
    operation: 'create',
    path: '/auditRuns/KSH-INFY-04',
    auth: { uid: 'user_a', email_verified: true },
    payload: { auditRunId: 'KSH-INFY-04', ownerUid: 'user_a', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned signOffEvent without parent audit run',
    operation: 'create',
    path: '/auditRuns/NON_EXISTENT/signOffEvents/ev1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { auditRunId: 'NON_EXISTENT', actorUid: 'user_a', eventType: 'INITIAL_SEAL' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Mutation of append-only signOffEvent',
    operation: 'update',
    path: '/auditRuns/KSH-INFY-LOCKED/signOffEvents/seal_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: { justificationNote: 'Altered post-audit' },
    expected: 'PERMISSION_DENIED',
  },
];
