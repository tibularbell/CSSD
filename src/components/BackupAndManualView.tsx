import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  Printer,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import type { CssdState } from '../types/cssd';
import { CSSD_STAFF_OPERATORS } from '../data/seedCatalog';
import { auth } from '../firebase/firebaseClient';
import {
  buildJsonBackupEnvelope,
  resetSeedStateFs,
  restoreJsonBackupFs,
} from '../firebase/cssdFirestore';
import { formatThaiDateTime } from '../utils/depreciation';

interface BackupEnvelope {
  schemaVersion?: string;
  system?: string;
  facility?: string;
  exportedAt?: string;
  recordCounts?: Record<string, number>;
  data?: CssdState;
}

interface BackupAndManualViewProps {
  state: CssdState;
  onStateUpdated?: (nextState: CssdState) => void;
}

interface ParsedBackupPreview {
  fileName: string;
  rawObject: unknown;
  exportedAt?: string;
  facility?: string;
  inventoryCount: number;
  slipsCount: number;
  loansCount: number;
  activityCount: number;
}

interface ManualSection {
  id: string;
  number: string;
  title: string;
  audience: string;
  summary: string;
  steps: string[];
  notes?: string;
}

const MANUAL_SECTIONS: ManualSection[] = [
  {
    id: 'manual-dashboard',
    number: '01',
    title: 'ภาพรวมประจำเดือน การแจ้งเตือนสต็อก และรายงานผู้บริหาร (PDF)',
    audience: 'เจ้าหน้าที่จ่ายกลาง · ผู้บริหาร คปสอ.ดอนพุด',
    summary:
      'ติดตามยอดอุปกรณ์พร้อมจ่าย รายการใกล้หมดสต็อก/วิกฤต รายการยืม-คืนเกินกำหนด และมูลค่าทรัพย์สินสุทธิ พร้อมส่งออกรายงานสรุปประจำเดือนเป็นเอกสาร A4 PDF',
    steps: [
      'สลับมุมมองระหว่าง "เจ้าหน้าที่" และ "ผู้บริหาร" ที่แถบเมนูด้านซ้ายเพื่อปรับหัวข้อสรุปให้เหมาะกับผู้ใช้งาน',
      'ตรวจสอบตาราง "แจ้งเตือนอุปกรณ์ใกล้หมดสต็อก" หากพบสถานะวิกฤตหรือใกล้หมด สามารถกดปุ่ม "เติมสต็อก" เพื่อเพิ่มยอดเข้าคลังพร้อมจ่ายได้ทันที',
      'คลิกแท่งกราฟในส่วน "สรุปผลการใช้งานประจำเดือน" เพื่อดูตัวเลขย้อนหลัง 6 เดือน ทั้งจำนวนชิ้น ใบงาน รอบอบ Autoclave และค่าเสื่อมราคาประเมิน',
      'กดปุ่ม "สร้างรายงานสรุปประจำเดือน (PDF)" ด้านขวาบน เลือกเดือนที่ต้องการ แก้ไขชื่อผู้จัดทำ/ผู้รับรอง แล้วกด "ส่งออกเป็น PDF / พิมพ์" และเลือกปลายทาง Save as PDF',
    ],
  },
  {
    id: 'manual-exchange',
    number: '02',
    title: 'การบันทึกรายการรับ-ส่งแลกเปลี่ยนอุปกรณ์ 60 รายการ',
    audience: 'เจ้าหน้าที่จ่ายกลาง · เจ้าหน้าที่ รพ.สต. / แผนกภายใน รพ.ดอนพุด',
    summary:
      'ดิจิทัลแบบฟอร์มมาตรฐาน 60 รายการตามใบรับ-ส่งของหน่วยจ่ายกลาง รพ.ดอนพุด รองรับการแลกเปลี่ยน 1:1 การยืมใช้งานชั่วคราว และการส่งคืนอบฆ่าเชื้อ',
    steps: [
      'เลือกวันที่รับ/แลกเปลี่ยน เลือกหน่วยงานในเครือข่าย คปสอ.ดอนพุด (เช่น รพ.สต.บ้านรี, ห้องฉุกเฉิน ER, ห้องคลอด LR) และประเภทใบงาน',
      'ตรวจสอบชื่อผู้ส่งจากหน่วยงานและชื่อเจ้าหน้าที่จ่ายกลางผู้รับ เพื่อบันทึกความรับผิดชอบลงในระบบตรวจสอบย้อนกลับอัตโนมัติ',
      'กรอกจำนวนในช่อง "จำนวนที่หมด/ส่งแลก" และ "จำนวนที่ได้รับ" ในตาราง 60 รายการ พร้อมเลือกตัวเลือกย่อย (เช่น ตรง/โค้ง, เล็ก/กลาง/ใหญ่, เบอร์ถุงมือ) หากรายการนั้นมีขนาดย่อย',
      'กด "บันทึกใบรับ-ส่งแลกเปลี่ยน" ระบบจะตัด/เพิ่มสต็อกอัตโนมัติ สร้างรายการติดตามยืม-คืน และสามารถกด "พิมพ์ใบงาน" เพื่อออกเอกสารลงนามส่งมอบได้ทันที',
      'หากต้องการเทียบกับแบบฟอร์มกระดาษเดิม สามารถกดปุ่ม "ดูแบบฟอร์มกระดาษต้นฉบับ" ด้านขวาบนได้ตลอดเวลา',
    ],
  },
  {
    id: 'manual-inventory',
    number: '03',
    title: 'การจัดการคลังอุปกรณ์ พิมพ์สติกเกอร์ QR Code และส่งออก CSV',
    audience: 'เจ้าหน้าที่คลังจ่ายกลาง รพ.ดอนพุด',
    summary:
      'บริหารคลังอุปกรณ์ปราศจากเชื้อทั้ง 60 รายการ ปรับปรุงสต็อก เพิ่มรายการใหม่ พิมพ์ป้าย QR Code ติดห่อเครื่องมือ และส่งออกไฟล์ CSV สำหรับงานรายงานภายนอก',
    steps: [
      'ใช้ช่องค้นหาหรือตัวกรองหมวดหมู่ ("ใกล้หมดสต็อก", "เซตหัตถการ", "เครื่องมือแยกชิ้น", "ก๊อซ/สิ้นเปลือง", "ผ้าและชุด") เพื่อตรวจสอบยอดคงเหลือ',
      'กด "ปรับยอด" ในแถวอุปกรณ์เพื่อเพิ่ม/ลดจำนวนคงเหลือ ปรับจุดแจ้งเตือนขั้นต่ำ (Min) พร้อมเลือกชื่อเจ้าหน้าที่ผู้ดำเนินการเพื่อบันทึก User Activity Log',
      'กด "พิมพ์ QR" ที่ท้ายแถวเพื่อพิมพ์สติกเกอร์ QR รายชิ้น (เลือกจำนวนดวงและดาวน์โหลด PNG ได้) หรือกด "พิมพ์ QR (ทั้งหมด)" ด้านบนเพื่อพิมพ์ป้ายติดถาด/ห่อเครื่องมือเป็นชุด',
      'กด "ส่งออก CSV" ด้านขวาบนเพื่อดาวน์โหลดรายการอุปกรณ์และสถานะคลังปัจจุบันเป็นไฟล์ CSV ที่เปิดอ่านภาษาไทยใน Microsoft Excel ได้ทันที',
    ],
  },
  {
    id: 'manual-loans',
    number: '04',
    title: 'การติดตามสถานะยืม-คืนและรอบอบฆ่าเชื้อแบบเรียลไทม์',
    audience: 'เจ้าหน้าที่จ่ายกลาง · เจ้าหน้าที่ควบคุมเครื่อง Autoclave',
    summary:
      'ติดตามวงจรชีวิตเครื่องมือหมุนเวียนทุกชิ้นแบบเรียลไทม์ข้ามหน้าจอ ตั้งแต่จ่ายออกใช้งาน รับคืนรอล้าง นำเข้าเครื่อง Autoclave จนถึงผ่านการตรวจตัวชี้วัด CI/BI',
    steps: [
      'เลือกชื่อ "เจ้าหน้าที่ผู้ดำเนินการ" และ "เครื่องอบ (Autoclave #1 / #2)" ที่มุมขวาบนก่อนกดเปลี่ยนสถานะรายการ',
      'เมื่อหน่วยงานส่งคืนเครื่องมือใช้แล้ว กดปุ่ม "รับคืนรอล้าง" เพื่อย้ายสถานะจาก "กำลังใช้งานที่หน่วยงาน" เป็น "ส่งคืนแล้ว · รอล้างทำความสะอาด"',
      'เมื่อบรรจุห่อและนำเข้าเครื่องนึ่งฆ่าเชื้อ กด "เข้าเครื่อง Autoclave" เพื่อเปลี่ยนสถานะเป็น "กำลังอบฆ่าเชื้อ"',
      'หลังสิ้นสุดรอบอบและตรวจสอบตัวชี้วัดทางเคมี (CI) และชีวภาพ (BI) ผ่านเกณฑ์ กด "ผล CI/BI ผ่าน · คืนคลัง" เพื่อเพิ่มยอดพร้อมจ่าย สร้างรหัส Lot ใหม่ และคำนวณวันหมดอายุปราศจากเชื้อให้อัตโนมัติ',
    ],
  },
  {
    id: 'manual-traceability',
    number: '05',
    title: 'ระบบตรวจสอบย้อนกลับ (User Activity Log / Lot) และการประเมินค่าเสื่อมสภาพ',
    audience: 'หัวหน้าหน่วยจ่ายกลาง · คณะกรรมการ IC / ผู้บริหาร',
    summary:
      'ตรวจสอบย้อนกลับได้ทั้งระดับบุคคล (User Activity Log) และระดับ Lot การอบฆ่าเชื้อ พร้อมประเมินค่าเสื่อมราคาและสภาพเครื่องมือแพทย์อย่างโปร่งใส',
    steps: [
      'ในแท็บ "User Activity Log" สามารถกรองตามขั้นตอนงาน (ยืม-คืน, ปรับสต็อก, แลกเปลี่ยน, ประเมินค่าเสื่อม) และกรองตามรายชื่อเจ้าหน้าที่ผู้ดำเนินการได้',
      'ในแท็บ "ประวัติ Lot ปราศจากเชื้อ" ใช้สำหรับสืบค้นรหัส Lot, ผลการทดสอบ CI/BI และหน่วยงานที่รับอุปกรณ์ไปใช้งานกรณีเกิดเหตุไม่พึงประสงค์',
      'ในแท็บ "ประเมินค่าเสื่อมสภาพ" ระบบคำนวณค่าเสื่อมจากอายุใช้งานทางบัญชี (40%) ร่วมกับรอบการอบ Autoclave ที่ใช้งานจริง (60%) พร้อมแสดงมูลค่าตามบัญชีสุทธิ (Net Book Value)',
      'กด "บันทึกผลตรวจ" เพื่ออัปเดตเกรดสภาพเครื่องมือ (A=สมบูรณ์, B=ปกติ, C=ใกล้เสื่อมสภาพ, D=ชำรุด/รอจำหน่าย) และดาวน์โหลดรายงานเป็น CSV ได้จากมุมขวาบน',
    ],
  },
  {
    id: 'manual-backup',
    number: '06',
    title: 'แนวทางการสำรองข้อมูล (.json) และกู้คืนฐานข้อมูล',
    audience: 'ผู้ดูแลระบบ · หัวหน้าหน่วยจ่ายกลาง',
    summary:
      'ป้องกันข้อมูลสูญหายหรือเตรียมย้ายเครื่องคอมพิวเตอร์ด้วยการสำรองข้อมูลฐานข้อมูลทั้งหมดเป็นไฟล์ .json และกู้คืนได้ในคลิกเดียว',
    steps: [
      'แนะนำให้กด "ดาวน์โหลดไฟล์สำรอง (.json)" อย่างน้อยสัปดาห์ละ 1 ครั้ง หรือทุกสิ้นเดือนหลังปิดยอดรายงานประจำเดือน และเก็บไฟล์ไว้ในโฟลเดอร์สำรองหรือ Google Drive ของหน่วยงาน',
      'กรณีต้องการย้ายเครื่องหรือกู้คืนข้อมูลย้อนหลัง ให้เลือกไฟล์ .json ในส่วน "กู้คืนข้อมูลจากไฟล์สำรอง" ระบบจะตรวจสอบโครงสร้างและแสดงจำนวนรายการให้ตรวจทานก่อน',
      'เมื่อตรวจสอบถูกต้องแล้ว กด "ยืนยันกู้คืนข้อมูลเข้าสู่ระบบ" ระบบจะอัปเดตข้อมูลให้ทุกหน้าจอแบบเรียลไทม์ทันที พร้อมบันทึกประวัติการกู้คืนลงใน User Activity Log',
    ],
  },
];

