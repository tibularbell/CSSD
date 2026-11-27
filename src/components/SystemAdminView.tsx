import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AdminDelegationRecord,
  AdminRoleType,
  CssdState,
  ServiceUnit,
  SystemSettings,
} from '../types/cssd';
import { CSSD_STAFF_OPERATORS, DEFAULT_SYSTEM_SETTINGS } from '../data/seedCatalog';
import { auth } from '../firebase/firebaseClient';
import {
  createAdminDelegationFs,
  createServiceUnitFs,
  deleteAdminDelegationFs,
  updateAdminDelegationFs,
  updateServiceUnitFs,
  updateSystemSettingsFs,
} from '../firebase/cssdFirestore';
import { formatThaiDateTime } from '../utils/depreciation';

interface SystemAdminViewProps {
  state: CssdState;
  onStateUpdated?: (nextState: CssdState) => void;
}

const ROLE_LABELS: Record<AdminRoleType, string> = {
  primary_admin: 'ผู้ดูแลระบบหลัก',
  deputy_admin: 'ผู้ดูแลระบบสำรอง/ปฏิบัติหน้าที่แทน',
  stock_supervisor: 'หัวหน้ากำกับคลังและสต็อก',
  autoclave_lead: 'ผู้ควบคุมเครื่อง Autoclave และ CI/BI',
  unit_coordinator: 'ผู้ประสานงานเครือข่าย รพ.สต.',
};

const PERMISSION_OPTIONS: { key: string; label: string }[] = [
  { key: 'manage_settings', label: 'แก้ไขการตั้งค่าระบบ' },
  { key: 'delegate_admins', label: 'มอบหมายสิทธิ์ผู้ดูแล' },
  { key: 'approve_stock', label: 'อนุมัติปรับยอดสต็อก' },
  { key: 'backup_restore', label: 'สำรองและกู้คืน .json' },
  { key: 'inspect_assets', label: 'ประเมินค่าเสื่อมและ CI/BI' },
  { key: 'manage_units', label: 'จัดการข้อมูลหน่วยงาน' },
];

const PERMISSION_LABEL_MAP = new Map(PERMISSION_OPTIONS.map((p) => [p.key, p.label]));

