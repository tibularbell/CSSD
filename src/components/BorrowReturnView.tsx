import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  RotateCcw,
} from 'lucide-react';
import type { CssdState, LoanRecord, LoanStatus } from '../types/cssd';
import { CSSD_STAFF_OPERATORS } from '../data/seedCatalog';
import { formatThaiDateTime } from '../utils/depreciation';

interface BorrowReturnViewProps {
  state: CssdState;
  onTransitionLoan: (
    loanId: string,
    payload: {
      nextStatus: LoanStatus;
      autoclaveMachine?: string;
      chemicalIndicator?: 'pending' | 'passed' | 'failed';
      biologicalIndicator?: 'pending' | 'passed' | 'failed';
      notes?: string;
      actorName?: string;
      actorRole?: string;
    }
  ) => Promise<void>;
}

const STATUS_META: Record<LoanStatus, { label: string; colorClass: string }> = {
  in_use: { label: 'กำลังใช้งานที่หน่วยงาน', colorClass: 'text-sky-700' },
  returned_dirty: { label: 'ส่งคืนแล้ว · รอล้างทำความสะอาด', colorClass: 'text-amber-700' },
  sterilizing: { label: 'กำลังอบฆ่าเชื้อ (Autoclave)', colorClass: 'text-teal-700' },
  completed: { label: 'ผ่านการฆ่าเชื้อ · คืนคลังแล้ว', colorClass: 'text-emerald-700' },
};

