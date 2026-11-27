import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import {
  createInitialSeedState,
  CSSD_STAFF_OPERATORS,
  DEFAULT_SYSTEM_SETTINGS,
  INITIAL_ADMIN_DELEGATIONS,
  INITIAL_MONTHLY_HISTORY,
  INITIAL_USER_ACTIVITY_LOGS,
} from '../data/seedCatalog';
import type {
  AdminDelegationRecord,
  AdminRoleType,
  ConditionGrade,
  CssdState,
  ExchangeLineItem,
  ExchangeSlip,
  ExchangeType,
  InventoryItem,
  LoanRecord,
  LoanStatus,
  MonthlyMetric,
  ServiceUnit,
  SystemSettings,
  TraceabilityEvent,
  UserActivityLogEntry,
} from '../types/cssd';
import { BOOTSTRAP_ADMIN_EMAIL, db } from './firebaseClient';
import { handleFirestoreError, OperationType } from './firestoreError';

const SETTINGS_DOC_ID = 'cup-donphut';

function isBootstrapAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
}

function sanitizeStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : val != null ? String(val).trim() : '';
  const chosen = s || fallback;
  return chosen.slice(0, maxLen);
}

function sanitizeId(val: unknown, fallback: string): string {
  const raw = typeof val === 'string' ? val.trim() : '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned.length > 0 ? cleaned : fallback;
}

function toIsoString(val: unknown, fallback?: string): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return fallback || new Date().toISOString();
}

function buildAuthorizedEmails(userEmail?: string | null): string[] {
  const list = [userEmail?.trim(), BOOTSTRAP_ADMIN_EMAIL].filter((e): e is string => Boolean(e));
  return Array.from(new Set(list)).slice(0, 20);
}

function resolveStaffRole(name: string, providedRole?: string): string {
  if (providedRole && providedRole.trim()) return sanitizeStr(providedRole, 160);
  const matched = CSSD_STAFF_OPERATORS.find((s) => s.name === name.trim());
  return matched ? matched.role : 'เจ้าหน้าที่หน่วยจ่ายกลาง รพ.ดอนพุด';
}

function serializeLineItems(items: ExchangeLineItem[]): ExchangeLineItem[] {
  return items.slice(0, 65).map((item) => {
    const clean: ExchangeLineItem = {
      itemId: sanitizeId(item.itemId, 'CSSD-01'),
      orderNo: Math.max(1, Number(item.orderNo) || 1),
      itemName: sanitizeStr(item.itemName, 200, 'อุปกรณ์ปราศจากเชื้อ'),
      returnedQty: Math.max(0, Math.floor(Number(item.returnedQty) || 0)),
      issuedQty: Math.max(0, Math.floor(Number(item.issuedQty) || 0)),
      remark: sanitizeStr(item.remark, 300),
    };
    if (item.selectedOption && item.selectedOption.trim()) {
      clean.selectedOption = sanitizeStr(item.selectedOption, 100);
    }
    return clean;
  });
}

function serializeInventoryDoc(
  item: InventoryItem,
  ownerUid: string,
  authorizedEmails: string[],
  existingCreatedAt?: unknown
): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: sanitizeId(item.id, `CSSD-${String(item.orderNo).padStart(2, '0')}`),
    orderNo: Math.max(1, Number(item.orderNo) || 1),
    name: sanitizeStr(item.name, 200, 'อุปกรณ์ CSSD'),
    category: item.category,
    unit: sanitizeStr(item.unit, 40, 'ชิ้น'),
    isReusable: Boolean(item.isReusable),
    availableStock: Math.max(0, Math.round(Number(item.availableStock) || 0)),
    inUseStock: Math.max(0, Math.round(Number(item.inUseStock) || 0)),
    sterilizingStock: Math.max(0, Math.round(Number(item.sterilizingStock) || 0)),
    minStock: Math.max(0, Math.round(Number(item.minStock) || 0)),
    unitCost: Math.max(0, Math.round(Number(item.unitCost) || 0)),
    usefulLifeYears: Math.max(1, Math.round(Number(item.usefulLifeYears) || 1)),
    maxCycles: Math.max(1, Math.round(Number(item.maxCycles) || 1)),
    cyclesUsed: Math.max(0, Math.round(Number(item.cyclesUsed) || 0)),
    purchaseYear: Math.max(2000, Math.round(Number(item.purchaseYear) || 2026)),
    conditionGrade: item.conditionGrade || 'A',
    lastAutoclaveLot: sanitizeStr(item.lastAutoclaveLot, 80, 'AC-6911-01'),
    sterileExpiryDays: Math.max(1, Math.round(Number(item.sterileExpiryDays) || 30)),
    lastInspectedAt: sanitizeStr(item.lastInspectedAt, 40, new Date().toISOString().slice(0, 10)),
    ownerUid,
    authorizedEmails,
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (Array.isArray(item.subOptions) && item.subOptions.length > 0) {
    docData.subOptions = item.subOptions
      .map((opt) => sanitizeStr(opt, 100))
      .filter(Boolean)
      .slice(0, 10);
  }
  if (item.inspectionNote !== undefined && item.inspectionNote !== null) {
    docData.inspectionNote = sanitizeStr(item.inspectionNote, 500);
  }
  return docData;
}

