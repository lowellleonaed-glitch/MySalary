# 📋 เอกสารส่งมอบงานและคู่มือพัฒนาต่อ (Developer Handover Guide)
**โครงการ:** SalaryHub (ระบบบันทึกและคำนวณรายรับ-รายจ่ายเงินเดือน & กะ/OT/ภาษี/PWA)  
**วันที่จัดทำ:** สิงหาคม 2569 (August 2026)  
**เวอร์ชัน:** 1.0.0  
**สถานะโปรเจกต์:** พร้อมใช้งาน (Production Ready) & มีชุดทดสอบ Regression ครอบคลุม  

---

## 🎯 1. ภาพรวมของโปรเจกต์ (Project Overview)

**SalaryHub** คือเว็บแอปพลิเคชัน Single Page Application (SPA) ที่ทำงานแบบ **Client-Side เป็นหลัก** โดยข้อมูลเงินเดือน/รายจ่าย/ประวัติ/คำตอบ OT เก็บใน `localStorage` ของเครื่องและใช้ได้แบบออฟไลน์ (PWA) ส่วน Web Push แจ้งเตือนนอกแอปเป็นฟีเจอร์เสริมแบบ opt-in ที่มี Vercel Serverless Functions + private Blob สำหรับเก็บเฉพาะข้อมูล push subscription/เวลา/timezone เท่านั้น

### วัตถุประสงค์หลักของระบบ:
1. **คำนวณรายรับเงินเดือนแบบละเอียด:** รองรับฐานเงินเดือน, อัตราจ้างรายวัน, ค่ากะดึก, ค่าล่วงเวลา (OT 1.5 เท่า / ชม.), ค่าอาหารเช้า, ค่าเดินทาง/น้ำมัน, เบี้ยขยัน, ค่าเป้าหมาย และค่าอาหารโอที
2. **รองรับรอบเงินเดือนแบบ 16 ถึง 15 (Pay Period Auto-Sync):** มีระบบปฏิทินบันทึกกะ/OT รายวัน ที่ผูกกับรอบตัดวิก 16 ของเดือนก่อน - 15 ของเดือนปัจจุบัน พร้อมปุ่มซิงก์ข้อมูลเข้าสูตรคำนวณอัตโนมัติ
3. **คำนวณการลาครึ่งวัน (Half-Day Leave):** หักฐานเงินเดือนครึ่งวัน แต่ยังได้รับค่าอาหารเช้าและค่าเดินทางเต็มวันตามระเบียบบริษัท (ไม่ได้รับค่าเป้าหมายและค่าอาหารโอที)
4. **คำนวณหักประกันสังคม & ภาษี ภ.ง.ด.91:** คำนวณประกันสังคมตามเพดาน และประมาณการภาษีเงินได้บุคคลธรรมดาแบบขั้นบันได (Progressive Tax Brackets)
5. **บันทึกรายจ่ายและวิเคราะห์สัดส่วนค่าใช้จ่าย:** บันทึกค่าใช้จ่ายแยกหมวดหมู่ ติดตามสัดส่วนเงินคงเหลือ และสรุปรายรับ-รายจ่ายประจำเดือน *(หมายเหตุ: ฟีเจอร์ Savings Goal Tracker เดิมถูกถอดออกแล้ว)*
6. **ความปลอดภัย & ความเป็นส่วนตัว (Privacy & PIN Lock):** ล็อกหน้าจอด้วยรหัส PIN (SHA-256 Hashing) พร้อมระบบ Auto-Lock และเก็บข้อมูลเงินเดือน/รายจ่าย/ประวัติ/คำตอบ OT ทั้งหมดใน `localStorage` ฝั่งผู้ใช้ ไม่ส่งข้อมูลเหล่านี้ขึ้นเซิร์ฟเวอร์ภายนอก; เฉพาะผู้ใช้ที่ opt-in Web Push เท่านั้นที่มีการส่งข้อมูลการสมัครรับแจ้งเตือน (endpoint + keys), เวลาแจ้งเตือน, timezone และสถานะไปยัง Vercel

---

## 🏗️ 2. โครงสร้างไฟล์และสถาปัตยกรรมระบบ (File Structure & Architecture)

```
salaryhub/
├── index.html                   # ไฟล์หน้าจอหลัก (SPA Tabs, Modals, PIN Overlay, Responsive Layout)
├── app.js                       # Logic หลักของระบบ (State Management, Payroll Engine, UI Binding, Storage)
├── style.css                    # CSS Design System (Dark/Light Theme, Responsive, Animations, Glassmorphism)
├── sw.js                        # Service Worker สำหรับ Caching ไฟล์, Offline PWA, Push Notification และ Notification Click
├── api/push/                    # Vercel Serverless Functions: public-key, subscribe, unsubscribe, resubscribe, test, dispatch
├── lib/push.js                  # Validation, private Vercel Blob store และ handler logic ของ Web Push
├── .github/workflows/           # GitHub Actions scheduler (push-dispatch.yml ยิง dispatch ทุก 15 นาที)
├── manifest.json                # PWA Manifest (Icons, Theme Colors, Standalone display)
├── package.json                 # Scripts (dev/test) และ dependencies (web-push, @vercel/blob)
│
├── icons/                       # ไอคอน PWA ทุกขนาด (192x192, 512x512, apple-touch-icon, svg)
│   ├── icon.svg
│   ├── icon-192.png
│   ├── icon-512.png
│   └── apple-touch-icon.png
├── scripts/                     # Scripts สำหรับ Generate PWA Icons
│   ├── generate-icons.js
│   └── generate-icons.py
│
├── docs/                        # เอกสาร Design Spec, Plans และ HANDOVER.md
│   ├── HANDOVER.md
│   └── superpowers/
│       ├── specs/               # ข้อกำหนดการออกแบบระบบ
│       └── plans/               # แผนการพัฒนาแบบละเอียด
│
├── data/                        # ข้อมูลและไฟล์ Excel สำหรับอ้างอิง
│   ├── excel_data.txt           # ข้อมูลตัวอย่างสำหรับอ้างอิงสูตรคำนวณ
│   └── เงินเดือน.xlsx          # ไฟล์ Excel ต้นฉบับที่ใช้ถอดสูตรคำนวณเงินเดือน
│
└── tests/                       # ชุดทดสอบ Automated Tests (11 ชุด; npm test รัน 7, npm run test:all รันครบ 11)
    ├── phase1-regression.test.js
    ├── phase2-regression.test.js
    ├── phase2-dataflow.test.js
    ├── phase3-regression.test.js
    ├── phase3-dataflow.test.js
    ├── delete-expense-regression.test.js
    ├── expense-input-focus-regression.test.js
    ├── pwa-pin-regression.test.js
    ├── new-features.test.js
    ├── salary-ui-regression.test.js
    └── web-push.test.js
```

