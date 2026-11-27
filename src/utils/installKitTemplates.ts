import type { ServiceUnit, SystemSettings } from '../types/cssd';

export interface InstallKitConfig {
  serverUrl: string;
  port: number;
  facilityName: string;
  departmentName: string;
  networkName: string;
  provinceLabel: string;
  units: ServiceUnit[];
}

export function buildWindowsInstallBat(cfg: InstallKitConfig): string {
  return `@echo off
chcp 65001 >nul
title ติดตั้งระบบ ${cfg.departmentName} ${cfg.facilityName}
echo ================================================================
echo   ชุดติดตั้งระบบรับ-แลกเปลี่ยนและคลังอุปกรณ์ปราศจากเชื้อ
echo   ${cfg.departmentName} ${cfg.facilityName} (${cfg.networkName})
echo ================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] ไม่พบ Node.js ในเครื่อง กรุณาติดตั้ง Node.js LTS (v20 ขึ้นไป) ก่อนดำเนินการ
  echo ดาวน์โหลดได้ที่ https://nodejs.org/
  pause
  exit /b 1
)

echo [1/4] กำลังตรวจสอบการตั้งค่าสภาพแวดล้อม (.env)...
if not exist ".env" (
  echo PORT=${cfg.port}> .env
  echo NODE_ENV=production>> .env
)

echo [2/4] กำลังติดตั้งไลบรารีที่จำเป็น (npm install)...
call npm install
if %errorlevel% neq 0 (
  echo [ERROR] ติดตั้งไลบรารีไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต
  pause
  exit /b 1
)

echo [3/4] กำลังคอมไพล์หน้าเว็บสำหรับใช้งานจริง (npm run build)...
call npm run build
if %errorlevel% neq 0 (
  echo [ERROR] คอมไพล์ระบบไม่สำเร็จ
  pause
  exit /b 1
)

echo [4/4] เปิดพอร์ต ${cfg.port} บน Windows Firewall สำหรับวง LAN (หากมีสิทธิ์ Admin)...
netsh advfirewall firewall add rule name="CSSD Don Phut Port ${cfg.port}" dir=in action=allow protocol=TCP localport=${cfg.port} >nul 2>nul

echo.
echo ================================================================
echo   ติดตั้งเสร็จสมบูรณ์!
echo   สามารถเปิดใช้งานระบบได้ทันทีโดยดับเบิลคลิกไฟล์ start-windows.bat
echo   URL สำหรับหน่วยงานในเครือข่าย: ${cfg.serverUrl}
echo ================================================================
pause
`;
}

export function buildWindowsStartBat(cfg: InstallKitConfig): string {
  return `@echo off
chcp 65001 >nul
title CSSD Server - ${cfg.facilityName} (Port ${cfg.port})
cd /d "%~dp0"
set NODE_ENV=production
set PORT=${cfg.port}
echo กำลังเปิดเซิร์ฟเวอร์ ${cfg.departmentName} ${cfg.facilityName} ที่พอร์ต ${cfg.port}...
echo เข้าใช้งานได้ที่: ${cfg.serverUrl}
echo (ห้ามปิดหน้าต่างนี้ระหว่างให้บริการ หรือติดตั้งเป็นบริการ Windows Service)
echo.
call npx tsx server.ts
pause
`;
}

export function buildLinuxInstallSh(cfg: InstallKitConfig): string {
  return `#!/usr/bin/env bash
set -euo pipefail

echo "================================================================"
echo "  ติดตั้งระบบ ${cfg.departmentName} ${cfg.facilityName}"
echo "  เครือข่าย: ${cfg.networkName} ${cfg.provinceLabel}"
echo "================================================================"

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] ไม่พบ Node.js กรุณาติดตั้ง Node.js v20+ ก่อนรันสคริปต์นี้"
  exit 1
fi

APP_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

if [ ! -f ".env" ]; then
  cat > .env <<EOF
PORT=${cfg.port}
NODE_ENV=production
EOF
fi

echo "[1/3] ติดตั้ง dependencies..."
npm install

echo "[2/3] สร้าง production build..."
npm run build

echo "[3/3] เตรียมเสร็จสมบูรณ์!"
echo "รันใช้งานทันทีด้วยคำสั่ง: NODE_ENV=production PORT=${cfg.port} npx tsx server.ts"
echo "หรือคัดลอกไฟล์ cssd-donphut.service ไปยัง /etc/systemd/system/ เพื่อรันอัตโนมัติ"
echo "URL เข้าใช้งานสำหรับ คปสอ.: ${cfg.serverUrl}"
`;
}