function serializeUnitDoc(
  unit: ServiceUnit,
  ownerUid: string,
  authorizedEmails: string[],
  existingCreatedAt?: unknown
): Record<string, unknown> {
  return {
    id: sanitizeId(unit.id, `unit-${Date.now()}`),
    name: sanitizeStr(unit.name, 160, 'หน่วยงานเครือข่าย'),
    code: sanitizeStr(unit.code, 24, 'UNIT').toUpperCase(),
    type: unit.type === 'รพ.สต.' ? 'รพ.สต.' : 'แผนกภายใน รพ.ดอนพุด',
    contactPerson: sanitizeStr(unit.contactPerson, 160, ''),
    phone: sanitizeStr(unit.phone, 40, ''),
    ownerUid,
    authorizedEmails,
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function serializeSlipDoc(
  slip: ExchangeSlip,
  ownerUid: string,
  authorizedEmails: string[],
  existingCreatedAt?: unknown
): Record<string, unknown> {
  return {
    id: sanitizeId(slip.id, `slip-${Date.now()}`),
    slipNo: sanitizeStr(slip.slipNo, 64, 'EX-6911-001'),
    date: sanitizeStr(slip.date, 20, new Date().toISOString().slice(0, 10)),
    unitId: sanitizeId(slip.unitId, 'unit-banri'),
    unitName: sanitizeStr(slip.unitName, 160, 'หน่วยงาน'),
    type: slip.type || 'exchange',
    items: serializeLineItems(slip.items),
    senderName: sanitizeStr(slip.senderName, 160, ''),
    receiverName: sanitizeStr(slip.receiverName, 160, ''),
    lotCode: sanitizeStr(slip.lotCode, 64, ''),
    slipCreatedAt: sanitizeStr(slip.createdAt, 64, new Date().toISOString()),
    ownerUid,
    authorizedEmails,
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function serializeLoanDoc(
  loan: LoanRecord,
  ownerUid: string,
  authorizedEmails: string[],
  existingCreatedAt?: unknown
): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: sanitizeId(loan.id, `loan-${Date.now()}`),
    slipNo: sanitizeStr(loan.slipNo, 64, 'EX-6911-001'),
    unitId: sanitizeId(loan.unitId, 'unit-banri'),
    unitName: sanitizeStr(loan.unitName, 160, 'หน่วยงาน'),
    itemId: sanitizeId(loan.itemId, 'CSSD-01'),
    itemName: sanitizeStr(loan.itemName, 200, 'อุปกรณ์'),
    quantity: Math.max(1, Math.round(Number(loan.quantity) || 1)),
    borrowedAt: sanitizeStr(loan.borrowedAt, 64, new Date().toISOString()),
    dueAt: sanitizeStr(loan.dueAt, 64, new Date().toISOString()),
    status: loan.status || 'in_use',
    borrowerName: sanitizeStr(loan.borrowerName, 160, ''),
    cssdStaffName: sanitizeStr(loan.cssdStaffName, 160, ''),
    chemicalIndicator: loan.chemicalIndicator || 'pending',
    biologicalIndicator: loan.biologicalIndicator || 'pending',
    ownerUid,
    authorizedEmails,
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (loan.selectedOption && loan.selectedOption.trim()) {
    docData.selectedOption = sanitizeStr(loan.selectedOption, 100);
  }
  if (loan.returnedAt && loan.returnedAt.trim()) {
    docData.returnedAt = sanitizeStr(loan.returnedAt, 64);
  }
  if (loan.autoclaveMachine && loan.autoclaveMachine.trim()) {
    docData.autoclaveMachine = sanitizeStr(loan.autoclaveMachine, 120);
  }
  if (loan.autoclaveLot && loan.autoclaveLot.trim()) {
    docData.autoclaveLot = sanitizeStr(loan.autoclaveLot, 80);
  }
  if (loan.sterileExpiryDate && loan.sterileExpiryDate.trim()) {
    docData.sterileExpiryDate = sanitizeStr(loan.sterileExpiryDate, 40);
  }
  if (loan.notes !== undefined && loan.notes !== null && loan.notes.trim()) {
    docData.notes = sanitizeStr(loan.notes, 500);
  }
  return docData;
}

function serializeTraceabilityDoc(
  ev: TraceabilityEvent,
  ownerUid: string,
  authorizedEmails: string[]
): Record<string, unknown> {
  return {
    id: sanitizeId(ev.id, `tr-${Date.now()}`),
    timestamp: sanitizeStr(ev.timestamp, 64, new Date().toISOString()),
    lotCode: sanitizeStr(ev.lotCode, 80, 'AC-6911'),
    eventType: ev.eventType,
    unitName: sanitizeStr(ev.unitName, 160, ''),
    itemName: sanitizeStr(ev.itemName, 300, ''),
    quantity: Math.max(0, Math.round(Number(ev.quantity) || 0)),
    actorName: sanitizeStr(ev.actorName, 160, ''),
    indicatorSummary: sanitizeStr(ev.indicatorSummary, 200, ''),
    detail: sanitizeStr(ev.detail, 600, ''),
    ownerUid,
    authorizedEmails,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function serializeActivityLogDoc(
  entry: UserActivityLogEntry,
  ownerUid: string,
  authorizedEmails: string[]
): Record<string, unknown> {
  return {
    id: sanitizeId(entry.id, `act-${Date.now()}`),
    timestamp: sanitizeStr(entry.timestamp, 64, new Date().toISOString()),
    module: entry.module,
    actionLabel: sanitizeStr(entry.actionLabel, 200, ''),
    staffName: sanitizeStr(entry.staffName, 160, ''),
    staffRole: sanitizeStr(entry.staffRole, 160, ''),
    targetUnit: sanitizeStr(entry.targetUnit, 160, ''),
    itemName: sanitizeStr(entry.itemName, 300, ''),
    quantityDelta: sanitizeStr(entry.quantityDelta, 160, ''),
    referenceCode: sanitizeStr(entry.referenceCode, 120, ''),
    detail: sanitizeStr(entry.detail, 600, ''),
    ownerUid,
    authorizedEmails,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function serializeMonthlyMetricDoc(
  metric: MonthlyMetric,
  ownerUid: string,
  authorizedEmails: string[],
  existingCreatedAt?: unknown
): Record<string, unknown> {
  return {
    monthKey: /^\d{4}-\d{2}$/.test(metric.monthKey) ? metric.monthKey : '2026-11',
    monthLabel: sanitizeStr(metric.monthLabel, 40, metric.monthKey),
    exchangesCount: Math.max(0, Math.round(Number(metric.exchangesCount) || 0)),
    itemsProcessed: Math.max(0, Math.round(Number(metric.itemsProcessed) || 0)),
    autoclaveCycles: Math.max(0, Math.round(Number(metric.autoclaveCycles) || 0)),
    depreciationLossValue: Math.max(0, Math.round(Number(metric.depreciationLossValue) || 0)),
    ownerUid,
    authorizedEmails,
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function serializeDelegationDoc(
  del: AdminDelegationRecord,
  ownerUid: string,
  authorizedEmails: string[],
  existingCreatedAt?: unknown
): Record<string, unknown> {
  const docData: Record<string, unknown> = {
    id: sanitizeId(del.id, `del-${Date.now()}`),
    staffName: sanitizeStr(del.staffName, 160, 'เจ้าหน้าที่'),
    position: sanitizeStr(del.position, 200, ''),
    roleType: del.roleType,
    scope: sanitizeStr(del.scope, 500, ''),
    permissions: (Array.isArray(del.permissions) ? del.permissions : [])
      .map((p) => sanitizeStr(p, 64))
      .filter(Boolean)
      .slice(0, 12),
    delegatedBy: sanitizeStr(del.delegatedBy, 160, ''),
    effectiveFrom: sanitizeStr(del.effectiveFrom, 20, new Date().toISOString().slice(0, 10)),
    effectiveTo: sanitizeStr(del.effectiveTo, 20, ''),
    status: del.status === 'paused' ? 'paused' : 'active',
    ownerUid,
    authorizedEmails,
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (del.note !== undefined && del.note !== null) {
    docData.note = sanitizeStr(del.note, 400);
  }
  return docData;
}

function serializeSettingsDoc(
  settings: SystemSettings,
  ownerUid: string,
  authorizedEmails: string[],
  existingCreatedAt?: unknown
): Record<string, unknown> {
  const machines = Array.isArray(settings.autoclaveMachines)
    ? settings.autoclaveMachines.map((m) => sanitizeStr(m, 120)).filter(Boolean).slice(0, 15)
    : DEFAULT_SYSTEM_SETTINGS.autoclaveMachines;

  return {
    facilityName: sanitizeStr(settings.facilityName, 160, DEFAULT_SYSTEM_SETTINGS.facilityName),
    departmentName: sanitizeStr(settings.departmentName, 160, DEFAULT_SYSTEM_SETTINGS.departmentName),
    networkName: sanitizeStr(settings.networkName, 200, DEFAULT_SYSTEM_SETTINGS.networkName),
    provinceLabel: sanitizeStr(settings.provinceLabel, 100, DEFAULT_SYSTEM_SETTINGS.provinceLabel),
    directorName: sanitizeStr(settings.directorName, 160, DEFAULT_SYSTEM_SETTINGS.directorName),
    headNurseName: sanitizeStr(settings.headNurseName, 160, DEFAULT_SYSTEM_SETTINGS.headNurseName),
    defaultLoanDays: Math.max(1, Math.min(60, Number(settings.defaultLoanDays) || 3)),
    lowStockCriticalPercent: Math.max(10, Math.min(95, Number(settings.lowStockCriticalPercent) || 60)),
    sterileExpiryInstrumentDays: Math.max(1, Math.min(365, Number(settings.sterileExpiryInstrumentDays) || 30)),
    sterileExpiryLinenDays: Math.max(1, Math.min(180, Number(settings.sterileExpiryLinenDays) || 14)),
    sterileExpiryConsumableDays: Math.max(1, Math.min(365, Number(settings.sterileExpiryConsumableDays) || 60)),
    autoclaveMachines: machines.length > 0 ? machines : DEFAULT_SYSTEM_SETTINGS.autoclaveMachines,
    safetyBufferPercent: Math.max(5, Math.min(100, Number(settings.safetyBufferPercent) || 20)),
    autoBackupReminderDays: Math.max(1, Math.min(90, Number(settings.autoBackupReminderDays) || 7)),
    updatedBy: sanitizeStr(settings.updatedBy, 160, 'พว.อรทัย ศรีสวัสดิ์'),
    ownerUid,
    authorizedEmails,
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function ensureUserProfileAndSeedIfNeeded(user: User): Promise<{ isAdmin: boolean }> {
  const email = user.email || 'staff@donphut.local';
  const bootstrapAdmin = isBootstrapAdminEmail(email);
  const authorizedEmails = buildAuthorizedEmails(email);

  const userRef = doc(db, 'users', user.uid);
  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: sanitizeStr(user.displayName || email.split('@')[0], 160, 'เจ้าหน้าที่ CSSD'),
        email: sanitizeStr(email, 200),
        role: bootstrapAdmin ? 'admin' : 'staff',
        facilityId: SETTINGS_DOC_ID,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }

  let userIsAdmin = bootstrapAdmin;
  const adminRef = doc(db, 'admins', user.uid);
  try {
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      userIsAdmin = true;
    } else if (bootstrapAdmin) {
      await setDoc(adminRef, {
        uid: user.uid,
        email: sanitizeStr(email, 200),
        assignedBy: 'Bootstrap System Admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      userIsAdmin = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${user.uid}`);
  }

  // Check if inventory has already been seeded for this user / workspace
  let hasInventory = false;
  try {
    const invQ = bootstrapAdmin
      ? query(collection(db, 'inventory'), limit(1))
      : query(
          collection(db, 'inventory'),
          where('authorizedEmails', 'array-contains', email),
          limit(1)
        );
    const invCheck = await getDocs(invQ);
    hasInventory = !invCheck.empty;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'inventory');
  }

  if (!hasInventory) {
    const seed = createInitialSeedState();
    const batch = writeBatch(db);

    for (const unit of seed.units) {
      batch.set(
        doc(db, 'units', unit.id),
        serializeUnitDoc(unit, user.uid, authorizedEmails)
      );
    }

    for (const item of seed.inventory) {
      batch.set(
        doc(db, 'inventory', item.id),
        serializeInventoryDoc(item, user.uid, authorizedEmails)
      );
    }

    for (const slip of seed.slips) {
      batch.set(
        doc(db, 'slips', slip.id),
        serializeSlipDoc(slip, user.uid, authorizedEmails)
      );
    }

    for (const loan of seed.loans) {
      batch.set(
        doc(db, 'loans', loan.id),
        serializeLoanDoc(loan, user.uid, authorizedEmails)
      );
    }

    for (const ev of seed.traceability) {
      batch.set(
        doc(db, 'traceability', ev.id),
        serializeTraceabilityDoc(ev, user.uid, authorizedEmails)
      );
    }

    for (const log of seed.userActivityLogs) {
      batch.set(
        doc(db, 'userActivityLogs', log.id),
        serializeActivityLogDoc(log, user.uid, authorizedEmails)
      );
    }

    for (const metric of seed.monthlyHistory) {
      batch.set(
        doc(db, 'monthlyHistory', metric.monthKey),
        serializeMonthlyMetricDoc(metric, user.uid, authorizedEmails)
      );
    }

    for (const del of seed.adminDelegations || INITIAL_ADMIN_DELEGATIONS) {
      batch.set(
        doc(db, 'adminDelegations', del.id),
        serializeDelegationDoc(del, user.uid, authorizedEmails)
      );
    }

    batch.set(
      doc(db, 'settings', SETTINGS_DOC_ID),
      serializeSettingsDoc(seed.systemSettings || DEFAULT_SYSTEM_SETTINGS, user.uid, authorizedEmails)
    );

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seed-batch');
    }
  }

  return { isAdmin: userIsAdmin };
}

function makeCollectionQuery(colName: string, userEmail: string) {
  const colRef = collection(db, colName);
  if (isBootstrapAdminEmail(userEmail)) {
    return colRef;
  }
  return query(colRef, where('authorizedEmails', 'array-contains', userEmail));
}

export function subscribeCssdFirestoreState(
  user: User,
  onState: (state: CssdState) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const userEmail = user.email || '';
  const stateDraft: CssdState = {
    inventory: [],
    units: [],
    slips: [],
    loans: [],
    traceability: [],
    userActivityLogs: [],
    monthlyHistory: [],
    adminDelegations: [],
    systemSettings: DEFAULT_SYSTEM_SETTINGS,
    lastUpdated: new Date().toISOString(),
  };

  const loaded = {
    inventory: false,
    units: false,
    slips: false,
    loans: false,
    traceability: false,
    userActivityLogs: false,
    monthlyHistory: false,
    adminDelegations: false,
    settings: false,
  };

  const emitIfReady = () => {
    if (
      loaded.inventory &&
      loaded.units &&
      loaded.slips &&
      loaded.loans &&
      loaded.traceability &&
      loaded.userActivityLogs &&
      loaded.monthlyHistory &&
      loaded.adminDelegations &&
      loaded.settings
    ) {
      stateDraft.lastUpdated = new Date().toISOString();
      onState({
        ...stateDraft,
        inventory: [...stateDraft.inventory],
        units: [...stateDraft.units],
        slips: [...stateDraft.slips],
        loans: [...stateDraft.loans],
        traceability: [...stateDraft.traceability],
        userActivityLogs: [...stateDraft.userActivityLogs],
        monthlyHistory: [...stateDraft.monthlyHistory],
        adminDelegations: [...(stateDraft.adminDelegations || [])],
        systemSettings: stateDraft.systemSettings ? { ...stateDraft.systemSettings } : DEFAULT_SYSTEM_SETTINGS,
      });
    }
  };

  const handleListenerError = (err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('inventory', userEmail),
      (snap) => {
        stateDraft.inventory = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: raw.id || d.id,
              orderNo: Number(raw.orderNo) || 0,
              name: raw.name || '',
              subOptions: Array.isArray(raw.subOptions) ? raw.subOptions : undefined,
              category: raw.category || 'instrument',
              unit: raw.unit || 'ชิ้น',
              isReusable: Boolean(raw.isReusable),
              availableStock: Number(raw.availableStock) || 0,
              inUseStock: Number(raw.inUseStock) || 0,
              sterilizingStock: Number(raw.sterilizingStock) || 0,
              minStock: Number(raw.minStock) || 0,
              unitCost: Number(raw.unitCost) || 0,
              usefulLifeYears: Number(raw.usefulLifeYears) || 1,
              maxCycles: Number(raw.maxCycles) || 1,
              cyclesUsed: Number(raw.cyclesUsed) || 0,
              purchaseYear: Number(raw.purchaseYear) || 2026,
              conditionGrade: raw.conditionGrade || 'A',
              lastAutoclaveLot: raw.lastAutoclaveLot || '',
              sterileExpiryDays: Number(raw.sterileExpiryDays) || 30,
              lastInspectedAt: raw.lastInspectedAt || '',
              inspectionNote: raw.inspectionNote,
            } as InventoryItem;
          })
          .sort((a, b) => a.orderNo - b.orderNo);
        loaded.inventory = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'inventory')
    )
  );

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('units', userEmail),
      (snap) => {
        stateDraft.units = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: raw.id || d.id,
              name: raw.name || '',
              code: raw.code || '',
              type: raw.type || 'รพ.สต.',
              contactPerson: raw.contactPerson || '',
              phone: raw.phone || '',
            } as ServiceUnit;
          })
          .sort((a, b) => a.code.localeCompare(b.code, 'th'));
        loaded.units = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'units')
    )
  );

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('slips', userEmail),
      (snap) => {
        stateDraft.slips = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: raw.id || d.id,
              slipNo: raw.slipNo || '',
              date: raw.date || '',
              unitId: raw.unitId || '',
              unitName: raw.unitName || '',
              type: raw.type || 'exchange',
              items: Array.isArray(raw.items) ? raw.items : [],
              senderName: raw.senderName || '',
              receiverName: raw.receiverName || '',
              lotCode: raw.lotCode || '',
              createdAt: raw.slipCreatedAt || toIsoString(raw.createdAt),
            } as ExchangeSlip;
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        loaded.slips = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'slips')
    )
  );

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('loans', userEmail),
      (snap) => {
        stateDraft.loans = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: raw.id || d.id,
              slipNo: raw.slipNo || '',
              unitId: raw.unitId || '',
              unitName: raw.unitName || '',
              itemId: raw.itemId || '',
              itemName: raw.itemName || '',
              selectedOption: raw.selectedOption,
              quantity: Number(raw.quantity) || 1,
              borrowedAt: raw.borrowedAt || '',
              dueAt: raw.dueAt || '',
              returnedAt: raw.returnedAt,
              status: raw.status || 'in_use',
              borrowerName: raw.borrowerName || '',
              cssdStaffName: raw.cssdStaffName || '',
              autoclaveMachine: raw.autoclaveMachine,
              autoclaveLot: raw.autoclaveLot,
              chemicalIndicator: raw.chemicalIndicator || 'pending',
              biologicalIndicator: raw.biologicalIndicator || 'pending',
              sterileExpiryDate: raw.sterileExpiryDate,
              notes: raw.notes,
            } as LoanRecord;
          })
          .sort((a, b) => b.borrowedAt.localeCompare(a.borrowedAt));
        loaded.loans = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'loans')
    )
  );

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('traceability', userEmail),
      (snap) => {
        stateDraft.traceability = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: raw.id || d.id,
              timestamp: raw.timestamp || '',
              lotCode: raw.lotCode || '',
              eventType: raw.eventType || 'exchange',
              unitName: raw.unitName || '',
              itemName: raw.itemName || '',
              quantity: Number(raw.quantity) || 0,
              actorName: raw.actorName || '',
              indicatorSummary: raw.indicatorSummary || '',
              detail: raw.detail || '',
            } as TraceabilityEvent;
          })
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        loaded.traceability = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'traceability')
    )
  );

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('userActivityLogs', userEmail),
      (snap) => {
        stateDraft.userActivityLogs = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: raw.id || d.id,
              timestamp: raw.timestamp || '',
              module: raw.module || 'exchange',
              actionLabel: raw.actionLabel || '',
              staffName: raw.staffName || '',
              staffRole: raw.staffRole || '',
              targetUnit: raw.targetUnit || '',
              itemName: raw.itemName || '',
              quantityDelta: raw.quantityDelta || '',
              referenceCode: raw.referenceCode || '',
              detail: raw.detail || '',
            } as UserActivityLogEntry;
          })
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        loaded.userActivityLogs = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'userActivityLogs')
    )
  );

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('monthlyHistory', userEmail),
      (snap) => {
        stateDraft.monthlyHistory = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              monthKey: raw.monthKey || d.id,
              monthLabel: raw.monthLabel || d.id,
              exchangesCount: Number(raw.exchangesCount) || 0,
              itemsProcessed: Number(raw.itemsProcessed) || 0,
              autoclaveCycles: Number(raw.autoclaveCycles) || 0,
              depreciationLossValue: Number(raw.depreciationLossValue) || 0,
            } as MonthlyMetric;
          })
          .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
        loaded.monthlyHistory = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'monthlyHistory')
    )
  );

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('adminDelegations', userEmail),
      (snap) => {
        stateDraft.adminDelegations = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: raw.id || d.id,
              staffName: raw.staffName || '',
              position: raw.position || '',
              roleType: raw.roleType || 'deputy_admin',
              scope: raw.scope || '',
              permissions: Array.isArray(raw.permissions) ? raw.permissions : [],
              delegatedBy: raw.delegatedBy || '',
              effectiveFrom: raw.effectiveFrom || '',
              effectiveTo: raw.effectiveTo || '',
              status: raw.status === 'paused' ? 'paused' : 'active',
              note: raw.note,
              updatedAt: toIsoString(raw.updatedAt),
            } as AdminDelegationRecord;
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        loaded.adminDelegations = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'adminDelegations')
    )
  );

  unsubs.push(
    onSnapshot(
      makeCollectionQuery('settings', userEmail),
      (snap) => {
        const docSnap = snap.docs.find((d) => d.id === SETTINGS_DOC_ID) || snap.docs[0];
        if (docSnap) {
          const raw = docSnap.data();
          stateDraft.systemSettings = {
            facilityName: raw.facilityName || DEFAULT_SYSTEM_SETTINGS.facilityName,
            departmentName: raw.departmentName || DEFAULT_SYSTEM_SETTINGS.departmentName,
            networkName: raw.networkName || DEFAULT_SYSTEM_SETTINGS.networkName,
            provinceLabel: raw.provinceLabel || DEFAULT_SYSTEM_SETTINGS.provinceLabel,
            directorName: raw.directorName || DEFAULT_SYSTEM_SETTINGS.directorName,
            headNurseName: raw.headNurseName || DEFAULT_SYSTEM_SETTINGS.headNurseName,
            defaultLoanDays: Number(raw.defaultLoanDays) || DEFAULT_SYSTEM_SETTINGS.defaultLoanDays,
            lowStockCriticalPercent:
              Number(raw.lowStockCriticalPercent) || DEFAULT_SYSTEM_SETTINGS.lowStockCriticalPercent,
            sterileExpiryInstrumentDays:
              Number(raw.sterileExpiryInstrumentDays) ||
              DEFAULT_SYSTEM_SETTINGS.sterileExpiryInstrumentDays,
            sterileExpiryLinenDays:
              Number(raw.sterileExpiryLinenDays) || DEFAULT_SYSTEM_SETTINGS.sterileExpiryLinenDays,
            sterileExpiryConsumableDays:
              Number(raw.sterileExpiryConsumableDays) ||
              DEFAULT_SYSTEM_SETTINGS.sterileExpiryConsumableDays,
            autoclaveMachines: Array.isArray(raw.autoclaveMachines)
              ? raw.autoclaveMachines
              : DEFAULT_SYSTEM_SETTINGS.autoclaveMachines,
            safetyBufferPercent:
              Number(raw.safetyBufferPercent) || DEFAULT_SYSTEM_SETTINGS.safetyBufferPercent,
            autoBackupReminderDays:
              Number(raw.autoBackupReminderDays) || DEFAULT_SYSTEM_SETTINGS.autoBackupReminderDays,
            updatedAt: toIsoString(raw.updatedAt, DEFAULT_SYSTEM_SETTINGS.updatedAt),
            updatedBy: raw.updatedBy || DEFAULT_SYSTEM_SETTINGS.updatedBy,
          };
        }
        loaded.settings = true;
        emitIfReady();
      },
      (err) => handleListenerError(err, OperationType.LIST, 'settings')
    )
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

export async function submitExchangeSlipFs(
  user: User,
  currentState: CssdState,
  payload: {
    date: string;
    unitId: string;
    type: ExchangeType;
    senderName: string;
    receiverName: string;
    items: ExchangeLineItem[];
  }
): Promise<ExchangeSlip> {
  if (!payload.unitId || !Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error('กรุณาเลือกหน่วยงานและระบุรายการอุปกรณ์อย่างน้อย 1 รายการ');
  }

  const unit = currentState.units.find((u) => u.id === payload.unitId);
  if (!unit) {
    throw new Error('ไม่พบข้อมูลหน่วยงานในระบบ');
  }

  const validItems = payload.items.filter(
    (i) => Number(i.returnedQty) > 0 || Number(i.issuedQty) > 0
  );
  if (validItems.length === 0) {
    throw new Error('กรุณาระบุจำนวนส่งแลกหรือจำนวนที่ได้รับอย่างน้อย 1 รายการ');
  }

  const now = new Date();
  const ts = now.getTime();
  const slipSeq = String(currentState.slips.length + 42).padStart(3, '0');
  const slipNo = `EX-6911-${slipSeq}`;
  const lotCode = `AC-6911-${String(now.getDate()).padStart(2, '0')}-${slipSeq.slice(-1)}`;
  const exchangeType: ExchangeType = payload.type || 'exchange';
  const senderName = sanitizeStr(payload.senderName || unit.contactPerson, 160);
  const receiverName = sanitizeStr(payload.receiverName || 'เจ้าหน้าที่จ่ายกลาง รพ.ดอนพุด', 160);
  const slipDate = sanitizeStr(payload.date || now.toISOString().slice(0, 10), 20);
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const newSlip: ExchangeSlip = {
    id: `slip-${ts}`,
    slipNo,
    date: slipDate,
    unitId: unit.id,
    unitName: unit.name,
    type: exchangeType,
    items: serializeLineItems(validItems),
    senderName,
    receiverName,
    lotCode,
    createdAt: now.toISOString(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'slips', newSlip.id), serializeSlipDoc(newSlip, user.uid, authorizedEmails));

  let totalUnitsProcessed = 0;
  const loanDays = Math.max(1, currentState.systemSettings?.defaultLoanDays || 3);
  const dueDate = new Date(ts + loanDays * 24 * 60 * 60 * 1000);

  for (const line of validItems) {
    const inv = currentState.inventory.find((x) => x.id === line.itemId);
    if (!inv) continue;

    const returned = Math.max(0, Math.floor(Number(line.returnedQty) || 0));
    const issued = Math.max(0, Math.floor(Number(line.issuedQty) || 0));
    totalUnitsProcessed += returned + issued;

    let nextAvailable = inv.availableStock;
    let nextInUse = inv.inUseStock;
    let nextSterilizing = inv.sterilizingStock;

    if (issued > 0) {
      const actualIssued = Math.min(nextAvailable, issued);
      nextAvailable = Math.max(0, nextAvailable - actualIssued);
      if (inv.isReusable) {
        nextInUse += actualIssued;
      }
    }

    if (returned > 0 && inv.isReusable) {
      nextInUse = Math.max(0, nextInUse - returned);
      nextSterilizing += returned;
    }

    batch.update(doc(db, 'inventory', inv.id), {
      availableStock: nextAvailable,
      inUseStock: nextInUse,
      sterilizingStock: nextSterilizing,
      updatedAt: serverTimestamp(),
    });

    if (inv.isReusable && (issued > 0 || returned > 0)) {
      if (issued > 0) {
        const loan: LoanRecord = {
          id: `loan-${ts}-${inv.orderNo}`,
          slipNo,
          unitId: unit.id,
          unitName: unit.name,
          itemId: inv.id,
          itemName: inv.name,
          selectedOption: line.selectedOption,
          quantity: issued,
          borrowedAt: now.toISOString(),
          dueAt: dueDate.toISOString(),
          status: 'in_use',
          borrowerName: senderName,
          cssdStaffName: receiverName,
          autoclaveMachine:
            currentState.systemSettings?.autoclaveMachines?.[0] || 'Autoclave #1 (Steam 134°C)',
          autoclaveLot: inv.lastAutoclaveLot,
          chemicalIndicator: 'passed',
          biologicalIndicator: 'passed',
          sterileExpiryDate: new Date(ts + inv.sterileExpiryDays * 86400000)
            .toISOString()
            .slice(0, 10),
          notes: line.remark || `เบิก/แลกเปลี่ยนตามใบ ${slipNo}`,
        };
        batch.set(doc(db, 'loans', loan.id), serializeLoanDoc(loan, user.uid, authorizedEmails));
      }

      if (returned > 0 && exchangeType !== 'borrow') {
        const returnLoan: LoanRecord = {
          id: `loan-ret-${ts}-${inv.orderNo}`,
          slipNo,
          unitId: unit.id,
          unitName: unit.name,
          itemId: inv.id,
          itemName: inv.name,
          selectedOption: line.selectedOption,
          quantity: returned,
          borrowedAt: now.toISOString(),
          dueAt: dueDate.toISOString(),
          status: 'returned_dirty',
          borrowerName: senderName,
          cssdStaffName: receiverName,
          autoclaveMachine:
            currentState.systemSettings?.autoclaveMachines?.[0] || 'Autoclave #1 (Steam 134°C)',
          autoclaveLot: lotCode,
          chemicalIndicator: 'pending',
          biologicalIndicator: 'pending',
          notes: line.remark || `รับคืนจาก ${unit.name} รออบฆ่าเชื้อ`,
        };
        batch.set(
          doc(db, 'loans', returnLoan.id),
          serializeLoanDoc(returnLoan, user.uid, authorizedEmails)
        );
      }
    }
  }

  const latestMonth = currentState.monthlyHistory[currentState.monthlyHistory.length - 1];
  if (latestMonth) {
    batch.update(doc(db, 'monthlyHistory', latestMonth.monthKey), {
      exchangesCount: latestMonth.exchangesCount + 1,
      itemsProcessed: latestMonth.itemsProcessed + totalUnitsProcessed,
      updatedAt: serverTimestamp(),
    });
  }

  const trEvent: TraceabilityEvent = {
    id: `tr-${ts}`,
    timestamp: now.toISOString(),
    lotCode,
    eventType: 'exchange',
    unitName: unit.name,
    itemName:
      validItems
        .map((i) => i.itemName)
        .slice(0, 3)
        .join(', ') + (validItems.length > 3 ? ` (+${validItems.length - 3} รายการ)` : ''),
    quantity: totalUnitsProcessed,
    actorName: senderName,
    indicatorSummary: `ใบรับ-ส่ง ${slipNo}`,
    detail: `${
      exchangeType === 'exchange'
        ? 'แลกเปลี่ยน'
        : exchangeType === 'borrow'
        ? 'ยืมใช้'
        : 'ส่งคืนอบฆ่าเชื้อ'
    } รวม ${validItems.length} รายการ โดย ${receiverName}`,
  };
  batch.set(
    doc(db, 'traceability', trEvent.id),
    serializeTraceabilityDoc(trEvent, user.uid, authorizedEmails)
  );

  const totalReturnedUnits = validItems.reduce((sum, i) => sum + (Number(i.returnedQty) || 0), 0);
  const totalIssuedUnits = validItems.reduce((sum, i) => sum + (Number(i.issuedQty) || 0), 0);
  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: exchangeType === 'borrow' ? 'borrow_return' : 'exchange',
    actionLabel:
      exchangeType === 'exchange'
        ? 'จ่ายแลกเปลี่ยนปราศจากเชื้อ'
        : exchangeType === 'borrow'
        ? 'บันทึกยืมอุปกรณ์ใช้งานชั่วคราว'
        : 'รับคืนอุปกรณ์เพื่ออบฆ่าเชื้อ',
    staffName: receiverName,
    staffRole: resolveStaffRole(receiverName),
    targetUnit: unit.name,
    itemName:
      validItems
        .map((i) => i.itemName)
        .slice(0, 2)
        .join(', ') + (validItems.length > 2 ? ` (+${validItems.length - 2} รายการ)` : ''),
    quantityDelta: `รับคืน ${totalReturnedUnits} / จ่ายออก ${totalIssuedUnits}`,
    referenceCode: `${slipNo} / ${lotCode}`,
    detail: `ผู้ส่ง/ผู้เบิกจากหน่วยงาน: ${senderName}`,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `slips/${newSlip.id}`);
  }

  return newSlip;
}

