import type {
  AdminDelegationRecord,
  ConditionGrade,
  CssdState,
  ExchangeLineItem,
  ExchangeSlip,
  ExchangeType,
  InventoryItem,
  LoanStatus,
  ServiceUnit,
  SystemSettings,
} from '../types/cssd';

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์' }));
    throw new Error(errBody.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchCssdState(): Promise<CssdState> {
  const res = await fetch('/api/state');
  return handleJson<CssdState>(res);
}

export async function submitExchangeSlip(payload: {
  date: string;
  unitId: string;
  type: ExchangeType;
  senderName: string;
  receiverName: string;
  items: ExchangeLineItem[];
}): Promise<{ slip: ExchangeSlip; state: CssdState }> {
  const res = await fetch('/api/exchanges', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ slip: ExchangeSlip; state: CssdState }>(res);
}

export async function transitionLoanStatus(
  loanId: string,
  payload: {
    nextStatus: LoanStatus;
    autoclaveMachine?: string;
    chemicalIndicator?: 'pending' | 'passed' | 'failed';
    biologicalIndicator?: 'pending' | 'passed' | 'failed';
    notes?: string;
    actorName?: string;
    actorRole?: string;
  }
): Promise<{ state: CssdState }> {
  const res = await fetch(`/api/loans/${encodeURIComponent(loanId)}/transition`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ state: CssdState }>(res);
}

export async function adjustInventoryItem(
  itemId: string,
  payload: {
    availableDelta?: number;
    sterilizingDelta?: number;
    minStock?: number;
    note?: string;
    actorName?: string;
    actorRole?: string;
  }
): Promise<{ state: CssdState }> {
  const res = await fetch(`/api/inventory/${encodeURIComponent(itemId)}/adjust`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ state: CssdState }>(res);
}

export async function createInventoryItem(
  payload: Partial<InventoryItem> & { actorName?: string; actorRole?: string }
): Promise<{ state: CssdState }> {
  const res = await fetch('/api/inventory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ state: CssdState }>(res);
}

export async function inspectDepreciationItem(
  itemId: string,
  payload: {
    conditionGrade: ConditionGrade;
    cyclesUsed: number;
    usefulLifeYears: number;
    unitCost: number;
    inspectionNote: string;
    inspectorName: string;
  }
): Promise<{ state: CssdState }> {
  const res = await fetch(`/api/depreciation/${encodeURIComponent(itemId)}/inspect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ state: CssdState }>(res);
}

export function subscribeCssdStream(onState: (state: CssdState) => void): () => void {
  const evtSource = new EventSource('/api/stream');
  evtSource.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as CssdState;
      if (parsed && Array.isArray(parsed.inventory)) {
        onState(parsed);
      }
    } catch {
      // ignore malformed keepalive
    }
  };
  return () => {
    evtSource.close();
  };
}

export interface BackupEnvelope {
  schemaVersion?: string;
  system?: string;
  facility?: string;
  exportedAt?: string;
  recordCounts?: Record<string, number>;
  data?: CssdState;
}

export async function fetchJsonBackup(): Promise<BackupEnvelope> {
  const res = await fetch('/api/backup');
  return handleJson<BackupEnvelope>(res);
}

export async function restoreJsonBackup(
  backup: unknown,
  actorName?: string
): Promise<{ state: CssdState }> {
  const res = await fetch('/api/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ backup, actorName }),
  });
  return handleJson<{ state: CssdState }>(res);
}

export async function resetSeedState(actorName?: string): Promise<{ state: CssdState }> {
  const res = await fetch('/api/reset-seed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actorName }),
  });
  return handleJson<{ state: CssdState }>(res);
}

export async function updateSystemSettings(
  payload: Partial<SystemSettings> & { actorName?: string }
): Promise<{ settings: SystemSettings; state: CssdState }> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ settings: SystemSettings; state: CssdState }>(res);
}

export async function createAdminDelegation(
  payload: Partial<AdminDelegationRecord> & { actorName?: string }
): Promise<{ delegation: AdminDelegationRecord; state: CssdState }> {
  const res = await fetch('/api/delegations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ delegation: AdminDelegationRecord; state: CssdState }>(res);
}

export async function updateAdminDelegation(
  id: string,
  payload: Partial<AdminDelegationRecord> & { actorName?: string }
): Promise<{ delegation: AdminDelegationRecord; state: CssdState }> {
  const res = await fetch(`/api/delegations/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ delegation: AdminDelegationRecord; state: CssdState }>(res);
}

export async function deleteAdminDelegation(
  id: string,
  actorName?: string
): Promise<{ state: CssdState }> {
  const qs = actorName ? `?actorName=${encodeURIComponent(actorName)}` : '';
  const res = await fetch(`/api/delegations/${encodeURIComponent(id)}${qs}`, {
    method: 'DELETE',
  });
  return handleJson<{ state: CssdState }>(res);
}

export async function createServiceUnit(
  payload: Partial<ServiceUnit> & { actorName?: string }
): Promise<{ unit: ServiceUnit; state: CssdState }> {
  const res = await fetch('/api/units', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ unit: ServiceUnit; state: CssdState }>(res);
}

export async function updateServiceUnit(
  id: string,
  payload: Partial<ServiceUnit> & { actorName?: string }
): Promise<{ unit: ServiceUnit; state: CssdState }> {
  const res = await fetch(`/api/units/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ unit: ServiceUnit; state: CssdState }>(res);
}