---

## ⚙️ 3. เทคโนโลยีที่ใช้ (Tech Stack)

| ส่วนประกอบ | เทคโนโลยีที่เลือกใช้ | รายละเอียด |
| :--- | :--- | :--- |
| **Core Frontend** | HTML5, Vanilla JavaScript (ES6+), CSS3 | ทำงานเร็ว โหลดไว ไม่มี overhead จาก framework |
| **Icons** | Lucide Icons (CDN) | ไอคอนมินิมอล โมเดิร์น คมชัด |
| **Chart Library** | Chart.js (CDN) | ดังกราฟแท่งและกราฟโดนัทแสดงสัดส่วนรายรับ-รายจ่าย |
| **Offline / PWA** | Service Worker + Cache API | รองรับการทำงานแบบออฟไลน์ และติดตั้งลงหน้าโฮม |
| **Outside-App Push** | Web Push (VAPID) ผ่าน `web-push`, Vercel Serverless Functions, `@vercel/blob` (private JSON store) | แจ้งเตือนนอกแอปเมื่อผู้ใช้ opt-in; เก็บเฉพาะ push subscription/เวลา/timezone ไม่เก็บข้อมูลเงินเดือนบนเซิร์ฟเวอร์ |
| **Scheduler** | GitHub Actions (`schedule` cron `*/15 * * * *` + `workflow_dispatch`) | เรียก `/api/push/dispatch` ด้วย Bearer secret (Vercel Hobby cron รันราย 15 นาทีไม่ได้) |
| **Security** | Web Crypto API (SHA-256 Hashing) | ใช้ Hash รหัสผ่าน PIN ก่อนเก็บลง LocalStorage |
| **Testing** | Node.js Built-in Test Assertions | ไม่ต้องลง test runner ภายนอก รันผ่าน `node <test-file>` ได้ทันที |

---

## 🚀 4. วิธีการเริ่มโปรเจกต์และรันในเครื่อง (Getting Started)

### ความต้องการพื้นฐาน:
- ติดตั้ง **Node.js** (เวอร์ชัน 16 ขึ้นไป)

### ขั้นตอนการรัน Development Server:
```bash
# 1. ติดตั้ง dependencies (หรือใช้ npx ได้โดยตรง)
npm install

# 2. รัน Local Development Server
npm run dev
# หรือ
npm start
```
เปิดบราวเซอร์ที่: `http://localhost:3000`

### ขั้นตอนการรันชุดทดสอบ (Automated Regression Tests):
```bash
npm test          # ชุดหลัก 7 ชุด
npm run test:all  # ครบทั้ง 11 ชุด (รวม regression เฉพาะทาง)
```
*ระบบจะรันการตรวจสอบสูตรคำนวณเงินเดือน, ปฏิทินรอบ 16-15, การลาครึ่งวัน, ระบบล็อก PIN, PWA Manifest, Salary UI, Web Push API/validation/dispatch/SW และการลบข้อมูลประวัติ*

