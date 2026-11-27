import express from 'express';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import {
  buildConfigFromState,
  buildDockerCompose,
  buildDockerfile,
  buildInstallReadmeMd,
  buildLinuxInstallSh,
  buildSystemdService,
  buildWindowsInstallBat,
  buildWindowsStartBat,
} from './src/utils/installKitTemplates.ts';
import {
  createInitialSeedState,
  CSSD_STAFF_OPERATORS,
  DEFAULT_SYSTEM_SETTINGS,
  INITIAL_ADMIN_DELEGATIONS,
  INITIAL_USER_ACTIVITY_LOGS,
} from './src/data/seedCatalog.ts';
import type {
  AdminDelegationRecord,
  AdminRoleType,
  ConditionGrade,
  CssdState,
  ExchangeLineItem,
  ExchangeType,
  InventoryItem,
  LoanRecord,
  LoanStatus,
  ServiceUnit,
  SystemSettings,
  UserActivityLogEntry,
} from './src/types/cssd.ts';

function resolveStaffRole(name: string, providedRole?: string): string {
  if (providedRole && providedRole.trim()) return providedRole.trim();
  const matched = CSSD_STAFF_OPERATORS.find((s) => s.name === name.trim());
  return matched ? matched.role : 'เจ้าหน้าที่หน่วยจ่ายกลาง รพ.ดอนพุด';
}

function appendActivityLog(state: CssdState, entry: UserActivityLogEntry): void {
  if (!Array.isArray(state.userActivityLogs)) {
    state.userActivityLogs = [];
  }
  state.userActivityLogs.unshift(entry);
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'cssd-store.json');

function loadState(): CssdState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as CssdState;
      if (parsed && Array.isArray(parsed.inventory) && parsed.inventory.length > 0) {
        if (!Array.isArray(parsed.userActivityLogs)) {
          parsed.userActivityLogs = INITIAL_USER_ACTIVITY_LOGS;
        }
        if (!Array.isArray(parsed.adminDelegations)) {
          parsed.adminDelegations = INITIAL_ADMIN_DELEGATIONS;
        }
        if (!parsed.systemSettings) {
          parsed.systemSettings = DEFAULT_SYSTEM_SETTINGS;
        }
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to load persisted CSSD store, using seed:', err);
  }
  const initial = createInitialSeedState();
  saveState(initial);
  return initial;
}

function saveState(state: CssdState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    state.lastUpdated = new Date().toISOString();
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist CSSD store:', err);
  }
}

let store: CssdState = loadState();
const sseClients = new Set<express.Response>();