export async function transitionLoanStatusFs(
  user: User,
  currentState: CssdState,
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
): Promise<void> {
  const loan = currentState.loans.find((l) => l.id === loanId);
  if (!loan) throw new Error('ไม่พบรายการยืม-คืน');

  const prevStatus = loan.status;
  const inv = currentState.inventory.find((i) => i.id === loan.itemId);
  const now = new Date();
  const ts = now.getTime();
  const operatorName = sanitizeStr(
    payload.actorName || loan.cssdStaffName || 'เจ้าหน้าที่จ่ายกลาง รพ.ดอนพุด',
    160
  );
  const operatorRole = resolveStaffRole(operatorName, payload.actorRole);
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const loanUpdates: Record<string, unknown> = {
    status: payload.nextStatus,
    cssdStaffName: operatorName,
    updatedAt: serverTimestamp(),
  };
  if (payload.autoclaveMachine?.trim()) {
    loanUpdates.autoclaveMachine = sanitizeStr(payload.autoclaveMachine, 120);
  }
  if (payload.chemicalIndicator) {
    loanUpdates.chemicalIndicator = payload.chemicalIndicator;
  }
  if (payload.biologicalIndicator) {
    loanUpdates.biologicalIndicator = payload.biologicalIndicator;
  }
  if (payload.notes?.trim()) {
    loanUpdates.notes = sanitizeStr(payload.notes, 500);
  }

  const batch = writeBatch(db);
  let resolvedLot = loan.autoclaveLot || 'AC-6911-NEW';
  let resolvedCi = payload.chemicalIndicator || loan.chemicalIndicator;
  let resolvedBi = payload.biologicalIndicator || loan.biologicalIndicator;

  if (inv) {
    let nextAvailable = inv.availableStock;
    let nextInUse = inv.inUseStock;
    let nextSterilizing = inv.sterilizingStock;
    let nextCyclesUsed = inv.cyclesUsed;
    let nextLastLot = inv.lastAutoclaveLot;

    if (
      prevStatus === 'in_use' &&
      (payload.nextStatus === 'returned_dirty' || payload.nextStatus === 'sterilizing')
    ) {
      nextInUse = Math.max(0, nextInUse - loan.quantity);
      nextSterilizing += loan.quantity;
      batch.update(doc(db, 'inventory', inv.id), {
        inUseStock: nextInUse,
        sterilizingStock: nextSterilizing,
        updatedAt: serverTimestamp(),
      });
    } else if (prevStatus !== 'completed' && payload.nextStatus === 'completed') {
      if (prevStatus === 'in_use') {
        nextInUse = Math.max(0, nextInUse - loan.quantity);
      } else {
        nextSterilizing = Math.max(0, nextSterilizing - loan.quantity);
      }
      nextAvailable += loan.quantity;
      nextCyclesUsed += 1;
      const newLot = `AC-6911-${String(now.getDate()).padStart(2, '0')}-${String(
        Math.floor(Math.random() * 89 + 10)
      )}`;
      nextLastLot = newLot;
      resolvedLot = newLot;
      resolvedCi = payload.chemicalIndicator || 'passed';
      resolvedBi = payload.biologicalIndicator || 'passed';

      loanUpdates.autoclaveLot = newLot;
      loanUpdates.chemicalIndicator = resolvedCi;
      loanUpdates.biologicalIndicator = resolvedBi;
      loanUpdates.returnedAt = now.toISOString();
      loanUpdates.sterileExpiryDate = new Date(ts + inv.sterileExpiryDays * 86400000)
        .toISOString()
        .slice(0, 10);

      batch.update(doc(db, 'inventory', inv.id), {
        availableStock: nextAvailable,
        inUseStock: nextInUse,
        sterilizingStock: nextSterilizing,
        cyclesUsed: nextCyclesUsed,
        lastAutoclaveLot: nextLastLot,
        updatedAt: serverTimestamp(),
      });

      const latestMonth = currentState.monthlyHistory[currentState.monthlyHistory.length - 1];
      if (latestMonth) {
        batch.update(doc(db, 'monthlyHistory', latestMonth.monthKey), {
          autoclaveCycles: latestMonth.autoclaveCycles + 1,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  batch.update(doc(db, 'loans', loan.id), loanUpdates);

  const trEvent: TraceabilityEvent = {
    id: `tr-${ts}`,
    timestamp: now.toISOString(),
    lotCode: resolvedLot,
    eventType: payload.nextStatus === 'completed' ? 'autoclave_pass' : 'autoclave_start',
    unitName: loan.unitName,
    itemName: loan.itemName,
    quantity: loan.quantity,
    actorName: operatorName,
    indicatorSummary:
      payload.nextStatus === 'completed'
        ? `CI: ${resolvedCi === 'passed' ? 'ผ่าน' : 'ไม่ผ่าน'} · BI: ${
            resolvedBi === 'passed' ? 'ผ่าน' : 'ไม่ผ่าน'
          }`
        : `เปลี่ยนสถานะเป็น ${payload.nextStatus}`,
    detail:
      (payload.notes && payload.notes.trim()) ||
      loan.notes ||
      `อัปเดตสถานะการยืม-คืน/อบฆ่าเชื้อใบ ${loan.slipNo}`,
  };
  batch.set(
    doc(db, 'traceability', trEvent.id),
    serializeTraceabilityDoc(trEvent, user.uid, authorizedEmails)
  );

  const stepLabels: Record<LoanStatus, string> = {
    in_use: 'จ่ายออกใช้งาน',
    returned_dirty: 'รับคืนรอล้างทำความสะอาด',
    sterilizing: 'นำเข้าเครื่อง Autoclave',
    completed: 'ผล CI/BI ผ่าน · คืนคลังพร้อมจ่าย',
  };
  const prevLabels: Record<LoanStatus, string> = {
    in_use: 'กำลังใช้งาน',
    returned_dirty: 'รอล้าง',
    sterilizing: 'กำลังอบ',
    completed: 'เสร็จสิ้น',
  };

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'borrow_return',
    actionLabel: stepLabels[payload.nextStatus],
    staffName: operatorName,
    staffRole: operatorRole,
    targetUnit: loan.unitName,
    itemName: `${loan.itemName} (${loan.itemId})`,
    quantityDelta: `${loan.quantity} ชิ้น (${prevLabels[prevStatus]} → ${prevLabels[payload.nextStatus]})`,
    referenceCode: `${loan.slipNo}${resolvedLot ? ` / ${resolvedLot}` : ''}`,
    detail:
      (payload.notes && payload.notes.trim()) ||
      loan.notes ||
      `ดำเนินการขั้นตอน${stepLabels[payload.nextStatus]}`,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `loans/${loan.id}`);
  }
}

export async function adjustInventoryItemFs(
  user: User,
  currentState: CssdState,
  itemId: string,
  payload: {
    availableDelta?: number;
    sterilizingDelta?: number;
    minStock?: number;
    note?: string;
    actorName?: string;
    actorRole?: string;
  }
): Promise<void> {
  const inv = currentState.inventory.find((i) => i.id === itemId);
  if (!inv) throw new Error('ไม่พบรายการอุปกรณ์');

  const now = new Date();
  const ts = now.getTime();
  const prevAvailable = inv.availableStock;
  const prevMin = inv.minStock;

  const nextAvailable =
    typeof payload.availableDelta === 'number'
      ? Math.max(0, inv.availableStock + Math.round(payload.availableDelta))
      : inv.availableStock;
  const nextSterilizing =
    typeof payload.sterilizingDelta === 'number'
      ? Math.max(0, inv.sterilizingStock + Math.round(payload.sterilizingDelta))
      : inv.sterilizingStock;
  const nextMin =
    typeof payload.minStock === 'number' ? Math.max(0, Math.round(payload.minStock)) : inv.minStock;

  const newLot = `AC-6911-${String(now.getDate()).padStart(2, '0')}-R`;
  const incrementCycles = (payload.availableDelta || 0) > 0 && inv.isReusable;
  const nextCyclesUsed = incrementCycles ? inv.cyclesUsed + 1 : inv.cyclesUsed;
  const nextLastLot = incrementCycles ? newLot : inv.lastAutoclaveLot;

  const operatorName = sanitizeStr(payload.actorName || 'เจ้าหน้าที่คลังจ่ายกลาง รพ.ดอนพุด', 160);
  const operatorRole = resolveStaffRole(operatorName, payload.actorRole);
  const deltaVal = nextAvailable - prevAvailable;
  const deltaSign = deltaVal > 0 ? `+${deltaVal}` : `${deltaVal}`;
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const batch = writeBatch(db);
  batch.update(doc(db, 'inventory', inv.id), {
    availableStock: nextAvailable,
    sterilizingStock: nextSterilizing,
    minStock: nextMin,
    cyclesUsed: nextCyclesUsed,
    lastAutoclaveLot: nextLastLot,
    updatedAt: serverTimestamp(),
  });

  const trEvent: TraceabilityEvent = {
    id: `tr-${ts}`,
    timestamp: now.toISOString(),
    lotCode: newLot,
    eventType: 'stock_adjust',
    unitName: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: inv.name,
    quantity: Math.abs(payload.availableDelta || 0),
    actorName: operatorName,
    indicatorSummary: `คงเหลือใหม่ ${nextAvailable} ${inv.unit}`,
    detail: payload.note || 'ปรับปรุงยอดคงคลัง / เติมสต็อกอุปกรณ์ปราศจากเชื้อ',
  };
  batch.set(
    doc(db, 'traceability', trEvent.id),
    serializeTraceabilityDoc(trEvent, user.uid, authorizedEmails)
  );

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'stock_adjust',
    actionLabel:
      deltaVal > 0
        ? 'ปรับเพิ่มสต็อกคลังจ่ายกลาง'
        : deltaVal < 0
        ? 'ปรับลดยอดสต็อกคลัง'
        : 'ปรับเกณฑ์ขั้นต่ำสต็อก',
    staffName: operatorName,
    staffRole: operatorRole,
    targetUnit: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `${inv.name} (${inv.id})`,
    quantityDelta: `${deltaSign} ${inv.unit} (คงเหลือ ${nextAvailable})${
      prevMin !== nextMin ? ` · Min ${prevMin}→${nextMin}` : ''
    }`,
    referenceCode: newLot,
    detail: payload.note || 'ปรับปรุงยอดคงคลังอุปกรณ์ปราศจากเชื้อ',
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `inventory/${inv.id}`);
  }
}

export async function createInventoryItemFs(
  user: User,
  currentState: CssdState,
  payload: Partial<InventoryItem> & { actorName?: string; actorRole?: string }
): Promise<void> {
  if (!payload.name || !payload.category || !payload.unit) {
    throw new Error('กรุณาระบุชื่อรายการ หมวดหมู่ และหน่วยนับให้ครบถ้วน');
  }

  const now = new Date();
  const ts = now.getTime();
  const maxOrder = currentState.inventory.reduce((max, item) => Math.max(max, item.orderNo), 0);
  const nextOrder = maxOrder + 1;
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const newItem: InventoryItem = {
    id: `CSSD-${String(nextOrder).padStart(2, '0')}`,
    orderNo: nextOrder,
    name: sanitizeStr(payload.name, 200),
    subOptions:
      payload.subOptions && payload.subOptions.length > 0 ? payload.subOptions : undefined,
    category: payload.category,
    unit: sanitizeStr(payload.unit, 40),
    isReusable: payload.isReusable ?? payload.category !== 'consumable',
    availableStock: Math.max(0, Number(payload.availableStock) || 0),
    inUseStock: 0,
    sterilizingStock: 0,
    minStock: Math.max(1, Number(payload.minStock) || 5),
    unitCost: Math.max(1, Number(payload.unitCost) || 100),
    usefulLifeYears: Math.max(1, Number(payload.usefulLifeYears) || 5),
    maxCycles: Math.max(1, Number(payload.maxCycles) || 300),
    cyclesUsed: 0,
    purchaseYear: Math.max(2000, Number(payload.purchaseYear) || 2026),
    conditionGrade: payload.conditionGrade || 'A',
    lastAutoclaveLot: `AC-6911-${String(now.getDate()).padStart(2, '0')}-N`,
    sterileExpiryDays: payload.category === 'linen' ? 14 : 30,
    lastInspectedAt: now.toISOString().slice(0, 10),
    inspectionNote: 'เพิ่มรายการใหม่เข้าคลังจ่ายกลาง',
  };

  const operatorName = sanitizeStr(payload.actorName || 'เจ้าหน้าที่คลังจ่ายกลาง รพ.ดอนพุด', 160);
  const operatorRole = resolveStaffRole(operatorName, payload.actorRole);

  const batch = writeBatch(db);
  batch.set(
    doc(db, 'inventory', newItem.id),
    serializeInventoryDoc(newItem, user.uid, authorizedEmails)
  );

  const trEvent: TraceabilityEvent = {
    id: `tr-${ts}`,
    timestamp: now.toISOString(),
    lotCode: newItem.lastAutoclaveLot,
    eventType: 'stock_adjust',
    unitName: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `${newItem.name} (${newItem.id})`,
    quantity: newItem.availableStock,
    actorName: operatorName,
    indicatorSummary: `เพิ่มรายการใหม่ · คงเหลือ ${newItem.availableStock} ${newItem.unit}`,
    detail: 'ลงทะเบียนอุปกรณ์ใหม่เข้าคลังจ่ายกลาง',
  };
  batch.set(
    doc(db, 'traceability', trEvent.id),
    serializeTraceabilityDoc(trEvent, user.uid, authorizedEmails)
  );

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'stock_adjust',
    actionLabel: 'เพิ่มรายการอุปกรณ์ใหม่เข้าคลัง',
    staffName: operatorName,
    staffRole: operatorRole,
    targetUnit: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `${newItem.name} (${newItem.id})`,
    quantityDelta: `+${newItem.availableStock} ${newItem.unit} (ตั้งต้น)`,
    referenceCode: newItem.lastAutoclaveLot,
    detail: `กำหนดเกณฑ์ขั้นต่ำ ${newItem.minStock} ${newItem.unit} · ราคา ${newItem.unitCost} บ.`,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `inventory/${newItem.id}`);
  }
}