### Web Push (ไม่บังคับ สำหรับ Production บน Vercel):
- ต้องตั้ง env บน Vercel: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_DISPATCH_SECRET`, `BLOB_READ_WRITE_TOKEN` (private Blob store) และตั้ง GitHub Actions secret `PUSH_DISPATCH_SECRET` ให้ตรงกัน
- Client ขอ public key จาก `GET /api/push/public-key`, ขออนุญาต Notification จาก click ของผู้ใช้, subscribe แล้ว POST `/api/push/subscribe`; ปิดด้วย `/api/push/unsubscribe`; ทดสอบด้วย `/api/push/test`; เปลี่ยนเวลาขณะเปิดอยู่ POST subscribe ซ้ำ; เปิดแอป/กลับเข้าแอป (`visibilitychange`) และ `online` จะ reconcile subscription เดิมกับ server + retry pending opt-out outbox (ถ้า sync ล้มเหลวแสดงสถานะรอซิงก์); ถ้าทดสอบได้ 404 จะพยายาม sync ใหม่; ทุกปุ่มมี busy lock กันคลิกซ้อน, API call มี timeout, disable await browser cleanup แบบมี timeout (1.5 วินาที) แล้วส่ง unsubscribe ทั้ง stored endpoint และ endpoint ของ browser subscription ปัจจุบัน; ถ้า save local ล้มหลัง subscribe สำเร็จจะ rollback ทั้ง server และ browser
- Endpoint-change safety: SW `postMessage({ type: "salaryhub-push-endpoint-changed", oldEndpoint, endpoint })` increments `pushActionSeq` to cancel any in-flight reconcile/sync, saves the new endpoint, and schedules a fresh reconcile; every save point checks seq/current endpoint so stale responses never overwrite the newer endpoint; stale reconcile/sync does not unsubscribe the old endpoint itself (would revoke the new one via server lineage). If saving the new endpoint to localStorage fails, in-memory keeps B, `pushSyncPending = true` shows the pending-sync status, and a toast warns that reload may show the previous state.
- Stored-vs-browser endpoint rotation: when the stored endpoint A differs from the browser's current subscription B during reconcile/sync (for example SW `pushsubscriptionchange` failed before server resubscribe), the client first calls `POST /api/push/resubscribe { oldEndpoint: A, subscription }` so the server rotates A→B instead of creating a duplicate record B while A stays enabled. On 200 it saves B (time sync then refreshes schedule with `/api/push/subscribe` on B); on 404/410 it falls back to `/api/push/subscribe` (on 410 it first calls `/api/push/unsubscribe` for leftover old A); on 409 (server has both A and B) it first subscribes B to refresh schedule and clear tombstone/lineage pointing into B, then best-effort unsubscribes leftover A (if that fails A goes to pending outbox), and saves B; on other failures (network/5xx) it does not create B and keeps pending sync state for retry. Test button uses the same rotation request before saving a browser endpoint B over stored A, so tapping test cannot create a duplicate B while A stays active. Disable checks both `savePushLocalState` and `persistPushPendingUnsubs` results: if localStorage fails it keeps pending endpoints in memory for session retry, still sends server unsubscribe, and shows a toast that local status was not saved. Enable/disable/flush share one busy mutex + promise queue: enable while a pending opt-out exists first flushes unsubscribes for old endpoints (buttons disabled while busy) and only subscribes B after that succeeds; if flush fails it does not subscribe B and keeps the pending-opt-out status; visibility/init reconcile runs after the flush completes.
- Pending opt-out outbox: ถ้า POST unsubscribe ล้มเหลว (ไม่ใช่ 200/404) หรือ persist outbox ล้มเหลว จะเก็บ endpoint ไว้ในรายการ `pushPendingUnsubs` (พยายามเก็บใน localStorage คีย์ `salary_hub_push_pending_unsubs`) แสดงสถานะ "รอซิงก์การปิด" ไม่ toast ว่าปิดสมบูรณ์ และ retry ตอน init/`online`/`visibilitychange` แม้ Push ถูกปิด; เคลียร์เมื่อ server ตอบ ok หรือ 404 เท่านั้น
- Service Worker (`salaryhub-v67`) มี `push`, `notificationclick`, fetch ข้ามทุก `/api/` และ `pushsubscriptionchange` ซึ่งขอ public key ใหม่แล้ว POST `/api/push/resubscribe` (`{ oldEndpoint, subscription }`) เพื่อย้าย record เดิมไปยัง endpoint ใหม่; เมื่อ resubscribe สำเร็จจะ `postMessage({ type: "salaryhub-push-endpoint-changed", oldEndpoint, endpoint })` ให้หน้าต่างที่เปิดอยู่เพื่ออัปเดต endpoint ใน localStorage (ถ้า Push ยังเปิดอยู่); `push` handler ส่ง `showNotification(title, { body, icon: './icon-192.png', badge: './icon-192.png', tag: 'salaryhub-ot-reminder', data: { url: './' }, vibrate: [200, 100, 200] })` คง keys เดิมและเพิ่ม `vibrate`
- Light-mode OT prompt modal (`#otPromptModal` only): `style.css` overrides `[data-theme="light"] #otPromptModal...` ให้การ์ด `.ot-prompt-modal-content` ขาวสะอาด `#ffffff` + border `#e2e8f0` + shadow นุ่ม, backdrop `rgba(15, 23, 42, 0.52)`, title `#0f172a`, desc `#475569`, date badge `#f1f5f9`/`#e2e8f0`/`#334155`, close `#f1f5f9`/`#475569` hover `#e2e8f0`, clock badge `#eff6ff→#dbeafe`/border `#bfdbfe`/icon `#005bb5`, confirm blue `#0066cc→#0052a3` (hover `#005bb5→#004a94`), skip `#f8fafc`/border `#7b8794`/text `#0f172a` hover `#f1f5f9`/border `#64748b`, later `#475569` hover `#0f172a`; dark mode/other modals untouched; contrast ตัวหนังสือผ่าน WCAG AA ≥4.5 และขอบปุ่ม skip rest/hover ผ่าน non-text ≥3:1 กับพื้น `#ffffff`/`#f8fafc`/`#f1f5f9` (คำนวณในเทสต์)
- การสั่นเตือน OT (feature 2026-12-17): `app.js` มี `OT_PROMPT_VIBRATION_PATTERN = [200, 100, 200]`, `vibrateOtPrompt()` และ `stopOtPromptVibration()` เรียก `navigator.vibrate` แบบ defensive (ตรวจมีฟังก์ชัน + try/catch); `openOtPromptModal()` สั่นเฉพาะตอนเปลี่ยนจากปิดเป็นเปิดและ `!state.isLocked` (ปุ่มทดสอบ `openOtPromptModal(true)` จึงสั่นด้วย) ทำให้ `checkDailyOtPrompt()` ที่เรียกซ้ำทุก ~30 วิขณะ modal เปิดค้างไม่สั่นซ้ำ; `closeOtPromptModal()` เรียก `navigator.vibrate(0)` และถูกเรียกจาก answer/snooze; ไม่สั่นเมื่อ reminder ปิด/ก่อนเวลา/ตอบแล้ว/snooze/ล็อก PIN. `sw.js` push handler เพิ่ม `vibrate: [200, 100, 200]` ใน `showNotification` โดยคง title/body/icon/badge/tag/data/notificationclick เดิม. ข้อจำกัดการสั่น: (1) in-app ใช้ Vibration API ผ่าน `navigator.vibrate` ใช้ได้ตามเบราว์เซอร์ที่รองรับ (เช่น Chrome/Android ที่รองรับ; Safari/iOS ไม่รองรับ) (2) notification `options.vibrate` เป็น best-effort/legacy ตามระบบและ notification channel ของอุปกรณ์ — Android 8+ ระบบ/channel เป็นตัวควบคุมการสั่น ค่าอาจไม่มีผล; desktop ไม่มีฮาร์ดแวร์สั่น; iPhone อาศัยการตั้งค่าการแจ้งเตือนของเครื่องเมื่อมี push เข้ามา; ต้องมีอินเทอร์เน็ต
- การจำเดือนที่เปิด/เลือก (bugfix 2026-12-17): `state.currentMonth` ถูกเก็บใน localStorage คีย์ `salary_hub_current_month` (JSON string เช่น `"มกราคม 2570"`) โดย `persistCurrentMonth()` ถูกเรียกจาก `saveDataToLocalStorage()` และ `loadHistoryRecord()`; ตอนเริ่มแอป `initializeMonthSelector()`/`loadDataFromLocalStorage()` เรียก `hydrateCurrentMonth()` ก่อน populate/load เพื่อใช้เดือนที่ stored ไว้ (ตรวจรูปแบบกับ `THAI_MONTHS` + ปี 4 หลัก; ค่าขยะถูกเพิกเฉย) แล้วจึง fallback เป็น `getCurrentPayPeriodMonth()` (รอบ 16-15) ไม่ใช่เดือนปฏิทินปัจจุบัน; `populateMonthSelector()` เพิ่ม active month เข้า options เสมอ (รองรับรอบข้ามปี เช่น 17 ธ.ค. 2026 → มกราคม 2570) และไม่เขียนทับ/ย้ายข้อมูล monthlyData ของเดือนอื่น
- การบันทึกคำตอบ OT prompt (bugfix 2026-12-18, deployed production ที่ `799d399` กับ SW v65): `handleDailyOtPromptAnswer(didOt)` บันทึกวันที่ตอบลงปฏิทินของ `targetMonth = getPayPeriodMonthForDate(now)` แล้วอัปเดตตัวเลขเดือนด้วย **delta ของ record วันนี้ (ก่อนแก้ vs หลังแก้)** ผ่าน `applyOtPromptInputDeltas` (clamp `daysWorked 0..31` ตาม max สไลเดอร์ใน index.html, `halfDays ≥ 0`, `otDays 0..22`, `weekendDays 0..8`; ไม่ทับ `daysWorked` ด้วยผลรวมปฏิทิน และไม่เรียก `syncCalendarToSliders`): วัน จ.-ศ. กด "ไม่ทำ" ได้ `worked=true, halfDay=false, ot=false` (คง `shift`/`weekend` เดิม, toast "บันทึกทำงานปกติวันนี้เรียบร้อย (ไม่มีโอที)"); วัน ส.-อา. กด "ไม่ทำ" เคลียร์ `ot`/`weekend` แล้ว `delete calData[todayKey]` ถ้าเหลือ flag false ทั้งหมด (ถ้ายังไม่มี record ปล่อยว่าง ไม่สร้าง empty record ค้างใน localStorage) และ delta ของวันหยุดนับเฉพาะ `weekendDays` (ไม่แตะ `otDays`); `ทำโอที` บนวันที่ `worked=true` อยู่แล้วเพิ่มเฉพาะ `otDays` (+1) ไม่บวก `daysWorked` เบิ้ล; ถ้า `state.currentMonth === targetMonth` อัปเดต `state.inputs` แล้ว `syncSlidersToState()/calculateAll()/updateChart()`; ถ้าไม่ตรง อัปเดตเฉพาะ `state.monthlyData[targetMonth].inputs` (ถ้า `inputs` หาย/ไม่มีจาก localStorage เก่าหรือเสียหาย จะ fallback สร้างใหม่ด้วย `cloneInputs()` ก่อนบวก/ลบ delta); `calendarModal` เปิดอยู่จะ re-render (`renderCalendarModal(targetMonth)` หรือ `selectCalendarDateKey(todayKey)` ถ้ากำลังเลือกวันนี้อยู่) เฉพาะเมื่อ `modalActiveMonth === targetMonth` ไม่สลับเดือนที่ผู้ใช้กำลังดู
- ป๊อปอัป "เพิ่มหมวดหมู่รายจ่ายใหม่" โหมดสว่าง + ไอคอนหมวดรายจ่ายเพิ่ม (2026-12-18, commit แล้วที่ `e626df6` พร้อม SW v66; รอบ audit fixes ปัจจุบัน bump เป็น SW `salaryhub-v67`): `style.css` เพิ่มบล็อกท้ายไฟล์ที่ทุก selector ขึ้นต้น `[data-theme="light"] #newExpenseModal` (ไม่มี `!important`, ไม่แก้ base/dark/`.glass-panel`/global `.btn`): overlay `rgba(15,23,42,0.52)`, การ์ด `#ffffff` + ขอบ `#e2e8f0` + เงานุ่ม, title `#0f172a`, close-btn `#f1f5f9`/ขอบ `#7b8794`/`#475569` + hover + `:focus-visible` + touch target 44px วงกลม (`border-radius: 50%` + inline-flex กึ่งกลาง), label `#1e293b`, input/select `#ffffff`/ขอบ `#7b8794`/`#0f172a` + placeholder `#64748b` + focus border `#0f766e`, option ใน select อ่านชัด, prefix เป็นเพียงสีไอคอน `#1e293b` (ไม่มีพื้น/ขอบลอยทับช่องกรอก), ปุ่มยกเลิก `#f8fafc`/`#7b8794`/`#0f172a` 44px, ปุ่มยืนยัน gradient เขียว `#047857→#065f46` ตัวหนังสือ `#ffffff` ผ่าน AA ทั้ง rest/hover; `index.html` ช่อง `#newExpenseIcon` คง 8 ตัวเดิมและเพิ่ม 16 ไอคอนหมวดที่ใช้บ่อย (ชื่อ valid ใน `lucide@latest` ตรวจกับ unpkg lucide-static แล้วทุกตัว: `home`, `utensils`, `car`, `fuel`, `zap`, `droplet`, `wifi`, `smartphone`, `credit-card`, `piggy-bank`, `heart`, `paw-print`, `dumbbell`, `sparkles`, `wrench`, `shield`) รวม 24 ค่าไม่ซ้ำ; `app.js` ตอนเปิด modal รีเซ็ต select ไอคอนกลับตัวเลือกแรก; `tests/web-push.test.js` ส่วน 15c ตรวจ scope/ไม่มี `!important`/ไม่รั่วไป id อื่น/dark-base ไม่เปลี่ยน + คำนวณ contrast จริง (text ≥4.5:1, ขอบ/focus ≥3:1) + ตรวจ option ครบ 8 เดิม + 16 ใหม่ ไม่ซ้ำ รวม 24
- UI หน้าตั้งค่า "เตือนบันทึกโอที" (redesign): `#otPromptSettingsPanel` จัดเป็นการ์ดสรุปสถานะ (เตือนในแอป + นอกแอป) → การ์ดเตือนในแอป (สวิตช์ `#setOtPromptEnabled`, เวลา `#setOtPromptTime`, รายละเอียดย่อใน `<details>`) → การ์ดแจ้งเตือนนอกแอป (`#pushNotificationSubgroup`, ปุ่มหลัก `#btnTogglePush`, ปุ่มรอง `#btnTestPushNotification`, คำอธิบายเหตุผลเมื่อปิดปุ่ม `#pushDisabledHint` แสดงเฉพาะเมื่อเพิ่มข้อมูลจาก guide และผูก `aria-describedby` กับปุ่มที่ถูกปิดจริง, ข้อความความเป็นส่วนตัวสั้นตรงจริง "ส่งเฉพาะข้อมูลสมัครรับแจ้งเตือน ไม่ส่งข้อมูลเงินเดือน") → การ์ดสถานะวันนี้/ทดสอบ (`#btnResetTodayOtPrompt`, `#btnTestOtPrompt` แบบ ghost); คง ID เดิมทั้งหมด, เพิ่ม presentation hook ใน `app.js` (`otSummaryAppStatus/otSummaryPushStatus/otSummaryNote`, badge เมนูแสดงเวลา/`ปิด` + class active, today status ใช้ class ตามธีม), CSS scoped `#otPromptSettingsPanel` + `.settings-cat-btn[data-settings-page="otPrompt"]` (ปุ่ม `height: auto` + min-height ≥44px รองรับข้อความ 2 บรรทัด) รองรับ dark/light, focus-visible, `prefers-reduced-motion`; bump cache เป็น `salaryhub-v61` (ไม่แตะ push handlers)
- Storage เป็น private Blob ไฟล์เดียว `salaryhub/push/state.json` รูปแบบ `{ version: 1, subs, tombstones, lineage, rateLimits }`: `subs[hash]` เก็บ `endpoint`, `expirationTime`, `keys.p256dh`, `keys.auth`, `reminderTime`, `timezone`, `enabled`, `createdAt`, `updatedAt`, `lastClaimDate`; `tombstones[hash] = revokedAtISO`; `lineage[oldHash] = { newHash, createdAt }`; `rateLimits["<scope>:<sha256(ip)>"] = { windowStart, count }` — ไม่มีไฟล์ claim marker/lock/tombstone/ratelimit แยก และไม่เก็บ raw IP
- CAS/ETag: อ่าน state ด้วย `get` แล้วอ่าน ETag จาก `result.blob.etag` (fallback `headers.get('etag')`); ถ้ามี blob แต่ ETag ว่าง/state corrupt จะ fail closed (`state_unavailable` 503, ไม่เขียนทับ), ถ้า `get` คืน `null` (404 ของจริงใน `@vercel/blob@2.9.0`) หรือ throw `BlobNotFoundError` ถือเป็น state ว่างแล้วสร้างด้วย `put(..., { allowOverwrite: false, addRandomSuffix: false, access: "private" })`; เขียน state เดิมด้วย `{ ifMatch: etag, allowOverwrite: true }` เสมอ; Vercel Blob จริงคืน ETag จาก GET เป็น weak `W/"<hash>"` แต่ If-Match ต้องเป็น strong `"<hash>"` (ส่ง weak ได้ 412 `precondition_failed`) จึง normalize ด้วย `normalizeStrongEtag(etag) = etag.trim().replace(/^W\//i, '').trim()` ก่อนส่ง `ifMatch` ทุกครั้ง (ETag เป็น content hash: body เดิม ETag เดิม; PUT response เป็น strong); conflict จาก `BlobPreconditionFailedError` (constructor name/message จริง เพราะ `err.name === "Error"` ไม่มี `statusCode`) หรือ already-exists จะ retry อ่าน/mutate/write ไม่เกิน 5 ครั้งด้วย backoff+jitter สั้น ๆ ครบแล้ว 503 `busy`; mutator ทำงานบน clone ใหม่ทุกครั้งจึง idempotent ตอน retry
- Validation: endpoint ต้องเป็น `https` เท่านั้น ห้าม username/password/port อื่นนอกจาก 443/IP literal และอนุญาตเฉพาะ host ของ push service จริง (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, host ใต้ `.push.apple.com` แบบมีขอบเขตจุด เช่น `x.push.apple.com` แต่ไม่ใช่ `evilpush.apple.com`/`push.apple.com.evil.example`, host ใต้ `.notify.windows.com`) เพื่อกัน SSRF; `p256dh` ต้อง decode เป็น 65 bytes ขึ้นต้น `0x04`, `auth` 16 bytes, `expirationTime` ต้องเป็น null หรือเวลาในอนาคต; subscribe ปฏิเสธ `enabled !== true` และไม่เก็บ disabled record; test endpoint ส่งเฉพาะ record `enabled: true` ที่ไม่ถูก tombstone
- Request body parsing: `parseJsonBody` เป็น async และรองรับทั้ง helper (`req.body` object/string/Buffer/Promise; ถ้า getter แตะแล้ว throw จะได้ 400 `invalid_body` ไม่ใช่ 500) และ raw Node `http.IncomingMessage` ที่ไม่มี `req.body` โดยอ่าน stream ทีละ chunk จำกัดรวมไม่เกิน `MAX_BODY_LENGTH` 8192 bytes (เกินแล้วหยุดอ่าน/คืน 400 ทันที ไม่สะสม memory), จัดการ `error`/`aborted`/`close` ที่ไม่ complete → 400 โดยไม่ค้าง; JSON.parse อยู่ใน try/catch
- Shared rate limit: 10 ครั้ง/นาที/IP ต่อ scope (`subscribe`, `resubscribe`, `unsubscribe`, `test`) เพิ่ม count ใน `state.rateLimits` ผ่าน `mutateState` (CAS เดียวกับ state จึงใช้ร่วมทุก serverless instance; hash IP ด้วย SHA-256), เกินตอบ 429 + `Retry-After` โดยไม่เขียน, window หมด/reset ตามเวลา และ prune entry ที่ `windowStart` เกิน 2 รอบทุกครั้งที่ mutate; store error ระหว่าง rate limit ตอบ 503 `rate_limit_unavailable` (state corrupt/conflict ใช้ 503 `state_unavailable`/`busy`)
- Atomic cap 500 + prune: subscribe record ใหม่นับ `Object.keys(state.subs).length` ใน `mutateState` เดียวกัน; ถ้าเต็มจะ prune record ที่ `updatedAt` เกิน 180 วันพร้อม tombstone/lineage ที่เกี่ยวข้องใน state นั้นก่อน; ถ้ายังเต็มตอบ 429 `limit_reached`; record ที่ยังไม่เกิน 180 วันไม่ถูก prune; update record เดิมทำได้แม้เต็ม
- Tombstones/lineage: unsubscribe(oldHash) รวบรวม descendants ทั้งหมดตาม `lineage` แล้วลบ `subs` ของทุกตัว + ตั้ง `tombstones` เป็นเวลาเดียวกัน + ลบ lineage edges ที่เกี่ยวข้อง; ถ้าไม่มี record ในกลุ่มเลยตอบ 200 โดยไม่เปลี่ยน state; resubscribe(old→new): ถ้า `tombstones[newHash]` มี → 410 `unsubscribed` (ห้ามสร้าง), ถ้า old หาย/disabled → 404 (หรือ 410 ถ้ามี tombstone old), ถ้า new มี record อยู่แล้ว → 409 `conflict`, สำเร็จสร้าง record new (คัดลอก reminderTime/timezone/createdAt/lastClaimDate, `updatedAt` ใหม่, `enabled: true`) ลบ old ตั้ง `lineage[old] = { newHash, createdAt }` และ `tombstones[old] = now`; resubscribe ที่ endpoint เดิมอัปเดต record เดิมในที่; direct subscribe ล้าง tombstone ของ endpoint ตนเองและ lineage edges ที่ชี้เข้า/ออกจาก endpoint นั้น; tombstone/lineage เก่ากว่า 7 วันถูกลบใน `mutateState`; dispatch ตรวจ tombstone ก่อนส่งและข้ามถ้าพบ
- Dispatch เป็น POST เท่านั้น ต้องมี `Authorization: Bearer <PUSH_DISPATCH_SECRET>` (timing-safe) และตอบ 405 Allow: POST สำหรับ method อื่น; อ่าน state ครั้งเดียว ตรวจ record enabled/keys/เวลา local ตาม `timezone` ว่า `>= reminderTime` และ `lastClaimDate !== วันนี้`; ก่อนส่งทุกครั้ง claim แบบ atomic ด้วย `mutateState` (อ่าน state ใหม่ ตรวจ tombstone/record/keys/ยัง due/ยังไม่ถูก claim วันนี้ แล้วตั้ง `lastClaimDate = วันนี้` เขียนด้วย `ifMatch`); ถ้า claim ไม่สำเร็จ/conflict จะไม่ส่ง; web-push 4.x เป็น ESM ล้วน (`"type":"module"`) จึงโหลดผ่าน `await loadWebPush(options)` ที่ใช้ `import('web-push')` แบบ dynamic (หรือ `options.webpush` ที่ inject ในเทสต์ / `options.loadWebPush` สําหรับจําลอง failure) หลังผ่าน method/secret/auth/env/blob/vapid แล้วเท่านั้น; ถ้าโหลดล้ม dispatch ตอบ 500 `internal_error` (test ตอบ 502 `push_failed`); budget เป็นเป้าหมายรวม 20 วินาที: เช็กเวลาเหลือก่อน claim/send และก่อนลบ record, send timeout ไม่เกิน 5 วินาทีและ clamp เป็น `min(5000, เวลาเหลือ)`; ถ้าเวลาไม่พอจะหยุดก่อนส่งโดยไม่ claim (หรือ revert claim ที่เพิ่งเขียนถ้าหมดเวลาก่อนส่ง) และคืน `processed`/`remaining`; record ที่ยังไม่ถึงเวลาหรือยังไม่ถูก claim ส่งรอบหน้าได้. หมายเหตุ: ถ้า push ตอบ 404/410 แต่ budget หมด จะนับ `failed` และเลื่อนการลบ record ไปรอบ/วันถัดไป (record ยังมี `lastClaimDate` วันนั้นจึงไม่ส่งซ้ำ); ถ้า revert `lastClaimDate` หลัง claim ล้มเหลว จะคง claim ไว้เท่ากับ at-most-once ข้ามวันนั้น. ส่งผ่าน `web-push` TTL 3600, ลบ record เฉพาะเมื่อ push ตอบ 404/410 (ไม่สร้าง tombstone), error อื่นไม่ลบและไม่ทำให้ batch ล้ม, คืน `{ ok, checked, sent, removed, failed, processed, remaining }` โดยไม่มี endpoint/secret; dispatch ไม่เขียนทับ record นอกจากการตั้ง `lastClaimDate`
- HTTP response: `sendJson` ตั้ง `res.statusCode = status` เสมอทั้ง Express-style (`res.status().json()`) และ raw Node `http.ServerResponse` (fallback `setHeader` + `end`) เพื่อไม่ให้ error กลายเป็น 200 บน Vercel Node runtime; คง `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store` และ headers เช่น `Allow`/`Retry-After`
- At-most-once tradeoff: claim ไม่สำเร็จ = ข้ามไม่ส่ง; ส่งล้มเหลวหลัง claim สำเร็จ = ข้ามถึงวันถัดไป (ไม่ retry วันเดิม) จึงอาจพลาดแจ้งเตือนในวันนั้นเพื่อไม่ให้ส่งซ้ำทุก 15 นาที
- Deploy config: `vercel.json` ใช้ `npm ci --omit=dev` และกำหนด `functions["api/push/dispatch.js"].maxDuration = 30`; `.vercelignore` ไม่ตัด `package-lock.json`, `package.json`, `api/`, `lib/` แต่ตัด `.github` (workflow ไม่ถูกเสิร์ฟ/อัปโหลดเป็น static output) และ `www/`/tests/docs; workflow ใช้ secret ผ่าน env, `permissions: {}`, `concurrency: { group: push-dispatch, cancel-in-progress: false }`, `timeout-minutes: 5`, `curl --max-time 45` และ POST
- ข้อจำกัด/ความเสี่ยงที่เหลือ: production smoke บน commit `1760ba7` ยืนยัน CAS กับ Vercel Blob จริงผ่านแล้ว (subscribe C 200, subscribe ซ้ำ 200, resubscribe C→D 200, test D 502 จาก fake FCM, unsubscribe D 200/ซ้ำ 200, subscribe หลัง tombstone 200, unsubscribe 200) หลัง normalize weak GET ETag `W/"<hash>"` เป็น strong `"<hash>"` ก่อน `ifMatch`; dispatch workflow จริงผ่าน HTTP 200 พร้อม counts หลัง deploy `cbca5ce` (dynamic `import('web-push')`) แล้ว; rate limit ไม่ใช่ WAF และ cap 500 ยังถูกถมได้ด้วยหลาย IP ถ้าไม่มี WAF/Turnstile; push ที่ส่งค้างก่อน opt-out อาจถึงเครื่องได้ครั้งหนึ่ง; iPhone/iPad ต้องใช้ iOS 16.4+ และติดตั้ง PWA ที่หน้าจอโฮมก่อนเปิด Push; ต้องมีอินเทอร์เน็ต; GitHub Actions cron อาจคลาดเคลื่อน/ถูกปิดเมื่อ repo ไม่มีกิจกรรม 60 วัน (สั่ง `workflow_dispatch` เองได้); ยังไม่ได้ทดสอบบน iPhone Safari จริง
- Rollback: ปิด/ถอดปุ่ม Push ฝั่ง client หรือ revert commit งานนี้; ปิด workflow และลบ env/Blob store บน Vercel ได้โดยไม่กระทบข้อมูลเงินเดือนใน localStorage; คีย์ `salary_hub_push_state` และ `salary_hub_push_pending_unsubs` แยกจากข้อมูลเงินเดือนเดิมและลบได้อย่างปลอดภัย

