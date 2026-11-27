import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FileText,
  PackagePlus,
  TrendingUp,
} from 'lucide-react';
import type { CssdState, InventoryItem } from '../types/cssd';
import type { UserRole, WorkspaceTab } from './Sidebar';
import { calculateDepreciation, formatThaiCurrency, formatThaiDateTime } from '../utils/depreciation';
import { MonthlyUsageTrendModule } from './MonthlyUsageTrendModule';

interface DashboardViewProps {
  state: CssdState;
  userRole: UserRole;
  onNavigate: (tab: WorkspaceTab) => void;
  onReplenishItem: (item: InventoryItem, qty: number) => Promise<void>;
  onOpenMonthlyReport: (monthKey: string) => void;
}

type ChartMetricKey = 'itemsProcessed' | 'exchangesCount' | 'autoclaveCycles' | 'depreciationLossValue';

const CHART_METRIC_LABELS: Record<ChartMetricKey, { title: string; unit: string }> = {
  itemsProcessed: { title: 'ปริมาณอุปกรณ์ที่หมุนเวียน (ชิ้น/เซต)', unit: 'ชิ้น' },
  exchangesCount: { title: 'จำนวนใบรับ-ส่งแลกเปลี่ยน', unit: 'ใบงาน' },
  autoclaveCycles: { title: 'จำนวนรอบอบฆ่าเชื้อ (Autoclave)', unit: 'รอบ' },
  depreciationLossValue: { title: 'ค่าเสื่อมราคาประเมินรายเดือน', unit: 'บาท' },
};

