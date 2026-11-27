import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileImage,
  Printer,
  RotateCcw,
  Search,
  Send,
  X,
} from 'lucide-react';
import type {
  CssdState,
  ExchangeLineItem,
  ExchangeSlip,
  ExchangeType,
  ItemCategory,
} from '../types/cssd';
import { formatThaiDate } from '../utils/depreciation';

interface ExchangeFormViewProps {
  state: CssdState;
  initialUnitId?: string | null;
  onSubmitExchange: (payload: {
    date: string;
    unitId: string;
    type: ExchangeType;
    senderName: string;
    receiverName: string;
    items: ExchangeLineItem[];
  }) => Promise<ExchangeSlip>;
  onPrintSlip: (slip: ExchangeSlip) => void;
}

interface RowDraft {
  selectedOption?: string;
  returnedQty: number;
  issuedQty: number;
  remark: string;
}

export function ExchangeFormView({
  state,
  initialUnitId,
  onSubmitExchange,
  onPrintSlip,
}: ExchangeFormViewProps) {
  const resolvedInitialUnit =
    (initialUnitId && state.units.find((u) => u.id === initialUnitId)) || state.units[0];
  const [date, setDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [unitId, setUnitId] = useState<string>(resolvedInitialUnit?.id || 'unit-banri');
  const [exchangeType, setExchangeType] = useState<ExchangeType>('exchange');
  const [senderName, setSenderName] = useState<string>(resolvedInitialUnit?.contactPerson || '');
  const [receiverName, setReceiverName] = useState<string>('นายสมชาย ใจดี (จ่ายกลาง รพ.ดอนพุด)');

  const [categoryFilter, setCategoryFilter] = useState<'all' | 'filled' | ItemCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string; slip?: ExchangeSlip } | null>(null);
  const [showRefForm, setShowRefForm] = useState<boolean>(false);
  const [refImgError, setRefImgError] = useState<boolean>(false);

  const handleUnitChange = (newUnitId: string) => {
    setUnitId(newUnitId);
    const unit = state.units.find((u) => u.id === newUnitId);
    if (unit) {
      setSenderName(unit.contactPerson);
    }
  };

  const updateDraft = (itemId: string, patch: Partial<RowDraft>, defaultOption?: string) => {
    setDrafts((prev) => {
      const existing = prev[itemId] || {
        selectedOption: defaultOption,
        returnedQty: 0,
        issuedQty: 0,
        remark: '',
      };
      return {
        ...prev,
        [itemId]: { ...existing, ...patch },
      };
    });
  };

  const activeLineItems = useMemo<ExchangeLineItem[]>(() => {
    const lines: ExchangeLineItem[] = [];
    for (const item of state.inventory) {
      const d = drafts[item.id];
      if (!d) continue;
      if (d.returnedQty > 0 || d.issuedQty > 0) {
        lines.push({
          itemId: item.id,
          orderNo: item.orderNo,
          itemName: item.name,
          selectedOption: d.selectedOption || item.subOptions?.[0],
          returnedQty: d.returnedQty,
          issuedQty: d.issuedQty,
          remark: d.remark.trim(),
        });
      }
    }
    return lines;
  }, [state.inventory, drafts]);

  const filteredItems = useMemo(() => {
    return state.inventory.filter((item) => {
      const d = drafts[item.id];
      const isFilled = Boolean(d && (d.returnedQty > 0 || d.issuedQty > 0));
      if (categoryFilter === 'filled' && !isFilled) return false;
      if (categoryFilter !== 'all' && categoryFilter !== 'filled' && item.category !== categoryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          String(item.orderNo).includes(q) ||
          item.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [state.inventory, drafts, categoryFilter, searchQuery]);

  const totalReturned = activeLineItems.reduce((sum, l) => sum + l.returnedQty, 0);
  const totalIssued = activeLineItems.reduce((sum, l) => sum + l.issuedQty, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeLineItems.length === 0) {
      setFeedback({ type: 'error', message: 'กรุณากรอกจำนวนส่งแลกหรือจำนวนที่ได้รับอย่างน้อย 1 รายการ' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const slip = await onSubmitExchange({
        date,
        unitId,
        type: exchangeType,
        senderName,
        receiverName,
        items: activeLineItems,
      });
      setDrafts({});
      setFeedback({
        type: 'success',
        message: `บันทึกใบรับ-ส่งแลกเปลี่ยนเลขที่ ${slip.slipNo} เรียบร้อยแล้ว และอัปเดตคลังแบบเรียลไทม์`,
        slip,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถบันทึกใบงานได้',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            แบบฟอร์มมาตรฐานหน่วยจ่ายกลาง รพ.ดอนพุด · เครือข่าย คปสอ.ดอนพุด
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            รายการรับส่งแลกเปลี่ยนอุปกรณ์ปราศจากเชื้อ (60 รายการ)
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setShowRefForm(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <FileImage className="w-4 h-4 text-slate-500" />
          <span>ดูแบบฟอร์มกระดาษต้นฉบับ</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2.5 text-sm font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.message}</span>
          </div>
          {feedback.slip && (
            <button
              type="button"
              onClick={() => onPrintSlip(feedback.slip!)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-md whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์ใบรับ-ส่ง {feedback.slip.slipNo}</span>
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Slip Metadata Header */}
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                วันที่รับ/แลกเปลี่ยน
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                หน่วยงาน (คปสอ.ดอนพุด)
              </label>
              <select
                value={unitId}
                onChange={(e) => handleUnitChange(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {state.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                ประเภทใบงาน
              </label>
              <select
                value={exchangeType}
                onChange={(e) => setExchangeType(e.target.value as ExchangeType)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="exchange">แลกเปลี่ยนปราศจากเชื้อ (1:1 / เบิกเพิ่ม)</option>
                <option value="borrow">ยืมอุปกรณ์ใช้งานชั่วคราว</option>
                <option value="sterilize_return">ส่งคืนเพื่ออบฆ่าเชื้อ (Autoclave)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                ผู้ส่ง / ผู้รับแลกเปลี่ยน (หน่วยงาน)
              </label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="ชื่อ-สกุล เจ้าหน้าที่หน่วยงาน"
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                ผู้รับ (แผนกจ่ายกลาง รพ.ดอนพุด)
              </label>
              <input
                type="text"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                placeholder="ชื่อเจ้าหน้าที่จ่ายกลาง"
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
        </section>

        {/* Filter & 60-Item Sheet Table */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  ['all', `ทั้งหมด (${state.inventory.length})`],
                  ['set', 'เซตหัตถการ'],
                  ['instrument', 'เครื่องมือแยกชิ้น'],
                  ['consumable', 'ก๊อซและวัสดุสิ้นเปลือง'],
                  ['linen', 'ผ้าและชุด'],
                  ['filled', `กรอกยอดแล้ว (${activeLineItems.length})`],
                ] as [typeof categoryFilter, string][]
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    categoryFilter === cat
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
                placeholder="ค้นหาลำดับหรือชื่ออุปกรณ์..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-center w-16">ลำดับ</th>
                  <th className="px-4 py-3 text-left min-w-[260px]">รายการเครื่องมือและอุปกรณ์ปราศจากเชื้อ</th>
                  <th className="px-3 py-3 text-right w-24">คงเหลือ</th>
                  <th className="px-3 py-3 text-center w-36">จำนวนที่หมด/ส่งแลก</th>
                  <th className="px-3 py-3 text-center w-36">จำนวนที่ได้รับ</th>
                  <th className="px-4 py-3 text-left min-w-[180px]">หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                      ไม่พบรายการอุปกรณ์ตามเงื่อนไขที่เลือก
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const draft = drafts[item.id] || {
                      selectedOption: item.subOptions?.[0],
                      returnedQty: 0,
                      issuedQty: 0,
                      remark: '',
                    };
                    const isActive = draft.returnedQty > 0 || draft.issuedQty > 0;
                    const isOverStock = draft.issuedQty > item.availableStock;

                    return (
                      <tr
                        key={item.id}
                        className={isActive ? 'bg-teal-50/40' : 'hover:bg-slate-50'}
                      >
                        <td className="px-4 py-2.5 text-center font-mono tabular-nums text-slate-500">
                          {item.orderNo}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{item.name}</div>
                          {item.subOptions && item.subOptions.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {item.subOptions.map((opt) => {
                                const selected = (draft.selectedOption || item.subOptions![0]) === opt;
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => updateDraft(item.id, { selectedOption: opt }, opt)}
                                    className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                                      selected
                                        ? 'bg-teal-700 text-white border-teal-700'
                                        : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          <span
                            className={
                              item.availableStock <= item.minStock
                                ? 'text-amber-700 font-semibold'
                                : 'text-slate-700'
                            }
                          >
                            {item.availableStock}
                          </span>{' '}
                          <span className="text-xs text-slate-400">{item.unit}</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min={0}
                            value={draft.returnedQty || ''}
                            placeholder="0"
                            onChange={(e) => {
                              const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                              updateDraft(item.id, { returnedQty: val }, item.subOptions?.[0]);
                            }}
                            className="w-full px-2.5 py-1.5 text-sm text-right font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                            aria-label={`จำนวนที่หมด/ส่งแลก ${item.name}`}
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            min={0}
                            value={draft.issuedQty || ''}
                            placeholder="0"
                            onChange={(e) => {
                              const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                              updateDraft(item.id, { issuedQty: val }, item.subOptions?.[0]);
                            }}
                            className={`w-full px-2.5 py-1.5 text-sm text-right font-mono tabular-nums bg-white border rounded-md focus:outline-none focus:ring-2 ${
                              isOverStock
                                ? 'border-red-500 text-red-700 focus:ring-red-500'
                                : 'border-slate-300 focus:ring-teal-600'
                            }`}
                            aria-label={`จำนวนที่ได้รับ ${item.name}`}
                          />
                          {isOverStock && (
                            <div className="text-[11px] text-red-600 mt-0.5 text-right">
                              เกินคลัง ({item.availableStock})
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={draft.remark}
                            onChange={(e) =>
                              updateDraft(item.id, { remark: e.target.value }, item.subOptions?.[0])
                            }
                            placeholder="ระบุหมายเหตุ..."
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-sm text-slate-700 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                เลือกแล้ว <strong className="font-mono tabular-nums">{activeLineItems.length}</strong> รายการ
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>
                ส่งแลก/คืนรวม <strong className="font-mono tabular-nums">{totalReturned}</strong> ชิ้น
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>
                เบิกจ่ายรวม <strong className="font-mono tabular-nums text-teal-800">{totalIssued}</strong> ชิ้น
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setDrafts({})}
                disabled={activeLineItems.length === 0 || submitting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>ล้างยอดที่กรอก</span>
              </button>
              <button
                type="submit"
                disabled={submitting || activeLineItems.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'กำลังบันทึก...' : 'บันทึกใบรับ-ส่งแลกเปลี่ยน'}</span>
              </button>
            </div>
          </div>
        </section>
      </form>

      {/* Recent Slips History */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">ประวัติใบรับ-ส่งแลกเปลี่ยนล่าสุด</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                <th className="px-6 py-2.5">เลขที่ใบงาน</th>
                <th className="px-4 py-2.5">วันที่</th>
                <th className="px-4 py-2.5">หน่วยงาน</th>
                <th className="px-4 py-2.5">Lot อ้างอิง</th>
                <th className="px-4 py-2.5 text-right">จำนวนรายการ</th>
                <th className="px-4 py-2.5">ผู้ส่ง / ผู้รับ</th>
                <th className="px-6 py-2.5 text-right">เอกสาร</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {state.slips.slice(0, 8).map((slip) => (
                <tr key={slip.id} className="hover:bg-slate-50">
                  <td className="px-6 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {slip.slipNo}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {formatThaiDate(slip.date)}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-800">{slip.unitName}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                    {slip.lotCode}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                    {slip.items.length}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {slip.senderName} · {slip.receiverName}
                  </td>
                  <td className="px-6 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onPrintSlip(slip)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>พิมพ์ใบงาน</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reference Paper Form Modal */}
      {showRefForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <div className="text-sm font-semibold text-slate-900">
                ต้นฉบับแบบฟอร์มกระดาษ · หน่วยจ่ายกลาง รพ.ดอนพุด (60 รายการ)
              </div>
              <button
                type="button"
                onClick={() => setShowRefForm(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex justify-center bg-slate-50">
              {!refImgError ? (
                <img
                  src="/assets/aistudio/image_519910db.png"
                  alt="แบบฟอร์มรายการรับส่งแลกเปลี่ยนอุปกรณ์ปราศจากเชื้อ หน่วยจ่ายกลาง รพ.ดอนพุด"
                  referrerPolicy="no-referrer"
                  onError={() => setRefImgError(true)}
                  className="max-h-[72vh] w-auto border border-slate-200 bg-white rounded"
                />
              ) : (
                <div className="p-10 text-center bg-white border border-slate-200 rounded-md text-sm text-slate-500">
                  <FileImage className="w-8 h-8 mx-auto mb-2 text-slate-400" />
                  <div>แบบฟอร์มรายการรับส่งแลกเปลี่ยนอุปกรณ์ปราศจากเชื้อ หน่วยจ่ายกลาง รพ.ดอนพุด</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
