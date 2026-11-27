import type { InventoryItem } from '../types/cssd';

export interface DepreciationMetrics {
  item: InventoryItem;
  currentYear: number;
  ageYears: number;
  timeWearRatio: number;      // 0..1 based on years
  cycleWearRatio: number;     // 0..1 based on autoclave cycles
  effectiveWearRatio: number; // weighted or max wear ratio 0..1
  totalAssetValue: number;    // totalUnits * unitCost
  accumulatedDepreciation: number;
  netBookValue: number;
  annualDepreciation: number;
  remainingLifePercent: number;
  recommendedAction: string;
}

export function calculateDepreciation(item: InventoryItem, currentYear = 2026): DepreciationMetrics {
  const totalUnits = Math.max(1, item.availableStock + item.inUseStock + item.sterilizingStock);
  const totalAssetValue = totalUnits * item.unitCost;

  if (!item.isReusable) {
    return {
      item,
      currentYear,
      ageYears: 0,
      timeWearRatio: 0,
      cycleWearRatio: 0,
      effectiveWearRatio: 0,
      totalAssetValue,
      accumulatedDepreciation: 0,
      netBookValue: totalAssetValue,
      annualDepreciation: 0,
      remainingLifePercent: 100,
      recommendedAction: 'วัสดุสิ้นเปลือง (เบิกจ่ายตามรอบ)',
    };
  }

  const ageYears = Math.max(0, currentYear - item.purchaseYear);
  const timeWearRatio = Math.min(1, ageYears / Math.max(1, item.usefulLifeYears));
  const cycleWearRatio = Math.min(1, item.cyclesUsed / Math.max(1, item.maxCycles));

  // Combine accounting useful life (40%) and sterilization cycle fatigue (60%)
  const blendedRatio = Math.min(1, timeWearRatio * 0.4 + cycleWearRatio * 0.6);
  const conditionFloor =
    item.conditionGrade === 'D' ? 0.95 : item.conditionGrade === 'C' ? 0.72 : item.conditionGrade === 'B' ? 0.4 : 0;

  const effectiveWearRatio = Math.min(1, Math.max(blendedRatio, conditionFloor));
  const salvageRate = 0.05; // 5% scrap/stainless steel residual value
  const depreciableBase = totalAssetValue * (1 - salvageRate);
  const accumulatedDepreciation = Math.round(depreciableBase * effectiveWearRatio);
  const netBookValue = Math.max(Math.round(totalAssetValue * salvageRate), totalAssetValue - accumulatedDepreciation);
  const annualDepreciation = Math.round(depreciableBase / Math.max(1, item.usefulLifeYears));
  const remainingLifePercent = Math.max(0, Math.round((1 - effectiveWearRatio) * 100));

  let recommendedAction = 'ใช้งานได้ตามปกติ';
  if (item.conditionGrade === 'D' || remainingLifePercent <= 15) {
    recommendedAction = 'เสนอจำหน่าย / จัดซื้อทดแทนเร่งด่วน';
  } else if (item.conditionGrade === 'C' || remainingLifePercent <= 35) {
    recommendedAction = 'เฝ้าระวัง / ตั้งงบจัดซื้อทดแทนรอบหน้า';
  } else if (item.conditionGrade === 'B' || remainingLifePercent <= 60) {
    recommendedAction = 'ตรวจสอบความคมและข้อต่อทุก 3 เดือน';
  }

  return {
    item,
    currentYear,
    ageYears,
    timeWearRatio,
    cycleWearRatio,
    effectiveWearRatio,
    totalAssetValue,
    accumulatedDepreciation,
    netBookValue,
    annualDepreciation,
    remainingLifePercent,
    recommendedAction,
  };
}

export function formatThaiCurrency(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatThaiDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('th-TH', {
      year: '2-digit',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatThaiDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}