---

## 🧮 5. กฎทางธุรกิจและสูตรคำนวณหลัก (Business Logic & Payroll Formulas)

ผู้ที่รับช่วงต่อควรเข้าใจสูตรคำนวณหลักใน `app.js` ดังนี้:

### 5.1 ฐานเงินเดือนและอัตราจ้างรายวัน
- **อัตราจ้างต่อวัน (`dailyRate`):** `baseSalary / baseDays` (เช่น `12,500 / 30 = 416.6667 บาท`)
- **กรณีลาครึ่งวัน (`halfDays`):** หักค่าจ้าง `halfDays * (dailyRate * 0.5)`  
  `baseWagePay = baseSalary - (halfDays * dailyRate * 0.5)`

### 5.2 เงินเพิ่มและเบี้ยเลี้ยง (Allowances)
- **ค่าอาหารเช้า (`breakfastPay`):** `(daysWorked + halfDays) * breakfastRate` *(ลาครึ่งวันได้รับ)*
- **ค่าเดินทาง/ค่าน้ำมัน (`travelPay`):** `(daysWorked + halfDays) * travelRate` *(ลาครึ่งวันได้รับ)*
- **ค่าเป้าหมาย (`targetPay`):** `daysWorked * targetRate` *(ลาครึ่งวัน **ไม่ได้** รับ)*
- **ค่าล่วงเวลา (`otPay`):** `otHours * (dailyRate / 8) * otMultiplier`
- **ค่าอาหารโอที (`otFoodPay`):** `(otDays + weekendDays) * otFoodRate`
- **ค่ากะดึก (`shiftPay`):** `shiftDays * shiftRate`

