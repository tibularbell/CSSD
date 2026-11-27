# Security Specification & Payload-First TDD (`security_spec.md`)

## 1. Data Invariants
1. **Master Gate & Verification**: Every read and write requires a verified Google Firebase Authentication session (`request.auth != null && request.auth.token.email_verified == true`).
2. **PII Isolation (`users`)**: User profiles containing email addresses are strictly isolated to the owning user (`uid == request.auth.uid`) or verified administrators. No user may self-assign `role: 'admin'` on creation or update.
3. **Authorization Scoping (`authorizedEmails` / `ownerUid`)**: All CSSD records (`inventory`, `units`, `slips`, `loans`, `traceability`, `userActivityLogs`, `monthlyHistory`, `adminDelegations`, `settings`) require `ownerUid == request.auth.uid` on creation and evaluate `resource.data.ownerUid` / `resource.data.authorizedEmails` on `list` queries without `get()`/`exists()` lookups.
4. **Temporal Integrity**: All documents must provide `createdAt == request.time` on create, keep `createdAt` immutable on update, and provide `updatedAt == request.time` on update.
5. **Relational & Terminal State Integrity**:
   - `slips` and `loans` must reference an existing `units/{unitId}` document (`exists(...)`).
   - `loans` must reference an existing `inventory/{itemId}` document (`exists(...)`), and once a loan reaches `status == 'completed'`, non-admin updates are blocked.
   - `traceability` and `userActivityLogs` are append-only immutable audit trails (`allow update: if false;`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Read `inventory` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Write `inventory` with `email = 'tibularbell@gmail.com'` and `email_verified = false` -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Privilege Escalation**: Create `users/attacker` with `role: 'admin'` by non-admin -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Create `inventory/CSSD-99` with extra ghost field `isVerified: true` -> `PERMISSION_DENIED`.
5. **ID Poisoning**: Create `inventory` doc with 200-char or invalid ID `../bad$id` -> `PERMISSION_DENIED`.
6. **Client Timestamp Spoofing**: Create `slips/slip-999` with client-supplied `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Immutable Audit Tampering**: Update an existing `userActivityLogs/act-01` entry -> `PERMISSION_DENIED`.
8. **Terminal Loan Unlocking**: Non-admin updates a `loans/loan-105` document whose existing `status == 'completed'` -> `PERMISSION_DENIED`.
9. **Orphaned Slip Reference**: Create `slips/slip-orphan` referencing nonexistent `unitId: 'unit-fake'` -> `PERMISSION_DENIED`.
10. **PII Blanket Read**: Non-owner authenticated user calls `get` on `/users/other-uid` -> `PERMISSION_DENIED`.
11. **Unbounded Array Exhaustion**: Create `slips/slip-big` with `items` array size > 65 or `authorizedEmails` size > 20 -> `PERMISSION_DENIED`.
12. **Owner UID Hijack**: Update `inventory/CSSD-01` attempting to change `ownerUid` to another user's UID -> `PERMISSION_DENIED`.