export function DashboardView({
  state,
  userRole,
  onNavigate,
  onReplenishItem,
  onOpenMonthlyReport,
}: DashboardViewProps) {
  const [chartMetric, setChartMetric] = useState<ChartMetricKey>('itemsProcessed');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(
    state.monthlyHistory[state.monthlyHistory.length - 1]?.monthKey || '2026-11'
  );
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const lowStockItems = useMemo(() => {
    return state.inventory
      .filter((item) => item.availableStock <= item.minStock)
      .sort((a, b) => a.availableStock / Math.max(1, a.minStock) - b.availableStock / Math.max(1, b.minStock));
  }, [state.inventory]);

  const activeLoans = useMemo(() => {
    return state.loans.filter((l) => l.status !== 'completed');
  }, [state.loans]);

  const overdueLoans = useMemo(() => {
    const now = Date.now();
    return activeLoans.filter((l) => l.status === 'in_use' && new Date(l.dueAt).getTime() < now);
  }, [activeLoans]);

  const totals = useMemo(() => {
    const totalAvailable = state.inventory.reduce((sum, i) => sum + i.availableStock, 0);
    const totalInUse = state.inventory.reduce((sum, i) => sum + i.inUseStock, 0);
    const totalSterilizing = state.inventory.reduce((sum, i) => sum + i.sterilizingStock, 0);

    let totalAssetCost = 0;
    let totalAccumDep = 0;
    let totalNetBook = 0;
    const atRiskAssets = [];

    for (const item of state.inventory) {
      if (!item.isReusable) continue;
      const m = calculateDepreciation(item);
      totalAssetCost += m.totalAssetValue;
      totalAccumDep += m.accumulatedDepreciation;
      totalNetBook += m.netBookValue;
      if (m.remainingLifePercent <= 35 || item.conditionGrade === 'C' || item.conditionGrade === 'D') {
        atRiskAssets.push(m);
      }
    }

    return {
      totalAvailable,
      totalInUse,
      totalSterilizing,
      totalAssetCost,
      totalAccumDep,
      totalNetBook,
      atRiskAssets: atRiskAssets.sort((a, b) => a.remainingLifePercent - b.remainingLifePercent),
    };
  }, [state.inventory]);

  const unitUsageBreakdown = useMemo(() => {
    const map = new Map<string, { unitName: string; slips: number; activeLoanQty: number; totalUnits: number }>();
    for (const u of state.units) {
      map.set(u.id, { unitName: u.name, slips: 0, activeLoanQty: 0, totalUnits: 0 });
    }
    for (const s of state.slips) {
      const entry = map.get(s.unitId) || { unitName: s.unitName, slips: 0, activeLoanQty: 0, totalUnits: 0 };
      entry.slips += 1;
      entry.totalUnits += s.items.reduce((acc, i) => acc + i.issuedQty + i.returnedQty, 0);
      map.set(s.unitId, entry);
    }
    for (const l of activeLoans) {
      const entry = map.get(l.unitId);
      if (entry) {
        entry.activeLoanQty += l.quantity;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalUnits - a.totalUnits);
  }, [state.units, state.slips, activeLoans]);

  const selectedMonth =
    state.monthlyHistory.find((m) => m.monthKey === selectedMonthKey) ||
    state.monthlyHistory[state.monthlyHistory.length - 1];

  const maxChartValue = Math.max(
    1,
    ...state.monthlyHistory.map((m) => Number(m[chartMetric]) || 0)
  );

  const handleQuickReplenish = async (item: InventoryItem) => {
    setBusyItemId(item.id);
    try {
      const replenishQty = Math.max(5, item.minStock - item.availableStock + 5);
      await onReplenishItem(item, replenishQty);
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Context Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {userRole === 'executive'
              ? 'รายงานสรุปสำหรับผู้บริหาร · เครือข่าย คปสอ.ดอนพุด'
              : 'ศูนย์ควบคุมคลังปลอดเชื้อแบบเรียลไทม์ · หน่วยจ่ายกลาง รพ.ดอนพุด'}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1 text-balance">
            {userRole === 'executive'
              ? 'สรุปผลการให้บริการประจำเดือนและสถานะทรัพย์สินเครื่องมือแพทย์'
              : 'สถานะคลังอุปกรณ์ปราศจากเชื้อและการแจ้งเตือนสต็อก'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            อัปเดตล่าสุด {formatThaiDateTime(state.lastUpdated)}
          </div>
          <button
            type="button"
            onClick={() => onOpenMonthlyReport(selectedMonth?.monthKey || '2026-11')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <FileText className="w-4 h-4 text-teal-700 shrink-0" />
            <span>สร้างรายงานสรุปประจำเดือน (PDF)</span>
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">คงเหลือพร้อมจ่าย (60 รายการ)</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {formatThaiCurrency(totals.totalAvailable)}
            </span>
            <span className="text-xs text-slate-500">ชิ้น/เซต</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>รออบฆ่าเชื้อ {totals.totalSterilizing} · กำลังใช้งาน {totals.totalInUse}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
        >
          <div className="text-xs font-medium text-slate-500">แจ้งเตือนอุปกรณ์ใกล้หมดสต็อก</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                lowStockItems.length > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {lowStockItems.length}
            </span>
            <span className="text-xs text-slate-500">รายการต่ำกว่าเกณฑ์</span>
          </div>
          <div className="mt-2 text-xs text-slate-600 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              {lowStockItems.filter((i) => i.availableStock <= i.minStock * 0.6).length} รายการระดับวิกฤต
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('loans')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
        >
          <div className="text-xs font-medium text-slate-500">รายการยืม-แลกค้างส่งคืนเรียลไทม์</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {activeLoans.length}
            </span>
            <span className="text-xs text-slate-500">รายการหมุนเวียน</span>
          </div>
          <div className="mt-2 text-xs flex items-center gap-1.5">
            <Clock className={`w-3.5 h-3.5 shrink-0 ${overdueLoans.length > 0 ? 'text-red-600' : 'text-slate-400'}`} />
            <span className={overdueLoans.length > 0 ? 'text-red-700 font-medium' : 'text-slate-500'}>
              เกินกำหนดคืน {overdueLoans.length} รายการ
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('traceability')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
        >
          <div className="text-xs font-medium text-slate-500">มูลค่าคงเหลือสุทธิ / ค่าเสื่อมสะสม</div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
              {formatThaiCurrency(totals.totalNetBook)}
            </span>
            <span className="text-xs text-slate-500">บาท</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span>ค่าเสื่อมสะสม {formatThaiCurrency(totals.totalAccumDep)} บ. · ใกล้หมดอายุ {totals.atRiskAssets.length} รายการ</span>
          </div>
        </button>
      </div>

      {/* Main Analytics + Low-Stock Alert Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Monthly Dashboard Chart (7 cols) */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                สรุปผลการใช้งานประจำเดือน (6 เดือนย้อนหลัง)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {CHART_METRIC_LABELS[chartMetric].title} · คลิกแท่งกราฟเพื่อดูสรุปแต่ละเดือน
              </p>
            </div>
            <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  ['itemsProcessed', 'ชิ้น/เซต'],
                  ['exchangesCount', 'ใบงาน'],
                  ['autoclaveCycles', 'รอบอบ'],
                  ['depreciationLossValue', 'ค่าเสื่อม'],
                ] as [ChartMetricKey, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartMetric(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    chartMetric === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6">
            <div className="h-56 flex items-end justify-between gap-3 px-2 pt-6 pb-2 border-b border-slate-200">
              {state.monthlyHistory.map((m) => {
                const val = Number(m[chartMetric]) || 0;
                const heightPct = Math.max(8, Math.round((val / maxChartValue) * 100));
                const isSelected = m.monthKey === selectedMonth?.monthKey;

                return (
                  <button
                    key={m.monthKey}
                    type="button"
                    onClick={() => setSelectedMonthKey(m.monthKey)}
                    className="flex-1 flex flex-col items-center gap-2 group h-full justify-end focus-visible:outline-none"
                  >
                    <span className="text-xs font-mono tabular-nums text-slate-600 group-hover:text-slate-900">
                      {formatThaiCurrency(val)}
                    </span>
                    <div className="w-full max-w-[48px] flex-1 flex items-end">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full rounded-t transition-colors ${
                          isSelected
                            ? 'bg-teal-700'
                            : 'bg-slate-200 group-hover:bg-teal-500/70'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-3 px-2 pt-2">
              {state.monthlyHistory.map((m) => {
                const isSelected = m.monthKey === selectedMonth?.monthKey;
                return (
                  <div
                    key={m.monthKey}
                    className={`flex-1 text-center text-xs whitespace-nowrap ${
                      isSelected ? 'font-semibold text-teal-800' : 'text-slate-500'
                    }`}
                  >
                    {m.monthLabel}
                  </div>
                );
              })}
            </div>
          </div>

          {selectedMonth && (
            <div className="mt-6 pt-4 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
              <div>
                <div className="text-xs text-slate-500">เดือนที่เลือก</div>
                <div className="font-semibold text-slate-900 mt-0.5">{selectedMonth.monthLabel}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">ใบรับ-ส่งแลกเปลี่ยน</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {selectedMonth.exchangesCount} ใบงาน
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">อุปกรณ์หมุนเวียนรวม</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {formatThaiCurrency(selectedMonth.itemsProcessed)} ชิ้น
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">รอบอบฆ่าเชื้อ / ค่าเสื่อม</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {selectedMonth.autoclaveCycles} รอบ · {formatThaiCurrency(selectedMonth.depreciationLossValue)} บ.
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Low Stock Alert Queue (5 cols) */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                แจ้งเตือนอุปกรณ์ใกล้หมดสต็อก
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                รายการที่คงเหลือต่ำกว่าเกณฑ์ขั้นต่ำ ({lowStockItems.length} รายการ)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              <span>ดูทั้งหมด</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              อุปกรณ์ทั้งหมด 60 รายการมีจำนวนคงเหลือสูงกว่าเกณฑ์ขั้นต่ำ
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[372px] overflow-y-auto">
              {lowStockItems.map((item) => {
                const isCritical = item.availableStock <= Math.floor(item.minStock * 0.6);
                return (
                  <div
                    key={item.id}
                    className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-slate-400 tabular-nums">
                          #{String(item.orderNo).padStart(2, '0')}
                        </span>
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {item.name}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isCritical ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{isCritical ? 'วิกฤต' : 'ใกล้หมด'}</span>
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          เหลือ {item.availableStock}/{item.minStock} {item.unit}
                        </span>
                        {item.sterilizingStock > 0 && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-slate-500">รออบ {item.sterilizingStock}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyItemId === item.id}
                      onClick={() => handleQuickReplenish(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <PackagePlus className="w-3.5 h-3.5" />
                      <span>{busyItemId === item.id ? 'กำลังบันทึก...' : 'เติมสต็อก'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Department Monthly Usage Trend & Stock Planning (Recharts) */}
      <MonthlyUsageTrendModule state={state} onNavigate={onNavigate} />

      {/* Bottom Row: Unit Usage + Executive Asset Wear Watchlist */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                สรุปการเบิก-แลกเปลี่ยนแยกตามหน่วยงาน คปสอ.ดอนพุด
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ติดตามยอดหมุนเวียนและรายการค้างส่งคืนแบบเรียลไทม์
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('exchange')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              เปิดแบบฟอร์มรับ-ส่ง
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                  <th className="px-6 py-2.5">หน่วยงาน</th>
                  <th className="px-4 py-2.5 text-right">ใบงานแลกเปลี่ยน</th>
                  <th className="px-4 py-2.5 text-right">ค้างส่งคืน</th>
                  <th className="px-6 py-2.5 text-right">ยอดหมุนเวียนรวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {unitUsageBreakdown.slice(0, 7).map((u) => (
                  <tr key={u.unitName} className="hover:bg-slate-50">
                    <td className="px-6 py-2.5 font-medium text-slate-800">{u.unitName}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                      {u.slips}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      <span className={u.activeLoanQty > 0 ? 'text-amber-700 font-medium' : 'text-slate-400'}>
                        {u.activeLoanQty}
                      </span>
                    </td>
                    <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-900 font-medium">
                      {u.totalUnits}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                เครื่องมือแพทย์ที่ควรเฝ้าระวังค่าเสื่อมสภาพ
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ประเมินจากอายุการใช้งานและรอบการอบ Autoclave เพื่อวางแผนทดแทน
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('traceability')}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              ประเมินทั้งหมด
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                  <th className="px-6 py-2.5">รายการเครื่องมือ</th>
                  <th className="px-4 py-2.5 text-right">รอบอบที่ใช้</th>
                  <th className="px-4 py-2.5 text-right">อายุคงเหลือ</th>
                  <th className="px-6 py-2.5 text-right">มูลค่าตามบัญชี</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {totals.atRiskAssets.slice(0, 7).map((asset) => (
                  <tr key={asset.item.id} className="hover:bg-slate-50">
                    <td className="px-6 py-2.5">
                      <div className="font-medium text-slate-800">{asset.item.name}</div>
                      <div className="text-xs text-slate-500">
                        เกรด {asset.item.conditionGrade} · {asset.recommendedAction}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {asset.item.cyclesUsed}/{asset.item.maxCycles}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          asset.remainingLifePercent <= 20 ? 'text-red-700' : 'text-amber-700'
                        }`}
                      >
                        {asset.remainingLifePercent}%
                      </span>
                    </td>
                    <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatThaiCurrency(asset.netBookValue)} บ.
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