export async function inspectDepreciationItemFs(
  user: User,
  currentState: CssdState,
  itemId: string,
  payload: {
    conditionGrade: ConditionGrade;
    cyclesUsed: number;
    usefulLifeYears: number;
    unitCost: number;
    inspectionNote: string;
    inspectorName: string;
  }
): Promise<void> {
  const inv = currentState.inventory.find((i) => i.id === itemId);
  if (!inv) throw new Error('ไม่พบรายการเครื่องมือ');

  const now = new Date();
  const ts = now.getTime();
  const nextGrade = payload.conditionGrade || inv.conditionGrade;
  const nextCycles = Math.max(0, Math.round(Number(payload.cyclesUsed) ?? inv.cyclesUsed));
  const nextLife = Math.max(1, Math.round(Number(payload.usefulLifeYears) || inv.usefulLifeYears));
  const nextCost = Math.max(1, Math.round(Number(payload.unitCost) || inv.unitCost));
  const nextNote = sanitizeStr(payload.inspectionNote ?? inv.inspectionNote ?? '', 500);
  const lastInspectedAt = now.toISOString().slice(0, 10);
  const inspector = sanitizeStr(
    payload.inspectorName || 'คณะกรรมการประเมินสภาพเครื่องมือ',
    160
  );
  const assetLot = `ASSET-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const batch = writeBatch(db);
  batch.update(doc(db, 'inventory', inv.id), {
    conditionGrade: nextGrade,
    cyclesUsed: nextCycles,
    usefulLifeYears: nextLife,
    unitCost: nextCost,
    inspectionNote: nextNote,
    lastInspectedAt,
    updatedAt: serverTimestamp(),
  });

  const trEvent: TraceabilityEvent = {
    id: `tr-${ts}`,
    timestamp: now.toISOString(),
    lotCode: assetLot,
    eventType: 'depreciation_inspect',
    unitName: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `${inv.name} (${inv.id})`,
    quantity: inv.availableStock + inv.inUseStock + inv.sterilizingStock,
    actorName: inspector,
    indicatorSummary: `เกรด ${nextGrade} · ${nextCycles}/${inv.maxCycles} รอบอบ`,
    detail: nextNote || 'บันทึกผลตรวจประเมินค่าเสื่อมสภาพประจำงวด',
  };
  batch.set(
    doc(db, 'traceability', trEvent.id),
    serializeTraceabilityDoc(trEvent, user.uid, authorizedEmails)
  );

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'depreciation',
    actionLabel: 'บันทึกผลตรวจประเมินค่าเสื่อมสภาพ',
    staffName: inspector,
    staffRole: resolveStaffRole(inspector),
    targetUnit: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `${inv.name} (${inv.id})`,
    quantityDelta: `เกรด ${nextGrade} · ${nextCycles}/${inv.maxCycles} รอบ`,
    referenceCode: assetLot,
    detail: nextNote || 'บันทึกผลตรวจประเมินค่าเสื่อมสภาพประจำงวด',
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `inventory/${inv.id}`);
  }
}

export async function updateSystemSettingsFs(
  user: User,
  currentState: CssdState,
  payload: Partial<SystemSettings> & { actorName?: string }
): Promise<void> {
  const now = new Date();
  const ts = now.getTime();
  const current = currentState.systemSettings || DEFAULT_SYSTEM_SETTINGS;
  const operatorName = sanitizeStr(
    payload.actorName || current.headNurseName || 'พว.อรทัย ศรีสวัสดิ์',
    160
  );
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const machines = Array.isArray(payload.autoclaveMachines)
    ? payload.autoclaveMachines.map((m) => sanitizeStr(m, 120)).filter(Boolean).slice(0, 15)
    : current.autoclaveMachines;

  const updated: SystemSettings = {
    facilityName: sanitizeStr(payload.facilityName ?? current.facilityName, 160, current.facilityName),
    departmentName: sanitizeStr(payload.departmentName ?? current.departmentName, 160, current.departmentName),
    networkName: sanitizeStr(payload.networkName ?? current.networkName, 200, current.networkName),
    provinceLabel: sanitizeStr(payload.provinceLabel ?? current.provinceLabel, 100, current.provinceLabel),
    directorName: sanitizeStr(payload.directorName ?? current.directorName, 160, current.directorName),
    headNurseName: sanitizeStr(payload.headNurseName ?? current.headNurseName, 160, current.headNurseName),
    defaultLoanDays: Math.max(1, Math.min(60, Number(payload.defaultLoanDays ?? current.defaultLoanDays) || 3)),
    lowStockCriticalPercent: Math.max(
      10,
      Math.min(95, Number(payload.lowStockCriticalPercent ?? current.lowStockCriticalPercent) || 60)
    ),
    sterileExpiryInstrumentDays: Math.max(
      1,
      Math.min(
        365,
        Number(payload.sterileExpiryInstrumentDays ?? current.sterileExpiryInstrumentDays) || 30
      )
    ),
    sterileExpiryLinenDays: Math.max(
      1,
      Math.min(180, Number(payload.sterileExpiryLinenDays ?? current.sterileExpiryLinenDays) || 14)
    ),
    sterileExpiryConsumableDays: Math.max(
      1,
      Math.min(
        365,
        Number(payload.sterileExpiryConsumableDays ?? current.sterileExpiryConsumableDays) || 60
      )
    ),
    autoclaveMachines: machines.length > 0 ? machines : current.autoclaveMachines,
    safetyBufferPercent: Math.max(
      5,
      Math.min(100, Number(payload.safetyBufferPercent ?? current.safetyBufferPercent) || 20)
    ),
    autoBackupReminderDays: Math.max(
      1,
      Math.min(90, Number(payload.autoBackupReminderDays ?? current.autoBackupReminderDays) || 7)
    ),
    updatedAt: now.toISOString(),
    updatedBy: operatorName,
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'settings', SETTINGS_DOC_ID), {
    facilityName: updated.facilityName,
    departmentName: updated.departmentName,
    networkName: updated.networkName,
    provinceLabel: updated.provinceLabel,
    directorName: updated.directorName,
    headNurseName: updated.headNurseName,
    defaultLoanDays: updated.defaultLoanDays,
    lowStockCriticalPercent: updated.lowStockCriticalPercent,
    sterileExpiryInstrumentDays: updated.sterileExpiryInstrumentDays,
    sterileExpiryLinenDays: updated.sterileExpiryLinenDays,
    sterileExpiryConsumableDays: updated.sterileExpiryConsumableDays,
    autoclaveMachines: updated.autoclaveMachines,
    safetyBufferPercent: updated.safetyBufferPercent,
    autoBackupReminderDays: updated.autoBackupReminderDays,
    updatedBy: updated.updatedBy,
    updatedAt: serverTimestamp(),
  });

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'system_admin',
    actionLabel: 'แก้ไขข้อมูลการตั้งค่าระบบ',
    staffName: operatorName,
    staffRole: resolveStaffRole(operatorName),
    targetUnit: `${updated.departmentName} ${updated.facilityName}`,
    itemName: 'ค่ามาตรฐานคลัง / เครื่องอบ / หน่วยงาน',
    quantityDelta: `ยืม ${updated.defaultLoanDays} วัน · วิกฤต ≤${updated.lowStockCriticalPercent}%`,
    referenceCode: `CFG-${now.toISOString().slice(0, 10)}`,
    detail: `อัปเดตการตั้งค่าระบบ (${updated.autoclaveMachines.length} เครื่องอบ, สต็อกสำรอง ${updated.safetyBufferPercent}%)`,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `settings/${SETTINGS_DOC_ID}`);
  }
}

export async function createAdminDelegationFs(
  user: User,
  currentState: CssdState,
  payload: Partial<AdminDelegationRecord> & { actorName?: string }
): Promise<void> {
  if (!payload.staffName || !payload.staffName.trim() || !payload.roleType) {
    throw new Error('กรุณาระบุชื่อเจ้าหน้าที่และบทบาทที่มอบหมาย');
  }

  const now = new Date();
  const ts = now.getTime();
  const delegator = sanitizeStr(
    payload.delegatedBy || payload.actorName || 'พว.อรทัย ศรีสวัสดิ์',
    160
  );
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const record: AdminDelegationRecord = {
    id: `del-${ts}`,
    staffName: sanitizeStr(payload.staffName, 160),
    position: sanitizeStr(payload.position || 'เจ้าหน้าที่หน่วยจ่ายกลาง รพ.ดอนพุด', 200),
    roleType: payload.roleType as AdminRoleType,
    scope: sanitizeStr(
      payload.scope || 'ดูแลระบบและปฏิบัติงานหน่วยจ่ายกลางตามที่ได้รับมอบหมาย',
      500
    ),
    permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
    delegatedBy: delegator,
    effectiveFrom: sanitizeStr(payload.effectiveFrom || now.toISOString().slice(0, 10), 20),
    effectiveTo: sanitizeStr(payload.effectiveTo || '', 20),
    status: payload.status === 'paused' ? 'paused' : 'active',
    note: payload.note?.trim() || '',
    updatedAt: now.toISOString(),
  };

  const batch = writeBatch(db);
  batch.set(
    doc(db, 'adminDelegations', record.id),
    serializeDelegationDoc(record, user.uid, authorizedEmails)
  );

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'system_admin',
    actionLabel: 'มอบหมายผู้ดูแลระบบ',
    staffName: delegator,
    staffRole: resolveStaffRole(delegator),
    targetUnit: currentState.systemSettings?.departmentName || 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `${record.staffName} (${record.roleType})`,
    quantityDelta: `${record.permissions.length} สิทธิ์การใช้งาน`,
    referenceCode: record.id.toUpperCase(),
    detail: record.scope,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminDelegations/${record.id}`);
  }
}

