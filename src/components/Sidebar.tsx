import React from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  Package,
  RefreshCw,
  ShieldCheck,
  Database,
  UserCog,
  HardDriveDownload,
  LogOut,
  X,
} from 'lucide-react';

export type WorkspaceTab =
  | 'dashboard'
  | 'exchange'
  | 'inventory'
  | 'loans'
  | 'traceability'
  | 'backup_manual'
  | 'system_admin'
  | 'install_kit';

export type UserRole = 'staff' | 'executive';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  lowStockCount: number;
  activeLoanCount: number;
  userRole: UserRole;
  onChangeRole: (role: UserRole) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userEmail?: string | null;
  userDisplayName?: string | null;
  isAdmin?: boolean;
  onSignOut?: () => void;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'ภาพรวมและแจ้งเตือน', icon: LayoutDashboard },
  { id: 'exchange', label: 'ใบรับ-ส่งแลกเปลี่ยน', icon: ClipboardList },
  { id: 'inventory', label: 'คลังอุปกรณ์ 60 รายการ', icon: Package },
  { id: 'loans', label: 'ติดตามยืม-คืนเรียลไทม์', icon: RefreshCw },
  { id: 'traceability', label: 'ตรวจสอบย้อนกลับและค่าเสื่อม', icon: ShieldCheck },
  { id: 'backup_manual', label: 'สำรองข้อมูลและคู่มือ', icon: Database },
  { id: 'system_admin', label: 'ตั้งค่าและมอบหมายสิทธิ์', icon: UserCog },
  { id: 'install_kit', label: 'ชุดติดตั้ง คปสอ.', icon: HardDriveDownload },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  lowStockCount,
  activeLoanCount,
  userRole,
  onChangeRole,
  mobileOpen,
  onCloseMobile,
  userEmail,
  userDisplayName,
  isAdmin,
  onSignOut,
}: SidebarProps) {
  const content = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200">
        <div className="min-w-0">
          <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CSSD ดอนพุด
          </div>
          <div className="text-xs text-slate-500 truncate">
            หน่วยจ่ายกลาง คปสอ.ดอนพุด
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          aria-label="ปิดเมนู"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="เมนูหลัก">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const count =
            item.id === 'dashboard'
              ? lowStockCount
              : item.id === 'loans'
              ? activeLoanCount
              : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                isActive
                  ? 'bg-teal-50 text-teal-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-teal-700' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span
                  className={`font-mono tabular-nums text-xs ${
                    item.id === 'dashboard'
                      ? 'text-amber-700 font-semibold'
                      : isActive
                      ? 'text-teal-700 font-semibold'
                      : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="text-xs font-medium text-slate-500">มุมมองการใช้งาน</div>
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => onChangeRole('staff')}
            className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
              userRole === 'staff'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            เจ้าหน้าที่
          </button>
          <button
            type="button"
            onClick={() => onChangeRole('executive')}
            className={`px-2 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
              userRole === 'executive'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ผู้บริหาร
          </button>
        </div>

        {userEmail && (
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-800 truncate">
                {userDisplayName || userEmail}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {isAdmin ? 'ผู้ดูแลระบบ Firebase' : 'เจ้าหน้าที่ระบบ'} · {userEmail}
              </div>
            </div>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                title="ออกจากระบบ"
                aria-label="ออกจากระบบ"
                className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className="text-xs text-slate-500 leading-relaxed">
          โรงพยาบาลดอนพุด จ.สระบุรี · เครือข่ายบริการ คปสอ.ดอนพุด 10 หน่วยงาน
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 no-print">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{content}</aside>
        </div>
      )}
    </>
  );
}
