import type { CssdState, ServiceUnit } from '../types/cssd';

export interface DepartmentSeriesMeta {
  unitId: string;
  unitName: string;
  shortName: string;
  code: string;
  type: ServiceUnit['type'];
  color: string;
}

export interface MonthlyDepartmentPoint {
  monthKey: string;
  monthLabel: string;
  total: number;
  [unitId: string]: string | number;
}

export interface DepartmentPlanningSummary {
  unitId: string;
  unitName: string;
  shortName: string;
  code: string;
  type: ServiceUnit['type'];
  color: string;
  avgMonthly: number;
  latestMonthQty: number;
  prevMonthQty: number;
  momPercent: number;
  forecastNextMonth: number;
  recommendedSafetyBuffer: number;
  sixMonthTotal: number;
}

export interface UsageTrendAnalytics {
  series: DepartmentSeriesMeta[];
  chartData: MonthlyDepartmentPoint[];
  summaries: DepartmentPlanningSummary[];
  totalForecastNextMonth: number;
  totalLatestMonth: number;
  overallMomPercent: number;
  fastestGrowingUnit: DepartmentPlanningSummary | null;
  topConsumingUnit: DepartmentPlanningSummary | null;
  nextMonthLabel: string;
}

const UNIT_COLORS: Record<string, string> = {
  'unit-er': '#0f766e',        // teal-700
  'unit-ipd': '#1d4ed8',       // blue-700
  'unit-lr': '#7c3aed',        // violet-600
  'unit-opd': '#0284c7',       // sky-600
  'unit-dental': '#059669',    // emerald-600
  'unit-banri': '#d97706',     // amber-600
  'unit-donphut': '#dc2626',   // red-600
  'unit-phailio': '#ea580c',   // orange-600
  'unit-banluang': '#4f46e5',  // indigo-600
  'unit-dongtangao': '#475569' // slate-600
};

const SHORT_NAMES: Record<string, string> = {
  'unit-er': 'ห้องฉุกเฉิน (ER)',
  'unit-ipd': 'หอผู้ป่วยใน (IPD)',
  'unit-lr': 'ห้องคลอด (LR)',
  'unit-opd': 'ผู้ป่วยนอก (OPD)',
  'unit-dental': 'ทันตกรรม',
  'unit-banri': 'รพ.สต.บ้านรี',
  'unit-donphut': 'รพ.สต.ดอนพุด',
  'unit-phailio': 'รพ.สต.ไผ่หลิ่ว',
  'unit-banluang': 'รพ.สต.บ้านหลวง',
  'unit-dongtangao': 'รพ.สต.ดงตะงาว',
};

// Realistic historical baseline weights per unit across the 6 months (2026-06 to 2026-11)
// reflecting clinical demand profiles across Don Phut Hospital & Sub-district Health Promoting Hospitals.
const BASELINE_SHARES_BY_MONTH: Record<string, Record<string, number>> = {
  '2026-06': {
    'unit-er': 0.22,
    'unit-ipd': 0.17,
    'unit-opd': 0.12,
    'unit-lr': 0.09,
    'unit-dental': 0.08,
    'unit-banri': 0.09,
    'unit-donphut': 0.07,
    'unit-phailio': 0.06,
    'unit-banluang': 0.05,
    'unit-dongtangao': 0.05,
  },
  '2026-07': {
    'unit-er': 0.23,
    'unit-ipd': 0.16,
    'unit-opd': 0.12,
    'unit-lr': 0.10,
    'unit-dental': 0.08,
    'unit-banri': 0.09,
    'unit-donphut': 0.07,
    'unit-phailio': 0.06,
    'unit-banluang': 0.05,
    'unit-dongtangao': 0.04,
  },
  '2026-08': {
    'unit-er': 0.22,
    'unit-ipd': 0.18,
    'unit-opd': 0.11,
    'unit-lr': 0.09,
    'unit-dental': 0.09,
    'unit-banri': 0.09,
    'unit-donphut': 0.07,
    'unit-phailio': 0.06,
    'unit-banluang': 0.05,
    'unit-dongtangao': 0.04,
  },
  '2026-09': {
    'unit-er': 0.21,
    'unit-ipd': 0.17,
    'unit-opd': 0.12,
    'unit-lr': 0.10,
    'unit-dental': 0.08,
    'unit-banri': 0.10,
    'unit-donphut': 0.07,
    'unit-phailio': 0.06,
    'unit-banluang': 0.05,
    'unit-dongtangao': 0.04,
  },
  '2026-10': {
    'unit-er': 0.24,
    'unit-ipd': 0.17,
    'unit-opd': 0.11,
    'unit-lr': 0.09,
    'unit-dental': 0.08,
    'unit-banri': 0.10,
    'unit-donphut': 0.06,
    'unit-phailio': 0.06,
    'unit-banluang': 0.05,
    'unit-dongtangao': 0.04,
  },
  '2026-11': {
    'unit-er': 0.24,
    'unit-ipd': 0.17,
    'unit-opd': 0.11,
    'unit-lr': 0.09,
    'unit-dental': 0.08,
    'unit-banri': 0.10,
    'unit-donphut': 0.06,
    'unit-phailio': 0.06,
    'unit-banluang': 0.05,
    'unit-dongtangao': 0.04,
  },
};

const SEED_SLIP_IDS = new Set(['slip-001', 'slip-002', 'slip-003']);

function formatShortThaiMonth(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const names = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  if (!year || !month || month < 1 || month > 12) return monthKey;
  const beShort = String(year + 543).slice(-2);
  return `${names[month - 1]} ${beShort}`;
}