export async function updateAdminDelegationFs(
  user: User,
  currentState: CssdState,
  id: string,
  payload: Partial<AdminDelegationRecord> & { actorName?: string }
): Promise<void> {
  const target = (currentState.adminDelegations || []).find((d) => d.id === id);
  if (!target) throw new Error('ไม่พบข้อมูลการมอบหมายสิทธิ์');

  const now = new Date();
  const ts = now.getTime();
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const nextStaffName =
    payload.staffName !== undefined
      ? sanitizeStr(payload.staffName, 160, target.staffName)
      : target.staffName;
  const nextStatus = payload.status !== undefined ? payload.status : target.status;
  const nextPermissions = Array.isArray(payload.permissions)
    ? payload.permissions.map((p) => sanitizeStr(p, 64)).filter(Boolean).slice(0, 12)
    : target.permissions;
  const nextScope =
    payload.scope !== undefined ? sanitizeStr(payload.scope, 500) : target.scope;

  const updates: Record<string, unknown> = {
    staffName: nextStaffName,
    position:
      payload.position !== undefined ? sanitizeStr(payload.position, 200) : target.position,
    roleType: payload.roleType !== undefined ? payload.roleType : target.roleType,
    scope: nextScope,
    permissions: nextPermissions,
    delegatedBy:
      payload.delegatedBy !== undefined
        ? sanitizeStr(payload.delegatedBy, 160, target.delegatedBy)
        : target.delegatedBy,
    effectiveFrom:
      payload.effectiveFrom !== undefined
        ? sanitizeStr(payload.effectiveFrom, 20)
        : target.effectiveFrom,
    effectiveTo:
      payload.effectiveTo !== undefined ? sanitizeStr(payload.effectiveTo, 20) : target.effectiveTo,
    status: nextStatus === 'paused' ? 'paused' : 'active',
    note: payload.note !== undefined ? sanitizeStr(payload.note, 400) : target.note || '',
    updatedAt: serverTimestamp(),
  };

  const actor = sanitizeStr(payload.actorName || target.delegatedBy, 160);
  const batch = writeBatch(db);
  batch.update(doc(db, 'adminDelegations', id), updates);

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'system_admin',
    actionLabel: 'ปรับปรุงสิทธิ์การดูแลระบบ',
    staffName: actor,
    staffRole: resolveStaffRole(actor),
    targetUnit: currentState.systemSettings?.departmentName || 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `${nextStaffName} (${nextStatus === 'active' ? 'ปฏิบัติงาน' : 'ระงับชั่วคราว'})`,
    quantityDelta: `${nextPermissions.length} สิทธิ์`,
    referenceCode: target.id.toUpperCase(),
    detail: nextScope,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `adminDelegations/${id}`);
  }
}

