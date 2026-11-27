import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Plus,
  QrCode,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { CssdState, InventoryItem, ItemCategory } from '../types/cssd';
import { CSSD_STAFF_OPERATORS } from '../data/seedCatalog';
import { formatThaiCurrency } from '../utils/depreciation';

interface InventoryViewProps {
  state: CssdState;
  onAdjustItem: (
    itemId: string,
    payload: {
      availableDelta?: number;
      sterilizingDelta?: number;
      minStock?: number;
      note?: string;
      actorName?: string;
      actorRole?: string;
    }
  ) => Promise<void>;
  onCreateItem: (payload: Partial<InventoryItem> & { actorName?: string; actorRole?: string }) => Promise<void>;
  onPrintQr: (items: InventoryItem[]) => void;
}

const CATEGORY_LABELS: Record<ItemCategory, string> = {
  set: 'เซตหัตถการ',
  instrument: 'เครื่องมือแยกชิ้น',
  consumable: 'ก๊อซ/วัสดุสิ้นเปลือง',
  linen: 'ผ้าและชุดปราศจากเชื้อ',
};

export function InventoryView({
  state,
  onAdjustItem,
  onCreateItem,
  onPrintQr,
}: InventoryViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'low' | ItemCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [adjustTarget, setAdjustTarget] = useState<InventoryItem | null>(null);
  const [availableDelta, setAvailableDelta] = useState<number>(5);
  const [minStockInput, setMinStockInput] = useState<number>(10);
  const [adjustNote, setAdjustNote] = useState<string>('เติมสต็อกผ่านรอบอบฆ่าเชื้อ Autoclave');
  const [operatorName, setOperatorName] = useState<string>(CSSD_STAFF_OPERATORS[0].name);
  const [submitting, setSubmitting] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<ItemCategory>('instrument');
  const [newUnit, setNewUnit] = useState('อัน');
  const [newStock, setNewStock] = useState(10);
  const [newMinStock, setNewMinStock] = useState(5);
  const [newCost, setNewCost] = useState(450);

  const filtered = useMemo(() => {
    return state.inventory.filter((item) => {
      if (categoryFilter === 'low' && item.availableStock > item.minStock) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'low' && item.category !== categoryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.id.toLowerCase().includes(q) ||
          String(item.orderNo).includes(q) ||
          item.lastAutoclaveLot.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [state.inventory, categoryFilter, searchQuery]);

  const lowCount = state.inventory.filter((i) => i.availableStock <= i.minStock).length;

  const openAdjustModal = (item: InventoryItem) => {
    setAdjustTarget(item);
    setAvailableDelta(5);
    setMinStockInput(item.minStock);
    setAdjustNote('เติมสต็อกปราศจากเชื้อเข้าคลังจ่ายกลาง');
  };

  const handleSaveAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setSubmitting(true);
    const matchedOp = CSSD_STAFF_OPERATORS.find((op) => op.name === operatorName);
    try {
      await onAdjustItem(adjustTarget.id, {
        availableDelta,
        minStock: minStockInput,
        note: adjustNote,
        actorName: operatorName,
        actorRole: matchedOp?.role,
      });
      setAdjustTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSubmitting(true);
    const matchedOp = CSSD_STAFF_OPERATORS.find((op) => op.name === operatorName);
    try {
      await onCreateItem({
        name: newName.trim(),
        category: newCategory,
        unit: newUnit.trim() || 'ชิ้น',
        isReusable: newCategory !== 'consumable',
        availableStock: newStock,
        minStock: newMinStock,
        unitCost: newCost,
        actorName: operatorName,
        actorRole: matchedOp?.role,
      });
      setNewName('');
      setShowAddModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const bom = '\uFEFF';
    const headers = [
      'ลำดับ',
      'รหัสอุปกรณ์',
      'รายการเครื่องมือและอุปกรณ์',
      'ขนาด/ตัวเลือกย่อย',
      'หมวดหมู่',
      'หน่วยนับ',
      'พร้อมจ่าย',
      'ยืม/ใช้งาน',
      'รออบฆ่าเชื้อ',
      'เกณฑ์ขั้นต่ำ',
      'สถานะคลัง',
      'ราคาต่อหน่วย(บาท)',
      'Lot ล่าสุด',
      'เกรดสภาพ',
    ];

    const rows = filtered.map((item) => {
      const isCritical = item.availableStock <= Math.floor(item.minStock * 0.6);
      const isLow = item.availableStock <= item.minStock;
      const statusLabel = isCritical ? 'วิกฤต' : isLow ? 'ใกล้หมด' : 'ปกติ';
      return [
        item.orderNo,
        escapeCsv(item.id),
        escapeCsv(item.name),
        escapeCsv(item.subOptions ? item.subOptions.join(' / ') : '-'),
        escapeCsv(CATEGORY_LABELS[item.category]),
        escapeCsv(item.unit),
        item.availableStock,
        item.inUseStock,
        item.sterilizingStock,
        item.minStock,
        escapeCsv(statusLabel),
        item.unitCost,
        escapeCsv(item.lastAutoclaveLot),
        escapeCsv(item.conditionGrade),
      ].join(',');
    });

    const csvContent = `${bom}${headers.join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cssd-donphut-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            ฐานข้อมูลเครื่องมือและวัสดุการแพทย์ปราศจากเชื้อ · หน่วยจ่ายกลาง รพ.ดอนพุด
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            คลังอุปกรณ์ปราศจากเชื้อทั้งหมด ({state.inventory.length} รายการ)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>ส่งออก CSV ({filtered.length})</span>
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => onPrintQr(filtered)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <QrCode className="w-4 h-4 text-teal-700" />
            <span>พิมพ์ QR ({filtered.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>เพิ่มรายการอุปกรณ์</span>
          </button>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['all', `ทั้งหมด (${state.inventory.length})`],
                ['low', `ใกล้หมดสต็อก (${lowCount})`],
                ['set', 'เซตหัตถการ'],
                ['instrument', 'เครื่องมือแยกชิ้น'],
                ['consumable', 'ก๊อซ/สิ้นเปลือง'],
                ['linen', 'ผ้าและชุด'],
              ] as [typeof categoryFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCategoryFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  categoryFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหารหัส ชื่ออุปกรณ์ หรือ Lot..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                <th className="px-4 py-3 text-center w-16">ลำดับ</th>
                <th className="px-4 py-3">รายการเครื่องมือและอุปกรณ์</th>
                <th className="px-4 py-3">หมวดหมู่</th>
                <th className="px-4 py-3 text-right">พร้อมจ่าย</th>
                <th className="px-4 py-3 text-right">ยืม/ใช้งาน</th>
                <th className="px-4 py-3 text-right">รออบฆ่าเชื้อ</th>
                <th className="px-4 py-3 text-right">เกณฑ์ขั้นต่ำ</th>
                <th className="px-4 py-3">สถานะคลัง</th>
                <th className="px-4 py-3">Lot ล่าสุด</th>
                <th className="px-6 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((item) => {
                const isCritical = item.availableStock <= Math.floor(item.minStock * 0.6);
                const isLow = item.availableStock <= item.minStock;

                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-center font-mono tabular-nums text-slate-500">
                      {item.orderNo}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{item.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {item.id}
                        {item.subOptions && ` · ${item.subOptions.join(' / ')}`}
                        {' · '}
                        {formatThaiCurrency(item.unitCost)} บ./{item.unit}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {CATEGORY_LABELS[item.category]}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {item.availableStock} <span className="text-xs font-normal text-slate-400">{item.unit}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                      {item.inUseStock}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                      {item.sterilizingStock}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                      {item.minStock}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {isCritical ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>วิกฤต</span>
                        </span>
                      ) : isLow ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>ใกล้หมด</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>ปกติ</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {item.lastAutoclaveLot}
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onPrintQr([item])}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors"
                          title={`พิมพ์ QR Code สำหรับ ${item.name}`}
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>พิมพ์ QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openAdjustModal(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>ปรับยอด</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Adjust Stock Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <form
            onSubmit={handleSaveAdjust}
            className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  ปรับยอดคงคลัง · #{adjustTarget.orderNo} {adjustTarget.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  คงเหลือปัจจุบัน {adjustTarget.availableStock} {adjustTarget.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  จำนวนที่เพิ่ม / ลด (+/-)
                </label>
                <input
                  type="number"
                  value={availableDelta}
                  onChange={(e) => setAvailableDelta(parseInt(e.target.value || '0', 10) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  จุดแจ้งเตือนขั้นต่ำ (Min)
                </label>
                <input
                  type="number"
                  min={0}
                  value={minStockInput}
                  onChange={(e) => setMinStockInput(Math.max(0, parseInt(e.target.value || '0', 10) || 0))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                เจ้าหน้าที่ผู้ดำเนินการปรับยอด
              </label>
              <select
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {CSSD_STAFF_OPERATORS.map((op) => (
                  <option key={op.name} value={op.name}>
                    {op.name} ({op.role})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                หมายเหตุ / เหตุผลการปรับยอด
              </label>
              <input
                type="text"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md disabled:opacity-50"
              >
                {submitting ? 'กำลังบันทึก...' : 'บันทึกการปรับยอด'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <form
            onSubmit={handleCreate}
            className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-start justify-between">
              <h3 className="text-base font-semibold text-slate-900">เพิ่มรายการเครื่องมือ/อุปกรณ์ใหม่</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">ชื่อรายการอุปกรณ์</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                placeholder="เช่น เซตเจาะปอด / Artery clamp"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">หมวดหมู่</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ItemCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="set">เซตหัตถการ</option>
                  <option value="instrument">เครื่องมือแยกชิ้น</option>
                  <option value="consumable">ก๊อซ/วัสดุสิ้นเปลือง</option>
                  <option value="linen">ผ้าและชุดปราศจากเชื้อ</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">หน่วยนับ</label>
                <input
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">จำนวนตั้งต้น</label>
                <input
                  type="number"
                  min={0}
                  value={newStock}
                  onChange={(e) => setNewStock(Math.max(0, parseInt(e.target.value || '0', 10) || 0))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">เกณฑ์ขั้นต่ำ</label>
                <input
                  type="number"
                  min={1}
                  value={newMinStock}
                  onChange={(e) => setNewMinStock(Math.max(1, parseInt(e.target.value || '1', 10) || 1))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">ราคา (บาท)</label>
                <input
                  type="number"
                  min={1}
                  value={newCost}
                  onChange={(e) => setNewCost(Math.max(1, parseInt(e.target.value || '1', 10) || 1))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">เจ้าหน้าที่ผู้บันทึกรายการ</label>
              <select
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {CSSD_STAFF_OPERATORS.map((op) => (
                  <option key={op.name} value={op.name}>
                    {op.name} ({op.role})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md disabled:opacity-50"
              >
                {submitting ? 'กำลังบันทึก...' : 'เพิ่มรายการเข้าคลัง'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