export function SystemAdminView({ state }: SystemAdminViewProps) {
  const [subTab, setSubTab] = useState<'delegation' | 'settings' | 'units'>('delegation');
  const [actorName, setActorName] = useState<string>(CSSD_STAFF_OPERATORS[2].name);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // --- Delegation state ---
  const delegations = state.adminDelegations || [];
  const [showDelegationModal, setShowDelegationModal] = useState(false);
  const [editingDelegation, setEditingDelegation] = useState<AdminDelegationRecord | null>(null);
  const [delStaffName, setDelStaffName] = useState('');
  const [delPosition, setDelPosition] = useState('');
  const [delRoleType, setDelRoleType] = useState<AdminRoleType>('deputy_admin');
  const [delScope, setDelScope] = useState('');
  const [delPermissions, setDelPermissions] = useState<string[]>(['approve_stock', 'backup_restore']);
  const [delEffectiveFrom, setDelEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [delEffectiveTo, setDelEffectiveTo] = useState('');
  const [delNote, setDelNote] = useState('');
  const [savingDelegation, setSavingDelegation] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // --- System settings form state ---
  const currentSettings = state.systemSettings || DEFAULT_SYSTEM_SETTINGS;
  const [settingsForm, setSettingsForm] = useState<SystemSettings>(currentSettings);
  const [newMachineName, setNewMachineName] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setSettingsForm(state.systemSettings || DEFAULT_SYSTEM_SETTINGS);
  }, [state.systemSettings]);

  // --- Service units edit/create state ---
  const [editingUnit, setEditingUnit] = useState<ServiceUnit | null>(null);
  const [showNewUnitModal, setShowNewUnitModal] = useState(false);
  const [unitForm, setUnitForm] = useState<{
    name: string;
    code: string;
    type: ServiceUnit['type'];
    contactPerson: string;
    phone: string;
  }>({
    name: '',
    code: '',
    type: 'แผนกภายใน รพ.ดอนพุด',
    contactPerson: '',
    phone: '',
  });
  const [savingUnit, setSavingUnit] = useState(false);

  const openCreateDelegation = () => {
    setEditingDelegation(null);
    setDelStaffName(CSSD_STAFF_OPERATORS[1].name);
    setDelPosition(CSSD_STAFF_OPERATORS[1].role);
    setDelRoleType('deputy_admin');
    setDelScope('ดูแลการรับ-ส่งแลกเปลี่ยน ปรับยอดสต็อก และตรวจสอบสถานะยืม-คืนประจำวัน');
    setDelPermissions(['approve_stock', 'backup_restore']);
    setDelEffectiveFrom(new Date().toISOString().slice(0, 10));
    setDelEffectiveTo('');
    setDelNote('');
    setShowDelegationModal(true);
  };

  const openEditDelegation = (rec: AdminDelegationRecord) => {
    setEditingDelegation(rec);
    setDelStaffName(rec.staffName);
    setDelPosition(rec.position);
    setDelRoleType(rec.roleType);
    setDelScope(rec.scope);
    setDelPermissions(rec.permissions || []);
    setDelEffectiveFrom(rec.effectiveFrom);
    setDelEffectiveTo(rec.effectiveTo || '');
    setDelNote(rec.note || '');
    setShowDelegationModal(true);
  };

  const togglePermission = (permKey: string) => {
    setDelPermissions((prev) =>
      prev.includes(permKey) ? prev.filter((p) => p !== permKey) : [...prev, permKey]
    );
  };

  const handleSaveDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setFeedback({ type: 'error', message: 'กรุณาเข้าสู่ระบบก่อนบันทึกข้อมูล' });
      return;
    }
    if (!delStaffName.trim()) {
      setFeedback({ type: 'error', message: 'กรุณาระบุชื่อเจ้าหน้าที่ผู้รับมอบหมาย' });
      return;
    }
    setSavingDelegation(true);
    setFeedback(null);
    try {
      const payload = {
        staffName: delStaffName.trim(),
        position: delPosition.trim() || 'เจ้าหน้าที่หน่วยจ่ายกลาง รพ.ดอนพุด',
        roleType: delRoleType,
        scope: delScope.trim(),
        permissions: delPermissions,
        delegatedBy: actorName,
        effectiveFrom: delEffectiveFrom,
        effectiveTo: delEffectiveTo,
        note: delNote.trim(),
        actorName,
      };
      if (editingDelegation) {
        await updateAdminDelegationFs(currentUser, state, editingDelegation.id, payload);
      } else {
        await createAdminDelegationFs(currentUser, state, payload);
      }
      setShowDelegationModal(false);
      setFeedback({
        type: 'success',
        message: editingDelegation
          ? `อัปเดตสิทธิ์การดูแลระบบของ ${delStaffName} เรียบร้อยแล้ว`
          : `มอบหมายการดูแลระบบให้ ${delStaffName} เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถบันทึกการมอบหมายได้',
      });
    } finally {
      setSavingDelegation(false);
    }
  };

  const handleToggleDelegationStatus = async (rec: AdminDelegationRecord) => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    setFeedback(null);
    try {
      const nextStatus = rec.status === 'active' ? 'paused' : 'active';
      await updateAdminDelegationFs(currentUser, state, rec.id, {
        status: nextStatus,
        actorName,
      });
      setFeedback({
        type: 'success',
        message:
          nextStatus === 'active'
            ? `เปิดใช้งานสิทธิ์ของ ${rec.staffName} แล้ว`
            : `ระงับสิทธิ์ชั่วคราวของ ${rec.staffName} แล้ว`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะสิทธิ์ได้',
      });
    }
  };

  const handleDeleteDelegation = async (id: string) => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    setFeedback(null);
    try {
      await deleteAdminDelegationFs(currentUser, state, id, actorName);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        message: 'เพิกถอนการมอบหมายผู้ดูแลระบบเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถเพิกถอนสิทธิ์ได้',
      });
    }
  };

  const handleAddMachine = () => {
    const trimmed = newMachineName.trim();
    if (!trimmed) return;
    if (settingsForm.autoclaveMachines.includes(trimmed)) {
      setNewMachineName('');
      return;
    }
    setSettingsForm((prev) => ({
      ...prev,
      autoclaveMachines: [...prev.autoclaveMachines, trimmed],
    }));
    setNewMachineName('');
  };

  const handleRemoveMachine = (machine: string) => {
    if (settingsForm.autoclaveMachines.length <= 1) {
      setFeedback({
        type: 'error',
        message: 'ต้องมีเครื่องอบ Autoclave ในระบบอย่างน้อย 1 เครื่อง',
      });
      return;
    }
    setSettingsForm((prev) => ({
      ...prev,
      autoclaveMachines: prev.autoclaveMachines.filter((m) => m !== machine),
    }));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setFeedback({ type: 'error', message: 'กรุณาเข้าสู่ระบบก่อนบันทึกการตั้งค่า' });
      return;
    }
    setSavingSettings(true);
    setFeedback(null);
    try {
      await updateSystemSettingsFs(currentUser, state, {
        ...settingsForm,
        actorName,
      });
      setFeedback({
        type: 'success',
        message: 'บันทึกข้อมูลการตั้งค่าระบบลง Firebase Firestore เรียบร้อยแล้ว และมีผลใช้งานทันที',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถบันทึกการตั้งค่าได้',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const openEditUnit = (unit: ServiceUnit) => {
    setEditingUnit(unit);
    setShowNewUnitModal(false);
    setUnitForm({
      name: unit.name,
      code: unit.code,
      type: unit.type,
      contactPerson: unit.contactPerson,
      phone: unit.phone,
    });
  };

  const openCreateUnit = () => {
    setEditingUnit(null);
    setShowNewUnitModal(true);
    setUnitForm({
      name: '',
      code: '',
      type: 'รพ.สต.',
      contactPerson: '',
      phone: '',
    });
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setFeedback({ type: 'error', message: 'กรุณาเข้าสู่ระบบก่อนบันทึกข้อมูลหน่วยงาน' });
      return;
    }
    if (!unitForm.name.trim() || !unitForm.code.trim()) {
      setFeedback({ type: 'error', message: 'กรุณาระบุชื่อหน่วยงานและรหัสหน่วยงาน' });
      return;
    }
    setSavingUnit(true);
    setFeedback(null);
    try {
      if (editingUnit) {
        await updateServiceUnitFs(currentUser, state, editingUnit.id, {
          ...unitForm,
          actorName,
        });
      } else {
        await createServiceUnitFs(currentUser, {
          ...unitForm,
          actorName,
        });
      }
      setEditingUnit(null);
      setShowNewUnitModal(false);
      setFeedback({
        type: 'success',
        message: editingUnit
          ? `แก้ไขข้อมูลหน่วยงาน ${unitForm.name} เรียบร้อยแล้ว`
          : `เพิ่มหน่วยงาน ${unitForm.name} เข้าสู่เครือข่ายเรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลหน่วยงานได้',
      });
    } finally {
      setSavingUnit(false);
    }
  };

  const activeDelegationsCount = delegations.filter((d) => d.status === 'active').length;
  const primaryAdmins = delegations.filter(
    (d) => d.roleType === 'primary_admin' && d.status === 'active'
  );

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs + Operator selector */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            การบริหารสิทธิ์เจ้าหน้าที่และค่ามาตรฐานกลาง · {currentSettings.departmentName} {currentSettings.facilityName}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            มอบหมายการดูแลระบบและแก้ไขข้อมูลการตั้งค่าระบบ
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <label htmlFor="admin-actor-select" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              ผู้ดำเนินการ:
            </label>
            <select
              id="admin-actor-select"
              value={actorName}
              onChange={(e) => setActorName(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {CSSD_STAFF_OPERATORS.map((op) => (
                <option key={op.name} value={op.name}>
                  {op.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setSubTab('delegation')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'delegation'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCog className="w-3.5 h-3.5" />
              <span>มอบหมายการดูแลระบบ</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('settings')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'settings'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>ตั้งค่ามาตรฐานระบบ</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('units')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'units'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>ข้อมูลหน่วยงาน ({state.units.length})</span>
            </button>
          </div>
        </div>
      </div>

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

      {/* TAB 1: DELEGATION */}
      {subTab === 'delegation' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">ผู้ดูแลระบบหลัก (Primary Admin)</div>
              <div className="mt-1.5 text-base font-bold text-slate-900 truncate">
                {primaryAdmins[0]?.staffName || currentSettings.headNurseName}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                กำกับดูแลการตั้งค่าและอนุมัติสิทธิ์ทั้งหมด
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="text-xs font-medium text-slate-500">ผู้รับมอบหมายที่ปฏิบัติงานอยู่</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-teal-800">
                {activeDelegationsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                จากทั้งหมด {delegations.length} รายชื่อในระบบ
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-500">เพิ่มการมอบหมายสิทธิ์</div>
                <div className="text-xs text-slate-600 mt-1">
                  แต่งตั้งผู้รับผิดชอบแทนหรือดูแลเฉพาะด้าน
                </div>
              </div>
              <button
                type="button"
                onClick={openCreateDelegation}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>มอบหมายผู้ดูแล</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  รายชื่อผู้ดูแลระบบและผู้รับมอบหมายสิทธิ์
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ทุกการเปลี่ยนแปลงสิทธิ์จะถูกบันทึกลงใน User Activity Log เพื่อการตรวจสอบย้อนกลับ
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-200">
              {delegations.map((rec) => (
                <div
                  key={rec.id}
                  className="p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-base font-semibold text-slate-900">
                        {rec.staffName}
                      </span>
                      <span className="px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-md">
                        {ROLE_LABELS[rec.roleType]}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md ${
                          rec.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>{rec.status === 'active' ? 'ปฏิบัติงาน' : 'ระงับชั่วคราว'}</span>
                      </span>
                    </div>

                    <div className="text-xs text-slate-600">{rec.position}</div>
                    <p className="text-sm text-slate-700 leading-relaxed">{rec.scope}</p>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {rec.permissions.map((p) => (
                        <span
                          key={p}
                          className="px-2 py-0.5 text-xs bg-white border border-slate-200 text-slate-700 rounded-md"
                        >
                          {PERMISSION_LABEL_MAP.get(p) || p}
                        </span>
                      ))}
                    </div>

                    <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                      <span>ผู้มอบหมาย: {rec.delegatedBy}</span>
                      <span>
                        มีผล: {rec.effectiveFrom}
                        {rec.effectiveTo ? ` ถึง ${rec.effectiveTo}` : ' (ต่อเนื่อง)'}
                      </span>
                      {rec.note && <span className="font-sans text-slate-500">หมายเหตุ: {rec.note}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleDelegationStatus(rec)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                    >
                      {rec.status === 'active' ? (
                        <>
                          <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                          <span>ระงับชั่วคราว</span>
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-3.5 h-3.5 text-emerald-600" />
                          <span>เปิดใช้งาน</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditDelegation(rec)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>แก้ไข</span>
                    </button>

                    {confirmDeleteId === rec.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded-md"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDelegation(rec.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md"
                        >
                          ยืนยันเพิกถอน
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rec.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>เพิกถอน</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SYSTEM SETTINGS */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Facility & Report Signatories */}
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  1. ข้อมูลหน่วยงานและผู้รับรองรายงานประจำเดือน
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ข้อมูลส่วนนี้จะแสดงบนแถบเมนูด้านข้างและหัวเอกสารรายงานสรุปประจำเดือน (PDF)
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ชื่อสถานพยาบาล
                  </label>
                  <input
                    type="text"
                    value={settingsForm.facilityName}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, facilityName: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ชื่อหน่วยงานหลัก
                  </label>
                  <input
                    type="text"
                    value={settingsForm.departmentName}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, departmentName: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    เครือข่ายบริการสุขภาพ
                  </label>
                  <input
                    type="text"
                    value={settingsForm.networkName}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, networkName: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    จังหวัด / พื้นที่
                  </label>
                  <input
                    type="text"
                    value={settingsForm.provinceLabel}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({ ...prev, provinceLabel: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  หัวหน้าหน่วยจ่ายกลาง (ผู้จัดทำรายงานเริ่มต้น)
                </label>
                <input
                  type="text"
                  value={settingsForm.headNurseName}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, headNurseName: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ผู้อำนวยการ / ประธาน คปสอ. (ผู้รับรองรายงานเริ่มต้น)
                </label>
                <input
                  type="text"
                  value={settingsForm.directorName}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, directorName: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </section>

            {/* Operational Parameters */}
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  2. ค่ามาตรฐานคลัง ยืม-คืน และอายุปราศจากเชื้อ
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  กำหนดระยะเวลาครบกำหนดคืนอัตโนมัติ เกณฑ์แจ้งเตือน และวันหมดอายุหลังการอบ Autoclave
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    ระยะเวลายืม-แลกมาตรฐาน (วัน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={settingsForm.defaultLoanDays}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        defaultLoanDays: Number(e.target.value) || 3,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    เกณฑ์แจ้งเตือนวิกฤต (% ของ Min Stock)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={95}
                    value={settingsForm.lowStockCriticalPercent}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        lowStockCriticalPercent: Number(e.target.value) || 60,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    อายุปราศจากเชื้อ: เซต/เครื่องมือ (วัน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={settingsForm.sterileExpiryInstrumentDays}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        sterileExpiryInstrumentDays: Number(e.target.value) || 30,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    อายุปราศจากเชื้อ: ผ้าและชุด (วัน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={settingsForm.sterileExpiryLinenDays}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        sterileExpiryLinenDays: Number(e.target.value) || 14,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    สัดส่วนสต็อกสำรองพยากรณ์ (%)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    value={settingsForm.safetyBufferPercent}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        safetyBufferPercent: Number(e.target.value) || 20,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    รอบแจ้งเตือนสำรองไฟล์ .json (วัน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={settingsForm.autoBackupReminderDays}
                    onChange={(e) =>
                      setSettingsForm((prev) => ({
                        ...prev,
                        autoBackupReminderDays: Number(e.target.value) || 7,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              {/* Autoclave Machine Registry */}
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <label className="block text-xs font-medium text-slate-700">
                  รายชื่อเครื่องอบฆ่าเชื้อ (Autoclave) ที่ใช้งาน
                </label>
                <div className="flex flex-wrap gap-2">
                  {settingsForm.autoclaveMachines.map((machine) => (
                    <span
                      key={machine}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-800 rounded-md"
                    >
                      <span>{machine}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveMachine(machine)}
                        className="text-slate-400 hover:text-red-600"
                        aria-label={`ลบ ${machine}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newMachineName}
                    onChange={(e) => setNewMachineName(e.target.value)}
                    placeholder="เช่น Autoclave #3 (Plasma)"
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                  <button
                    type="button"
                    onClick={handleAddMachine}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มเครื่อง</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              แก้ไขล่าสุด: {formatThaiDateTime(currentSettings.updatedAt)} · โดย {currentSettings.updatedBy}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSettingsForm(DEFAULT_SYSTEM_SETTINGS)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                โหลดค่ามาตรฐานเริ่มต้น
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{savingSettings ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าระบบ'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: SERVICE UNITS */}
      {subTab === 'units' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                รายชื่อหน่วยงานในเครือข่าย ({state.units.length} หน่วยงาน)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                แก้ไขชื่อผู้ประสานงาน เบอร์โทรศัพท์ หรือเพิ่มหน่วยงานใหม่ในเครือข่าย คปสอ.ดอนพุด
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateUnit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มหน่วยงานใหม่</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500 border-b border-slate-200">
                  <th className="px-6 py-3">รหัส</th>
                  <th className="px-4 py-3">ชื่อหน่วยงาน</th>
                  <th className="px-4 py-3">ประเภท</th>
                  <th className="px-4 py-3">ผู้ประสานงานหลัก</th>
                  <th className="px-4 py-3">เบอร์ติดต่อ</th>
                  <th className="px-6 py-3 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {state.units.map((unit) => (
                  <tr key={unit.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-700">
                      {unit.code}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{unit.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{unit.type}</td>
                    <td className="px-4 py-3 text-slate-700">{unit.contactPerson}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{unit.phone}</td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditUnit(unit)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>แก้ไข</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: DELEGATION CREATE/EDIT */}
      {showDelegationModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDelegation}
            className="bg-white border border-slate-200 rounded-lg max-w-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                {editingDelegation ? 'แก้ไขการมอบหมายผู้ดูแลระบบ' : 'มอบหมายผู้ดูแลระบบใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setShowDelegationModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ชื่อเจ้าหน้าที่ผู้รับมอบหมาย
                </label>
                <input
                  type="text"
                  value={delStaffName}
                  onChange={(e) => setDelStaffName(e.target.value)}
                  list="cssd-staff-presets"
                  placeholder="ระบุชื่อ-สกุลเจ้าหน้าที่"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <datalist id="cssd-staff-presets">
                  {CSSD_STAFF_OPERATORS.map((op) => (
                    <option key={op.name} value={op.name} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ตำแหน่ง / สังกัด
                </label>
                <input
                  type="text"
                  value={delPosition}
                  onChange={(e) => setDelPosition(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                บทบาทหน้าที่ที่มอบหมาย
              </label>
              <select
                value={delRoleType}
                onChange={(e) => setDelRoleType(e.target.value as AdminRoleType)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {(Object.keys(ROLE_LABELS) as AdminRoleType[]).map((roleKey) => (
                  <option key={roleKey} value={roleKey}>
                    {ROLE_LABELS[roleKey]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                ขอบเขตความรับผิดชอบ
              </label>
              <textarea
                rows={2}
                value={delScope}
                onChange={(e) => setDelScope(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                สิทธิ์การเข้าถึงและการจัดการ
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PERMISSION_OPTIONS.map((perm) => {
                  const checked = delPermissions.includes(perm.key);
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-center gap-2 px-3 py-2 text-xs rounded-md border cursor-pointer ${
                        checked
                          ? 'bg-teal-50 border-teal-300 text-teal-900 font-medium'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePermission(perm.key)}
                        className="accent-teal-700"
                      />
                      <span>{perm.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  วันที่เริ่มมีผล
                </label>
                <input
                  type="date"
                  value={delEffectiveFrom}
                  onChange={(e) => setDelEffectiveFrom(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  วันสิ้นสุด (เว้นว่างหากต่อเนื่อง)
                </label>
                <input
                  type="date"
                  value={delEffectiveTo}
                  onChange={(e) => setDelEffectiveTo(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                หมายเหตุเพิ่มเติม
              </label>
              <input
                type="text"
                value={delNote}
                onChange={(e) => setDelNote(e.target.value)}
                placeholder="เช่น ปฏิบัติหน้าที่แทนช่วงอบรม / เวรบ่าย"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDelegationModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={savingDelegation}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md disabled:opacity-50"
              >
                {savingDelegation ? 'กำลังบันทึก...' : 'บันทึกการมอบหมายสิทธิ์'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: SERVICE UNIT CREATE/EDIT */}
      {(editingUnit || showNewUnitModal) && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUnit}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                {editingUnit ? 'แก้ไขข้อมูลหน่วยงานเครือข่าย' : 'เพิ่มหน่วยงานเครือข่ายใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingUnit(null);
                  setShowNewUnitModal(false);
                }}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ชื่อหน่วยงาน
                </label>
                <input
                  type="text"
                  value={unitForm.name}
                  onChange={(e) => setUnitForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  รหัสหน่วย
                </label>
                <input
                  type="text"
                  value={unitForm.code}
                  onChange={(e) => setUnitForm((prev) => ({ ...prev, code: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                ประเภทหน่วยงาน
              </label>
              <select
                value={unitForm.type}
                onChange={(e) =>
                  setUnitForm((prev) => ({
                    ...prev,
                    type: e.target.value as ServiceUnit['type'],
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
              >
                <option value="แผนกภายใน รพ.ดอนพุด">แผนกภายใน รพ.ดอนพุด</option>
                <option value="รพ.สต.">รพ.สต.</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ผู้ประสานงานหลัก
                </label>
                <input
                  type="text"
                  value={unitForm.contactPerson}
                  onChange={(e) =>
                    setUnitForm((prev) => ({ ...prev, contactPerson: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  เบอร์โทรศัพท์
                </label>
                <input
                  type="text"
                  value={unitForm.phone}
                  onChange={(e) => setUnitForm((prev) => ({ ...prev, phone: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingUnit(null);
                  setShowNewUnitModal(false);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={savingUnit}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md disabled:opacity-50"
              >
                {savingUnit ? 'กำลังบันทึก...' : 'บันทึกข้อมูลหน่วยงาน'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
