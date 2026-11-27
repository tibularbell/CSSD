import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { AlertTriangle, Database, LogIn, ShieldCheck } from 'lucide-react';
import {
  auth,
  FIREBASE_DATABASE_ID,
  FIREBASE_PROJECT_ID,
  googleProvider,
} from '../firebase/firebaseClient';

export function FirebaseAuthGate() {
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบด้วยบัญชี Google ได้';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('หน้าต่างเข้าสู่ระบบถูกปิดก่อนดำเนินการเสร็จสิ้น กรุณาลองใหม่อีกครั้ง');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-6">
        <div className="space-y-2 border-b border-slate-200 pb-5">
          <div className="flex items-center gap-2 text-xs font-medium text-teal-800">
            <Database className="w-4 h-4 shrink-0" />
            <span>ฐานข้อมูลกลาง Firebase Firestore · คปสอ.ดอนพุด</span>
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            ระบบบริหารคลังและรับ-แลกเปลี่ยนอุปกรณ์ปราศจากเชื้อ
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            หน่วยจ่ายกลาง โรงพยาบาลดอนพุด จ.สระบุรี · เข้าสู่ระบบด้วยบัญชี Google
            ที่ได้รับสิทธิ์เพื่อซิงค์ข้อมูลคลัง 60 รายการ การยืม-คืน และประวัติตรวจสอบย้อนกลับแบบเรียลไทม์
          </p>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-md bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleSignIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
          >
            <LogIn className="w-4 h-4" />
            <span>{signingIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google Account'}</span>
          </button>

          <div className="flex items-start gap-2 text-xs text-slate-500 pt-1 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
            <span>
              เชื่อมต่อกับ Firebase Cloud Firestore ({FIREBASE_PROJECT_ID})
              เพื่อความปลอดภัยและการสำรองข้อมูลข้ามหน่วยงานในเครือข่าย คปสอ.ดอนพุด
            </span>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 text-[11px] font-mono text-slate-400 truncate">
          DB: {FIREBASE_DATABASE_ID}
        </div>
      </div>
    </div>
  );
}
