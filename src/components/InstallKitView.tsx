import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Container,
  Copy,
  Download,
  FileArchive,
  Globe,
  HardDriveDownload,
  Monitor,
  Printer,
  QrCode,
  Server,
  Terminal,
} from 'lucide-react';
import type { CssdState } from '../types/cssd';
import {
  buildConfigFromState,
  buildDockerCompose,
  buildDockerfile,
  buildInstallReadmeMd,
  buildLinuxInstallSh,
  buildSystemdService,
  buildVercelGuide,
  buildWindowsInstallBat,
  buildWindowsStartBat,
} from '../utils/installKitTemplates';

interface InstallKitViewProps {
  state: CssdState;
}

type DeployTargetMode = 'lan' | 'docker' | 'cloud';
type ScriptTab = 'windows' | 'linux' | 'docker' | 'vercel' | 'readme';

export function InstallKitView({ state }: InstallKitViewProps) {
  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const [subTab, setSubTab] = useState<'package' | 'facilities'>('package');
  const [deployMode, setDeployMode] = useState<DeployTargetMode>('lan');
  const [serverUrl, setServerUrl] = useState<string>('http://192.168.1.100:3000');
  const [port, setPort] = useState<number>(3000);
  const [scriptTab, setScriptTab] = useState<ScriptTab>('windows');
  const [downloading, setDownloading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [unitGroupFilter, setUnitGroupFilter] = useState<'all' | 'hospital' | 'subdistrict'>('all');

  const settings = state.systemSettings;
  const facilityName = settings?.facilityName || 'โรงพยาบาลดอนพุด';
  const departmentName = settings?.departmentName || 'หน่วยจ่ายกลาง (CSSD)';
  const networkName = settings?.networkName || 'เครือข่ายบริการสุขภาพ คปสอ.ดอนพุด';

  const handleModeChange = (mode: DeployTargetMode) => {
    setDeployMode(mode);
    if (mode === 'cloud') {
      setServerUrl(originUrl);
      setScriptTab('vercel');
    } else if (mode === 'docker') {
      setServerUrl(`http://192.168.1.100:${port}`);
      setScriptTab('docker');
    } else {
      setServerUrl(`http://192.168.1.100:${port}`);
      setScriptTab('windows');
    }
  };

  const config = useMemo(
    () => buildConfigFromState(settings, state.units, serverUrl || originUrl, port),
    [settings, state.units, serverUrl, originUrl, port]
  );

  const activeScriptContent = useMemo(() => {
    if (scriptTab === 'windows') {
      return `=== install-windows.bat ===\n${buildWindowsInstallBat(config)}\n=== start-windows.bat ===\n${buildWindowsStartBat(config)}`;
    }
    if (scriptTab === 'linux') {
      return `=== install-linux.sh ===\n${buildLinuxInstallSh(config)}\n=== cssd-donphut.service ===\n${buildSystemdService(config)}`;
    }
    if (scriptTab === 'docker') {
      return `=== docker-compose.yml ===\n${buildDockerCompose(config)}\n=== Dockerfile ===\n${buildDockerfile(config)}`;
    }
    if (scriptTab === 'vercel') {
      return buildVercelGuide(config);
    }
    return buildInstallReadmeMd(config);
  }, [scriptTab, config]);

  const filteredUnits = useMemo(() => {
    return state.units.filter((u) => {
      if (unitGroupFilter === 'hospital') return u.type === 'แผนกภายใน รพ.ดอนพุด';
      if (unitGroupFilter === 'subdistrict') return u.type === 'รพ.สต.';
      return true;
    });
  }, [state.units, unitGroupFilter]);

  useEffect(() => {
    let cancelled = false;
    async function generateAllUnitQrs() {
      const entries = await Promise.all(
        state.units.map(async (u) => {
          const unitUrl = `${config.serverUrl}/?unit=${encodeURIComponent(u.id)}`;
          const dataUrl = await QRCode.toDataURL(unitUrl, {
            width: 164,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0f172a', light: '#ffffff' },
          });
          return [u.id, dataUrl] as const;
        })
      );
      if (!cancelled) {
        setQrMap(Object.fromEntries(entries));
      }
    }
    generateAllUnitQrs().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [state.units, config.serverUrl]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadPackageZip = async () => {
    setDownloading(true);
    try {
      const qs = new URLSearchParams({
        serverUrl: config.serverUrl,
        port: String(config.port),
      });
      const res = await fetch(`/api/install-kit/package.zip?${qs.toString()}`);
      if (!res.ok) throw new Error('ไม่สามารถสร้างแพ็กเกจติดตั้งได้');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cssd-donphut-install-kit-${new Date().toISOString().slice(0, 10)}.zip`;
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div>
          <p className="text-xs font-medium text-slate-500">
            ชุดติดตั้งและส่งมอบระบบสู่การใช้งานจริง · {departmentName} {facilityName}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            ชุดติดตั้งระบบสำหรับหน่วยจ่ายกลางและสถานพยาบาลใน คปสอ.
          </h2>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('package')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === 'package'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileArchive className="w-3.5 h-3.5" />
            <span>ชุดติดตั้งเซิร์ฟเวอร์ (.zip)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('facilities')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === 'facilities'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>QR และลิงก์แจกสถานพยาบาล ({state.units.length})</span>
          </button>
        </div>
      </div>

      {/* Readiness Checklist Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 no-print">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">ฐานข้อมูลตั้งต้นที่จะแพ็กเข้าชุด</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
            {state.inventory.length} รายการ
          </div>
          <div className="text-xs text-emerald-700 flex items-center gap-1 mt-1">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>พร้อมบัญชีอุปกรณ์และค่าเสื่อม</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">สถานพยาบาลและแผนกในเครือข่าย</div>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
            {state.units.length} หน่วยงาน
          </div>
          <div className="text-xs text-slate-500 mt-1">
            สร้างลิงก์ตรง + QR Code ครบทุกหน่วย
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">สภาพแวดล้อมที่รองรับการติดตั้ง</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">
            Windows / Linux / Docker
          </div>
          <div className="text-xs text-slate-500 mt-1">
            ใช้ Node.js v20+ หรือ Docker Compose
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-500">ดาวน์โหลดชุดติดตั้งสำเร็จรูป</div>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPackageZip}
            className="mt-2 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors disabled:opacity-50"
          >
            <HardDriveDownload className="w-4 h-4 shrink-0" />
            <span>{downloading ? 'กำลังจัดเตรียม .zip...' : 'ดาวน์โหลดชุดติดตั้ง (.zip)'}</span>
          </button>
        </div>
      </div>

      {subTab === 'package' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Deployment Configurator */}
          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                1. กำหนดรูปแบบและที่อยู่เครื่องแม่ข่าย (Server Profile)
              </h3>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                ระบบจะนำค่าที่กำหนดไปสร้างสคริปต์ติดตั้ง (.bat / .sh / Docker), คู่มือ README และ QR Code ลิงก์เข้าใช้งานให้สอดคล้องกับเครือข่ายจริงของโรงพยาบาล
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleModeChange('lan')}
                className={`p-3 text-left rounded-md border transition-colors ${
                  deployMode === 'lan'
                    ? 'bg-teal-50 border-teal-300 text-teal-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Server className="w-4 h-4 mb-1.5" />
                <div className="text-xs font-semibold">เซิร์ฟเวอร์ LAN</div>
                <div className="text-[11px] opacity-80 mt-0.5">Windows / Linux</div>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('docker')}
                className={`p-3 text-left rounded-md border transition-colors ${
                  deployMode === 'docker'
                    ? 'bg-teal-50 border-teal-300 text-teal-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Container className="w-4 h-4 mb-1.5" />
                <div className="text-xs font-semibold">Docker Server</div>
                <div className="text-[11px] opacity-80 mt-0.5">Container พร้อมใช้</div>
              </button>

              <button
                type="button"
                onClick={() => handleModeChange('cloud')}
                className={`p-3 text-left rounded-md border transition-colors ${
                  deployMode === 'cloud'
                    ? 'bg-teal-50 border-teal-300 text-teal-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Globe className="w-4 h-4 mb-1.5" />
                <div className="text-xs font-semibold">URL ออนไลน์</div>
                <div className="text-[11px] opacity-80 mt-0.5">ใช้ผ่านอินเทอร์เน็ต</div>
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  URL ที่ใช้เข้าถึงระบบ (สำหรับแผนกและ รพ.สต. ใน คปสอ.)
                </label>
                <input
                  type="text"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="http://192.168.1.100:3000"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                  <span>ระบุ IP เครื่องแม่ข่ายในวง LAN หรือโดเมนของโรงพยาบาล</span>
                  <button
                    type="button"
                    onClick={() => setServerUrl(originUrl)}
                    className="text-teal-700 hover:text-teal-800 font-medium whitespace-nowrap"
                  >
                    ใช้ URL ปัจจุบัน
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  พอร์ตบริการ (Server Port)
                </label>
                <input
                  type="number"
                  min={80}
                  max={65535}
                  value={port}
                  onChange={(e) => {
                    const nextPort = Number(e.target.value) || 3000;
                    setPort(nextPort);
                    if (deployMode !== 'cloud') {
                      setServerUrl((prev) => {
                        try {
                          const u = new URL(prev);
                          u.port = String(nextPort);
                          return u.toString().replace(/\/+$/, '');
                        } catch {
                          return `http://192.168.1.100:${nextPort}`;
                        }
                      });
                    }
                  }}
                  className="w-36 px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md space-y-2 text-xs text-slate-700">
              <div className="font-semibold text-slate-900">รายการไฟล์ภายในแพ็กเกจ .zip ที่จะได้:</div>
              <ul className="space-y-1 list-disc list-inside text-slate-600">
                <li>ซอร์สโค้ดระบบ CSSD ฉบับสมบูรณ์พร้อม Express API และหน้าเว็บ React</li>
                <li>สคริปต์ติดตั้งอัตโนมัติ Windows (<span className="font-mono">install-windows.bat</span>, <span className="font-mono">start-windows.bat</span>)</li>
                <li>สคริปต์ Linux & Systemd (<span className="font-mono">install-linux.sh</span>, <span className="font-mono">cssd-donphut.service</span>)</li>
                <li>ไฟล์คอนเทนเนอร์ (<span className="font-mono">Dockerfile</span>, <span className="font-mono">docker-compose.yml</span>, <span className="font-mono">.env</span>)</li>
                <li>ข้อมูลฐานข้อมูลล่าสุด (<span className="font-mono">data/cssd-store.json</span>) พร้อม 60 รายการและ 10 หน่วยงาน</li>
                <li>คู่มือการติดตั้งภาษาไทย (<span className="font-mono">README-INSTALLATION.md</span>)</li>
              </ul>
            </div>

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadPackageZip}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'กำลังสร้างไฟล์ .zip...' : 'ดาวน์โหลดชุดติดตั้งฉบับสมบูรณ์ (.zip)'}</span>
            </button>
          </section>

          {/* Right: Live Script & Manual Preview */}
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-teal-700 shrink-0" />
                <h3 className="text-base font-semibold text-slate-900">
                  2. ตัวอย่างสคริปต์ติดตั้งและคู่มือในชุดแพ็กเกจ
                </h3>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                {(
                  [
                    ['windows', 'Windows (.bat)'],
                    ['linux', 'Linux (.sh)'],
                    ['docker', 'Docker'],
                    ['vercel', 'Vercel'],
                    ['readme', 'คู่มือติดตั้ง'],
                  ] as [ScriptTab, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setScriptTab(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      scriptTab === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 bg-slate-900 text-slate-100 relative">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-700 text-xs text-slate-400">
                <span className="flex items-center gap-1.5 font-mono">
                  <Monitor className="w-3.5 h-3.5" />
                  <span>{config.serverUrl}</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('script', activeScriptContent)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded border border-slate-700"
                >
                  {copiedKey === 'script' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>คัดลอกสคริปต์</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="text-xs font-mono leading-relaxed overflow-x-auto max-h-[460px] overflow-y-auto whitespace-pre-wrap">
                {activeScriptContent}
              </pre>
            </div>
          </section>
        </div>
      ) : (
        /* TAB 2: Facility Access Cards & Printable QR Handouts for CUP Units */
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                {(
                  [
                    ['all', `ทั้งหมด (${state.units.length})`],
                    ['hospital', 'แผนกภายใน รพ.'],
                    ['subdistrict', 'รพ.สต. เครือข่าย'],
                  ] as [typeof unitGroupFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setUnitGroupFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      unitGroupFilter === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 whitespace-nowrap">URL เป้าหมาย:</span>
                <input
                  type="text"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  className="w-60 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => setServerUrl(originUrl)}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                >
                  ใช้ลิงก์ปัจจุบัน
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>พิมพ์ชุด QR แจกสถานพยาบาล คปสอ. (A4)</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 print:border-0 print:p-0">
            <div className="border-b border-slate-200 pb-4 mb-6">
              <div className="text-xs font-medium text-slate-500">
                {departmentName} {facilityName} · {networkName}
              </div>
              <h3 className="text-lg font-bold text-slate-900 mt-1">
                บัตรทางลัด QR Code สำหรับเข้าใช้งานระบบรับ-แลกเปลี่ยนอุปกรณ์ปราศจากเชื้อ
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                สแกน QR Code ประจำหน่วยงานด้วยมือถือ แท็บเล็ต หรือเปิดลิงก์ในเบราว์เซอร์ เพื่อเข้าสู่แบบฟอร์มรับ-ส่งแลกเปลี่ยนที่ตั้งค่าหน่วยงานไว้ให้โดยอัตโนมัติ
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 print:grid-cols-2 gap-4">
              {filteredUnits.map((unit) => {
                const unitUrl = `${config.serverUrl}/?unit=${encodeURIComponent(unit.id)}`;
                const qrSrc = qrMap[unit.id];
                return (
                  <div
                    key={unit.id}
                    className="border border-slate-200 rounded-lg p-4 flex items-center gap-4 print-avoid-break"
                  >
                    <div className="w-24 h-24 shrink-0 border border-slate-200 rounded bg-white flex items-center justify-center p-1">
                      {qrSrc ? (
                        <img src={qrSrc} alt={`QR ${unit.name}`} className="w-full h-full object-contain" />
                      ) : (
                        <span className="text-[10px] text-slate-400">QR...</span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-teal-800 bg-teal-50 px-2 py-0.5 rounded">
                          {unit.code}
                        </span>
                        <span className="text-[11px] text-slate-500 truncate">{unit.type}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 truncate">{unit.name}</div>
                      <div className="text-xs text-slate-600 truncate">
                        ผู้ประสานงาน: {unit.contactPerson}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 break-all">
                        {unitUrl}
                      </div>

                      <div className="pt-1 no-print">
                        <button
                          type="button"
                          onClick={() => handleCopy(unit.id, unitUrl)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                        >
                          {copiedKey === unit.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>คัดลอกลิงก์แล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>คัดลอกลิงก์หน่วยงาน</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