export async function deleteAdminDelegationFs(
  user: User,
  currentState: CssdState,
  id: string,
  actorName?: string
): Promise<void> {
  const list = currentState.adminDelegations || [];
  const target = list.find((d) => d.id === id);
  if (!target) throw new Error('ไม่พบข้อมูลการมอบหมายสิทธิ์');

  const activePrimaryCount = list.filter(
    (d) => d.roleType === 'primary_admin' && d.status === 'active'
  ).length;
  if (
    target.roleType === 'primary_admin' &&
    target.status === 'active' &&
    activePrimaryCount <= 1
  ) {
    throw new Error('ต้องมีผู้ดูแลระบบหลัก (Primary Admin) ที่ปฏิบัติงานอยู่อย่างน้อย 1 ท่าน');
  }

  const now = new Date();
  const ts = now.getTime();
  const actor = sanitizeStr(actorName || 'พว.อรทัย ศรีสวัสดิ์', 160);
  const authorizedEmails = buildAuthorizedEmails(user.email);

  const batch = writeBatch(db);
  batch.delete(doc(db, 'adminDelegations', id));

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'system_admin',
    actionLabel: 'เพิกถอนการมอบหมายดูแลระบบ',
    staffName: actor,
    staffRole: resolveStaffRole(actor),
    targetUnit: currentState.systemSettings?.departmentName || 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: target.staffName,
    quantityDelta: 'ยกเลิกสิทธิ์',
    referenceCode: target.id.toUpperCase(),
    detail: `เพิกถอนบทบาท ${target.roleType}`,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `adminDelegations/${id}`);
  }
}

