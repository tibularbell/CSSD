import React from 'react';
import { Menu, Plus } from 'lucide-react';
import type { WorkspaceTab, UserRole } from './Sidebar';

interface TopBarProps {
  activeTab: WorkspaceTab;
  userRole: UserRole;
  onOpenMobileMenu: () => void;
  onQuickExchange: () => void;
}

const TAB_TITLES: Record<WorkspaceTab, string> = {
  dashboard: 'ภาพรวมประจำเดือนและแจ้งเตือนสต็อก',
  exchange: 'บันทึกรายการรับ-ส่งแลกเปลี่ยนอุปกรณ์',
  inventory: 'คลังเครื่องมือและอุปกรณ์ปราศจากเชื้อ (60 รายการ)',
  loans: 'ติดตามสถานะยืม-คืนและอบฆ่าเชื้อเรียลไทม์',
  traceability: 'ตรวจสอบย้อนกลับและประเมินค่าเสื่อมสภาพ',
  backup_manual: 'สำรองข้อมูล (.json) และคู่มือการใช้งานระบบ',
  system_admin: 'มอบหมายการดูแลระบบและตั้งค่าระบบ',
  install_kit: 'ชุดติดตั้งระบบสำหรับหน่วยจ่ายกลางและสถานพยาบาล คปสอ.',
};

export function TopBar({
  activeTab,
  userRole,
  onOpenMobileMenu,
  onQuickExchange,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          aria-label="เปิดเมนูนำทาง"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav className="flex items-center gap-2 text-sm min-w-0" aria-label="ตำแหน่งปัจจุบัน">
          <span className="hidden sm:inline text-slate-400 whitespace-nowrap shrink-0">
            คปสอ.ดอนพุด
          </span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            /
          </span>
          <span className="hidden md:inline text-slate-500 whitespace-nowrap shrink-0">
            {userRole === 'executive' ? 'รายงานผู้บริหาร' : 'หน่วยจ่ายกลาง รพ.ดอนพุด'}
          </span>
          <span className="hidden md:inline text-slate-300" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-slate-900 truncate">
            {TAB_TITLES[activeTab]}
          </h1>
        </nav>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onQuickExchange}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>บันทึกรับ-ส่งแลกเปลี่ยน</span>
        </button>
      </div>
    </header>
  );
}