### 5.3 รายการหัก (Deductions)
- **ประกันสังคม (`socialSecurity`):** `MIN(baseSalary, 15000) * 5%` (สูงสุด 750 บาท หรือตามการตั้งค่า)
- **ภาษีหัก ณ ที่จ่าย / ประมาณการภาษี (Thai Tax Progressive ภ.ง.ด.91):**
  - รายได้สุทธิพึงประเมินต่อปี หักค่าใช้จ่ายส่วนตัว 50% (ไม่เกิน 100,000) และค่าลดหย่อนส่วนตัว 60,000
  - คิดภาษีขั้นบันได 0% - 35% แล้วหารเฉลี่ยเป็นรายเดือน

### 5.4 รอบปฏิทินเงินเดือน (16th-to-15th Pay Period Cycle)
- ปฏิทินทำงานของบริษัทตัดรอบทุกวันที่ **16 ของเดือนก่อนหน้า ถึงวันที่ 15 ของเดือนปัจจุบัน**
- ฟังก์ชัน `getCurrentPayPeriodMonth(date)` จะตรวจสอบ:
  - หากวันที่ปัจจุบัน **>= 16**: ปฏิทินจะเลือกให้เป็นรอบเดือนถัดไปอัตโนมัติ (เช่น วันที่ 17 ส.ค. จะเปิดรอบเดือน กันยายน 2569: 16 ส.ค. - 15 ก.ย.)
  - หากวันที่ปัจจุบัน **<= 15**: ปฏิทินจะเลือกเป็นรอบเดือนปัจจุบัน (เช่น วันที่ 5 ส.ค. จะเปิดรอบเดือน สิงหาคม 2569: 16 ก.ค. - 15 ส.ค.)