export function BorrowReturnView({ state, onTransitionLoan }: BorrowReturnViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'overdue' | LoanStatus>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [busyLoanId, setBusyLoanId] = useState<string | null>(null);
  const [selectedMachine, setSelectedMachine] = useState<string>('Autoclave #1 (Steam 134°C)');
  const [operatorName, setOperatorName] = useState<string>(CSSD_STAFF_OPERATORS[0].name);

  const nowMs = Date.now();

  const counts = useMemo(() => {
    return {
      all: state.loans.length,
      in_use: state.loans.filter((l) => l.status === 'in_use').length,
      returned_dirty: state.loans.filter((l) => l.status === 'returned_dirty').length,
      sterilizing: state.loans.filter((l) => l.status === 'sterilizing').length,
      completed: state.loans.filter((l) => l.status === 'completed').length,
      overdue: state.loans.filter((l) => l.status === 'in_use' && new Date(l.dueAt).getTime() < nowMs).length,
    };
  }, [state.loans, nowMs]);

  const filteredLoans = useMemo(() => {
    return state.loans.filter((loan) => {
      if (unitFilter !== 'all' && loan.unitId !== unitFilter) return false;
      if (statusFilter === 'overdue') {
        return loan.status === 'in_use' && new Date(loan.dueAt).getTime() < nowMs;
      }
      if (statusFilter !== 'all' && loan.status !== statusFilter) return false;
      return true;
    });
  }, [state.loans, statusFilter, unitFilter, nowMs]);

  const handleStep = async (loan: LoanRecord, nextStatus: LoanStatus) => {
    setBusyLoanId(loan.id);
    const matchedOp = CSSD_STAFF_OPERATORS.find((op) => op.name === operatorName);
    try {
      await onTransitionLoan(loan.id, {
        nextStatus,
        autoclaveMachine: selectedMachine,
        chemicalIndicator: nextStatus === 'completed' ? 'passed' : loan.chemicalIndicator,
        biologicalIndicator: nextStatus === 'completed' ? 'passed' : loan.biologicalIndicator,
        actorName: operatorName,
        actorRole: matchedOp?.role,
        notes:
          nextStatus === 'returned_dirty'
            ? `รับคืนเครื่องมือใช้แล้วจาก ${loan.unitName} เข้าโซนล้างทำความสะอาด`
            : nextStatus === 'sterilizing'
            ? `นำเข้าเครื่อง ${selectedMachine} เพื่ออบฆ่าเชื้อ`
            : `ผ่านการทดสอบ CI/BI แล้ว นำเข้าคลังพร้อมจ่าย`,
      });
    } finally {
      setBusyLoanId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            ซิงค์ข้อมูลอัตโนมัติระหว่างหน่วยจ่ายกลาง รพ.ดอนพุด และ รพ.สต. เครือข่าย คปสอ.ดอนพุด
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            สถานะการยืม-คืนและรอบอบฆ่าเชื้อแบบเรียลไทม์
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <label htmlFor="loan-operator-select" className="text-xs text-slate-500 whitespace-nowrap">
              เจ้าหน้าที่ผู้ดำเนินการ:
            </label>
            <select
              id="loan-operator-select"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {CSSD_STAFF_OPERATORS.map((op) => (
                <option key={op.name} value={op.name}>
                  {op.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="loan-machine-select" className="text-xs text-slate-500 whitespace-nowrap">
              เครื่องอบ:
            </label>
            <select
              id="loan-machine-select"
              value={selectedMachine}
              onChange={(e) => setSelectedMachine(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {(state.systemSettings?.autoclaveMachines && state.systemSettings.autoclaveMachines.length > 0
                ? state.systemSettings.autoclaveMachines
                : ['Autoclave #1 (Steam 134°C)', 'Autoclave #2 (Steam 121°C)']
              ).map((machine) => (
                <option key={machine} value={machine}>
                  {machine}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Summary Stage Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">กำลังใช้งานที่หน่วยงาน</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-sky-700">
            {counts.in_use}
          </div>
          <div className="text-xs text-red-700 mt-1">
            {counts.overdue > 0 ? `เกินกำหนดส่งคืน ${counts.overdue} รายการ` : 'ทั้งหมดอยู่ในกำหนดเวลา'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">ส่งคืนแล้ว · รอล้าง</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {counts.returned_dirty}
          </div>
          <div className="text-xs text-slate-500 mt-1">รอเข้าสู่กระบวนการล้างและบรรจุ</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">กำลังอบฆ่าเชื้อ (Autoclave)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-teal-700">
            {counts.sterilizing}
          </div>
          <div className="text-xs text-slate-500 mt-1">รออ่านผลตัวชี้วัดเคมีและชีวภาพ</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">คืนคลังพร้อมจ่ายแล้ว</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {counts.completed}
          </div>
          <div className="text-xs text-slate-500 mt-1">ผ่านมาตรฐาน CI / BI 100%</div>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['all', `ทั้งหมด (${counts.all})`],
                ['in_use', `กำลังใช้งาน (${counts.in_use})`],
                ['overdue', `เกินกำหนด (${counts.overdue})`],
                ['returned_dirty', `รอล้าง (${counts.returned_dirty})`],
                ['sterilizing', `กำลังอบ (${counts.sterilizing})`],
                ['completed', `เสร็จสิ้น (${counts.completed})`],
              ] as [typeof statusFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="all">ทุกหน่วยงานใน คปสอ.ดอนพุด</option>
            {state.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                <th className="px-6 py-3">ใบงาน / Lot</th>
                <th className="px-4 py-3">หน่วยงานผู้เบิกยืม</th>
                <th className="px-4 py-3">อุปกรณ์ปราศจากเชื้อ</th>
                <th className="px-4 py-3 text-right">จำนวน</th>
                <th className="px-4 py-3">กำหนดคืน</th>
                <th className="px-4 py-3">สถานะปัจจุบัน</th>
                <th className="px-6 py-3 text-right">ดำเนินการขั้นถัดไป</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredLoans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-slate-500">
                    ไม่มีรายการในสถานะที่เลือก
                  </td>
                </tr>
              ) : (
                filteredLoans.map((loan) => {
                  const isOverdue =
                    loan.status === 'in_use' && new Date(loan.dueAt).getTime() < nowMs;
                  const meta = STATUS_META[loan.status];
                  const isBusy = busyLoanId === loan.id;

                  return (
                    <tr key={loan.id} className="hover:bg-slate-50">
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">{loan.slipNo}</div>
                        <div className="font-mono text-xs text-slate-500">{loan.autoclaveLot || '-'}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">{loan.unitName}</div>
                        <div className="text-xs text-slate-500">{loan.borrowerName}</div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">
                          {loan.itemName}
                          {loan.selectedOption ? ` (${loan.selectedOption})` : ''}
                        </div>
                        {loan.notes && (
                          <div className="text-xs text-slate-500 mt-0.5">{loan.notes}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {loan.quantity}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-xs text-slate-700">
                          {formatThaiDateTime(loan.dueAt)}
                        </div>
                        {isOverdue && (
                          <div className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 mt-0.5">
                            <AlertCircle className="w-3.5 h-3.5" />
                            <span>เกินกำหนดคืน</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.colorClass}`}>
                          {loan.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : loan.status === 'sterilizing' ? (
                            <Flame className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{meta.label}</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono">
                          CI: {loan.chemicalIndicator === 'passed' ? 'ผ่าน' : 'รอตรวจ'} · BI:{' '}
                          {loan.biologicalIndicator === 'passed' ? 'ผ่าน' : 'รอตรวจ'}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          ผู้ดำเนินการ: {loan.cssdStaffName}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        {loan.status === 'in_use' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStep(loan, 'returned_dirty')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-md transition-colors disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'กำลังบันทึก...' : 'รับคืนรอล้าง'}</span>
                          </button>
                        )}
                        {loan.status === 'returned_dirty' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStep(loan, 'sterilizing')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors disabled:opacity-50"
                          >
                            <Flame className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'กำลังบันทึก...' : 'เข้าเครื่อง Autoclave'}</span>
                          </button>
                        )}
                        {loan.status === 'sterilizing' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStep(loan, 'completed')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'กำลังบันทึก...' : 'ผล CI/BI ผ่าน · คืนคลัง'}</span>
                          </button>
                        )}
                        {loan.status === 'completed' && (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <span>พร้อมจ่าย</span>
                            <ArrowRight className="w-3 h-3" />
                            <span className="font-mono">{loan.sterileExpiryDate || '-'}</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