export function buildSystemdService(cfg: InstallKitConfig): string {
  return `[Unit]
Description=${cfg.departmentName} ${cfg.facilityName} (${cfg.networkName})
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/opt/cssd-donphut
Environment=NODE_ENV=production
Environment=PORT=${cfg.port}
ExecStart=/usr/bin/npx tsx server.ts
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
`;
}

export function buildDockerfile(cfg: InstallKitConfig): string {
  return `FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=${cfg.port}

EXPOSE ${cfg.port}

CMD ["npx", "tsx", "server.ts"]
`;
}

export function buildDockerCompose(cfg: InstallKitConfig): string {
  return `services:
  cssd-donphut:
    build: .
    container_name: cssd-donphut-server
    restart: unless-stopped
    ports:
      - "${cfg.port}:${cfg.port}"
    environment:
      - NODE_ENV=production
      - PORT=${cfg.port}
    volumes:
      - ./data:/app/data
`;
}

export function buildVercelGuide(cfg: InstallKitConfig): string {
  return `# การเผยแพร่ใช้งานผ่าน Vercel (${cfg.departmentName} ${cfg.facilityName})
ชุดไฟล์นี้เตรียม \`vercel.json\` และ Serverless API (\`api/index.ts\`) ไว้ให้พร้อมแล้ว

## วิธีที่ 1: เผยแพร่ผ่าน Vercel CLI (เร็วที่สุด)
1. แตกไฟล์ชุดติดตั้ง .zip ลงในเครื่อง
2. เปิด Terminal / PowerShell ในโฟลเดอร์ \`cssd-donphut-install-kit\`
3. รันคำสั่ง:
   npx vercel login
   npx vercel --prod

## วิธีที่ 2: เผยแพร่ผ่าน GitHub + Vercel Dashboard
1. อัปโหลดโค้ดขึ้น GitHub Repository ของหน่วยงาน
2. เข้าเว็บไซต์ https://vercel.com -> Add New Project -> เลือก Repository
3. Vercel จะอ่านค่าจาก \`vercel.json\` (Vite + Express API) อัตโนมัติ กด Deploy ได้ทันที

## หมายเหตุด้านการจัดเก็บข้อมูลบน Vercel
- บน Vercel Serverless จะเก็บข้อมูลชั่วคราวใน \`/tmp\` ซึ่งอาจรีเซ็ตเมื่อมีการ Cold Start หรือ Deploy ใหม่
- แนะนำให้สำรองข้อมูลผ่านเมนู **สำรองข้อมูลและคู่มือ (.json)** อย่างสม่ำเสมอ หรือติดตั้งบนเครื่องแม่ข่ายโรงพยาบาล (Windows/Linux/Docker) หากต้องการฐานข้อมูลถาวรในวง LAN
`;
}