---

## 💾 6. โครงสร้างข้อมูลใน LocalStorage (Data Schema)

ข้อมูลเงินเดือน/รายจ่าย/ประวัติ/การตั้งค่า/คำตอบ OT เก็บใน `localStorage` ของเครื่อง (คีย์เดิม เช่น `salary_hub_config`, `salary_hub_expenses`, `salary_hub_history`, `salary_hub_monthly_data`, `salary_hub_ot_prompt_config`, `salary_hub_ot_prompt_log`) ตัวอย่างโครงข้อมูลเงินเดือนในรูปแบบ JSON:

```json
{
  "currentMonth": "สิงหาคม 2569",
  "config": {
    "baseSalary": 12500,
    "baseDays": 30,
    "otMultiplier": 1.5,
    "shiftRate": 120,
    "breakfastRate": 30,
    "travelRate": 50,
    "targetRate": 100,
    "otFoodRate": 40,
    "socialSecurityRate": 0.05,
    "socialSecurityMax": 750,
    "providentFundRate": 0.00,
    "savingsTarget": 100000,
    "pinHash": "...",
    "pinEnabled": false,
    "autoLockMinutes": 5
  },
  "monthlyData": {
    "สิงหาคม 2569": {
      "inputs": {
        "daysWorked": 22,
        "halfDays": 1,
        "otDays": 10,
        "otHours": 25,
        "shiftDays": 8,
        "weekendDays": 2,
        "diligence": 500,
        "otherIncome": 0
      },
      "expenses": [
        {
          "id": "exp_1692500000",
          "title": "ค่าเช่าห้อง",
          "amount": 4000,
          "category": "fixed",
          "date": "2026-08-01"
        }
      ],
      "calendar": {
        "2026-07-16": { "worked": true, "halfDay": false, "ot": true, "otHours": 2.5, "shift": false }
      }
    }
  }
}
```

