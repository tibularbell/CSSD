import React from 'react';
import { signOut } from 'firebase/auth';
import { AlertTriangle, LogOut, RefreshCw } from 'lucide-react';
import { auth } from './firebaseClient';
import type { FirestoreErrorInfo } from './firestoreError';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('CSSD Application ErrorBoundary caught:', error, errorInfo);
  }

  private parseFirestoreInfo(): FirestoreErrorInfo | null {
    if (!this.state.error?.message) return null;
    try {
      const parsed = JSON.parse(this.state.error.message) as FirestoreErrorInfo;
      if (parsed && typeof parsed.error === 'string' && 'operationType' in parsed) {
        return parsed;
      }
    } catch {
      // non-JSON error
    }
    return null;
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const fsInfo = this.parseFirestoreInfo();
    const isQuotaError =
      fsInfo?.error?.includes('Quota exceeded') ||
      this.state.error?.message?.includes('Quota exceeded');

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-red-200 rounded-lg p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <h1 className="text-base font-bold text-slate-900">
                {isQuotaError
                  ? 'เกินโควตาการใช้งานฐานข้อมูล Firestore ชั่วคราว'
                  : 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล Firebase CSSD'}
              </h1>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                {isQuotaError
                  ? 'ระบบใช้งานถึงขีดจำกัดการอ่าน/เขียนรายวันของแผนฟรี (Spark Plan) แล้ว ระบบจะรีเซ็ตโควตาในวันถัดไป'
                  : fsInfo
                  ? `ไม่สามารถดำเนินการ ${fsInfo.operationType} ที่เส้นทาง ${fsInfo.path || '-'} ได้ (${fsInfo.error})`
                  : this.state.error?.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิด'}
              </p>
            </div>
          </div>

          {fsInfo?.authInfo?.email && (
            <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 font-mono">
              บัญชีที่ใช้งาน: {fsInfo.authInfo.email}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            {auth.currentUser && (
              <button
                type="button"
                onClick={async () => {
                  await signOut(auth);
                  window.location.reload();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>สลับบัญชี Google</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>โหลดหน้าจอใหม่</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
