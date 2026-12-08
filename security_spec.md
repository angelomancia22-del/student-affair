# Security Specification & Invariants

## 1. Data Invariants
1. **Strict Authentication & Verification**: Every read/write operation requires an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
2. **No Self-Assigned Privilege Escalation**: Newly registered users creating their `/users/{uid}` document can only assign `role: 'student'` and `status: 'active'` (with the sole exception of the runtime-bootstrapped administrator account). Users cannot modify their own `role`, `permissions`, or `status`.
3. **PII Isolation**: `/users/{userId}` records containing email addresses are readable only by the document owner, `super_admin`, or `auditor`.
4. **Immutable Audit Trail**: `/audit_logs/{logId}` documents are strictly append-only (`allow update, delete: if false;`), must record `actorUid == request.auth.uid`, and must stamp `timestamp == request.time`.
5. **Complaint Lifecycle Integrity**: Complaints must start in `status: 'Submitted'` with `authorUid == request.auth.uid`. Once a complaint reaches terminal `status: 'Closed'`, non-admin staff cannot reopen or modify it.
6. **Temporal Integrity**: All `createdAt`, `updatedAt`, `loginAt`, `lastActivityAt`, and `timestamp` fields are strictly validated against `request.time`.

## 2. Adversarial Test Matrix ("Dirty Dozen" Payloads)
1. **Unauthenticated List**: Anonymous client calls `getDocs(collection(db, 'complaints'))` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: User with `email_verified: false` tries to create a complaint -> `PERMISSION_DENIED`.
3. **Self-Role Escalation on Create**: Student attempts `setDoc(doc(db, 'users', uid), { ..., role: 'super_admin' })` -> `PERMISSION_DENIED`.
4. **Self-Role Escalation on Update**: Student attempts `updateDoc(doc(db, 'users', uid), { role: 'sas_officer' })` -> `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Student A attempts `getDoc(doc(db, 'users', studentBUid))` -> `PERMISSION_DENIED`.
6. **Blanket Complaint Scraping**: Student A calls `getDocs(collection(db, 'complaints'))` without `where('authorUid', '==', uid)` -> `PERMISSION_DENIED`.
7. **Author Spoofing**: Student A submits complaint with `authorUid: studentBUid` -> `PERMISSION_DENIED`.
8. **State Shortcutting on Create**: Student submits complaint directly with `status: 'Resolved'` -> `PERMISSION_DENIED`.
9. **Terminal State Tampering**: Staff attempts to modify a `Closed` complaint -> `PERMISSION_DENIED`.
10. **Audit Log Tampering**: Even `super_admin` attempts `updateDoc` or `deleteDoc` on `/audit_logs/{id}` -> `PERMISSION_DENIED`.
11. **Shadow/Ghost Field Injection**: Client includes `{ isVerified: true }` on complaint create -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Client sends backdated `createdAt` or `timestamp` -> `PERMISSION_DENIED`.