> **หมายเหตุ Web Push:** สถานะ Push ฝั่ง client เก็บแยกในคีย์ `salary_hub_push_state` (`{ "enabled": true, "endpoint": "https://..." }`) และ outbox คีย์ `salary_hub_push_pending_unsubs` (array ของ endpoint ที่ยัง unsubscribe ไม่สำเร็จ) ไม่ปนกับข้อมูลเงินเดือน; เซิร์ฟเวอร์ Vercel เก็บสถานะทั้งหมดใน private Blob ไฟล์เดียว `salaryhub/push/state.json` (`{ version: 1, subs: { <hash>: { endpoint, expirationTime, keys.p256dh, keys.auth, reminderTime, timezone, enabled, createdAt, updatedAt, lastClaimDate } }, tombstones: { <hash>: revokedAtISO }, lineage: { <oldHash>: { newHash, createdAt } }, rateLimits: { "<scope>:<sha256(ip)>": { windowStart, count } } }`) ไม่มีข้อมูลเงินเดือน/รายจ่าย/คำตอบ OT และไม่เก็บ raw IP

---

## 🛠️ 7. สิ่งที่ควรทำต่อ / Roadmap ที่แนะนำสำหรับผู้พัฒนารายต่อไป

หากมีเวลาหรือต้องการอัปเกรดความสามารถของระบบ แนะนำให้พิจารณาหัวข้อต่อไปนี้:

### 1. การส่งออกเอกสาร (Export Features)
- [ ] เพิ่มการ Export ข้อมูลสลิปเงินเดือนเป็น **PDF (Payslip PDF Generation)** โดยใช้ไลบรารีอย่าง `html2pdf.js` หรือ `jspdf`
- [ ] เพิ่มการ Export/Import เป็นไฟล์ **Excel (.xlsx / .csv)** สำหรับนำไปใช้งานต่อกับโปรแกรมบัญชี

### 2. การซิงก์ข้อมูลข้ามอุปกรณ์ (Cloud Sync / Backup)
- [ ] เพิ่มตัวเลือกให้ผู้ใช้สามารถซิงก์ข้อมูลผ่าน **Google Drive API** หรือ **iCloud / WebDAV** โดยไม่ต้องสร้าง Backend ของตัวเอง เพื่อรักษาความเป็นส่วนตัวของผู้ใช้ (Privacy-First)
- [ ] เพิ่มการสแกน QR Code สำหรับส่งต่อข้อมูล (Transfer Data) ระหว่างโทรศัพท์เครื่องเก่าและเครื่องใหม่

