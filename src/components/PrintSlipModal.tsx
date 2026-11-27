import React from 'react';
import { Printer, X } from 'lucide-react';
import type { ExchangeSlip } from '../types/cssd';
import { formatThaiDate } from '../utils/depreciation';

interface PrintSlipModalProps {
  slip: ExchangeSlip | null;
  onClose: () => void;
}

export function PrintSlipModal({ slip, onClose }: PrintSlipModalProps) {
  if (!slip) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 no-print">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              ใบรับ-ส่งแลกเปลี่ยนอุปกรณ์ปราศจากเชื้อ · {slip.slipNo}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Lot {slip.lotCode} · {slip.unitName}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์เอกสาร</span>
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

        <div className="p-8 overflow-y-auto text-slate-900">
          <div className="text-center border-b border-slate-300 pb-4 mb-5">
            <h3 className="text-lg font-bold">
              รายการรับส่งแลกเปลี่ยนอุปกรณ์ปราศจากเชื้อ หน่วยจ่ายกลาง รพ.ดอนพุด
            </h3>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 mt-2 text-sm text-slate-700">
              <span>เลขที่ใบงาน: <strong className="font-mono">{slip.slipNo}</strong></span>
              <span>วันที่: <strong>{formatThaiDate(slip.date)}</strong></span>
              <span>หน่วยงาน: <strong>{slip.unitName}</strong></span>
              <span>Autoclave Lot: <strong className="font-mono">{slip.lotCode}</strong></span>
            </div>
          </div>

          <table className="w-full text-sm border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-50">
                <th className="border border-slate-300 px-3 py-2 text-center w-16">ลำดับ</th>
                <th className="border border-slate-300 px-3 py-2 text-left">รายการเครื่องมือและอุปกรณ์ปราศจากเชื้อ</th>
                <th className="border border-slate-300 px-3 py-2 text-right w-28">จำนวนที่หมด/ส่งแลก</th>
                <th className="border border-slate-300 px-3 py-2 text-right w-28">จำนวนที่ได้รับ</th>
                <th className="border border-slate-300 px-3 py-2 text-left w-44">หมายเหตุ</th>
              </tr>
            </thead>
            <tbody>
              {slip.items.map((line, idx) => (
                <tr key={`${line.itemId}-${idx}`}>
                  <td className="border border-slate-300 px-3 py-2 text-center font-mono tabular-nums">
                    {line.orderNo}
                  </td>
                  <td className="border border-slate-300 px-3 py-2">
                    {line.itemName}
                    {line.selectedOption ? ` (${line.selectedOption})` : ''}
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">
                    {line.returnedQty}
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums font-semibold">
                    {line.issuedQty}
                  </td>
                  <td className="border border-slate-300 px-3 py-2 text-slate-600">
                    {line.remark || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="grid grid-cols-2 gap-8 mt-10 pt-4 text-sm text-center">
            <div>
              <div className="mb-8">ลงชื่อผู้ส่ง ................................................</div>
              <div className="font-medium">({slip.senderName})</div>
              <div className="text-xs text-slate-500 mt-1">ผู้รับ/ส่งแลกเปลี่ยนเครื่องมืออุปกรณ์ · {slip.unitName}</div>
            </div>
            <div>
              <div className="mb-8">ลงชื่อผู้รับ ................................................</div>
              <div className="font-medium">({slip.receiverName})</div>
              <div className="text-xs text-slate-500 mt-1">แผนกจ่ายกลาง รพ.ดอนพุด</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