export async function createServiceUnitFs(
  user: User,
  payload: Partial<ServiceUnit> & { actorName?: string }
): Promise<void> {
  if (!payload.name || !payload.name.trim() || !payload.code || !payload.code.trim()) {
    throw new Error('กรุณาระบุชื่อหน่วยงานและรหัสหน่วยงาน');
  }

  const now = new Date();
  const ts = now.getTime();
  const authorizedEmails = buildAuthorizedEmails(user.email);
  const newUnit: ServiceUnit = {
    id: `unit-${ts}`,
    name: sanitizeStr(payload.name, 160),
    code: sanitizeStr(payload.code, 24).toUpperCase(),
    type: payload.type === 'รพ.สต.' ? 'รพ.สต.' : 'แผนกภายใน รพ.ดอนพุด',
    contactPerson: sanitizeStr(payload.contactPerson || 'เจ้าหน้าที่ประสานงาน', 160),
    phone: sanitizeStr(payload.phone || '-', 40),
  };

  const actor = sanitizeStr(payload.actorName || 'พว.อรทัย ศรีสวัสดิ์', 160);
  const batch = writeBatch(db);
  batch.set(doc(db, 'units', newUnit.id), serializeUnitDoc(newUnit, user.uid, authorizedEmails));

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'system_admin',
    actionLabel: 'เพิ่มหน่วยงานเครือข่าย คปสอ.ดอนพุด',
    staffName: actor,
    staffRole: resolveStaffRole(actor),
    targetUnit: newUnit.name,
    itemName: `${newUnit.name} (${newUnit.code})`,
    quantityDelta: 'เพิ่มหน่วยงานใหม่',
    referenceCode: newUnit.code,
    detail: `ผู้ประสานงาน: ${newUnit.contactPerson} · โทร ${newUnit.phone}`,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `units/${newUnit.id}`);
  }
}

export async function updateServiceUnitFs(
  user: User,
  currentState: CssdState,
  id: string,
  payload: Partial<ServiceUnit> & { actorName?: string }
): Promise<void> {
  const unit = currentState.units.find((u) => u.id === id);
  if (!unit) throw new Error('ไม่พบข้อมูลหน่วยงาน');

  const now = new Date();
  const ts = now.getTime();
  const authorizedEmails = buildAuthorizedEmails(user.email);
  const nextName =
    payload.name !== undefined ? sanitizeStr(payload.name, 160, unit.name) : unit.name;
  const nextCode =
    payload.code !== undefined ? sanitizeStr(payload.code, 24, unit.code).toUpperCase() : unit.code;
  const nextType = payload.type !== undefined ? payload.type : unit.type;
  const nextContact =
    payload.contactPerson !== undefined
      ? sanitizeStr(payload.contactPerson, 160)
      : unit.contactPerson;
  const nextPhone = payload.phone !== undefined ? sanitizeStr(payload.phone, 40) : unit.phone;

  const actor = sanitizeStr(payload.actorName || 'พว.อรทัย ศรีสวัสดิ์', 160);
  const batch = writeBatch(db);
  batch.update(doc(db, 'units', id), {
    name: nextName,
    code: nextCode,
    type: nextType === 'รพ.สต.' ? 'รพ.สต.' : 'แผนกภายใน รพ.ดอนพุด',
    contactPerson: nextContact,
    phone: nextPhone,
    updatedAt: serverTimestamp(),
  });

  const actLog: UserActivityLogEntry = {
    id: `act-${ts}`,
    timestamp: now.toISOString(),
    module: 'system_admin',
    actionLabel: 'แก้ไขข้อมูลหน่วยงานเครือข่าย',
    staffName: actor,
    staffRole: resolveStaffRole(actor),
    targetUnit: nextName,
    itemName: `${nextName} (${nextCode})`,
    quantityDelta: 'อัปเดตข้อมูลติดต่อ',
    referenceCode: nextCode,
    detail: `ผู้ประสานงาน: ${nextContact} · โทร ${nextPhone}`,
  };
  batch.set(
    doc(db, 'userActivityLogs', actLog.id),
    serializeActivityLogDoc(actLog, user.uid, authorizedEmails)
  );

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `units/${id}`);
  }
}

async function commitOperationsInChunks(
  operations: Array<(batch: WriteBatch) => void>,
  pathLabel: string
): Promise<void> {
  const CHUNK_SIZE = 350;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = operations.slice(i, i + CHUNK_SIZE);
    for (const op of slice) {
      op(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, pathLabel);
    }
  }
}