### 3. ยกระดับระบบจัดการกะและการทำงาน (Shift Management)
- [ ] รองรับการตั้งเวลากะแบบกำหนดเองหลายกะ (เช่น กะเช้า, กะบ่าย, กะดึก, กะพิเศษ) พร้อมเรทค่ากะที่ต่างกัน
- [x] ระบบแจ้งเตือนบันทึกเวลาทำงานรายวันผ่าน Web Push Notifications (backend Vercel Functions + single private Blob state + dynamic ESM import deployed production ที่ `cbca5ce`; GitHub Actions `workflow_dispatch` ผ่าน HTTP 200/counts แล้ว; หน้า redesign + SW v61 ขึ้น production ที่ `c33daf2` แล้ว; งานปรับสี light-mode ของป๊อปอัป OT prompt + SW v62 ขึ้น production ที่ `523f03f` แล้ว; งาน bugfix จำเดือนที่เลือก/ค่าเริ่มต้นรอบ 16-15 + SW v63 ขึ้น production ที่ `5ee42e2` แล้ว; งานเพิ่มระบบสั่นแจ้งเตือนตอนถึงเวลาโอที + SW v64 ขึ้น production ที่ `a442f63` แล้ว; งาน bugfix บันทึกคำตอบ OT prompt (กด "ไม่ทำ" แล้วบันทึกวันทำงาน/เคลียร์ record วันหยุด) + SW v65 ขึ้น production ที่ `799d399` แล้ว; งานปรับสีป๊อปอัป "เพิ่มหมวดหมู่รายจ่ายใหม่" โหมดสว่าง + เพิ่มตัวเลือกไอคอนหมวดรายจ่าย 16 ตัว + SW v66 อยู่ใน working tree รอ owner อนุมัติ commit/push/deploy; Probe ตรวจ layout browser จริง desktop 1920px/mobile 375px ผ่าน ไม่มี overflow; เหลือทดสอบ iPhone 16.4+ standalone/safe-area จริง (Safari/iOS ไม่รองรับ Vibration API / notification `vibrate` — iPhone ใช้การตั้งค่าเครื่อง)

### 4. การจัดการภาษีขั้นสูง (Advanced Tax Planning)
- [ ] เพิ่มแบบฟอร์มกรอกรายการลดหย่อนภาษีเพิ่มเติม เช่น ดอกเบี้ยกู้บ้าน, ประกันชีวิต, ประกันสุขภาพ, กองทุน SSF / RMF / Thai ESG

---

## 🔒 8. การรักษาความปลอดภัย & ข้อควรระวัง (Security & Maintenance Notes)

1. **ห้ามเก็บ PIN แบบ Plain Text:** รหัส PIN ต้องผ่านการ Hash ด้วย `SHA-256` ก่อนบันทึกลง `config.pinHash` เสมอ
2. **การอัปเดต Service Worker (`sw.js`):** เมื่อมีการแก้ไขโค้ด `style.css` หรือ `app.js` ให้เปลี่ยนเลข `CACHE_NAME` ใน `sw.js` (เช่น `salaryhub-v1.1.0`) เพื่อให้ผู้ใช้ได้รับไฟล์เวอร์ชันล่าสุดทันที
3. **การทดสอบก่อน Deploy:** ทุกครั้งที่มีการแก้ไขสูตรคำนวณ ต้องรันคำสั่ง `npm test` (7 ชุด) และ `npm run test:all` (11 ชุด) เพื่อให้มั่นใจว่าไม่มี Regression ต่อสูตรคำนวณเดิม
4. **Web Push Secrets:** ห้ามเก็บ `VAPID_PRIVATE_KEY`, `PUSH_DISPATCH_SECRET`, `BLOB_READ_WRITE_TOKEN` หรือ private key จริงใน repo/เอกสาร/เทสต์; ตั้งเป็น env บน Vercel และ GitHub Actions secret เท่านั้น และต้องตั้ง `PUSH_DISPATCH_SECRET` ให้ตรงกันทั้งสองฝั่ง
5. **ขอบเขตข้อมูล Web Push:** API ต้อง validate input เข้ม (allowlist host push service, HTTPS, key bytes, expiration, `enabled: true` เท่านั้น), เก็บ Blob แบบ private ไฟล์เดียว `salaryhub/push/state.json` (subs + lastClaimDate + tombstones + lineage + rateLimits แบบ hashed IP), ใช้ CAS `ifMatch` จาก ETag `result.blob.etag` กับทุกการเขียน state เดิม, dispatch ใช้ timing-safe Bearer auth, POST เท่านั้น และไม่คืน endpoint/secret ใน response; ฝั่ง client ส่งเฉพาะ push subscription/เวลา/timezone/สถานะ ห้ามส่งข้อมูลเงินเดือน รายจ่าย ประวัติ หรือคำตอบ OT
6. **ข้อจำกัด Web Push:** iPhone/iPad ต้องใช้ iOS 16.4+ และติดตั้ง PWA ที่หน้าจอโฮมก่อนเปิด Push; ต้องมีอินเทอร์เน็ต; shared CAS/rate limit ต้องพึ่ง conditional write `ifMatch` ของ Vercel Blob (creation + overwrite + rotate/unsubscribe ยืนยันกับ Blob จริงบน production commit `1760ba7` แล้วหลัง normalize weak `W/"hash"` → strong `"<hash>"`; dispatch workflow ผ่านที่ `cbca5ce` แล้ว) และไม่ใช่ WAF (ใช้ Vercel Firewall/WAF เพิ่มได้); cap 500 ยังถูกถมได้ด้วยหลาย IP ถ้าไม่มี WAF/Turnstile; `lastClaimDate` ให้ at-most-once (claim ไม่สำเร็จไม่ส่ง, ส่งล้มหลัง claim ข้ามถึงวันถัดไป); push ที่ส่งค้างก่อน opt-out อาจถึงเครื่องได้ครั้งหนึ่ง; ยังไม่ทดสอบ iPhone จริง/GitHub Actions cron จริง

---

## 📞 9. ผู้ดูแลและช่องทางติดต่อ
หากมีข้อสงสัยเกี่ยวกับ Business Logic หรือสูตรคำนวณ สามารถตรวจสอบเพิ่มเติมได้ที่:
- ไฟล์สเปก: `docs/superpowers/specs/2026-08-17-pay-period-sync-half-day-leave-design.md`
- ไฟล์ตัวอย่าง: `excel_data.txt` และ `เงินเดือน.xlsx`
