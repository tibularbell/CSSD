import React, { useEffect, useState } from 'react';
import { Download, Printer, QrCode, X } from 'lucide-react';
import type { InventoryItem } from '../types/cssd';
import { generateBatchQrMap } from '../utils/qrCode';

interface QrLabelPrintModalProps {
  items: InventoryItem[];
  onClose: () => void;
}

export function QrLabelPrintModal({ items, onClose }: QrLabelPrintModalProps) {
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(true);
  const [copies, setCopies] = useState<number>(items.length === 1 ? 4 : 1);
  const [labelSize, setLabelSize] = useState<'compact' | 'standard'>('standard');

  useEffect(() => {
    let active = true;
    setGenerating(true);
    generateBatchQrMap(items, 180)
      .then((map) => {
        if (!active) return;
        setQrMap(map);
        setGenerating(false);
      })
      .catch(() => {
        if (!active) return;
        setGenerating(false);
      });
    return () => {
      active = false;
    };
  }, [items]);

  if (items.length === 0) return null;

  const isSingleItem = items.length === 1;
  const expandedItems = isSingleItem
    ? Array.from({ length: Math.max(1, Math.min(24, copies)) }, () => items[0])
    : items;

  const handleDownloadSinglePng = () => {
    const first = items[0];
    const url = qrMap[first.id];
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `${first.id}-qr-donphut.png`;
    link.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 overflow-y-auto print-modal-root">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[92vh] flex flex-col print-modal-card">
        {/* Toolbar */}
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-5 h-5 text-teal-700 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                {isSingleItem
                  ? `พิมพ์สติกเกอร์ QR · #${items[0].orderNo} ${items[0].name}`
                  : `พิมพ์ป้าย QR อุปกรณ์ปราศจากเชื้อ (${items.length} รายการ)`}
              </h2>
              <p className="text-xs text-slate-500">
                ใช้ติดบนห่อ/ถาดเครื่องมือเพื่อสแกนติดตาม Lot และสถานะยืม-คืน รพ.ดอนพุด
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isSingleItem && (
              <div className="flex items-center gap-1.5 text-xs text-slate-600">
                <label htmlFor="qr-copies" className="whitespace-nowrap">จำนวนดวง:</label>
                <input
                  id="qr-copies"
                  type="number"
                  min={1}
                  max={24}
                  value={copies}
                  onChange={(e) => setCopies(Math.max(1, Math.min(24, parseInt(e.target.value || '1', 10) || 1)))}
                  className="w-16 px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </div>
            )}

            <select
              value={labelSize}
              onChange={(e) => setLabelSize(e.target.value as 'compact' | 'standard')}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              aria-label="ขนาดป้าย"
            >
              <option value="standard">ป้ายมาตรฐาน (3 คอลัมน์)</option>
              <option value="compact">ป้ายเล็ก (4 คอลัมน์)</option>
            </select>

            {isSingleItem && qrMap[items[0].id] && (
              <button
                type="button"
                onClick={handleDownloadSinglePng}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ดาวน์โหลด PNG</span>
              </button>
            )}

            <button
              type="button"
              disabled={generating}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์ QR</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Label Grid */}
        <div className="p-6 overflow-y-auto print:overflow-visible print:p-0 bg-slate-50 print:bg-white">
          {generating ? (
            <div className="py-12 text-center text-sm text-slate-500">
              กำลังสร้างรหัส QR Code สำหรับอุปกรณ์...
            </div>
          ) : (
            <div
              className={`grid gap-3 ${
                labelSize === 'compact'
                  ? 'grid-cols-2 sm:grid-cols-4 print:grid-cols-4'
                  : 'grid-cols-1 sm:grid-cols-3 print:grid-cols-3'
              }`}
            >
              {expandedItems.map((item, idx) => {
                const src = qrMap[item.id];
                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className="bg-white border border-slate-300 rounded p-3 flex items-center gap-3 print-avoid-break"
                  >
                    <div className="shrink-0 bg-white border border-slate-200 p-1 rounded">
                      {src ? (
                        <img
                          src={src}
                          alt={`QR Code ${item.id} ${item.name}`}
                          className={labelSize === 'compact' ? 'w-14 h-14' : 'w-16 h-16'}
                        />
                      ) : (
                        <div className="w-16 h-16 flex items-center justify-center text-slate-400">
                          <QrCode className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-mono font-semibold text-slate-900 truncate">
                        {item.id} · #{String(item.orderNo).padStart(2, '0')}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 leading-snug line-clamp-2 mt-0.5">
                        {item.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-600 mt-1 truncate">
                        Lot: {item.lastAutoclaveLot}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        จ่ายกลาง รพ.ดอนพุด · {item.sterileExpiryDays} วัน
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