async function replaceCollectionStateInFirestore(
  user: User,
  nextState: CssdState,
  auditEntry: UserActivityLogEntry
): Promise<void> {
  const userEmail = user.email || '';
  const authorizedEmails = buildAuthorizedEmails(userEmail);

  const mutableCollections = [
    'units',
    'inventory',
    'slips',
    'loans',
    'monthlyHistory',
    'adminDelegations',
    'settings',
  ] as const;

  const existingMeta: Record<
    string,
    Map<string, { ownerUid: string; createdAt: unknown }>
  > = {};

  for (const colName of mutableCollections) {
    existingMeta[colName] = new Map();
    try {
      const snap = await getDocs(makeCollectionQuery(colName, userEmail));
      for (const d of snap.docs) {
        const raw = d.data();
        existingMeta[colName].set(d.id, {
          ownerUid: raw.ownerUid || user.uid,
          createdAt: raw.createdAt || serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  }

  // Delete immutable logs first (requires admin) and replace with restored/reset logs
  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const logCol of ['traceability', 'userActivityLogs'] as const) {
    try {
      const snap = await getDocs(makeCollectionQuery(logCol, userEmail));
      for (const d of snap.docs) {
        ops.push((b) => b.delete(doc(db, logCol, d.id)));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, logCol);
    }
  }

  // Delete existing docs that are absent from nextState (keep units/inventory writes first for existsAfter)
  const nextUnitIds = new Set(nextState.units.map((u) => sanitizeId(u.id, u.id)));
  const nextInvIds = new Set(nextState.inventory.map((i) => sanitizeId(i.id, i.id)));
  const nextSlipIds = new Set(nextState.slips.map((s) => sanitizeId(s.id, s.id)));
  const nextLoanIds = new Set(nextState.loans.map((l) => sanitizeId(l.id, l.id)));
  const nextMonthIds = new Set(nextState.monthlyHistory.map((m) => m.monthKey));
  const nextDelIds = new Set(
    (nextState.adminDelegations || []).map((d) => sanitizeId(d.id, d.id))
  );

  const keepSets: Record<string, Set<string>> = {
    units: nextUnitIds,
    inventory: nextInvIds,
    slips: nextSlipIds,
    loans: nextLoanIds,
    monthlyHistory: nextMonthIds,
    adminDelegations: nextDelIds,
  };

  for (const colName of ['loans', 'slips', 'adminDelegations', 'monthlyHistory', 'inventory', 'units']) {
    for (const oldId of existingMeta[colName].keys()) {
      if (!keepSets[colName].has(oldId)) {
        ops.push((b) => b.delete(doc(db, colName, oldId)));
      }
    }
  }

  // Run deletes first so recreate works cleanly without immutable conflicts
  if (ops.length > 0) {
    await commitOperationsInChunks(ops, 'restore-cleanup');
  }

  // Now upsert units & inventory FIRST (so existsAfter on slips & loans passes)
  const writeOps: Array<(batch: WriteBatch) => void> = [];

  for (const unit of nextState.units) {
    const id = sanitizeId(unit.id, `unit-${Date.now()}`);
    const existing = existingMeta.units.get(id);
    writeOps.push((b) =>
      b.set(
        doc(db, 'units', id),
        serializeUnitDoc(
          { ...unit, id },
          existing?.ownerUid || user.uid,
          authorizedEmails,
          existing?.createdAt
        )
      )
    );
  }

  for (const item of nextState.inventory) {
    const id = sanitizeId(item.id, `CSSD-${item.orderNo}`);
    const existing = existingMeta.inventory.get(id);
    writeOps.push((b) =>
      b.set(
        doc(db, 'inventory', id),
        serializeInventoryDoc(
          { ...item, id },
          existing?.ownerUid || user.uid,
          authorizedEmails,
          existing?.createdAt
        )
      )
    );
  }

  for (const metric of nextState.monthlyHistory) {
    const existing = existingMeta.monthlyHistory.get(metric.monthKey);
    writeOps.push((b) =>
      b.set(
        doc(db, 'monthlyHistory', metric.monthKey),
        serializeMonthlyMetricDoc(
          metric,
          existing?.ownerUid || user.uid,
          authorizedEmails,
          existing?.createdAt
        )
      )
    );
  }

  for (const del of nextState.adminDelegations || INITIAL_ADMIN_DELEGATIONS) {
    const id = sanitizeId(del.id, `del-${Date.now()}`);
    const existing = existingMeta.adminDelegations.get(id);
    writeOps.push((b) =>
      b.set(
        doc(db, 'adminDelegations', id),
        serializeDelegationDoc(
          { ...del, id },
          existing?.ownerUid || user.uid,
          authorizedEmails,
          existing?.createdAt
        )
      )
    );
  }

  const existingSettings = existingMeta.settings.get(SETTINGS_DOC_ID);
  writeOps.push((b) =>
    b.set(
      doc(db, 'settings', SETTINGS_DOC_ID),
      serializeSettingsDoc(
        nextState.systemSettings || DEFAULT_SYSTEM_SETTINGS,
        existingSettings?.ownerUid || user.uid,
        authorizedEmails,
        existingSettings?.createdAt
      )
    )
  );

  for (const slip of nextState.slips) {
    const id = sanitizeId(slip.id, `slip-${Date.now()}`);
    const existing = existingMeta.slips.get(id);
    writeOps.push((b) =>
      b.set(
        doc(db, 'slips', id),
        serializeSlipDoc(
          { ...slip, id },
          existing?.ownerUid || user.uid,
          authorizedEmails,
          existing?.createdAt
        )
      )
    );
  }

  for (const loan of nextState.loans) {
    const id = sanitizeId(loan.id, `loan-${Date.now()}`);
    const existing = existingMeta.loans.get(id);
    writeOps.push((b) =>
      b.set(
        doc(db, 'loans', id),
        serializeLoanDoc(
          { ...loan, id },
          existing?.ownerUid || user.uid,
          authorizedEmails,
          existing?.createdAt
        )
      )
    );
  }

  for (const ev of nextState.traceability) {
    const id = sanitizeId(ev.id, `tr-${Date.now()}`);
    writeOps.push((b) =>
      b.set(
        doc(db, 'traceability', id),
        serializeTraceabilityDoc({ ...ev, id }, user.uid, authorizedEmails)
      )
    );
  }

  const combinedLogs = [auditEntry, ...(nextState.userActivityLogs || [])];
  for (const log of combinedLogs) {
    const id = sanitizeId(log.id, `act-${Date.now()}`);
    writeOps.push((b) =>
      b.set(
        doc(db, 'userActivityLogs', id),
        serializeActivityLogDoc({ ...log, id }, user.uid, authorizedEmails)
      )
    );
  }

  await commitOperationsInChunks(writeOps, 'restore-write');
}

export async function restoreJsonBackupFs(
  user: User,
  currentState: CssdState,
  backup: unknown,
  actorName?: string
): Promise<void> {
  const parsed = backup as { data?: Partial<CssdState> } & Partial<CssdState>;
  const rawCandidate = parsed?.data ? parsed.data : parsed;

  if (
    !rawCandidate ||
    !Array.isArray(rawCandidate.inventory) ||
    rawCandidate.inventory.length === 0 ||
    !Array.isArray(rawCandidate.units) ||
    !Array.isArray(rawCandidate.slips) ||
    !Array.isArray(rawCandidate.loans)
  ) {
    throw new Error('โครงสร้างไฟล์สำรองข้อมูล .json ไม่ถูกต้อง หรือไม่มีข้อมูลคลังอุปกรณ์');
  }

  const now = new Date();
  const restoredState: CssdState = {
    inventory: rawCandidate.inventory,
    units: rawCandidate.units,
    slips: rawCandidate.slips,
    loans: rawCandidate.loans,
    traceability: Array.isArray(rawCandidate.traceability) ? rawCandidate.traceability : [],
    userActivityLogs: Array.isArray(rawCandidate.userActivityLogs)
      ? rawCandidate.userActivityLogs
      : INITIAL_USER_ACTIVITY_LOGS,
    monthlyHistory:
      Array.isArray(rawCandidate.monthlyHistory) && rawCandidate.monthlyHistory.length > 0
        ? rawCandidate.monthlyHistory
        : currentState.monthlyHistory.length > 0
        ? currentState.monthlyHistory
        : INITIAL_MONTHLY_HISTORY,
    adminDelegations:
      Array.isArray(rawCandidate.adminDelegations) && rawCandidate.adminDelegations.length > 0
        ? rawCandidate.adminDelegations
        : INITIAL_ADMIN_DELEGATIONS,
    systemSettings: rawCandidate.systemSettings || DEFAULT_SYSTEM_SETTINGS,
    lastUpdated: now.toISOString(),
  };

  const operatorName = sanitizeStr(actorName || 'พว.อรทัย ศรีสวัสดิ์', 160);
  const auditEntry: UserActivityLogEntry = {
    id: `act-${now.getTime()}`,
    timestamp: now.toISOString(),
    module: 'stock_adjust',
    actionLabel: 'กู้คืนฐานข้อมูลจากไฟล์ .json',
    staffName: operatorName,
    staffRole: resolveStaffRole(operatorName),
    targetUnit: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `ฐานข้อมูลคลัง (${restoredState.inventory.length} รายการ / ${restoredState.slips.length} ใบงาน)`,
    quantityDelta: 'กู้คืนข้อมูลทั้งระบบ',
    referenceCode: `BACKUP-${now.toISOString().slice(0, 10)}`,
    detail: 'นำเข้าและกู้คืนข้อมูลสำรอง .json สำเร็จ',
  };

  await replaceCollectionStateInFirestore(user, restoredState, auditEntry);
}

export async function resetSeedStateFs(user: User, actorName?: string): Promise<void> {
  const fresh = createInitialSeedState();
  const now = new Date();
  const operatorName = sanitizeStr(actorName || 'พว.อรทัย ศรีสวัสดิ์', 160);
  const auditEntry: UserActivityLogEntry = {
    id: `act-${now.getTime()}`,
    timestamp: now.toISOString(),
    module: 'stock_adjust',
    actionLabel: 'รีเซ็ตข้อมูลตั้งต้น 60 รายการ',
    staffName: operatorName,
    staffRole: resolveStaffRole(operatorName),
    targetUnit: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
    itemName: `ฐานข้อมูลตั้งต้น (${fresh.inventory.length} รายการ)`,
    quantityDelta: 'รีเซ็ตระบบ',
    referenceCode: `RESET-${now.toISOString().slice(0, 10)}`,
    detail: 'ล้างข้อมูลและกลับสู่ชุดข้อมูลมาตรฐาน 60 รายการ รพ.ดอนพุด',
  };

  await replaceCollectionStateInFirestore(user, fresh, auditEntry);
}

export function buildJsonBackupEnvelope(state: CssdState) {
  const exportedAt = new Date().toISOString();
  return {
    schemaVersion: '1.0',
    system: 'Don Phut Hospital CSSD Sterile Equipment System',
    facility: `${state.systemSettings?.departmentName || 'หน่วยจ่ายกลาง'} ${
      state.systemSettings?.facilityName || 'โรงพยาบาลดอนพุด'
    } (${state.systemSettings?.networkName || 'คปสอ.ดอนพุด'})`,
    exportedAt,
    recordCounts: {
      inventory: state.inventory.length,
      units: state.units.length,
      slips: state.slips.length,
      loans: state.loans.length,
      traceability: state.traceability.length,
      userActivityLogs: (state.userActivityLogs || []).length,
      monthlyHistory: state.monthlyHistory.length,
    },
    data: state,
  };
}
