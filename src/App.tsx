import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Sidebar, type UserRole, type WorkspaceTab } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { DashboardView } from './components/DashboardView';
import { ExchangeFormView } from './components/ExchangeFormView';
import { InventoryView } from './components/InventoryView';
import { BorrowReturnView } from './components/BorrowReturnView';
import { TraceabilityDepreciationView } from './components/TraceabilityDepreciationView';
import { PrintSlipModal } from './components/PrintSlipModal';
import { MonthlyReportModal } from './components/MonthlyReportModal';
import { QrLabelPrintModal } from './components/QrLabelPrintModal';
import { BackupAndManualView } from './components/BackupAndManualView';
import { SystemAdminView } from './components/SystemAdminView';
import { InstallKitView } from './components/InstallKitView';
import { FirebaseAuthGate } from './components/FirebaseAuthGate';
import { auth } from './firebase/firebaseClient';
import {
  adjustInventoryItemFs,
  createInventoryItemFs,
  ensureUserProfileAndSeedIfNeeded,
  inspectDepreciationItemFs,
  submitExchangeSlipFs,
  subscribeCssdFirestoreState,
  transitionLoanStatusFs,
} from './firebase/cssdFirestore';
import type { CssdState, ExchangeSlip, InventoryItem } from './types/cssd';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [state, setState] = useState<CssdState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const initialUnitParam =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('unit')
      : null;

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    initialUnitParam ? 'exchange' : 'dashboard'
  );
  const [userRole, setUserRole] = useState<UserRole>('staff');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [printingSlip, setPrintingSlip] = useState<ExchangeSlip | null>(null);
  const [reportMonthKey, setReportMonthKey] = useState<string | null>(null);
  const [qrPrintItems, setQrPrintItems] = useState<InventoryItem[]>([]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setState(null);
        setIsAdmin(false);
        setLoading(false);
      } else {
        setLoading(true);
        setError(null);
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    let unsubSnapshots: (() => void) | null = null;

    ensureUserProfileAndSeedIfNeeded(user)
      .then((res) => {
        if (!active) return;
        setIsAdmin(res.isAdmin);
        unsubSnapshots = subscribeCssdFirestoreState(
          user,
          (nextState) => {
            if (!active) return;
            setState(nextState);
            setLoading(false);
          },
          (err) => {
            if (!active) return;
            setError(err.message);
            setLoading(false);
          }
        );
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'ไม่สามารถเชื่อมต่อฐานข้อมูล Firebase Firestore ได้'
        );
        setLoading(false);
      });

    return () => {
      active = false;
      if (unsubSnapshots) unsubSnapshots();
    };
  }, [authReady, user]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <div className="h-5 w-48 bg-slate-200 rounded" />
          <div className="h-4 w-full bg-slate-100 rounded" />
          <div className="text-xs text-slate-500 pt-1">
            กำลังตรวจสอบสิทธิ์การเข้าใช้งาน Firebase...
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <FirebaseAuthGate />;
  }

  if (loading && !state) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-3">
          <div className="h-5 w-48 bg-slate-200 rounded" />
          <div className="h-4 w-full bg-slate-100 rounded" />
          <div className="h-4 w-3/4 bg-slate-100 rounded" />
          <div className="text-xs text-slate-500 pt-1">
            กำลังเชื่อมต่อฐานข้อมูล Firebase Firestore หน่วยจ่ายกลาง รพ.ดอนพุด...
          </div>
        </div>
      </div>
    );
  }

  if (error || !state) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-lg p-6 space-y-3">
          <h1 className="text-base font-semibold text-red-800">
            ไม่สามารถเชื่อมต่อฐานข้อมูล Firebase CSSD ได้
          </h1>
          <p className="text-sm text-slate-600 break-words">{error || 'ไม่พบข้อมูล'}</p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md"
            >
              ลองใหม่อีกครั้ง
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              ออกจากระบบ
            </button>
          </div>
        </div>
      </div>
    );
  }

  const lowStockCount = state.inventory.filter((i) => i.availableStock <= i.minStock).length;
  const activeLoanCount = state.loans.filter((l) => l.status !== 'completed').length;

  const handleReplenish = async (item: InventoryItem, qty: number) => {
    await adjustInventoryItemFs(user, state, item.id, {
      availableDelta: qty,
      note: `เติมสต็อกปราศจากเชื้อด่วนจากหน้าภาพรวม (+${qty} ${item.unit})`,
      actorName: userRole === 'executive' ? 'พว.อรทัย ศรีสวัสดิ์' : 'นายสมชาย ใจดี',
      actorRole:
        userRole === 'executive'
          ? 'หัวหน้าหน่วยจ่ายกลาง รพ.ดอนพุด'
          : 'เจ้าหน้าที่จ่ายกลาง รพ.ดอนพุด',
    });
  };

  const hasPrintableModalOpen =
    Boolean(printingSlip) || Boolean(reportMonthKey) || qrPrintItems.length > 0;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 print:block print:bg-white">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        lowStockCount={lowStockCount}
        activeLoanCount={activeLoanCount}
        userRole={userRole}
        onChangeRole={setUserRole}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        userEmail={user.email}
        userDisplayName={user.displayName}
        isAdmin={isAdmin}
        onSignOut={() => void signOut(auth)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          userRole={userRole}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onQuickExchange={() => setActiveTab('exchange')}
        />

        <main
          className={`flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto ${
            hasPrintableModalOpen ? 'no-print' : 'print:p-0'
          }`}
        >
          {activeTab === 'dashboard' && (
            <DashboardView
              state={state}
              userRole={userRole}
              onNavigate={setActiveTab}
              onReplenishItem={handleReplenish}
              onOpenMonthlyReport={(monthKey) => setReportMonthKey(monthKey)}
            />
          )}

          {activeTab === 'exchange' && (
            <ExchangeFormView
              state={state}
              initialUnitId={initialUnitParam}
              onSubmitExchange={async (payload) => {
                return submitExchangeSlipFs(user, state, payload);
              }}
              onPrintSlip={setPrintingSlip}
            />
          )}

          {activeTab === 'inventory' && (
            <InventoryView
              state={state}
              onAdjustItem={async (itemId, payload) => {
                await adjustInventoryItemFs(user, state, itemId, payload);
              }}
              onCreateItem={async (payload) => {
                await createInventoryItemFs(user, state, payload);
              }}
              onPrintQr={(items) => setQrPrintItems(items)}
            />
          )}

          {activeTab === 'loans' && (
            <BorrowReturnView
              state={state}
              onTransitionLoan={async (loanId, payload) => {
                await transitionLoanStatusFs(user, state, loanId, payload);
              }}
            />
          )}

          {activeTab === 'traceability' && (
            <TraceabilityDepreciationView
              state={state}
              onInspectDepreciation={async (itemId, payload) => {
                await inspectDepreciationItemFs(user, state, itemId, payload);
              }}
            />
          )}

          {activeTab === 'backup_manual' && <BackupAndManualView state={state} />}

          {activeTab === 'system_admin' && <SystemAdminView state={state} />}

          {activeTab === 'install_kit' && <InstallKitView state={state} />}
        </main>
      </div>

      <PrintSlipModal slip={printingSlip} onClose={() => setPrintingSlip(null)} />
      {reportMonthKey && (
        <MonthlyReportModal
          state={state}
          initialMonthKey={reportMonthKey}
          onClose={() => setReportMonthKey(null)}
        />
      )}
      {qrPrintItems.length > 0 && (
        <QrLabelPrintModal
          items={qrPrintItems}
          onClose={() => setQrPrintItems([])}
        />
      )}
    </div>
  );
}