function broadcastState(): void {
  const payload = `data: ${JSON.stringify(store)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // SSE stream for real-time updates across connected units
  app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify(store)}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  app.get('/api/state', (_req, res) => {
    res.json(store);
  });

  // Submit new receive/exchange slip (ใบรับ-ส่งแลกเปลี่ยนอุปกรณ์ปราศจากเชื้อ)
  app.post('/api/exchanges', (req, res) => {
    const body = req.body as {
      date?: string;
      unitId?: string;
      type?: ExchangeType;
      senderName?: string;
      receiverName?: string;
      items?: ExchangeLineItem[];
    };

    if (!body.unitId || !Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({ error: 'กรุณาเลือกหน่วยงานและระบุรายการอุปกรณ์อย่างน้อย 1 รายการ' });
      return;
    }

    const unit = store.units.find((u) => u.id === body.unitId);
    if (!unit) {
      res.status(404).json({ error: 'ไม่พบข้อมูลหน่วยงานในระบบ' });
      return;
    }

    const validItems = body.items.filter((i) => Number(i.returnedQty) > 0 || Number(i.issuedQty) > 0);
    if (validItems.length === 0) {
      res.status(400).json({ error: 'กรุณาระบุจำนวนส่งแลกหรือจำนวนที่ได้รับอย่างน้อย 1 รายการ' });
      return;
    }

    const now = new Date();
    const slipSeq = String(store.slips.length + 42).padStart(3, '0');
    const slipNo = `EX-6911-${slipSeq}`;
    const lotCode = `AC-6911-${String(now.getDate()).padStart(2, '0')}-${slipSeq.slice(-1)}`;
    const exchangeType: ExchangeType = body.type || 'exchange';
    const senderName = (body.senderName || unit.contactPerson).trim();
    const receiverName = (body.receiverName || 'เจ้าหน้าที่จ่ายกลาง รพ.ดอนพุด').trim();
    const slipDate = body.date || now.toISOString().slice(0, 10);

    const newSlip = {
      id: `slip-${Date.now()}`,
      slipNo,
      date: slipDate,
      unitId: unit.id,
      unitName: unit.name,
      type: exchangeType,
      items: validItems,
      senderName,
      receiverName,
      lotCode,
      createdAt: now.toISOString(),
    };

    let totalUnitsProcessed = 0;

    for (const line of validItems) {
      const inv = store.inventory.find((x) => x.id === line.itemId);
      if (!inv) continue;

      const returned = Math.max(0, Math.floor(Number(line.returnedQty) || 0));
      const issued = Math.max(0, Math.floor(Number(line.issuedQty) || 0));
      totalUnitsProcessed += returned + issued;

      if (issued > 0) {
        const actualIssued = Math.min(inv.availableStock, issued);
        inv.availableStock = Math.max(0, inv.availableStock - actualIssued);
        if (inv.isReusable) {
          inv.inUseStock += actualIssued;
        }
      }

      if (returned > 0 && inv.isReusable) {
        inv.inUseStock = Math.max(0, inv.inUseStock - returned);
        inv.sterilizingStock += returned;
      }

      // Create real-time borrow/sterilize loan tracking record for reusable items
      if (inv.isReusable && (issued > 0 || returned > 0)) {
        const loanDays = Math.max(1, store.systemSettings?.defaultLoanDays || 3);
        const dueDate = new Date(now.getTime() + loanDays * 24 * 60 * 60 * 1000);
        if (issued > 0) {
          const loan: LoanRecord = {
            id: `loan-${Date.now()}-${inv.orderNo}`,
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
            autoclaveMachine: 'Autoclave #1 (Steam 134°C)',
            autoclaveLot: inv.lastAutoclaveLot,
            chemicalIndicator: 'passed',
            biologicalIndicator: 'passed',
            sterileExpiryDate: new Date(now.getTime() + inv.sterileExpiryDays * 86400000).toISOString().slice(0, 10),
            notes: line.remark || `เบิก/แลกเปลี่ยนตามใบ ${slipNo}`,
          };
          store.loans.unshift(loan);
        }
        if (returned > 0 && exchangeType !== 'borrow') {
          const returnLoan: LoanRecord = {
            id: `loan-ret-${Date.now()}-${inv.orderNo}`,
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
            autoclaveMachine: 'Autoclave #1 (Steam 134°C)',
            autoclaveLot: lotCode,
            chemicalIndicator: 'pending',
            biologicalIndicator: 'pending',
            notes: line.remark || `รับคืนจาก ${unit.name} รออบฆ่าเชื้อ`,
          };
          store.loans.unshift(returnLoan);
        }
      }
    }

    store.slips.unshift(newSlip);

    // Update current month metric
    const currentMonth = store.monthlyHistory[store.monthlyHistory.length - 1];
    if (currentMonth) {
      currentMonth.exchangesCount += 1;
      currentMonth.itemsProcessed += totalUnitsProcessed;
    }

    store.traceability.unshift({
      id: `tr-${Date.now()}`,
      timestamp: now.toISOString(),
      lotCode,
      eventType: 'exchange',
      unitName: unit.name,
      itemName: validItems.map((i) => i.itemName).slice(0, 3).join(', ') + (validItems.length > 3 ? ` (+${validItems.length - 3} รายการ)` : ''),
      quantity: totalUnitsProcessed,
      actorName: senderName,
      indicatorSummary: `ใบรับ-ส่ง ${slipNo}`,
      detail: `${exchangeType === 'exchange' ? 'แลกเปลี่ยน' : exchangeType === 'borrow' ? 'ยืมใช้' : 'ส่งคืนอบฆ่าเชื้อ'} รวม ${validItems.length} รายการ โดย ${receiverName}`,
    });

    const totalReturnedUnits = validItems.reduce((sum, i) => sum + (Number(i.returnedQty) || 0), 0);
    const totalIssuedUnits = validItems.reduce((sum, i) => sum + (Number(i.issuedQty) || 0), 0);
    appendActivityLog(store, {
      id: `act-${Date.now()}`,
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
        validItems.map((i) => i.itemName).slice(0, 2).join(', ') +
        (validItems.length > 2 ? ` (+${validItems.length - 2} รายการ)` : ''),
      quantityDelta: `รับคืน ${totalReturnedUnits} / จ่ายออก ${totalIssuedUnits}`,
      referenceCode: `${slipNo} / ${lotCode}`,
      detail: `ผู้ส่ง/ผู้เบิกจากหน่วยงาน: ${senderName}`,
    });

    saveState(store);
    broadcastState();
    res.status(201).json({ slip: newSlip, state: store });
  });

  // Transition loan/sterilization lifecycle
  app.post('/api/loans/:id/transition', (req, res) => {
    const { id } = req.params;
    const {
      nextStatus,
      autoclaveMachine,
      chemicalIndicator,
      biologicalIndicator,
      notes,
      actorName,
      actorRole,
    } = req.body as {
      nextStatus?: LoanStatus;
      autoclaveMachine?: string;
      chemicalIndicator?: 'pending' | 'passed' | 'failed';
      biologicalIndicator?: 'pending' | 'passed' | 'failed';
      notes?: string;
      actorName?: string;
      actorRole?: string;
    };

    const loan = store.loans.find((l) => l.id === id);
    if (!loan) {
      res.status(404).json({ error: 'ไม่พบรายการยืม-คืน' });
      return;
    }

    const prevStatus = loan.status;
    if (!nextStatus) {
      res.status(400).json({ error: 'กรุณาระบุสถานะถัดไป' });
      return;
    }

    const inv = store.inventory.find((i) => i.id === loan.itemId);
    const now = new Date();
    const operatorName = (actorName && actorName.trim()) || loan.cssdStaffName || 'เจ้าหน้าที่จ่ายกลาง รพ.ดอนพุด';
    const operatorRole = resolveStaffRole(operatorName, actorRole);
    loan.status = nextStatus;
    loan.cssdStaffName = operatorName;
    if (autoclaveMachine) loan.autoclaveMachine = autoclaveMachine;
    if (chemicalIndicator) loan.chemicalIndicator = chemicalIndicator;
    if (biologicalIndicator) loan.biologicalIndicator = biologicalIndicator;
    if (notes) loan.notes = notes;

    if (inv) {
      if (prevStatus === 'in_use' && (nextStatus === 'returned_dirty' || nextStatus === 'sterilizing')) {
        inv.inUseStock = Math.max(0, inv.inUseStock - loan.quantity);
        inv.sterilizingStock += loan.quantity;
      } else if (prevStatus !== 'completed' && nextStatus === 'completed') {
        if (prevStatus === 'in_use') {
          inv.inUseStock = Math.max(0, inv.inUseStock - loan.quantity);
        } else {
          inv.sterilizingStock = Math.max(0, inv.sterilizingStock - loan.quantity);
        }
        inv.availableStock += loan.quantity;
        inv.cyclesUsed += 1;
        const newLot = `AC-6911-${String(now.getDate()).padStart(2, '0')}-${String(Math.floor(Math.random() * 89 + 10))}`;
        inv.lastAutoclaveLot = newLot;
        loan.autoclaveLot = newLot;
        loan.chemicalIndicator = chemicalIndicator || 'passed';
        loan.biologicalIndicator = biologicalIndicator || 'passed';
        loan.returnedAt = now.toISOString();
        loan.sterileExpiryDate = new Date(now.getTime() + inv.sterileExpiryDays * 86400000).toISOString().slice(0, 10);

        const currentMonth = store.monthlyHistory[store.monthlyHistory.length - 1];
        if (currentMonth) {
          currentMonth.autoclaveCycles += 1;
        }
      }
    }

    store.traceability.unshift({
      id: `tr-${Date.now()}`,
      timestamp: now.toISOString(),
      lotCode: loan.autoclaveLot || 'AC-6911-NEW',
      eventType: nextStatus === 'completed' ? 'autoclave_pass' : 'autoclave_start',
      unitName: loan.unitName,
      itemName: loan.itemName,
      quantity: loan.quantity,
      actorName: operatorName,
      indicatorSummary:
        nextStatus === 'completed'
          ? `CI: ${loan.chemicalIndicator === 'passed' ? 'ผ่าน' : 'ไม่ผ่าน'} · BI: ${loan.biologicalIndicator === 'passed' ? 'ผ่าน' : 'ไม่ผ่าน'}`
          : `เปลี่ยนสถานะเป็น ${nextStatus}`,
      detail: loan.notes || `อัปเดตสถานะการยืม-คืน/อบฆ่าเชื้อใบ ${loan.slipNo}`,
    });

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
    appendActivityLog(store, {
      id: `act-${Date.now()}`,
      timestamp: now.toISOString(),
      module: 'borrow_return',
      actionLabel: stepLabels[nextStatus],
      staffName: operatorName,
      staffRole: operatorRole,
      targetUnit: loan.unitName,
      itemName: `${loan.itemName} (${loan.itemId})`,
      quantityDelta: `${loan.quantity} ชิ้น (${prevLabels[prevStatus]} → ${prevLabels[nextStatus]})`,
      referenceCode: `${loan.slipNo}${loan.autoclaveLot ? ` / ${loan.autoclaveLot}` : ''}`,
      detail: loan.notes || `ดำเนินการขั้นตอน${stepLabels[nextStatus]}`,
    });

    saveState(store);
    broadcastState();
    res.json({ loan, state: store });
  });

  // Adjust stock / replenish / complete autoclave batch
  app.post('/api/inventory/:id/adjust', (req, res) => {
    const { id } = req.params;
    const { availableDelta, sterilizingDelta, minStock, note, actorName, actorRole } = req.body as {
      availableDelta?: number;
      sterilizingDelta?: number;
      minStock?: number;
      note?: string;
      actorName?: string;
      actorRole?: string;
    };

    const inv = store.inventory.find((i) => i.id === id);
    if (!inv) {
      res.status(404).json({ error: 'ไม่พบรายการอุปกรณ์' });
      return;
    }

    const now = new Date();
    const prevAvailable = inv.availableStock;
    const prevMin = inv.minStock;
    if (typeof availableDelta === 'number') {
      inv.availableStock = Math.max(0, inv.availableStock + Math.round(availableDelta));
    }
    if (typeof sterilizingDelta === 'number') {
      inv.sterilizingStock = Math.max(0, inv.sterilizingStock + Math.round(sterilizingDelta));
    }
    if (typeof minStock === 'number') {
      inv.minStock = Math.max(0, Math.round(minStock));
    }

    const newLot = `AC-6911-${String(now.getDate()).padStart(2, '0')}-R`;
    if ((availableDelta || 0) > 0 && inv.isReusable) {
      inv.cyclesUsed += 1;
      inv.lastAutoclaveLot = newLot;
    }

    const operatorName = (actorName && actorName.trim()) || 'เจ้าหน้าที่คลังจ่ายกลาง รพ.ดอนพุด';
    const operatorRole = resolveStaffRole(operatorName, actorRole);
    const deltaVal = inv.availableStock - prevAvailable;
    const deltaSign = deltaVal > 0 ? `+${deltaVal}` : `${deltaVal}`;

    store.traceability.unshift({
      id: `tr-${Date.now()}`,
      timestamp: now.toISOString(),
      lotCode: newLot,
      eventType: 'stock_adjust',
      unitName: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
      itemName: inv.name,
      quantity: Math.abs(availableDelta || 0),
      actorName: operatorName,
      indicatorSummary: `คงเหลือใหม่ ${inv.availableStock} ${inv.unit}`,
      detail: note || 'ปรับปรุงยอดคงคลัง / เติมสต็อกอุปกรณ์ปราศจากเชื้อ',
    });

    appendActivityLog(store, {
      id: `act-${Date.now()}`,
      timestamp: now.toISOString(),
      module: 'stock_adjust',
      actionLabel: deltaVal > 0 ? 'ปรับเพิ่มสต็อกคลังจ่ายกลาง' : deltaVal < 0 ? 'ปรับลดยอดสต็อกคลัง' : 'ปรับเกณฑ์ขั้นต่ำสต็อก',
      staffName: operatorName,
      staffRole: operatorRole,
      targetUnit: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
      itemName: `${inv.name} (${inv.id})`,
      quantityDelta: `${deltaSign} ${inv.unit} (คงเหลือ ${inv.availableStock})${prevMin !== inv.minStock ? ` · Min ${prevMin}→${inv.minStock}` : ''}`,
      referenceCode: newLot,
      detail: note || 'ปรับปรุงยอดคงคลังอุปกรณ์ปราศจากเชื้อ',
    });

    saveState(store);
    broadcastState();
    res.json({ item: inv, state: store });
  });

  // Add new custom item to catalog
  app.post('/api/inventory', (req, res) => {
    const body = req.body as Partial<InventoryItem> & { actorName?: string; actorRole?: string };
    if (!body.name || !body.category || !body.unit) {
      res.status(400).json({ error: 'กรุณาระบุชื่อรายการ หมวดหมู่ และหน่วยนับให้ครบถ้วน' });
      return;
    }

    const now = new Date();
    const maxOrder = store.inventory.reduce((max, item) => Math.max(max, item.orderNo), 0);
    const nextOrder = maxOrder + 1;
    const newItem: InventoryItem = {
      id: `CSSD-${String(nextOrder).padStart(2, '0')}`,
      orderNo: nextOrder,
      name: body.name.trim(),
      subOptions: body.subOptions && body.subOptions.length > 0 ? body.subOptions : undefined,
      category: body.category,
      unit: body.unit.trim(),
      isReusable: body.isReusable ?? body.category !== 'consumable',
      availableStock: Math.max(0, Number(body.availableStock) || 0),
      inUseStock: 0,
      sterilizingStock: 0,
      minStock: Math.max(1, Number(body.minStock) || 5),
      unitCost: Math.max(1, Number(body.unitCost) || 100),
      usefulLifeYears: Math.max(1, Number(body.usefulLifeYears) || 5),
      maxCycles: Math.max(1, Number(body.maxCycles) || 300),
      cyclesUsed: 0,
      purchaseYear: Number(body.purchaseYear) || 2026,
      conditionGrade: body.conditionGrade || 'A',
      lastAutoclaveLot: `AC-6911-${String(now.getDate()).padStart(2, '0')}-N`,
      sterileExpiryDays: body.category === 'linen' ? 14 : 30,
      lastInspectedAt: now.toISOString().slice(0, 10),
      inspectionNote: 'เพิ่มรายการใหม่เข้าคลังจ่ายกลาง',
    };

    const operatorName = (body.actorName && body.actorName.trim()) || 'เจ้าหน้าที่คลังจ่ายกลาง รพ.ดอนพุด';
    const operatorRole = resolveStaffRole(operatorName, body.actorRole);

    store.inventory.push(newItem);
    store.traceability.unshift({
      id: `tr-${Date.now()}`,
      timestamp: now.toISOString(),
      lotCode: newItem.lastAutoclaveLot,
      eventType: 'stock_adjust',
      unitName: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
      itemName: `${newItem.name} (${newItem.id})`,
      quantity: newItem.availableStock,
      actorName: operatorName,
      indicatorSummary: `เพิ่มรายการใหม่ · คงเหลือ ${newItem.availableStock} ${newItem.unit}`,
      detail: 'ลงทะเบียนอุปกรณ์ใหม่เข้าคลังจ่ายกลาง',
    });

    appendActivityLog(store, {
      id: `act-${Date.now()}`,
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
    });

    saveState(store);
    broadcastState();
    res.status(201).json({ item: newItem, state: store });
  });

  // Inspect / update depreciation condition grade
  app.post('/api/depreciation/:id/inspect', (req, res) => {
    const { id } = req.params;
    const { conditionGrade, cyclesUsed, usefulLifeYears, unitCost, inspectionNote, inspectorName } = req.body as {
      conditionGrade?: ConditionGrade;
      cyclesUsed?: number;
      usefulLifeYears?: number;
      unitCost?: number;
      inspectionNote?: string;
      inspectorName?: string;
    };

    const inv = store.inventory.find((i) => i.id === id);
    if (!inv) {
      res.status(404).json({ error: 'ไม่พบรายการเครื่องมือ' });
      return;
    }

    const now = new Date();
    if (conditionGrade) inv.conditionGrade = conditionGrade;
    if (typeof cyclesUsed === 'number') inv.cyclesUsed = Math.max(0, Math.round(cyclesUsed));
    if (typeof usefulLifeYears === 'number') inv.usefulLifeYears = Math.max(1, Math.round(usefulLifeYears));
    if (typeof unitCost === 'number') inv.unitCost = Math.max(1, Math.round(unitCost));
    if (inspectionNote !== undefined) inv.inspectionNote = inspectionNote;
    inv.lastInspectedAt = now.toISOString().slice(0, 10);

    const inspector = inspectorName || 'คณะกรรมการประเมินสภาพเครื่องมือ';
    const assetLot = `ASSET-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    store.traceability.unshift({
      id: `tr-${Date.now()}`,
      timestamp: now.toISOString(),
      lotCode: assetLot,
      eventType: 'depreciation_inspect',
      unitName: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
      itemName: `${inv.name} (${inv.id})`,
      quantity: inv.availableStock + inv.inUseStock + inv.sterilizingStock,
      actorName: inspector,
      indicatorSummary: `เกรด ${inv.conditionGrade} · ${inv.cyclesUsed}/${inv.maxCycles} รอบอบ`,
      detail: inv.inspectionNote || 'บันทึกผลตรวจประเมินค่าเสื่อมสภาพประจำงวด',
    });

    appendActivityLog(store, {
      id: `act-${Date.now()}`,
      timestamp: now.toISOString(),
      module: 'depreciation',
      actionLabel: 'บันทึกผลตรวจประเมินค่าเสื่อมสภาพ',
      staffName: inspector,
      staffRole: resolveStaffRole(inspector),
      targetUnit: 'หน่วยจ่ายกลาง รพ.ดอนพุด',
      itemName: `${inv.name} (${inv.id})`,
      quantityDelta: `เกรด ${inv.conditionGrade} · ${inv.cyclesUsed}/${inv.maxCycles} รอบ`,
      referenceCode: assetLot,
      detail: inv.inspectionNote || 'บันทึกผลตรวจประเมินค่าเสื่อมสภาพประจำงวด',
    });

    saveState(store);
    broadcastState();
    res.json({ item: inv, state: store });
  });

  // Export full JSON backup
  app.get('/api/backup', (_req, res) => {
    const exportedAt = new Date().toISOString();
    const backup = {
      schemaVersion: '1.0',
      system: 'Don Phut Hospital CSSD Sterile Equipment System',
      facility: 'หน่วยจ่ายกลาง โรงพยาบาลดอนพุด (คปสอ.ดอนพุด)',
      exportedAt,
      recordCounts: {
        inventory: store.inventory.length,
        units: store.units.length,
        slips: store.slips.length,
        loans: store.loans.length,
        traceability: store.traceability.length,
        userActivityLogs: (store.userActivityLogs || []).length,
        monthlyHistory: store.monthlyHistory.length,
      },
      data: store,
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="cssd-donphut-backup-${exportedAt.slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(backup, null, 2));
  });

  // Restore full JSON backup
  app.post('/api/restore', (req, res) => {
    const body = req.body as {
      backup?: { data?: Partial<CssdState> } & Partial<CssdState>;
      actorName?: string;
    };
    const rawCandidate = body?.backup?.data ? body.backup.data : body?.backup;

    if (
      !rawCandidate ||
      !Array.isArray(rawCandidate.inventory) ||
      rawCandidate.inventory.length === 0 ||
      !Array.isArray(rawCandidate.units) ||
      !Array.isArray(rawCandidate.slips) ||
      !Array.isArray(rawCandidate.loans)
    ) {
      res.status(400).json({
        error: 'โครงสร้างไฟล์สำรองข้อมูล .json ไม่ถูกต้อง หรือไม่มีข้อมูลคลังอุปกรณ์',
      });
      return;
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
      monthlyHistory: Array.isArray(rawCandidate.monthlyHistory)
        ? rawCandidate.monthlyHistory
        : store.monthlyHistory,
      adminDelegations: Array.isArray(rawCandidate.adminDelegations)
        ? rawCandidate.adminDelegations
        : INITIAL_ADMIN_DELEGATIONS,
      systemSettings: rawCandidate.systemSettings || DEFAULT_SYSTEM_SETTINGS,
      lastUpdated: now.toISOString(),
    };

    const operatorName = (body.actorName && body.actorName.trim()) || 'พว.อรทัย ศรีสวัสดิ์';
    appendActivityLog(restoredState, {
      id: `act-${Date.now()}`,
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
    });

    store = restoredState;
    saveState(store);
    broadcastState();
    res.json({ state: store });
  });

  // Reset to initial seed data
  app.post('/api/reset-seed', (req, res) => {
    const { actorName } = req.body as { actorName?: string };
    const fresh = createInitialSeedState();
    const now = new Date();
    const operatorName = (actorName && actorName.trim()) || 'พว.อรทัย ศรีสวัสดิ์';
    appendActivityLog(fresh, {
      id: `act-${Date.now()}`,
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
    });
    store = fresh;
    saveState(store);
    broadcastState();
    res.json({ state: store });
  });

  // Update system settings
  app.put('/api/settings', (req, res) => {
    const body = req.body as Partial<SystemSettings> & { actorName?: string };
    const now = new Date();
    const current = store.systemSettings || DEFAULT_SYSTEM_SETTINGS;
    const operatorName = (body.actorName && body.actorName.trim()) || current.headNurseName || 'พว.อรทัย ศรีสวัสดิ์';

    const machines = Array.isArray(body.autoclaveMachines)
      ? body.autoclaveMachines.map((m) => String(m).trim()).filter(Boolean)
      : current.autoclaveMachines;

    const updated: SystemSettings = {
      facilityName: (body.facilityName ?? current.facilityName).trim() || current.facilityName,
      departmentName: (body.departmentName ?? current.departmentName).trim() || current.departmentName,
      networkName: (body.networkName ?? current.networkName).trim() || current.networkName,
      provinceLabel: (body.provinceLabel ?? current.provinceLabel).trim() || current.provinceLabel,
      directorName: (body.directorName ?? current.directorName).trim() || current.directorName,
      headNurseName: (body.headNurseName ?? current.headNurseName).trim() || current.headNurseName,
      defaultLoanDays: Math.max(1, Math.min(60, Number(body.defaultLoanDays ?? current.defaultLoanDays) || 3)),
      lowStockCriticalPercent: Math.max(10, Math.min(95, Number(body.lowStockCriticalPercent ?? current.lowStockCriticalPercent) || 60)),
      sterileExpiryInstrumentDays: Math.max(1, Math.min(365, Number(body.sterileExpiryInstrumentDays ?? current.sterileExpiryInstrumentDays) || 30)),
      sterileExpiryLinenDays: Math.max(1, Math.min(180, Number(body.sterileExpiryLinenDays ?? current.sterileExpiryLinenDays) || 14)),
      sterileExpiryConsumableDays: Math.max(1, Math.min(365, Number(body.sterileExpiryConsumableDays ?? current.sterileExpiryConsumableDays) || 60)),
      autoclaveMachines: machines.length > 0 ? machines : current.autoclaveMachines,
      safetyBufferPercent: Math.max(5, Math.min(100, Number(body.safetyBufferPercent ?? current.safetyBufferPercent) || 20)),
      autoBackupReminderDays: Math.max(1, Math.min(90, Number(body.autoBackupReminderDays ?? current.autoBackupReminderDays) || 7)),
      updatedAt: now.toISOString(),
      updatedBy: operatorName,
    };

    store.systemSettings = updated;

    appendActivityLog(store, {
      id: `act-${Date.now()}`,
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
    });

    saveState(store);
    broadcastState();
    res.json({ settings: updated, state: store });
  });

  // Create admin delegation
  app.post('/api/delegations', (req, res) => {
    const body = req.body as Partial<AdminDelegationRecord> & { actorName?: string };
    if (!body.staffName || !body.staffName.trim() || !body.roleType) {
      res.status(400).json({ error: 'กรุณาระบุชื่อเจ้าหน้าที่และบทบาทที่มอบหมาย' });
      return;
    }

    const now = new Date();
    const delegator = (body.delegatedBy && body.delegatedBy.trim()) || (body.actorName && body.actorName.trim()) || 'พว.อรทัย ศรีสวัสดิ์';
    const record: AdminDelegationRecord = {
      id: `del-${Date.now()}`,
      staffName: body.staffName.trim(),
      position: (body.position || 'เจ้าหน้าที่หน่วยจ่ายกลาง รพ.ดอนพุด').trim(),
      roleType: body.roleType as AdminRoleType,
      scope: (body.scope || 'ดูแลระบบและปฏิบัติงานหน่วยจ่ายกลางตามที่ได้รับมอบหมาย').trim(),
      permissions: Array.isArray(body.permissions) ? body.permissions : [],
      delegatedBy: delegator,
      effectiveFrom: body.effectiveFrom || now.toISOString().slice(0, 10),
      effectiveTo: body.effectiveTo || '',
      status: body.status === 'paused' ? 'paused' : 'active',
      note: body.note?.trim() || '',
      updatedAt: now.toISOString(),
    };

    if (!Array.isArray(store.adminDelegations)) {
      store.adminDelegations = [];
    }
    store.adminDelegations.unshift(record);

    appendActivityLog(store, {
      id: `act-${Date.now()}`,
      timestamp: now.toISOString(),
      module: 'system_admin',
      actionLabel: 'มอบหมายผู้ดูแลระบบ',
      staffName: delegator,
      staffRole: resolveStaffRole(delegator),
      targetUnit: store.systemSettings?.departmentName || 'หน่วยจ่ายกลาง รพ.ดอนพุด',
      itemName: `${record.staffName} (${record.roleType})`,
      quantityDelta: `${record.permissions.length} สิทธิ์การใช้งาน`,
      referenceCode: record.id.toUpperCase(),
      detail: record.scope,
    });

    saveState(store);
    broadcastState();
    res.status(201).json({ delegation: record, state: store });
  });

  // Update admin delegation
  app.patch('/api/delegations/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body as Partial<AdminDelegationRecord> & { actorName?: string };
    const list = store.adminDelegations || [];
    const target = list.find((d) => d.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบข้อมูลการมอบหมายสิทธิ์' });
      return;
    }

    const now = new Date();
    if (body.staffName !== undefined) target.staffName = body.staffName.trim() || target.staffName;
    if (body.position !== undefined) target.position = body.position.trim();
    if (body.roleType !== undefined) target.roleType = body.roleType;
    if (body.scope !== undefined) target.scope = body.scope.trim();
    if (Array.isArray(body.permissions)) target.permissions = body.permissions;
    if (body.delegatedBy !== undefined) target.delegatedBy = body.delegatedBy.trim() || target.delegatedBy;
    if (body.effectiveFrom !== undefined) target.effectiveFrom = body.effectiveFrom;
    if (body.effectiveTo !== undefined) target.effectiveTo = body.effectiveTo;
    if (body.status !== undefined) target.status = body.status;
    if (body.note !== undefined) target.note = body.note.trim();
    target.updatedAt = now.toISOString();

    const actor = (body.actorName && body.actorName.trim()) || target.delegatedBy;
    appendActivityLog(store, {
      id: `act-${Date.now()}`,
      timestamp: now.toISOString(),
      module: 'system_admin',
      actionLabel: 'ปรับปรุงสิทธิ์การดูแลระบบ',
      staffName: actor,
      staffRole: resolveStaffRole(actor),
      targetUnit: store.systemSettings?.departmentName || 'หน่วยจ่ายกลาง รพ.ดอนพุด',
      itemName: `${target.staffName} (${target.status === 'active' ? 'ปฏิบัติงาน' : 'ระงับชั่วคราว'})`,
      quantityDelta: `${target.permissions.length} สิทธิ์`,
      referenceCode: target.id.toUpperCase(),
      detail: target.scope,
    });

    saveState(store);
    broadcastState();
    res.json({ delegation: target, state: store });
  });

  // Remove admin delegation
  app.delete('/api/delegations/:id', (req, res) => {
    const { id } = req.params;
    const actorName = typeof req.query.actorName === 'string' && req.query.actorName.trim()
      ? req.query.actorName.trim()
      : 'พว.อรทัย ศรีสวัสดิ์';
    const list = store.adminDelegations || [];
    const target = list.find((d) => d.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบข้อมูลการมอบหมายสิทธิ์' });
      return;
    }

    const activePrimaryCount = list.filter(
      (d) => d.roleType === 'primary_admin' && d.status === 'active'
    ).length;
    if (target.roleType === 'primary_admin' && target.status === 'active' && activePrimaryCount <= 1) {
      res.status(400).json({ error: 'ต้องมีผู้ดูแลระบบหลัก (Primary Admin) ที่ปฏิบัติงานอยู่อย่างน้อย 1 ท่าน' });
      return;
    }

    store.adminDelegations = list.filter((d) => d.id !== id);
    const now = new Date();
    appendActivityLog(store, {
      id: `act-${Date.now()}`,
      timestamp: now.toISOString(),
      module: 'system_admin',
      actionLabel: 'เพิกถอนการมอบหมายดูแลระบบ',
      staffName: actorName,
      staffRole: resolveStaffRole(actorName),
      targetUnit: store.systemSettings?.departmentName || 'หน่วยจ่ายกลาง รพ.ดอนพุด',
      itemName: target.staffName,
      quantityDelta: 'ยกเลิกสิทธิ์',
      referenceCode: target.id.toUpperCase(),
      detail: `เพิกถอนบทบาท ${target.roleType}`,
    });

    saveState(store);
    broadcastState();
    res.json({ state: store });
  });

  // Create service unit
  app.post('/api/units', (req, res) => {
    const body = req.body as Partial<ServiceUnit> & { actorName?: string };
    if (!body.name || !body.name.trim() || !body.code || !body.code.trim()) {
      res.status(400).json({ error: 'กรุณาระบุชื่อหน่วยงานและรหัสหน่วยงาน' });
      return;
    }

    const now = new Date();
    const newUnit: ServiceUnit = {
      id: `unit-${Date.now()}`,
      name: body.name.trim(),
      code: body.code.trim().toUpperCase(),
      type: body.type === 'รพ.สต.' ? 'รพ.สต.' : 'แผนกภายใน รพ.ดอนพุด',
      contactPerson: (body.contactPerson || 'เจ้าหน้าที่ประสานงาน').trim(),
      phone: (body.phone || '-').trim(),
    };

    store.units.push(newUnit);
    const actor = (body.actorName && body.actorName.trim()) || 'พว.อรทัย ศรีสวัสดิ์';
    appendActivityLog(store, {
      id: `act-${Date.now()}`,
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
    });

    saveState(store);
    broadcastState();
    res.status(201).json({ unit: newUnit, state: store });
  });

  // Update service unit details
  app.patch('/api/units/:id', (req, res) => {
    const { id } = req.params;
    const body = req.body as Partial<ServiceUnit> & { actorName?: string };
    const unit = store.units.find((u) => u.id === id);
    if (!unit) {
      res.status(404).json({ error: 'ไม่พบข้อมูลหน่วยงาน' });
      return;
    }

    if (body.name !== undefined) unit.name = body.name.trim() || unit.name;
    if (body.code !== undefined) unit.code = body.code.trim().toUpperCase() || unit.code;
    if (body.type !== undefined) unit.type = body.type;
    if (body.contactPerson !== undefined) unit.contactPerson = body.contactPerson.trim();
    if (body.phone !== undefined) unit.phone = body.phone.trim();

    const now = new Date();
    const actor = (body.actorName && body.actorName.trim()) || 'พว.อรทัย ศรีสวัสดิ์';
    appendActivityLog(store, {
      id: `act-${Date.now()}`,
      timestamp: now.toISOString(),
      module: 'system_admin',
      actionLabel: 'แก้ไขข้อมูลหน่วยงานเครือข่าย',
      staffName: actor,
      staffRole: resolveStaffRole(actor),
      targetUnit: unit.name,
      itemName: `${unit.name} (${unit.code})`,
      quantityDelta: 'อัปเดตข้อมูลติดต่อ',
      referenceCode: unit.code,
      detail: `ผู้ประสานงาน: ${unit.contactPerson} · โทร ${unit.phone}`,
    });

    saveState(store);
    broadcastState();
    res.json({ unit, state: store });
  });

  // Generate complete hospital & CUP installation package (.zip)
  app.get('/api/install-kit/package.zip', async (req, res) => {
    try {
      const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
      const fallbackUrl = `${protocol}://${req.headers.host || 'localhost:3000'}`;
      const serverUrl =
        typeof req.query.serverUrl === 'string' && req.query.serverUrl.trim()
          ? req.query.serverUrl.trim()
          : fallbackUrl;
      const port =
        typeof req.query.port === 'string' && Number(req.query.port) > 0
          ? Number(req.query.port)
          : PORT;

      const cfg = buildConfigFromState(store.systemSettings, store.units, serverUrl, port);
      const zip = new JSZip();
      const rootFolder = zip.folder('cssd-donphut-install-kit')!;

      const workspaceRoot = process.cwd();
      const topLevelFiles = [
        'package.json',
        'package-lock.json',
        'tsconfig.json',
        'vite.config.ts',
        'index.html',
        'metadata.json',
        '.env.example',
        'server.ts',
      ];

      for (const rel of topLevelFiles) {
        const abs = path.join(workspaceRoot, rel);
        if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          rootFolder.file(rel, fs.readFileSync(abs));
        }
      }

      const addDirToZip = (dirRel: string) => {
        const absDir = path.join(workspaceRoot, dirRel);
        if (!fs.existsSync(absDir)) return;
        const entries = fs.readdirSync(absDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') {
            continue;
          }
          const relPath = path.posix.join(dirRel, entry.name);
          const absPath = path.join(workspaceRoot, relPath);
          if (entry.isDirectory()) {
            addDirToZip(relPath);
          } else if (entry.isFile()) {
            rootFolder.file(relPath, fs.readFileSync(absPath));
          }
        }
      };

      addDirToZip('src');
      addDirToZip('public');

      // Deployment scripts & container config
      rootFolder.file('install-windows.bat', buildWindowsInstallBat(cfg));
      rootFolder.file('start-windows.bat', buildWindowsStartBat(cfg));
      rootFolder.file('install-linux.sh', buildLinuxInstallSh(cfg), { unixPermissions: '755' });
      rootFolder.file('cssd-donphut.service', buildSystemdService(cfg));
      rootFolder.file('Dockerfile', buildDockerfile(cfg));
      rootFolder.file('docker-compose.yml', buildDockerCompose(cfg));
      rootFolder.file('.env', `PORT=${cfg.port}\nNODE_ENV=production\n`);
      rootFolder.file('README-INSTALLATION.md', buildInstallReadmeMd(cfg));

      // Live pre-seeded hospital database snapshot
      rootFolder.file('data/cssd-store.json', JSON.stringify(store, null, 2));

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      const dateTag = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="cssd-donphut-install-kit-${dateTag}.zip"`
      );
      res.send(buffer);
    } catch (err) {
      console.error('Failed to build install kit zip:', err);
      res.status(500).json({ error: 'ไม่สามารถสร้างไฟล์ชุดติดตั้ง .zip ได้' });
    }
  });

  // Vite dev middleware or production static
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Don Phut CSSD Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