export function BackupAndManualView({
  state,
  onStateUpdated,
}: BackupAndManualViewProps) {
  const [subTab, setSubTab] = useState<'backup' | 'manual'>('backup');
  const [operatorName, setOperatorName] = useState<string>(CSSD_STAFF_OPERATORS[2].name);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const [preview, setPreview] = useState<ParsedBackupPreview | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredManual = useMemo(() => {
    if (!manualQuery.trim()) return MANUAL_SECTIONS;
    const q = manualQuery.trim().toLowerCase();
    return MANUAL_SECTIONS.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.audience.toLowerCase().includes(q) ||
        s.steps.some((step) => step.toLowerCase().includes(q))
    );
  }, [manualQuery]);

  const handleDownloadBackup = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      const backupObj = buildJsonBackupEnvelope(state);
      const jsonStr = JSON.stringify(backupObj, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cssd-donphut-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setFeedback({
        type: 'success',
        message: 'ดาวน์โหลดไฟล์สำรองข้อมูล .json เรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถสร้างไฟล์สำรองข้อมูลได้',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    setPreview(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupEnvelope & Partial<CssdState>;
      const candidate = parsed?.data ? parsed.data : parsed;

      if (
        !candidate ||
        !Array.isArray(candidate.inventory) ||
        candidate.inventory.length === 0 ||
        !Array.isArray(candidate.units) ||
        !Array.isArray(candidate.slips) ||
        !Array.isArray(candidate.loans)
      ) {
        setFeedback({
          type: 'error',
          message: 'โครงสร้างไฟล์ .json ไม่ถูกต้อง กรุณาเลือกไฟล์สำรองจากระบบ CSSD ดอนพุด',
        });
        return;
      }

      setPreview({
        fileName: file.name,
        rawObject: parsed,
        exportedAt: parsed.exportedAt || candidate.lastUpdated,
        facility: parsed.facility,
        inventoryCount: candidate.inventory.length,
        slipsCount: candidate.slips.length,
        loansCount: candidate.loans.length,
        activityCount: Array.isArray(candidate.userActivityLogs)
          ? candidate.userActivityLogs.length
          : 0,
      });
    } catch {
      setFeedback({
        type: 'error',
        message: 'ไม่สามารถอ่านไฟล์ได้ กรุณาตรวจสอบว่าไฟล์เป็นรูปแบบ JSON ที่สมบูรณ์',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!preview) return;
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setFeedback({ type: 'error', message: 'กรุณาเข้าสู่ระบบด้วย Google Account ก่อนกู้คืนข้อมูล' });
      return;
    }
    setRestoring(true);
    setFeedback(null);
    try {
      await restoreJsonBackupFs(currentUser, state, preview.rawObject, operatorName);
      setPreview(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setFeedback({
        type: 'success',
        message: `กู้คืนข้อมูลจากไฟล์ ${preview.fileName} เข้าสู่ Firebase Firestore เรียบร้อยแล้ว (${preview.inventoryCount} รายการอุปกรณ์)`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถกู้คืนข้อมูลได้',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleResetSeed = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setFeedback({ type: 'error', message: 'กรุณาเข้าสู่ระบบด้วย Google Account ก่อนรีเซ็ตข้อมูล' });
      return;
    }
    setResetting(true);
    setFeedback(null);
    try {
      await resetSeedStateFs(currentUser, operatorName);
      setConfirmReset(false);
      setPreview(null);
      setFeedback({
        type: 'success',
        message: 'รีเซ็ตข้อมูลกลับสู่ชุดข้อมูลมาตรฐาน 60 รายการ รพ.ดอนพุด ใน Firebase Firestore เรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถรีเซ็ตข้อมูลได้',
      });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium text-slate-500">
            การบำรุงรักษาระบบและความต่อเนื่องในการให้บริการ · หน่วยจ่ายกลาง รพ.ดอนพุด
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            ระบบสำรองข้อมูล (.json) และคู่มือการใช้งานระบบ
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setSubTab('backup')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'backup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>สำรองและกู้คืน (.json)</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('manual')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'manual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>คู่มือการใช้งานระบบ</span>
            </button>
          </div>
        </div>
      </div>

      {subTab === 'backup' ? (
        <div className="space-y-6">
          {feedback && (
            <div
              className={`p-4 rounded-lg border flex items-center gap-2.5 text-sm font-medium ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Current Database Snapshot */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">รายการอุปกรณ์ในคลัง</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {state.inventory.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                เครือข่าย {state.units.length} หน่วยงาน
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">ใบรับ-ส่งแลกเปลี่ยนสะสม</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {state.slips.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">ใบงานในระบบ</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">รายการยืม-คืน & อบฆ่าเชื้อ</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {state.loans.length}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Lot Traceability {state.traceability.length} รายการ
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">User Activity Log</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {(state.userActivityLogs || []).length}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                อัปเดต {formatThaiDateTime(state.lastUpdated)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Export Backup Panel */}
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  1. สำรองข้อมูลทั้งระบบเป็นไฟล์ .json
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  ส่งออกฐานข้อมูลทั้งหมด (คลังอุปกรณ์ 60 รายการ, หน่วยงาน คปสอ.ดอนพุด, ใบรับ-ส่งแลกเปลี่ยน,
                  รายการยืม-คืน, ประวัติตรวจสอบย้อนกลับ, User Activity Log และสถิติรายเดือน) เพื่อเก็บรักษาภายนอก
                </p>
              </div>

              <div className="border-t border-slate-200 pt-4 flex items-center justify-between gap-4">
                <div className="text-xs text-slate-600 font-mono">
                  cssd-donphut-backup-{new Date().toISOString().slice(0, 10)}.json
                </div>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>{exporting ? 'กำลังส่งออก...' : 'ดาวน์โหลดไฟล์สำรอง (.json)'}</span>
                </button>
              </div>
            </section>

            {/* Import & Restore Panel */}
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  2. กู้คืนข้อมูลจากไฟล์สำรอง (.json)
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  เลือกไฟล์สำรอง .json ที่เคยดาวน์โหลดไว้เพื่อนำเข้าข้อมูลกลับสู่ระบบ
                  ระบบจะตรวจสอบความถูกต้องและแสดงสรุปจำนวนรายการให้ยืนยันก่อนเขียนทับข้อมูลปัจจุบัน
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    เจ้าหน้าที่ผู้ดำเนินการ
                  </label>
                  <select
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    {CSSD_STAFF_OPERATORS.map((op) => (
                      <option key={op.name} value={op.name}>
                        {op.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    เลือกไฟล์สำรอง (.json)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileSelect}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
                  />
                </div>
              </div>

              {preview && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-3">
                  <div className="text-xs font-semibold text-slate-900">
                    ตรวจสอบไฟล์สำรอง: {preview.fileName}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-600 font-mono tabular-nums">
                    <div>อุปกรณ์: {preview.inventoryCount}</div>
                    <div>ใบงาน: {preview.slipsCount}</div>
                    <div>ยืม-คืน: {preview.loansCount}</div>
                    <div>Activity: {preview.activityCount}</div>
                  </div>
                  {preview.exportedAt && (
                    <div className="text-xs text-slate-500">
                      วันที่สำรองข้อมูล: {formatThaiDateTime(preview.exportedAt)}
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPreview(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={handleConfirmRestore}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{restoring ? 'กำลังกู้คืน...' : 'ยืนยันกู้คืนข้อมูลเข้าสู่ระบบ'}</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Reset Seed Section */}
          <section className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                รีเซ็ตฐานข้อมูลกลับสู่ค่าเริ่มต้น (ชุดข้อมูลมาตรฐาน 60 รายการ รพ.ดอนพุด)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ใช้สำหรับการฝึกอบรมเจ้าหน้าที่หรือเริ่มต้นรอบข้อมูลใหม่ แนะนำให้สำรองไฟล์ .json ก่อนดำเนินการ
              </p>
            </div>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-md whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>รีเซ็ตข้อมูลตั้งต้น</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleResetSeed}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md disabled:opacity-50 whitespace-nowrap"
                >
                  {resetting ? 'กำลังรีเซ็ต...' : 'ยืนยันล้างข้อมูลและรีเซ็ต'}
                </button>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* User Manual Section */
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="ค้นหาหัวข้อหรือขั้นตอนในคู่มือ..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์คู่มือการใช้งาน (PDF)</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 space-y-8 print:border-0 print:p-0">
            <div className="border-b border-slate-200 pb-4">
              <div className="text-xs font-medium text-slate-500">
                หน่วยจ่ายกลาง โรงพยาบาลดอนพุด · เครือข่ายบริการสุขภาพ คปสอ.ดอนพุด
              </div>
              <h3 className="text-lg font-bold text-slate-900 mt-1">
                คู่มือการปฏิบัติงานระบบรับ-แลกเปลี่ยนและบริหารคลังอุปกรณ์ปราศจากเชื้อ
              </h3>
            </div>

            {filteredManual.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                ไม่พบหัวข้อคู่มือที่ตรงกับคำค้นหา
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredManual.map((section) => (
                  <article key={section.id} className="py-6 first:pt-0 last:pb-0 print-avoid-break">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                      <h4 className="text-base font-bold text-slate-900">
                        <span className="font-mono text-teal-700 mr-2">{section.number}.</span>
                        {section.title}
                      </h4>
                      <span className="text-xs text-slate-500 whitespace-nowrap">
                        กลุ่มผู้ใช้: {section.audience}
                      </span>
                    </div>

                    <p className="text-sm text-slate-600 mt-2 leading-relaxed max-w-4xl">
                      {section.summary}
                    </p>

                    <ol className="mt-3 space-y-2 text-sm text-slate-800 list-decimal list-inside">
                      {section.steps.map((step, idx) => (
                        <li key={idx} className="leading-relaxed pl-1">
                          {step}
                        </li>
                      ))}
                    </ol>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
