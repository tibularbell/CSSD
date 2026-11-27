import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ActivityModule,
  ConditionGrade,
  CssdState,
  InventoryItem,
  TraceabilityEvent,
} from '../types/cssd';
import {
  calculateDepreciation,
  formatThaiCurrency,
  formatThaiDateTime,
} from '../utils/depreciation';

interface TraceabilityDepreciationViewProps {
  state: CssdState;
  onInspectDepreciation: (
    itemId: string,
    payload: {
      conditionGrade: ConditionGrade;
      cyclesUsed: number;
      usefulLifeYears: number;
      unitCost: number;
      inspectionNote: string;
      inspectorName: string;
    }
  ) => Promise<void>;
}

const EVENT_LABELS: Record<TraceabilityEvent['eventType'], string> = {
  exchange: 'รับ-ส่งแลกเปลี่ยน',
  autoclave_start: 'เริ่มรอบอบ/รับคืน',
  autoclave_pass: 'ผ่านการฆ่าเชื้อ (CI/BI)',
  stock_adjust: 'ปรับยอดคงคลัง',
  depreciation_inspect: 'ตรวจประเมินค่าเสื่อม',
};

const GRADE_LABELS: Record<ConditionGrade, { label: string; textClass: string }> = {
  A: { label: 'เกรด A · สมบูรณ์', textClass: 'text-emerald-700' },
  B: { label: 'เกรด B · ใช้งานปกติ', textClass: 'text-sky-700' },
  C: { label: 'เกรด C · ใกล้เสื่อมสภาพ', textClass: 'text-amber-700' },
  D: { label: 'เกรด D · ชำรุด/รอจำหน่าย', textClass: 'text-red-700' },
};

const ACTIVITY_MODULE_LABELS: Record<ActivityModule, string> = {
  borrow_return: 'ยืม-คืน / อบฆ่าเชื้อ',
  stock_adjust: 'ปรับปรุงสต็อก',
  exchange: 'รับ-ส่งแลกเปลี่ยน',
  depreciation: 'ประเมินค่าเสื่อม',
  system_admin: 'ตั้งค่าและมอบหมายสิทธิ์',
};