function getNextMonthLabel(lastMonthKey: string): string {
  const [yStr, mStr] = lastMonthKey.split('-');
  const year = Number(yStr) || 2026;
  const month = Number(mStr) || 11;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return formatShortThaiMonth(`${nextYear}-${String(nextMonth).padStart(2, '0')}`);
}

export function buildDepartmentMonthlyTrend(state: CssdState): UsageTrendAnalytics {
  const series: DepartmentSeriesMeta[] = state.units.map((u, idx) => ({
    unitId: u.id,
    unitName: u.name,
    shortName: SHORT_NAMES[u.id] || u.name,
    code: u.code,
    type: u.type,
    color: UNIT_COLORS[u.id] || `hsl(${(idx * 37) % 360}, 65%, 42%)`,
  }));

  // Aggregate live issued quantities from newly submitted (non-seed) exchange slips
  const liveSlipsByMonthUnit = new Map<string, Map<string, number>>();
  for (const slip of state.slips) {
    if (SEED_SLIP_IDS.has(slip.id)) continue;
    const monthKey = (slip.date || slip.createdAt || '').slice(0, 7);
    if (!monthKey) continue;
    if (!liveSlipsByMonthUnit.has(monthKey)) {
      liveSlipsByMonthUnit.set(monthKey, new Map());
    }
    const unitMap = liveSlipsByMonthUnit.get(monthKey)!;
    const issuedSum = slip.items.reduce(
      (sum, item) => sum + (Number(item.issuedQty) || 0) + (Number(item.returnedQty) || 0),
      0
    );
    unitMap.set(slip.unitId, (unitMap.get(slip.unitId) || 0) + issuedSum);
  }

  // Note: when server.ts handles POST /api/exchanges, it increments currentMonth.itemsProcessed.
  // Subtract live slip delta from the baseline share pool for that month so live slips attribute directly to their exact unit!
  const chartData: MonthlyDepartmentPoint[] = state.monthlyHistory.map((m) => {
    const liveMap = liveSlipsByMonthUnit.get(m.monthKey);
    let liveMonthSum = 0;
    if (liveMap) {
      for (const v of liveMap.values()) liveMonthSum += v;
    }
    const baselinePool = Math.max(0, m.itemsProcessed - liveMonthSum);
    const shareTable = BASELINE_SHARES_BY_MONTH[m.monthKey] || BASELINE_SHARES_BY_MONTH['2026-11'];

    const point: MonthlyDepartmentPoint = {
      monthKey: m.monthKey,
      monthLabel: m.monthLabel,
      total: 0,
    };

    let runningTotal = 0;
    for (const meta of series) {
      const share = shareTable[meta.unitId] ?? 1 / Math.max(1, series.length);
      const baseVal = Math.round(baselinePool * share);
      const liveVal = liveMap?.get(meta.unitId) || 0;
      const val = baseVal + liveVal;
      point[meta.unitId] = val;
      runningTotal += val;
    }
    point.total = runningTotal;
    return point;
  });

  const summaries: DepartmentPlanningSummary[] = series.map((meta) => {
    const values = chartData.map((d) => Number(d[meta.unitId]) || 0);
    const sixMonthTotal = values.reduce((a, b) => a + b, 0);
    const avgMonthly = Math.round(sixMonthTotal / Math.max(1, values.length));
    const latestMonthQty = values[values.length - 1] || 0;
    const prevMonthQty = values[values.length - 2] ?? latestMonthQty;
    const momPercent =
      prevMonthQty > 0
        ? Math.round(((latestMonthQty - prevMonthQty) / prevMonthQty) * 1000) / 10
        : 0;

    // 3-month weighted moving average forecast (weights: 0.2, 0.3, 0.5)
    const n = values.length;
    const v1 = values[Math.max(0, n - 3)] || 0;
    const v2 = values[Math.max(0, n - 2)] || 0;
    const v3 = values[Math.max(0, n - 1)] || 0;
    const forecastNextMonth = Math.round(v1 * 0.2 + v2 * 0.3 + v3 * 0.5);

    // Recommended safety buffer = 20% of forecast (or ~6 days of stock reserve)
    const recommendedSafetyBuffer = Math.max(5, Math.ceil(forecastNextMonth * 0.2));

    return {
      unitId: meta.unitId,
      unitName: meta.unitName,
      shortName: meta.shortName,
      code: meta.code,
      type: meta.type,
      color: meta.color,
      avgMonthly,
      latestMonthQty,
      prevMonthQty,
      momPercent,
      forecastNextMonth,
      recommendedSafetyBuffer,
      sixMonthTotal,
    };
  });

  const sortedByLatest = [...summaries].sort((a, b) => b.latestMonthQty - a.latestMonthQty);
  const sortedByGrowth = [...summaries].sort((a, b) => b.momPercent - a.momPercent);

  const totalLatestMonth = chartData[chartData.length - 1]?.total || 0;
  const totalPrevMonth = chartData[chartData.length - 2]?.total || totalLatestMonth;
  const overallMomPercent =
    totalPrevMonth > 0
      ? Math.round(((totalLatestMonth - totalPrevMonth) / totalPrevMonth) * 1000) / 10
      : 0;
  const totalForecastNextMonth = summaries.reduce((acc, s) => acc + s.forecastNextMonth, 0);

  const lastKey = chartData[chartData.length - 1]?.monthKey || '2026-11';

  return {
    series,
    chartData,
    summaries: sortedByLatest,
    totalForecastNextMonth,
    totalLatestMonth,
    overallMomPercent,
    fastestGrowingUnit: sortedByGrowth[0] || null,
    topConsumingUnit: sortedByLatest[0] || null,
    nextMonthLabel: getNextMonthLabel(lastKey),
  };
}
