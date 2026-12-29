# Kushim Firestore Security Specification (SA 230 WORM & Eight Pillars)

## 1. Data Invariants
1. **Private PII Isolation (`/users/{uid}`)**: A user profile containing email and firm details is strictly readable and writable only by the verified owner (`request.auth.uid == uid && request.auth.token.email_verified == true`). Self-assigned elevated roles (`admin`) are strictly blocked on create and `role` is immutable on update.
2. **Audit Run Ownership & Terminal SA 230 WORM Lock (`/auditRuns/{runId}`)**: An archived audit run belongs strictly to `ownerUid == request.auth.uid`. Once `wormLocked == true` (SA 230 Para 16 60-day archival lock), ALL subsequent updates and deletes to the audit document are strictly denied (`PERMISSION_DENIED`) so working papers cannot be tampered with post-signing.
3. **Master Gate & Append-Only Trail (`/auditRuns/{runId}/signOffEvents/{eventId}`)**: A sign-off or contemporaneous justification event can only exist under an existing parent `/auditRuns/{runId}` owned by `request.auth.uid` (verified via `get()`), and is strictly append-only (`allow update, delete: if false`).
4. **Temporal Integrity & Path Hardening**: Every `createdAt` and `updatedAt` timestamp must equal `request.time`; every document ID must satisfy `^[a-zA-Z0-9_\-]+$` with length `<= 128`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Read `/auditRuns/KSH-INFY-01` with `auth == null`.
2. **Unverified Email Write**: Create `/auditRuns/KSH-INFY-01` with `email_verified: false`.
3. **Identity Spoofing**: Create `/auditRuns/KSH-INFY-02` where `ownerUid != request.auth.uid`.
4. **Cross-User PII Leak**: Read `/users/victim_uid` as `attacker_uid`.
5. **Self-Assigned Admin Escalation**: Create `/users/attacker_uid` with `role: "admin"`.
6. **Shadow Field Injection**: Create `/auditRuns/KSH-INFY-03` containing ghost key `isBypassed: true`.
7. **ID Poisoning**: Create `/auditRuns/<200-char-junk-id>` exceeding 128-char regex limit.
8. **Post-Signing SA 230 WORM Tampering**: Update `verifiedAdjustedMarginPct` on a locked run where `existing().wormLocked == true`.
9. **Post-Signing WORM Deletion**: Delete `/auditRuns/KSH-INFY-01` once `wormLocked == true`.
10. **Client Timestamp Forgery**: Create `/auditRuns/KSH-INFY-04` with client-forged `createdAt` (`!= request.time`).
11. **Orphaned Sign-Off Event**: Create `/auditRuns/NON_EXISTENT/signOffEvents/ev1` without a valid parent run.
12. **Sign-Off Event Mutation**: Update or delete an existing `/auditRuns/KSH-INFY-01/signOffEvents/seal_1` entry.