export function TraceabilityDepreciationView({
  state,
  onInspectDepreciation,
}: TraceabilityDepreciationViewProps) {
  const [subTab, setSubTab] = useState<'depreciation' | 'traceability' | 'activity'>('activity');
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'all' | ConditionGrade>('all');
  const [eventFilter, setEventFilter] = useState<'all' | TraceabilityEvent['eventType']>('all');
  const [moduleFilter, setModuleFilter] = useState<'all' | ActivityModule>('all');
  const [staffFilter, setStaffFilter] = useState<string>('all');

  const [inspectTarget, setInspectTarget] = useState<InventoryItem | null>(null);
  const [gradeInput, setGradeInput] = useState<ConditionGrade>('A');
  const [cyclesInput, setCyclesInput] = useState<number>(0);
  const [lifeInput, setLifeInput] = useState<number>(7);
  const [costInput, setCostInput] = useState<number>(1000);
  const [noteInput, setNoteInput] = useState<string>('');
  const [inspectorInput, setInspectorInput] = useState<string>('พว.อรทัย ศรีสวัสดิ์');
  const [saving, setSaving] = useState(false);

  const reusableMetrics = useMemo(() => {
    return state.inventory
      .filter((item) => item.isReusable)
      .map((item) => calculateDepreciation(item));
  }, [state.inventory]);

  const depSummary = useMemo(() => {
    return reusableMetrics.reduce(
      (acc, m) => {
        acc.totalCost += m.totalAssetValue;
        acc.accumDep += m.accumulatedDepreciation;
        acc.netBook += m.netBookValue;
        acc.annualDep += m.annualDepreciation;
        if (m.item.conditionGrade === 'C' || m.item.conditionGrade === 'D') {
          acc.replaceCount += 1;
        }
        return acc;
      },
      { totalCost: 0, accumDep: 0, netBook: 0, annualDep: 0, replaceCount: 0 }
    );
  }, [reusableMetrics]);

  const filteredAssets = useMemo(() => {
    return reusableMetrics.filter((m) => {
      if (gradeFilter !== 'all' && m.item.conditionGrade !== gradeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          m.item.name.toLowerCase().includes(q) ||
          m.item.id.toLowerCase().includes(q) ||
          String(m.item.orderNo).includes(q)
        );
      }
      return true;
    });
  }, [reusableMetrics, gradeFilter, searchQuery]);

  const activityLogs = state.userActivityLogs || [];

  const uniqueStaffNames = useMemo(() => {
    const names = new Set<string>();
    for (const log of activityLogs) {
      if (log.staffName) names.add(log.staffName);
    }
    return Array.from(names);
  }, [activityLogs]);

  const filteredActivityLogs = useMemo(() => {
    return activityLogs.filter((log) => {
      if (moduleFilter !== 'all' && log.module !== moduleFilter) return false;
      if (staffFilter !== 'all' && log.staffName !== staffFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          log.staffName.toLowerCase().includes(q) ||
          log.actionLabel.toLowerCase().includes(q) ||
          log.itemName.toLowerCase().includes(q) ||
          log.referenceCode.toLowerCase().includes(q) ||
          log.targetUnit.toLowerCase().includes(q) ||
          log.detail.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activityLogs, moduleFilter, staffFilter, searchQuery]);

  const filteredLogs = useMemo(() => {
    return state.traceability.filter((ev) => {
      if (eventFilter !== 'all' && ev.eventType !== eventFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          ev.lotCode.toLowerCase().includes(q) ||
          ev.itemName.toLowerCase().includes(q) ||
          ev.unitName.toLowerCase().includes(q) ||
          ev.actorName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [state.traceability, eventFilter, searchQuery]);

  const openInspect = (item: InventoryItem) => {
    setInspectTarget(item);
    setGradeInput(item.conditionGrade);
    setCyclesInput(item.cyclesUsed);
    setLifeInput(item.usefulLifeYears);
    setCostInput(item.unitCost);
    setNoteInput(item.inspectionNote || '');
  };

  const handleSaveInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectTarget) return;
    setSaving(true);
    try {
      await onInspectDepreciation(inspectTarget.id, {
        conditionGrade: gradeInput,
        cyclesUsed: cyclesInput,
        usefulLifeYears: lifeInput,
        unitCost: costInput,
        inspectionNote: noteInput,
        inspectorName: inspectorInput,
      });
      setInspectTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const bom = '\uFEFF';
    let csv = '';
    if (subTab === 'depreciation') {
      csv += 'ลำดับ,รหัส,รายการเครื่องมือ,ปีที่จัดซื้อ(พ.ศ.),จำนวนรวม,ราคาต่อหน่วย,มูลค่าทุนรวม,รอบอบที่ใช้,รอบอบสูงสุด,อายุคงเหลือ(%),ค่าเสื่อมสะสม(บาท),มูลค่าตามบัญชี(บาท),เกรดสภาพ,ข้อเสนอแนะ\n';
      for (const m of filteredAssets) {
        const qty = m.item.availableStock + m.item.inUseStock + m.item.sterilizingStock;
        csv += `${m.item.orderNo},"${m.item.id}","${m.item.name}",${m.item.purchaseYear + 543},${qty},${m.item.unitCost},${m.totalAssetValue},${m.item.cyclesUsed},${m.item.maxCycles},${m.remainingLifePercent},${m.accumulatedDepreciation},${m.netBookValue},${m.item.conditionGrade},"${m.recommendedAction}"\n`;
      }
    } else if (subTab === 'activity') {
      csv += 'วันเวลา,เจ้าหน้าที่ผู้ดำเนินการ,ตำแหน่ง,หมวดงาน,ขั้นตอนดำเนินการ,รายการอุปกรณ์,การเปลี่ยนแปลง/จำนวน,หน่วยงาน,เอกสาร/Lot อ้างอิง,รายละเอียด\n';
      for (const log of filteredActivityLogs) {
        csv += `"${log.timestamp}","${log.staffName}","${log.staffRole}","${ACTIVITY_MODULE_LABELS[log.module]}","${log.actionLabel}","${log.itemName}","${log.quantityDelta}","${log.targetUnit}","${log.referenceCode}","${log.detail}"\n`;
      }
    } else {
      csv += 'วันเวลา,รหัส Lot,ประเภทกิจกรรม,หน่วยงาน,รายการ,จำนวน,ผู้ดำเนินการ,ตัวชี้วัด/อ้างอิง,รายละเอียด\n';
      for (const ev of filteredLogs) {
        csv += `"${ev.timestamp}","${ev.lotCode}","${EVENT_LABELS[ev.eventType]}","${ev.unitName}","${ev.itemName}",${ev.quantity},"${ev.actorName}","${ev.indicatorSummary}","${ev.detail}"\n`;
      }
    }

    const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      subTab === 'depreciation'
        ? 'cssd-donphut-depreciation-report.csv'
        : subTab === 'activity'
        ? 'cssd-donphut-user-activity-log.csv'
        : 'cssd-donphut-traceability-log.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            ความโปร่งใสและการตรวจสอบย้อนกลับ Lot ปราศจากเชื้อ · คปสอ.ดอนพุด
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            ตรวจสอบย้อนกลับและประเมินค่าเสื่อมสภาพเครื่องมือแพทย์
          </h2>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>ดาวน์โหลด CSV</span>
        </button>
      </div>

      {/* Depreciation Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">มูลค่าทุนเครื่องมือหมุนเวียนรวม</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatThaiCurrency(depSummary.totalCost)} <span className="text-xs font-normal text-slate-500">บาท</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">ค่าเสื่อมราคาสะสม (ตามอายุและรอบอบ)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {formatThaiCurrency(depSummary.accumDep)} <span className="text-xs font-normal text-slate-500">บาท</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">มูลค่าตามบัญชีสุทธิ (Net Book Value)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-teal-800">
            {formatThaiCurrency(depSummary.netBook)} <span className="text-xs font-normal text-slate-500">บาท</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">รายการเกรด C/D ควรจัดซื้อทดแทน</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-700">
            {depSummary.replaceCount} <span className="text-xs font-normal text-slate-500">รายการ</span>
          </div>
        </div>
      </div>

      {/* Main Workspace Card */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setSubTab('activity')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  subTab === 'activity'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                User Activity Log ({activityLogs.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('traceability')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  subTab === 'traceability'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ประวัติ Lot ปราศจากเชื้อ ({state.traceability.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('depreciation')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  subTab === 'depreciation'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ประเมินค่าเสื่อมสภาพ ({reusableMetrics.length})
              </button>
            </div>

            {subTab === 'depreciation' ? (
              <select
                value={gradeFilter}
                onChange={(e) => setGradeFilter(e.target.value as 'all' | ConditionGrade)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="all">ทุกเกรดสภาพ (A–D)</option>
                <option value="A">เกรด A · สมบูรณ์</option>
                <option value="B">เกรด B · ใช้งานปกติ</option>
                <option value="C">เกรด C · ใกล้เสื่อมสภาพ</option>
                <option value="D">เกรด D · ชำรุด/รอจำหน่าย</option>
              </select>
            ) : subTab === 'activity' ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={moduleFilter}
                  onChange={(e) => setModuleFilter(e.target.value as 'all' | ActivityModule)}
                  className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="all">ทุกขั้นตอนงาน</option>
                  <option value="borrow_return">ยืม-คืน / อบฆ่าเชื้อ</option>
                  <option value="stock_adjust">ปรับปรุงสต็อก</option>
                  <option value="exchange">รับ-ส่งแลกเปลี่ยน</option>
                  <option value="depreciation">ประเมินค่าเสื่อม</option>
                  <option value="system_admin">ตั้งค่าและมอบหมายสิทธิ์</option>
                </select>
                <select
                  value={staffFilter}
                  onChange={(e) => setStaffFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  <option value="all">เจ้าหน้าที่ทุกคน ({uniqueStaffNames.length})</option>
                  {uniqueStaffNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value as typeof eventFilter)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="all">ทุกประเภทกิจกรรม</option>
                <option value="exchange">รับ-ส่งแลกเปลี่ยน</option>
                <option value="autoclave_pass">ผ่านการฆ่าเชื้อ (CI/BI)</option>
                <option value="autoclave_start">เริ่มรอบอบ/รับคืน</option>
                <option value="stock_adjust">ปรับยอดคงคลัง</option>
                <option value="depreciation_inspect">ตรวจประเมินค่าเสื่อม</option>
              </select>
            )}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                subTab === 'depreciation'
                  ? 'ค้นหาชื่อเครื่องมือหรือรหัส...'
                  : subTab === 'activity'
                  ? 'ค้นหาชื่อเจ้าหน้าที่ ขั้นตอน หรือรายการ...'
                  : 'ค้นหา Lot, หน่วยงาน หรือชื่อผู้บันทึก...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>

        {subTab === 'depreciation' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                  <th className="px-4 py-3 text-center w-14">ลำดับ</th>
                  <th className="px-4 py-3">เครื่องมือแพทย์หมุนเวียน</th>
                  <th className="px-4 py-3 text-right">ปีจัดซื้อ</th>
                  <th className="px-4 py-3 text-right">มูลค่าทุนรวม</th>
                  <th className="px-4 py-3 text-right">รอบอบ Autoclave</th>
                  <th className="px-4 py-3 text-right">อายุคงเหลือ</th>
                  <th className="px-4 py-3 text-right">ค่าเสื่อมสะสม</th>
                  <th className="px-4 py-3 text-right">มูลค่าสุทธิ</th>
                  <th className="px-4 py-3">เกรดสภาพ</th>
                  <th className="px-6 py-3 text-right">ตรวจประเมิน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAssets.map((m) => {
                  const gradeInfo = GRADE_LABELS[m.item.conditionGrade];
                  return (
                    <tr key={m.item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-center font-mono tabular-nums text-slate-500">
                        {m.item.orderNo}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{m.item.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {m.recommendedAction}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        พ.ศ. {m.item.purchaseYear + 543}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatThaiCurrency(m.totalAssetValue)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {m.item.cyclesUsed}/{m.item.maxCycles}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            m.remainingLifePercent <= 25
                              ? 'text-red-700'
                              : m.remainingLifePercent <= 50
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {m.remainingLifePercent}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatThaiCurrency(m.accumulatedDepreciation)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatThaiCurrency(m.netBookValue)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${gradeInfo.textClass}`}>
                          {m.item.conditionGrade === 'C' || m.item.conditionGrade === 'D' ? (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{gradeInfo.label}</span>
                        </span>
                      </td>
                      <td className="px-6 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openInspect(m.item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>บันทึกผลตรวจ</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : subTab === 'activity' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                  <th className="px-6 py-3">วัน-เวลา</th>
                  <th className="px-4 py-3">เจ้าหน้าที่ผู้ดำเนินการ</th>
                  <th className="px-4 py-3">หมวดงาน / ขั้นตอน</th>
                  <th className="px-4 py-3">รายการอุปกรณ์และรายละเอียด</th>
                  <th className="px-4 py-3">การเปลี่ยนแปลง / จำนวน</th>
                  <th className="px-6 py-3">เอกสาร / Lot อ้างอิง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredActivityLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                      ไม่พบประวัติการปฏิบัติงานตามตัวกรองที่เลือก
                    </td>
                  </tr>
                ) : (
                  filteredActivityLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-6 py-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatThaiDateTime(log.timestamp)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                          <UserCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                          <span>{log.staffName}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">{log.staffRole}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-xs font-semibold text-teal-800">
                          {ACTIVITY_MODULE_LABELS[log.module]}
                        </div>
                        <div className="text-xs text-slate-700 mt-0.5">{log.actionLabel}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{log.itemName}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {log.targetUnit} · {log.detail}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {log.quantityDelta}
                      </td>
                      <td className="px-6 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {log.referenceCode}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                  <th className="px-6 py-3">วัน-เวลา</th>
                  <th className="px-4 py-3">Lot / อ้างอิง</th>
                  <th className="px-4 py-3">กิจกรรม</th>
                  <th className="px-4 py-3">หน่วยงาน</th>
                  <th className="px-4 py-3">รายการ / รายละเอียด</th>
                  <th className="px-4 py-3 text-right">จำนวน</th>
                  <th className="px-6 py-3">ผู้ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLogs.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatThaiDateTime(ev.timestamp)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {ev.lotCode}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-teal-800 whitespace-nowrap">
                      {EVENT_LABELS[ev.eventType]}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                      {ev.unitName}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{ev.itemName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {ev.indicatorSummary} · {ev.detail}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                      {ev.quantity}
                    </td>
                    <td className="px-6 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {ev.actorName}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Depreciation Inspection Modal */}
      {inspectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <form
            onSubmit={handleSaveInspection}
            className="bg-white border border-slate-200 rounded-lg w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  ประเมินสภาพและค่าเสื่อม · #{inspectTarget.orderNo} {inspectTarget.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  รหัส {inspectTarget.id} · ปีที่จัดซื้อ พ.ศ. {inspectTarget.purchaseYear + 543}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">เกรดสภาพเครื่องมือ</label>
                <select
                  value={gradeInput}
                  onChange={(e) => setGradeInput(e.target.value as ConditionGrade)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                >
                  <option value="A">เกรด A · สมบูรณ์</option>
                  <option value="B">เกรด B · ใช้งานปกติ</option>
                  <option value="C">เกรด C · ใกล้เสื่อมสภาพ</option>
                  <option value="D">เกรด D · ชำรุด/รอจำหน่าย</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  รอบอบ Autoclave ที่ใช้แล้ว
                </label>
                <input
                  type="number"
                  min={0}
                  value={cyclesInput}
                  onChange={(e) => setCyclesInput(Math.max(0, parseInt(e.target.value || '0', 10) || 0))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">อายุการใช้งานทางบัญชี (ปี)</label>
                <input
                  type="number"
                  min={1}
                  value={lifeInput}
                  onChange={(e) => setLifeInput(Math.max(1, parseInt(e.target.value || '1', 10) || 1))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">ราคาต่อหน่วย (บาท)</label>
                <input
                  type="number"
                  min={1}
                  value={costInput}
                  onChange={(e) => setCostInput(Math.max(1, parseInt(e.target.value || '1', 10) || 1))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">ผู้ตรวจประเมิน</label>
              <input
                type="text"
                value={inspectorInput}
                onChange={(e) => setInspectorInput(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">ผลการตรวจสภาพและข้อเสนอแนะ</label>
              <textarea
                rows={2}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="เช่น ปลายคีมสนิมเล็กน้อย / ข้อต่อหลวม ควรเปลี่ยนรอบงบหน้า"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md disabled:opacity-50"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกผลการประเมิน'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
