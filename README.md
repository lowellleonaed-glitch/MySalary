# 💼 SalaryHub — ระบบบันทึกรายรับ-รายจ่ายเงินเดือน & PWA

> เว็บแอปพลิเคชันจัดการเงินเดือน บันทึกกะและโอทีรอบ 16-15 ติดตามรายจ่าย และคำนวณภาษี ภ.ง.ด.91 แบบ Client-Side 100% พร้อมรองรับ PWA ออฟไลน์

---

## ✨ ไฮไลท์ฟีเจอร์เด่น (Key Features)

- 💰 **คำนวณเงินเดือนแม่นยำ:** คำนวณฐานเงินเดือน, ค่าจ้างรายวัน, ค่ากะดึก, ค่าล่วงเวลา (OT 1.5x), ค่าอาหารเช้า, ค่าเดินทาง, เบี้ยขยัน, ค่าเป้าหมาย และค่าอาหารโอที
- 🌓 **รองรับการลาครึ่งวัน (Half-Day Leave):** หักค่าจ้างฐาน 50% แต่ยังได้รับเบี้ยเลี้ยงเดินทางและอาหารเช้าครบถ้วนตามระเบียบ
- 📅 **ปฏิทินบันทึกกะ/OT รอบตัดวิก 16-15 (Pay Period Auto-Sync):** คำนวณรอบวิกอัตโนมัติตามวันที่จริง พร้อมปุ่มบันทึกและซิงก์เข้าสูตรคำนวณทันที
- 🛡️ **คำนวณประกันสังคม & ภาษี ภ.ง.ด.91:** ตัดประกันสังคมตามเพดาน และประมาณการภาษีเงินได้บุคคลธรรมดาแบบขั้นบันได (Progressive Tax)
- 📊 **บันทึกรายจ่าย & กราฟสรุปรายรับ-รายจ่าย (Expense Tracker):** แยกหมวดหมู่ค่าใช้จ่าย พร้อมกราฟวงกลมสัดส่วนรายจ่ายและกราฟแท่งเปรียบเทียบรายรับ-รายจ่าย-คงเหลือสุทธิ
- 📱 **PWA & Offline Ready:** ติดตั้งลงบนมือถือแบบ App ได้ และใช้งานได้โดยไม่ต้องต่อเน็ต
- 🔒 **PIN Lock Screen:** ล็อกหน้าจอด้วยรหัส PIN (SHA-256) และระบบ Auto-Lock ป้องกันผู้อื่นแอบดูข้อมูลเงินเดือน
- 💾 **Privacy-First:** ข้อมูลทั้งหมดเก็บใน `localStorage` ของเครื่องผู้ใช้ ไม่มีการส่งข้อมูลขึ้น Cloud ภายนอก

---

## 🚀 เริ่มต้นใช้งานในเครื่อง (Quick Start)

### ความต้องการของระบบ:
- [Node.js](https://nodejs.org/) (เวอร์ชัน 16 ขึ้นไป)

### คำสั่งสำหรับรันโปรเจกต์:
```bash
# รัน Local Development Server
npm run dev
# หรือ
npm start
```
เปิดใช้งานผ่านบราวเซอร์ที่: **http://localhost:3000**

### คำสั่งสำหรับรันการทดสอบ (Automated Tests):
```bash
npm test          # ชุดหลัก 6 ชุด
npm run test:all  # ครบทั้ง 10 ชุด (รวม regression เฉพาะทาง)
```

---

## 📁 โครงสร้างโปรเจกต์ (Project Structure)

```
.
├── index.html                   # โครงสร้างหน้าเว็บหลัก (Tabs, Modals, PIN Overlay)
├── app.js                       # Logic หลักของระบบ (State, Payroll, Calendar, Storage)
├── style.css                    # สไตล์ดีไซน์ (Glassmorphism, Dark/Light Mode, Mobile Responsive)
├── sw.js                        # Service Worker รองรับ Offline PWA
├── manifest.json                # PWA App Configuration
├── package.json                 # คำสั่ง scripts สำหรับ dev & test
├── icons/                       # ไอคอนและ Launch screens
├── scripts/                     # สคริปต์เสริมสำหรับ build www และเจนเนอเรตไอคอน
├── www/                         # เอาต์พุต Capacitor ที่ build จาก root ด้วย npm run build
├── tests/                       # ชุดทดสอบ Regression & Unit tests ทั้งหมด
├── data/                        # ข้อมูลและไฟล์ Excel สำหรับอ้างอิง
└── docs/                        # เอกสาร Design Specs, Plans และ HANDOVER.md
```

---

## 📖 เอกสารส่งต่องานสำหรับผู้พัฒนาต่อ (Handover Guide)

สำหรับนักพัฒนาที่รับช่วงต่อในการดูแลหรือพัฒนาฟีเจอร์เพิ่มเติม สามารถอ่านรายละเอียดของ:
- กฎทางธุรกิจและสูตรคำนวณเงินเดือนทุกตัว (Business Rules)
- Data Schema ใน LocalStorage
- แผนงานและสิ่งที่ควรทำต่อ (Roadmap & Next Steps)

ได้ที่ไฟล์ **[HANDOVER.md](file:///d:/Project/เงินเดือน/docs/HANDOVER.md)**