export function buildInstallReadmeMd(cfg: InstallKitConfig): string {
  const unitLines = cfg.units
    .map(
      (u, idx) =>
        `| ${idx + 1} | ${u.code} | ${u.name} | ${u.type} | ${u.contactPerson} (${u.phone}) | \`${cfg.serverUrl}/?unit=${u.id}\` |`
    )
    .join('\n');

  return `# คู่มือชุดติดตั้งระบบรับ-แลกเปลี่ยนและบริหารคลังอุปกรณ์ปราศจากเชื้อ
**หน่วยงาน:** ${cfg.departmentName} ${cfg.facilityName} (${cfg.networkName} ${cfg.provinceLabel})  
**URL เซิร์ฟเวอร์เป้าหมาย:** ${cfg.serverUrl}  
**พอร์ตบริการ:** ${cfg.port}

---

## 1. ความต้องการของระบบ (เครื่องแม่ข่าย / เซิร์ฟเวอร์โรงพยาบาล)
- ระบบปฏิบัติการ: Windows 10/11, Windows Server 2019+, หรือ Ubuntu/Debian Linux 20.04+
- โปรแกรมพื้นฐาน: **Node.js v20 ขึ้นไป** (แนะนำ LTS) หรือ **Docker / Docker Compose**
- ฐานข้อมูล: จัดเก็บในไฟล์ \`data/cssd-store.json\` (แนบข้อมูลตั้งต้น 60 รายการและหน่วยงานล่าสุดมาให้ในชุดติดตั้งนี้แล้ว)

---

## 2. ขั้นตอนการติดตั้งแบบ Windows (เครื่องคอมพิวเตอร์ประจำหน่วยจ่ายกลาง)
1. แตกไฟล์ \`.zip\` นี้ลงในโฟลเดอร์ถาวร เช่น \`C:\\cssd-donphut\`
2. ดับเบิลคลิกไฟล์ **\`install-windows.bat\`** (ใช้เวลาประมาณ 1-2 นาทีในการติดตั้งและ Build ระบบ)
3. ดับเบิลคลิกไฟล์ **\`start-windows.bat\`** เพื่อเปิดระบบ
4. เปิดเบราว์เซอร์ (Chrome / Edge) ไปที่ \`http://localhost:${cfg.port}\` หรือ \`${cfg.serverUrl}\`

---

## 3. ขั้นตอนการติดตั้งแบบ Linux / Server (Ubuntu/Debian)
\`\`\`bash
sudo mkdir -p /opt/cssd-donphut
# คัดลอกไฟล์ทั้งหมดไปยัง /opt/cssd-donphut
cd /opt/cssd-donphut
chmod +x install-linux.sh
./install-linux.sh
\`\`\`
หากต้องการให้เปิดเครื่องแล้วทำงานอัตโนมัติ:
\`\`\`bash
sudo cp cssd-donphut.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cssd-donphut
\`\`\`

---

## 4. ขั้นตอนการติดตั้งแบบ Docker
\`\`\`bash
docker compose up -d --build
\`\`\`
ข้อมูลทั้งหมดจะถูกเก็บถาวรในโฟลเดอร์ \`./data\` (ไม่หายเมื่ออัปเดตหรือรีสตาร์ท Container)

---

## 5. การเผยแพร่ผ่าน Vercel (Cloud)
ไฟล์ \`vercel.json\` และ \`api/index.ts\` ถูกเตรียมไว้แล้วในชุดนี้ สามารถรัน \`npx vercel --prod\` หรือเชื่อม GitHub กับ Vercel ได้ทันที (หมายเหตุ: บน Vercel Serverless ข้อมูลใน \`/tmp\` เป็นข้อมูลชั่วคราว ควรสำรองไฟล์ \`.json\` สม่ำเสมอ)

---

## 6. ลิงก์เข้าใช้งานแยกตามสถานพยาบาลและแผนกในเครือข่าย คปสอ.
เมื่อเปิดลิงก์เฉพาะหน่วยงาน ระบบจะเปิดหน้าบันทึกใบรับ-ส่งแลกเปลี่ยนและเลือกหน่วยงานให้อัตโนมัติ

| ลำดับ | รหัส | ชื่อหน่วยงาน | ประเภท | ผู้ประสานงาน | ลิงก์เข้าใช้งานตรง |
|---:|:---:|---|---|---|---|
${unitLines}

---

## 6. การสำรองข้อมูลและการดูแลรักษา
- สำรองข้อมูลทุกสัปดาห์ผ่านเมนู **สำรองข้อมูลและคู่มือ -> ดาวน์โหลดไฟล์สำรอง (.json)** หรือสำรองโฟลเดอร์ \`data/cssd-store.json\`
- ตั้งค่าผู้ดูแลระบบหลัก ผู้ดูแลระบบสำรอง และค่ามาตรฐานต่าง ๆ ได้ที่เมนู **ตั้งค่าและมอบหมายสิทธิ์**
`;
}

export function buildConfigFromState(
  settings: SystemSettings | undefined,
  units: ServiceUnit[],
  serverUrl: string,
  port: number
): InstallKitConfig {
  return {
    serverUrl: serverUrl.replace(/\/+$/, ''),
    port: Math.max(80, Math.min(65535, Math.round(port) || 3000)),
    facilityName: settings?.facilityName || 'โรงพยาบาลดอนพุด',
    departmentName: settings?.departmentName || 'หน่วยจ่ายกลาง (CSSD)',
    networkName: settings?.networkName || 'เครือข่ายบริการสุขภาพ คปสอ.ดอนพุด',
    provinceLabel: settings?.provinceLabel || 'จ.สระบุรี',
    units,
  };
}
