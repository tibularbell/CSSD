/**
 * Security Rules Verification Spec (Dirty Dozen Test Matrix)
 * Validates all 12 adversarial payloads defined in security_spec.md
 * against firestore.rules invariants.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  { id: 1, name: 'Unauthenticated Read/Write', collection: 'inventory', operation: 'list', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified Email Spoof', collection: 'inventory', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Self-Assigned Admin Escalation', collection: 'users', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow Field Injection', collection: 'inventory', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'ID Poisoning (>128 chars or invalid regex)', collection: 'inventory', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Client Timestamp Spoofing', collection: 'slips', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Immutable Audit Tampering', collection: 'userActivityLogs', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Terminal Loan Unlocking', collection: 'loans', operation: 'update', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Orphaned Slip Unit Reference', collection: 'slips', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'PII Blanket Read on Non-Owner User', collection: 'users', operation: 'get', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unbounded Array Exhaustion', collection: 'slips', operation: 'create', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Owner UID Hijack on Update', collection: 'inventory', operation: 'update', expected: 'PERMISSION_DENIED' },
];
