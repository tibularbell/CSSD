export type ItemCategory = 'set' | 'instrument' | 'consumable' | 'linen';

export type ConditionGrade = 'A' | 'B' | 'C' | 'D';

export interface InventoryItem {
  id: string;
  orderNo: number;
  name: string;
  subOptions?: string[];
  category: ItemCategory;
  unit: string;
  isReusable: boolean;
  availableStock: number;
  inUseStock: number;
  sterilizingStock: number;
  minStock: number;
  unitCost: number;
  usefulLifeYears: number;
  maxCycles: number;
  cyclesUsed: number;
  purchaseYear: number; // Gregorian year, e.g. 2023 -> พ.ศ. 2566
  conditionGrade: ConditionGrade;
  lastAutoclaveLot: string;
  sterileExpiryDays: number;
  lastInspectedAt: string;
  inspectionNote?: string;
}

export interface ServiceUnit {
  id: string;
  name: string;
  code: string;
  type: 'รพ.สต.' | 'แผนกภายใน รพ.ดอนพุด';
  contactPerson: string;
  phone: string;
}

export interface ExchangeLineItem {
  itemId: string;
  orderNo: number;
  itemName: string;
  selectedOption?: string;
  returnedQty: number; // จำนวนที่หมด/ส่งแลก
  issuedQty: number;   // จำนวนที่ได้รับ
  remark: string;
}

export type ExchangeType = 'exchange' | 'borrow' | 'sterilize_return';

export interface ExchangeSlip {
  id: string;
  slipNo: string;
  date: string; // YYYY-MM-DD
  unitId: string;
  unitName: string;
  type: ExchangeType;
  items: ExchangeLineItem[];
  senderName: string;
  receiverName: string;
  lotCode: string;
  createdAt: string;
}

export type LoanStatus =
  | 'in_use'          // กำลังใช้งานที่หน่วยงาน
  | 'returned_dirty'  // ส่งคืนรอ้าง/รออบฆ่าเชื้อ
  | 'sterilizing'     // กำลังอบฆ่าเชื้อ (Autoclave)
  | 'completed';      // ผ่านการฆ่าเชื้อพร้อมใช้งาน

export type IndicatorResult = 'pending' | 'passed' | 'failed';

export interface LoanRecord {
  id: string;
  slipNo: string;
  unitId: string;
  unitName: string;
  itemId: string;
  itemName: string;
  selectedOption?: string;
  quantity: number;
  borrowedAt: string;
  dueAt: string;
  returnedAt?: string;
  status: LoanStatus;
  borrowerName: string;
  cssdStaffName: string;
  autoclaveMachine?: string;
  autoclaveLot?: string;
  chemicalIndicator: IndicatorResult;
  biologicalIndicator: IndicatorResult;
  sterileExpiryDate?: string;
  notes?: string;
}

export interface TraceabilityEvent {
  id: string;
  timestamp: string;
  lotCode: string;
  eventType: 'exchange' | 'autoclave_start' | 'autoclave_pass' | 'stock_adjust' | 'depreciation_inspect';
  unitName: string;
  itemName: string;
  quantity: number;
  actorName: string;
  indicatorSummary: string;
  detail: string;
}

export type ActivityModule =
  | 'borrow_return'
  | 'stock_adjust'
  | 'exchange'
  | 'depreciation'
  | 'system_admin';

export type AdminRoleType =
  | 'primary_admin'
  | 'deputy_admin'
  | 'stock_supervisor'
  | 'autoclave_lead'
  | 'unit_coordinator';

export interface AdminDelegationRecord {
  id: string;
  staffName: string;
  position: string;
  roleType: AdminRoleType;
  scope: string;
  permissions: string[];
  delegatedBy: string;
  effectiveFrom: string;
  effectiveTo: string;
  status: 'active' | 'paused';
  note?: string;
  updatedAt: string;
}

export interface SystemSettings {
  facilityName: string;
  departmentName: string;
  networkName: string;
  provinceLabel: string;
  directorName: string;
  headNurseName: string;
  defaultLoanDays: number;
  lowStockCriticalPercent: number;
  sterileExpiryInstrumentDays: number;
  sterileExpiryLinenDays: number;
  sterileExpiryConsumableDays: number;
  autoclaveMachines: string[];
  safetyBufferPercent: number;
  autoBackupReminderDays: number;
  updatedAt: string;
  updatedBy: string;
}

export interface UserActivityLogEntry {
  id: string;
  timestamp: string;
  module: ActivityModule;
  actionLabel: string;
  staffName: string;
  staffRole: string;
  targetUnit: string;
  itemName: string;
  quantityDelta: string;
  referenceCode: string;
  detail: string;
}

export interface MonthlyMetric {
  monthKey: string; // e.g. '2026-06'
  monthLabel: string; // e.g. 'มิ.ย. 69'
  exchangesCount: number;
  itemsProcessed: number;
  autoclaveCycles: number;
  depreciationLossValue: number;
}

export interface CssdState {
  inventory: InventoryItem[];
  units: ServiceUnit[];
  slips: ExchangeSlip[];
  loans: LoanRecord[];
  traceability: TraceabilityEvent[];
  userActivityLogs: UserActivityLogEntry[];
  monthlyHistory: MonthlyMetric[];
  adminDelegations?: AdminDelegationRecord[];
  systemSettings?: SystemSettings;
  lastUpdated: string;
}
