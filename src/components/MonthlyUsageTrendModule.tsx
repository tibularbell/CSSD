import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Layers, TrendingUp } from 'lucide-react';
import type { CssdState } from '../types/cssd';
import type { WorkspaceTab } from './Sidebar';
import { buildDepartmentMonthlyTrend, type DepartmentSeriesMeta } from '../utils/usageAnalytics';
import { formatThaiCurrency } from '../utils/depreciation';

interface MonthlyUsageTrendModuleProps {
  state: CssdState;
  onNavigate: (tab: WorkspaceTab) => void;
}

type NetworkFilter = 'all' | 'hospital' | 'subdistrict';
type ChartViewMode = 'line' | 'bar';

interface CustomTooltipPayloadEntry {
  dataKey?: string;
  name?: string;
  value?: number;
  color?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: CustomTooltipPayloadEntry[];
}

function DepartmentTrendTooltip({ active, label, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const sorted = [...payload]
    .filter((entry) => typeof entry.value === 'number')
    .sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
  const sum = sorted.reduce((acc, entry) => acc + (Number(entry.value) || 0), 0);

  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md p-3 min-w-[230px] text-xs">
      <div className="flex items-center justify-between gap-4 pb-2 mb-2 border-b border-slate-200">
        <span className="font-semibold text-slate-900">เดือน {label}</span>
        <span className="font-mono tabular-nums font-semibold text-teal-800">
          รวม {formatThaiCurrency(sum)} ชิ้น
        </span>
      </div>
      <div className="space-y-1.5 max-h-56 overflow-y-auto">
        {sorted.map((entry) => (
          <div key={entry.dataKey} className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#0f766e' }}
              />
              <span className="text-slate-700 truncate">{entry.name}</span>
            </div>
            <span className="font-mono tabular-nums font-medium text-slate-900 shrink-0">
              {formatThaiCurrency(Number(entry.value) || 0)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MonthlyUsageTrendModule({ state, onNavigate }: MonthlyUsageTrendModuleProps) {
  const analytics = useMemo(() => buildDepartmentMonthlyTrend(state), [state]);

  const [networkFilter, setNetworkFilter] = useState<NetworkFilter>('all');
  const [chartMode, setChartMode] = useState<ChartViewMode>('line');
  const [hiddenUnitIds, setHiddenUnitIds] = useState<Set<string>>(new Set());

  const filteredSeries = useMemo<DepartmentSeriesMeta[]>(() => {
    return analytics.series.filter((s) => {
      if (networkFilter === 'hospital') return s.type === 'แผนกภายใน รพ.ดอนพุด';
      if (networkFilter === 'subdistrict') return s.type === 'รพ.สต.';
      return true;
    });
  }, [analytics.series, networkFilter]);

  const activeSeries = useMemo(
    () => filteredSeries.filter((s) => !hiddenUnitIds.has(s.unitId)),
    [filteredSeries, hiddenUnitIds]
  );

  const filteredSummaries = useMemo(() => {
    const visibleIds = new Set(activeSeries.map((s) => s.unitId));
    return analytics.summaries.filter((s) => visibleIds.has(s.unitId));
  }, [analytics.summaries, activeSeries]);

  const totalReadyStock = useMemo(
    () => state.inventory.reduce((sum, item) => sum + item.availableStock, 0),
    [state.inventory]
  );

  const filteredForecastTotal = useMemo(
    () => filteredSummaries.reduce((sum, s) => sum + s.forecastNextMonth, 0),
    [filteredSummaries]
  );

  const filteredBufferTotal = useMemo(
    () => filteredSummaries.reduce((sum, s) => sum + s.recommendedSafetyBuffer, 0),
    [filteredSummaries]
  );

  const toggleUnitVisibility = (unitId: string) => {
    setHiddenUnitIds((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) {
        next.delete(unitId);
      } else {
        // Keep at least one department visible in the current filter
        const remainingVisible = filteredSeries.filter(
          (s) => s.unitId !== unitId && !next.has(s.unitId)
        );
        if (remainingVisible.length > 0) {
          next.add(unitId);
        }
      }
      return next;
    });
  };

  const showTopFiveOnly = () => {
    const topFiveIds = new Set(
      analytics.summaries
        .filter((s) => filteredSeries.some((f) => f.unitId === s.unitId))
        .slice(0, 5)
        .map((s) => s.unitId)
    );
    const toHide = new Set<string>();
    for (const s of filteredSeries) {
      if (!topFiveIds.has(s.unitId)) {
        toHide.add(s.unitId);
      }
    }
    setHiddenUnitIds(toHide);
  };

  const showAllInGroup = () => {
    setHiddenUnitIds((prev) => {
      const next = new Set(prev);
      for (const s of filteredSeries) {
        next.delete(s.unitId);
      }
      return next;
    });
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Header & Controls */}
      <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-teal-700 shrink-0" />
            <h3 className="text-base font-semibold text-slate-900">
              วิเคราะห์แนวโน้มการเบิกใช้อุปกรณ์รายเดือนตามหน่วยงาน (Monthly Usage Trend)
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            เปรียบเทียบปริมาณเบิก-แลกเปลี่ยนรายเดือนของเครือข่าย คปสอ.ดอนพุด เพื่อพยากรณ์ความต้องการและวางแผนสต็อกล่วงหน้า
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Network Group Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['all', 'ทั้งหมด (10)'],
                ['hospital', 'แผนกใน รพ. (5)'],
                ['subdistrict', 'รพ.สต. (5)'],
              ] as [NetworkFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setNetworkFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  networkFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Chart Mode Segmented Control */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setChartMode('line')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                chartMode === 'line'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>กราฟเส้น</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('bar')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                chartMode === 'bar'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>แท่งซ้อน</span>
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Department Filter Toggles */}
      <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {filteredSeries.map((meta) => {
            const isActive = !hiddenUnitIds.has(meta.unitId);
            return (
              <button
                key={meta.unitId}
                type="button"
                onClick={() => toggleUnitVisibility(meta.unitId)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                    : 'bg-slate-100 border-transparent text-slate-400 hover:text-slate-600'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0 transition-opacity"
                  style={{
                    backgroundColor: meta.color,
                    opacity: isActive ? 1 : 0.3,
                  }}
                />
                <span>{meta.shortName}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs">
          <button
            type="button"
            onClick={showAllInGroup}
            className="text-teal-700 hover:text-teal-800 font-medium whitespace-nowrap"
          >
            แสดงทั้งหมด
          </button>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <button
            type="button"
            onClick={showTopFiveOnly}
            className="text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap"
          >
            เฉพาะ 5 อันดับสูงสุด
          </button>
        </div>
      </div>

      {/* Main Recharts Canvas + Stock Planning Insights */}
      <div className="p-6 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8">
          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'line' ? (
                <LineChart
                  data={analytics.chartData}
                  margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 12, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip content={<DepartmentTrendTooltip />} />
                  {activeSeries.map((meta) => (
                    <Line
                      key={meta.unitId}
                      type="monotone"
                      dataKey={meta.unitId}
                      name={meta.shortName}
                      stroke={meta.color}
                      strokeWidth={2}
                      dot={{ r: 3.5, strokeWidth: 1.5, fill: '#ffffff' }}
                      activeDot={{ r: 5.5, strokeWidth: 0 }}
                    />
                  ))}
                </LineChart>
              ) : (
                <BarChart
                  data={analytics.chartData}
                  margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fontSize: 12, fill: '#475569' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip content={<DepartmentTrendTooltip />} />
                  {activeSeries.map((meta) => (
                    <Bar
                      key={meta.unitId}
                      dataKey={meta.unitId}
                      name={meta.shortName}
                      stackId="units"
                      fill={meta.color}
                      maxBarSize={44}
                    />
                  ))}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Stock Planning Forecast Column */}
        <div className="xl:col-span-4 space-y-3">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                คาดการณ์ยอดเบิกเดือน {analytics.nextMonthLabel}
              </span>
              <Layers className="w-4 h-4 text-teal-700 shrink-0" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatThaiCurrency(filteredForecastTotal)}
              </span>
              <span className="text-xs text-slate-500">ชิ้น/เซต (กลุ่มที่เลือก)</span>
            </div>
            <div className="mt-2 text-xs text-slate-600">
              แนะนำกันสต็อกสำรอง (Safety Buffer 20%):{' '}
              <span className="font-mono tabular-nums font-semibold text-teal-800">
                {formatThaiCurrency(filteredBufferTotal)} ชิ้น
              </span>
            </div>
          </div>

          <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-2.5">
            <div className="text-xs font-semibold text-slate-800">
              ข้อมูลประกอบการวางแผนคลังจ่ายกลาง
            </div>
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="text-slate-500">หน่วยงานเบิกสูงสุด</span>
              <span className="font-medium text-slate-900 text-right">
                {analytics.topConsumingUnit?.shortName || '-'} (
                <span className="font-mono tabular-nums">
                  {formatThaiCurrency(analytics.topConsumingUnit?.latestMonthQty || 0)}
                </span>{' '}
                ชิ้น)
              </span>
            </div>
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="text-slate-500">หน่วยงานโตเร็วสุด (MoM)</span>
              <span className="font-medium text-amber-800 text-right">
                {analytics.fastestGrowingUnit?.shortName || '-'}{' '}
                <span className="font-mono tabular-nums">
                  ({analytics.fastestGrowingUnit && analytics.fastestGrowingUnit.momPercent >= 0 ? '+' : ''}
                  {analytics.fastestGrowingUnit?.momPercent ?? 0}%)
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="text-slate-500">คลังพร้อมจ่ายปัจจุบัน (รวม 60 รายการ)</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatThaiCurrency(totalReadyStock)} ชิ้น
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="w-full px-4 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors"
          >
            ปรับเกณฑ์ Min Stock และเติมคลังตามแผนพยากรณ์
          </button>
        </div>
      </div>

      {/* Department Planning Table */}
      <div className="border-t border-slate-200 overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
              <th className="px-6 py-2.5">หน่วยงาน ({filteredSummaries.length} หน่วย)</th>
              <th className="px-4 py-2.5 text-right">เฉลี่ย 6 เดือน/ด.</th>
              <th className="px-4 py-2.5 text-right">เดือนล่าสุด</th>
              <th className="px-4 py-2.5 text-right">เปลี่ยนแปลง (MoM)</th>
              <th className="px-4 py-2.5 text-right">พยากรณ์ {analytics.nextMonthLabel}</th>
              <th className="px-6 py-2.5 text-right">สต็อกสำรองแนะนำ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredSummaries.map((row) => (
              <tr key={row.unitId} className="hover:bg-slate-50 transition-colors">
                <td className="px-6 py-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="font-medium text-slate-800">{row.unitName}</span>
                    <span className="text-xs font-mono text-slate-400">{row.code}</span>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                  {formatThaiCurrency(row.avgMonthly)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium text-slate-900">
                  {formatThaiCurrency(row.latestMonthQty)}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                  <span
                    className={
                      row.momPercent > 0
                        ? 'text-amber-700 font-medium'
                        : row.momPercent < 0
                        ? 'text-emerald-700 font-medium'
                        : 'text-slate-500'
                    }
                  >
                    {row.momPercent > 0 ? `+${row.momPercent}%` : `${row.momPercent}%`}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-teal-800">
                  {formatThaiCurrency(row.forecastNextMonth)}
                </td>
                <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-700">
                  +{formatThaiCurrency(row.recommendedSafetyBuffer)} ชิ้น
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
