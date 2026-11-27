import React, { useMemo, useState } from 'react';
import { FileText, Printer, X } from 'lucide-react';
import type { CssdState } from '../types/cssd';
import {
  calculateDepreciation,
  formatThaiCurrency,
  formatThaiDate,
} from '../utils/depreciation';

interface MonthlyReportModalProps {
  state: CssdState;
  initialMonthKey: string | null;
  onClose: () => void;
}

export function MonthlyReportModal({
  state,
  initialMonthKey,
  onClose,
}: MonthlyReportModalProps) {
  const [monthKey, setMonthKey] = useState<string>(
    initialMonthKey || state.monthlyHistory[state.monthlyHistory.length - 1]?.monthKey || '2026-11'
  );
  const [preparedBy, setPreparedBy] = useState<string>(
    state.systemSettings?.headNurseName || 'พว.อรทัย ศรีสวัสดิ์ (หัวหน้าหน่วยจ่ายกลาง)'
  );
  const [reviewedBy, setReviewedBy] = useState<string>(
    state.systemSettings?.directorName || 'ผู้อำนวยการโรงพยาบาลดอนพุด / ประธาน คปสอ.ดอนพุด'
  );
  const [includeAllAssets, setIncludeAllAssets] = useState<boolean>(false);

  const selectedMonth = useMemo(() => {
    return (
      state.monthlyHistory.find((m) => m.monthKey === monthKey) ||
      state.monthlyHistory[state.monthlyHistory.length - 1]
    );
  }, [state.monthlyHistory, monthKey]);

  const inventoryTotals = useMemo(() => {
    const available = state.inventory.reduce((s, i) => s + i.availableStock, 0);
    const inUse = state.inventory.reduce((s, i) => s + i.inUseStock, 0);
    const sterilizing = state.inventory.reduce((s, i) => s + i.sterilizingStock, 0);
    const lowStock = state.inventory.filter((i) => i.availableStock <= i.minStock);
    return { available, inUse, sterilizing, lowStock };
  }, [state.inventory]);

  const unitBreakdown = useMemo(() => {
    const map = new Map<string, { unitName: string; type: string; slips: number; activeLoanQty: number; totalUnits: number }>();
    for (const u of state.units) {
      map.set(u.id, { unitName: u.name, type: u.type, slips: 0, activeLoanQty: 0, totalUnits: 0 });
    }
    for (const s of state.slips) {
      const entry = map.get(s.unitId) || {
        unitName: s.unitName,
        type: 'เครือข่าย',
        slips: 0,
        activeLoanQty: 0,
        totalUnits: 0,
      };
      entry.slips += 1;
      entry.totalUnits += s.items.reduce((acc, i) => acc + i.issuedQty + i.returnedQty, 0);
      map.set(s.unitId, entry);
    }
    for (const l of state.loans) {
      if (l.status === 'completed') continue;
      const entry = map.get(l.unitId);
      if (entry) entry.activeLoanQty += l.quantity;
    }
    return Array.from(map.values()).sort((a, b) => b.totalUnits - a.totalUnits);
  }, [state.units, state.slips, state.loans]);

  const depreciationData = useMemo(() => {
    const metrics = state.inventory
      .filter((i) => i.isReusable)
      .map((i) => calculateDepreciation(i))
      .sort((a, b) => a.remainingLifePercent - b.remainingLifePercent);

    const summary = metrics.reduce(
      (acc, m) => {
        acc.totalCost += m.totalAssetValue;
        acc.accumDep += m.accumulatedDepreciation;
        acc.netBook += m.netBookValue;
        acc.annualDep += m.annualDepreciation;
        if (m.item.conditionGrade === 'C' || m.item.conditionGrade === 'D' || m.remainingLifePercent <= 35) {
          acc.attentionCount += 1;
        }
        return acc;
      },
      { totalCost: 0, accumDep: 0, netBook: 0, annualDep: 0, attentionCount: 0 }
    );

    const displayed = includeAllAssets
      ? metrics
      : metrics.filter(
          (m) => m.item.conditionGrade === 'C' || m.item.conditionGrade === 'D' || m.remainingLifePercent <= 45
        );

    return { metrics, summary, displayed };
  }, [state.inventory, includeAllAssets]);

  if (!initialMonthKey) return null;

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 overflow-y-auto print-modal-root">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[92vh] flex flex-col print-modal-card">
        {/* Interactive Modal Toolbar (Hidden when printing/saving PDF) */}
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-5 h-5 text-teal-700 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                รายงานสรุปการใช้งานและค่าเสื่อมสภาพประจำเดือน (สำหรับผู้บริหาร)
              </h2>
              <p className="text-xs text-slate-500">
                กดปุ่ม &ldquo;ส่งออกเป็น PDF&rdquo; แล้วเลือกปลายทาง Save as PDF เพื่อบันทึกเอกสารขนาด A4
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              aria-label="เลือกเดือนที่รายงาน"
            >
              {state.monthlyHistory.map((m) => (
                <option key={m.monthKey} value={m.monthKey}>
                  ประจำเดือน {m.monthLabel}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>ส่งออกเป็น PDF / พิมพ์</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 rounded-md"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Report Configuration Strip (Hidden when printing) */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs no-print">
          <div>
            <label className="block text-slate-500 mb-1">ผู้จัดทำรายงาน</label>
            <input
              type="text"
              value={preparedBy}
              onChange={(e) => setPreparedBy(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">ผู้ตรวจสอบ / ผู้บริหาร</label>
            <input
              type="text"
              value={reviewedBy}
              onChange={(e) => setReviewedBy(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs"
            />
          </div>
          <div className="flex items-end">
            <label className="inline-flex items-center gap-2 py-1.5 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={includeAllAssets}
                onChange={(e) => setIncludeAllAssets(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>แสดงเครื่องมือหมุนเวียนทั้งหมด ({depreciationData.metrics.length} รายการ)</span>
            </label>
          </div>
        </div>

        {/* Printable A4 Document Body */}
        <div className="p-8 overflow-y-auto print:overflow-visible print:p-0 text-slate-900 space-y-6">
          {/* Official Header */}
          <div className="border-b-2 border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-slate-600">
                โรงพยาบาลดอนพุด · เครือข่ายบริการสุขภาพอำเภอดอนพุด (คปสอ.ดอนพุด)
              </div>
              <h3 className="text-lg font-bold text-slate-900 mt-1">
                รายงานสรุปการให้บริการอุปกรณ์ปราศจากเชื้อและประเมินค่าเสื่อมสภาพประจำเดือน
              </h3>
            </div>
            <div className="text-xs text-slate-600 sm:text-right font-mono tabular-nums">
              <div>ประจำเดือน: <strong className="text-slate-900">{selectedMonth?.monthLabel}</strong></div>
              <div>วันที่ออกรายงาน: {formatThaiDate(todayStr)}</div>
            </div>
          </div>

          {/* Section 1: Executive Summary KPIs */}
          <div className="print-avoid-break">
            <h4 className="text-sm font-bold text-slate-900 mb-2.5">
              1. สรุปผลการดำเนินงานคลังอุปกรณ์ปราศจากเชื้อ ({selectedMonth?.monthLabel})
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="border border-slate-300 rounded p-3">
                <div className="text-xs text-slate-600">ใบรับ-ส่งแลกเปลี่ยน</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-1">
                  {selectedMonth?.exchangesCount || 0} <span className="text-xs font-normal">ใบงาน</span>
                </div>
              </div>
              <div className="border border-slate-300 rounded p-3">
                <div className="text-xs text-slate-600">อุปกรณ์หมุนเวียนรวม</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-1">
                  {formatThaiCurrency(selectedMonth?.itemsProcessed || 0)} <span className="text-xs font-normal">ชิ้น</span>
                </div>
              </div>
              <div className="border border-slate-300 rounded p-3">
                <div className="text-xs text-slate-600">รอบอบฆ่าเชื้อ (Autoclave)</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-1">
                  {selectedMonth?.autoclaveCycles || 0} <span className="text-xs font-normal">รอบ</span>
                </div>
              </div>
              <div className="border border-slate-300 rounded p-3">
                <div className="text-xs text-slate-600">ค่าเสื่อมราคาประเมินรายเดือน</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-1">
                  {formatThaiCurrency(selectedMonth?.depreciationLossValue || 0)} <span className="text-xs font-normal">บาท</span>
                </div>
              </div>
            </div>
            <div className="mt-2.5 text-xs text-slate-700 flex flex-wrap gap-x-6 gap-y-1">
              <span>คงเหลือพร้อมจ่ายปัจจุบัน: <strong className="font-mono tabular-nums">{formatThaiCurrency(inventoryTotals.available)}</strong> ชิ้น</span>
              <span>กำลังใช้งานที่หน่วยงาน: <strong className="font-mono tabular-nums">{inventoryTotals.inUse}</strong> ชิ้น</span>
              <span>รออบฆ่าเชื้อ: <strong className="font-mono tabular-nums">{inventoryTotals.sterilizing}</strong> ชิ้น</span>
              <span>รายการต่ำกว่าเกณฑ์ขั้นต่ำ: <strong className="font-mono tabular-nums">{inventoryTotals.lowStock.length}</strong> รายการ</span>
            </div>
          </div>

          {/* Section 2: 6-Month Historical Comparison */}
          <div className="print-avoid-break">
            <h4 className="text-sm font-bold text-slate-900 mb-2">
              2. ตารางเปรียบเทียบปริมาณงานและค่าเสื่อมราคาย้อนหลัง 6 เดือน
            </h4>
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 px-3 py-2 text-left">เดือน</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">จำนวนใบรับ-ส่ง (ใบงาน)</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">อุปกรณ์หมุนเวียน (ชิ้น/เซต)</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">รอบอบฆ่าเชื้อ (รอบ)</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">ค่าเสื่อมราคาประเมิน (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {state.monthlyHistory.map((m) => (
                  <tr key={m.monthKey} className={m.monthKey === selectedMonth?.monthKey ? 'bg-slate-50 font-semibold' : ''}>
                    <td className="border border-slate-300 px-3 py-1.5">{m.monthLabel}</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">{m.exchangesCount}</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">{formatThaiCurrency(m.itemsProcessed)}</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">{m.autoclaveCycles}</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">{formatThaiCurrency(m.depreciationLossValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Section 3: Unit Usage Breakdown */}
          <div className="print-avoid-break">
            <h4 className="text-sm font-bold text-slate-900 mb-2">
              3. สรุปยอดรับ-แลกเปลี่ยนแยกตามหน่วยงานเครือข่าย คปสอ.ดอนพุด
            </h4>
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 px-3 py-2 text-left">หน่วยงาน</th>
                  <th className="border border-slate-300 px-3 py-2 text-left">สังกัด</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">ใบงานแลกเปลี่ยน</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">ค้างส่งคืนปัจจุบัน</th>
                  <th className="border border-slate-300 px-3 py-2 text-right">ยอดหมุนเวียนรวม (ชิ้น)</th>
                </tr>
              </thead>
              <tbody>
                {unitBreakdown.map((u) => (
                  <tr key={u.unitName}>
                    <td className="border border-slate-300 px-3 py-1.5 font-medium">{u.unitName}</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-600">{u.type}</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">{u.slips}</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums">{u.activeLoanQty}</td>
                    <td className="border border-slate-300 px-3 py-1.5 text-right font-mono tabular-nums font-medium">{u.totalUnits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Section 4: Asset Depreciation Evaluation */}
          <div>
            <h4 className="text-sm font-bold text-slate-900 mb-2">
              4. สรุปการประเมินค่าเสื่อมสภาพเครื่องมือแพทย์หมุนเวียน
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mb-3 print-avoid-break">
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-slate-600">มูลค่าทุนจัดซื้อรวม</div>
                <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                  {formatThaiCurrency(depreciationData.summary.totalCost)} บ.
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-slate-600">ค่าเสื่อมราคาสะสม</div>
                <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                  {formatThaiCurrency(depreciationData.summary.accumDep)} บ.
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-slate-600">มูลค่าตามบัญชีสุทธิ</div>
                <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                  {formatThaiCurrency(depreciationData.summary.netBook)} บ.
                </div>
              </div>
              <div className="border border-slate-300 rounded p-2.5">
                <div className="text-slate-600">รายการเฝ้าระวัง / ควรทดแทน</div>
                <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                  {depreciationData.summary.attentionCount} รายการ
                </div>
              </div>
            </div>

            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 px-2.5 py-2 text-center w-12">ลำดับ</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-left">รายการเครื่องมือ</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">รอบอบที่ใช้</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">อายุคงเหลือ</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">ค่าเสื่อมสะสม (บ.)</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">มูลค่าสุทธิ (บ.)</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-center">เกรด</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-left">ข้อเสนอแนะสำหรับผู้บริหาร</th>
                </tr>
              </thead>
              <tbody>
                {depreciationData.displayed.map((m) => (
                  <tr key={m.item.id}>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono tabular-nums">{m.item.orderNo}</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-medium">{m.item.name}</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums">
                      {m.item.cyclesUsed}/{m.item.maxCycles}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums">
                      {m.remainingLifePercent}%
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums">
                      {formatThaiCurrency(m.accumulatedDepreciation)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold">
                      {formatThaiCurrency(m.netBookValue)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-bold">
                      {m.item.conditionGrade}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                      {m.recommendedAction}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Section 5: Administrative Sign-off */}
          <div className="grid grid-cols-2 gap-10 pt-8 text-xs text-center print-avoid-break">
            <div>
              <div className="mb-10">ลงชื่อ ............................................................ ผู้จัดทำรายงาน</div>
              <div className="font-semibold">({preparedBy})</div>
              <div className="text-slate-600 mt-1">วันที่ ............ / ............ / ............</div>
            </div>
            <div>
              <div className="mb-10">ลงชื่อ ............................................................ ผู้รับรองรายงาน</div>
              <div className="font-semibold">({reviewedBy})</div>
              <div className="text-slate-600 mt-1">วันที่ ............ / ............ / ............</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
