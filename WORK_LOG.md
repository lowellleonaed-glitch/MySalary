# 📝 SalaryHub - Work Log

---

## 📅 2026-12-18 (iteration: New Expense modal light-mode polish + 16 new expense icons)

* **บริบท:** ป๊อปอัป "เพิ่มหมวดหมู่รายจ่ายใหม่" (`#newExpenseModal`) ในโหมดสว่างออกทึบ/หม่นเพราะ `.modal-content.glass-panel` ใช้ `--panel-bg` โปร่งแสง (`rgba(255,255,255,0.7)`) ซ้อนบน overlay เข้ม (`.modal` `rgba(4,7,15,0.82)`) เหมือนปัญหา OT prompt รอบก่อน และเจ้าของต้องการตัวเลือกไอคอนหมวดรายจ่ายเพิ่มในช่องเลือกเดิม
* **สิ่งที่ทำ:**
  - `style.css`: เพิ่มบล็อกท้ายไฟล์ ทุก selector ขึ้นต้น `[data-theme="light"] #newExpenseModal` (ไม่ใช้ `!important`, ไม่แก้ base/dark/`.glass-panel`/global `.btn`): overlay `rgba(15,23,42,0.52)`, การ์ดขาว `#ffffff` + ขอบ `#e2e8f0` + เงานุ่ม, title/ข้อความ `#0f172a`, close-btn `#f1f5f9`/ขอบ `#7b8794`/`#475569` + hover + `:focus-visible` + 44px วงกลม (`border-radius: 50%` + inline-flex กึ่งกลาง), label `#1e293b`, input/select `#ffffff`/ขอบ `#7b8794`/placeholder `#64748b`/focus `#0f766e`, option อ่านชัด, prefix เป็นเพียงสีไอคอน `#1e293b` (ไม่มีพื้น/ขอบลอยทับช่องกรอก), ปุ่มยกเลิก `#f8fafc`/`#7b8794`/`#0f172a` 44px, ปุ่มยืนยัน gradient `#047857→#065f46` ตัวหนังสือขาวผ่าน AA ทั้ง rest (5.48/7.68:1) และ hover (7.68/9.72:1)
  - `index.html`: `#newExpenseIcon` คง 8 ตัวเดิมครบ เพิ่ม 16 ไอคอนหมวดที่ใช้บ่อย รวม 24 ค่าไม่ซ้ำ — ตรวจชื่อ valid ใน `lucide@latest` กับ unpkg lucide-static แล้วทุกตัว (HTTP 200): `home`, `utensils`, `car`, `fuel`, `zap`, `droplet`, `wifi`, `smartphone`, `credit-card`, `piggy-bank`, `heart`, `paw-print`, `dumbbell`, `sparkles`, `wrench`, `shield`
  - `app.js`: เปิด modal แล้วรีเซ็ต select ไอคอนกลับตัวเลือกแรก (ชื่อ/จำนวนเงินรีเซ็ตอยู่แล้ว); สูตรเงินเดือน/รายรับ/Push/PIN ไม่แตะ
  - `sw.js`: bump `CACHE_NAME` `salaryhub-v65` → `salaryhub-v66`
  - `tests/web-push.test.js`: cache assertion v66 (v65-v60 ไม่เหลือ) + ส่วนใหม่ 15c ตรวจ scope เข้ม/ไม่มี `!important`/ไม่รั่วไป id อื่น/dark-base ไม่เปลี่ยน + contrast คำนวณจาก hex จริง (text ≥4.5:1 ทั้ง 9 คู่, ขอบ `#7b8794`/`#64748b` ≥3:1 บน 3 พื้น, focus `#0f766e` 5.47:1) + ตรวจ option 8 เดิม + 16 ใหม่ ไม่ซ้ำ รวม 24; แก้ 15b ให้ slice เฉพาะ section ตัวเอง
  - Docs: `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` อัปเดตรอบนี้/cache v66/production `799d399`/สถานะ working tree รอ owner
* **ไฟล์ที่แก้ไข:** `style.css`, `index.html`, `app.js`, `sw.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` (`www/` rebuild sync)
* **สถานะ:** แก้ใน working tree บน HEAD `799d399` แล้ว ยังไม่ commit/push/deploy

---

## 📅 2026-12-18 (iteration: bugfix OT prompt answer "ไม่ทำ" did not record the day)

* **บริบท:** ผู้ใช้กด "ไม่ทำโอที" จากแจ้งเตือนโอทีแล้วระบบไม่บันทึกอะไรเลย (Probe reproduce ยืนยัน: `calData[todayKey]` เป็น empty object ค้าง, ไม่อัปเดต `daysWorked`/`monthlyData[targetMonth].inputs`/ปฏิทิน) และพบปัญหาต่อเนื่อง: `didOt=true` บวก `daysWorked` เบิ้ลถ้าวันนี้ `worked=true` อยู่แล้ว, เปลี่ยนคำตอบแล้ว `otDays`/`weekendDays` ค้างไม่ถูกเคลียร์, cross-month บันทึกผิดเดือน, `calendarModal` เปิดค้างไม่ re-render, วันหยุดกด "ไม่ทำ" สร้าง empty record ค้างใน localStorage
* **สิ่งที่ทำ:**
  - `app.js`: แก้ `handleDailyOtPromptAnswer` ให้บันทึกวันที่ตอบในปฏิทินรอบ 16-15 ของ `targetMonth` แล้วอัปเดตตัวเลขเดือนด้วย **delta ของ todayKey (ก่อนแก้ vs หลังแก้)** ผ่าน `applyOtPromptInputDeltas` (clamp `0..MAX`, ห้ามทับ `daysWorked` ด้วยผลรวมปฏิทินทั้งหมด, ห้ามเรียก `syncCalendarToSliders`): วัน จ.-ศ. กด "ไม่ทำ" ได้ `worked=true, halfDay=false, ot=false` คง `shift`/`weekend` เดิม + toast "บันทึกทำงานปกติวันนี้เรียบร้อย (ไม่มีโอที)"; วัน ส.-อา. กด "ไม่ทำ" เคลียร์ `ot`/`weekend` แล้วลบ record ถ้าเหลือ flag false ทั้งหมด (ถ้ายังไม่มีข้อมูลปล่อยว่าง ไม่สร้าง empty record), ปรับ `weekendDays` ด้วย delta โดยไม่แตะ `otDays` ของวัน จ.-ศ.; `ทำโอที` บนวันที่ `worked=true` อยู่แล้วเพิ่มเฉพาะ `otDays`; cross-month อัปเดตเฉพาะ `state.monthlyData[targetMonth].inputs` ไม่แตะเดือนที่เปิดดู; `calendarModal` เปิดอยู่ re-render เฉพาะเมื่อ `modalActiveMonth === targetMonth` (อัปเดตปุ่ม day editor ถ้า `activeSelectedDateKey === todayKey`)
  - `sw.js`: bump `CACHE_NAME` `salaryhub-v64` → `salaryhub-v65` (push handlers ไม่แตะ)
  - `tests/new-features.test.js`: เพิ่ม focused regression ใหม่ 8 สถานการณ์: จ.-ศ. กด "ไม่ทำ" บันทึก `worked=true` + `daysWorked+1` + persist ข้าม reload, กดซ้ำไม่เบิ้ล, วันนี้ `worked=true` แล้วกด "ทำโอที" เพิ่มเฉพาะ `otDays`, จ.-ศ. "ทำโอที"→รีเซ็ต→"ไม่ทำ" เคลียร์ `ot` ลด `otDays` คง `worked=true`, ส.-อา. กด "ไม่ทำ" ไม่เก็บ empty record, ส.-อา. "ทำโอที"→รีเซ็ต→"ไม่ทำ" เคลียร์ `ot`+`weekend` ลบ record ลด `weekendDays` ไม่หัก `otDays`, cross-month อัปเดตเฉพาะ `monthlyData[targetMonth]`, modal เปิดดูเดือนเป้าหมาย re-render / ดูเดือนอื่นหรือปิดไม่แตะ
  - `tests/web-push.test.js`: cache assertion เป็น v65 + ตรวจ v64/v63/v62/v61/v60 ไม่เหลือ (รวม log message เดิมที่ค้างคำว่า v64)
  - Docs: `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` อัปเดต bugfix/cache v65/สถานะ production `a442f63` + งานนี้ยังใน working tree รอ owner
* **ไฟล์ที่แก้ไข:** `app.js`, `sw.js`, `tests/new-features.test.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` (`www/` rebuild sync)
* **สถานะ:** แก้ใน working tree บน HEAD `a442f63` แล้ว ยังไม่ commit/push/deploy
* **เก็บเพิ่มจาก Audit (Low 4 จุด, 2026-12-18):** cross-month ถ้า `state.monthlyData[targetMonth].inputs` ไม่มี fallback ด้วย `cloneInputs()` ก่อนบวก/ลบ delta (ไม่ข้าม), clamp `daysWorked` ไม่เกิน 31 ตาม max สไลเดอร์ใน `index.html`, เพิ่ม regression assertions: `halfDay+shift` → `worked` (ลด `halfDays` คง `shift`), manual slider `daysWorked=10` → 11 (delta ไม่ทับ), วันอาทิตย์ + `shift` กด "ไม่ทำ" เคลียร์เฉพาะ `ot`/`weekend` คง `shift` ไม่ลบ record, clamp `daysWorked ≤31`/`otDays ≤MAX_OT_DAYS`/`weekendDays ≤MAX_WEEKEND_DAYS` + lower bound 0, cross-month ที่ `inputs` หาย ใช้ fallback ได้; แก้วันที่รอบนี้ใน `PROGRESS.md` เป็น 2026-12-18

---

## 📅 2026-12-17 (iteration: OT reminder vibration alert — in-app prompt + push notification)
* **คำสั่ง:** เจ้าของขอ "เพิ่มระบบสั่นแจ้งเตือนเมื่อถึงเวลาเตือนโอทีด้วยได้มั้ย" — ทำใน working tree บน HEAD `5ee42e2` (production deployed 5ee42e2, cache salaryhub-v63) ห้าม commit/push/deploy; narrow scope ไม่เพิ่ม UI/toggle/สิทธิ์/storage key ใหม่, ไม่แตะสูตรเงินเดือน/สี/PIN/API push/lib/push.js/ข้อมูลเดิม
* **สิ่งที่ทำ:**
  - `app.js`: เพิ่ม `OT_PROMPT_VIBRATION_PATTERN = [200, 100, 200]`, `vibrateOtPrompt()` และ `stopOtPromptVibration()` เรียก `navigator.vibrate` แบบ defensive (ตรวจ typeof navigator + function + try/catch); `openOtPromptModal()` ตรวจ `wasOpen` จาก `modal.style.display` ก่อนตั้ง flex แล้วสั่นเฉพาะเปิดใหม่และ `!state.isLocked` (ปุ่มทดสอบ `openOtPromptModal(true)` จึงสั่นด้วย; `checkDailyOtPrompt()` ซ้ำทุก ~30 วิขณะเปิดค้างไม่สั่นซ้ำ); `closeOtPromptModal()` เรียก `stopOtPromptVibration()` (`navigator.vibrate(0)`) และถูกเรียกจาก answer/close/snooze; ไม่สั่นเมื่อ reminder ปิด/ก่อนเวลา/ตอบแล้ว/snooze/ล็อก PIN; snooze ครบ 1 ชม. แล้วรอบถัดไปสั่นใหม่ตามปกติ
  - `sw.js`: push handler เพิ่ม `vibrate: [200, 100, 200]` ใน `self.registration.showNotification(title, {...})` โดยคง title/body/icon/badge/tag/data เดิม; bump `CACHE_NAME` `salaryhub-v63` → `salaryhub-v64` (ไม่แตะ notificationclick/pushsubscriptionchange และ payload/ฝั่งส่ง)
  - `tests/new-features.test.js`: เพิ่ม focused regression ด้วย VM context + FakeDate/clock/navigator vibrate spy ครอบคลุม: due open เรียก `[200,100,200]` ครั้งเดียว, เรียก `checkDailyOtPrompt()` ซ้ำขณะ modal เปิดค้างไม่เรียกซ้ำ, close/answer/snooze เรียก `vibrate(0)`, เปิดใหม่/test (`openOtPromptModal(true)`) สั่นอีก, snooze หมดเวลาแล้วสั่นใหม่, ไม่สั่นเมื่อ disabled/ก่อนเวลา/ตอบแล้ว/snoozed/locked, และ navigator ไม่มี/vibrate ไม่มี/vibrate throw ไม่ crash
  - `tests/web-push.test.js`: อัปเดต cache assertions/comment/log เป็น v64 + ตรวจ v63/v62/v61/v60 ไม่เหลือ; เพิ่ม assertion push `showNotification` options มี `vibrate: [200,100,200]` และ keys `badge/body/data/icon/tag` เดิมครบไม่หาย
  - Docs: `README.md` (ฟีเจอร์สั่น + cache v64 + ข้อจำกัด iOS จริง), `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` ระบุ production `5ee42e2`, งานนี้ working tree รอ owner, last verified 2026-12-17
* **ไฟล์ที่แก้ไข:** `app.js`, `sw.js`, `tests/new-features.test.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` (`www/` rebuild sync)
* **สถานะ:** แก้ใน working tree บน HEAD `5ee42e2` แล้ว ยังไม่ commit/push/deploy; ข้อจำกัด: Safari/iOS ไม่รองรับ Vibration API และ `showNotification options.vibrate` (iPhone สั่น/มีเสียงตามการตั้งค่าเครื่องเมื่อ push เข้ามาเอง; Android/Chrome ใช้ pattern ได้ตามระบบ)

---

## 📅 2026-12-17 (iteration: bugfix data appears lost after reopening app — month persistence + pay-period default)
* **คำสั่ง:** Ledger แจ้งผู้ใช้ "ข้อมูลหายหลังจากออกเข้าแอพใหม่" — บันทึก/ซิงก์เดือน "มกราคม 2570" (รายรับ ฿17,940.63) แล้ว reopen ได้ "ธันวาคม 2569" ค่า 0.00; Probe ยืนยัน root cause: `initializeMonthSelector -> populateMonthSelector` ใช้ defaultCurrentMonth เป็นเดือนปฏิทินปัจจุบันก่อนโหลดข้อมูล และไม่ persist `state.currentMonth`; แก้ narrowest layer ใน working tree บน HEAD `523f03f` ห้าม commit/push/deploy/แตะสูตรเงินเดือน/หน้าตา/แจ้งเตือน/PIN/ข้อมูลเดิม
* **สิ่งที่ทำ:**
  - `app.js`: เพิ่ม `STORAGE_KEYS.currentMonth = 'salary_hub_current_month'` และ helpers `normalizeMonthLabel` (ตรวจชื่อเดือนใน `THAI_MONTHS` + ปี 4 หลัก), `readStoredCurrentMonth` (รองรับ JSON string/plain string, ค่าขยะคืน ''), `persistCurrentMonth`, `hydrateCurrentMonth`; `initializeMonthSelector()` hydrate ก่อน populate; `loadDataFromLocalStorage()` hydrate ก่อน legacy migration/populate/apply; `populateMonthSelector()` เลือก active month เป็น target ที่ถูกต้อง → stored month → state.currentMonth ที่ถูกต้อง → `getCurrentPayPeriodMonth()` (ไม่ใช้ default calendar month) และ add activeMonth เข้า options เสมอ (รองรับรอบข้ามปี 17 ธ.ค. 2026 → มกราคม 2570); `saveDataToLocalStorage()` เรียก `persistCurrentMonth()` และ `loadHistoryRecord()` persist หลังเปลี่ยนเดือน; ไม่แตะสูตรเงินเดือน/ข้อมูลรายเดือน schema
  - `sw.js`: bump `CACHE_NAME` `salaryhub-v62` → `salaryhub-v63` (push handlers ไม่แตะ)
  - `tests/new-features.test.js`: เพิ่ม focused regression block สร้าง VM context ใหม่พร้อม FakeDate/localStorage แยก: (1) 17 ธ.ค. 2026 มี monthlyData['มกราคม 2570'] → หลัง initialize+loadData+sync inputs ได้ state.currentMonth/'.value' = มกราคม 2570, option selected, inputs ตรงค่าที่บันทึก (22 วัน, OT 7, weekend 2, shift 3, half 1, bonus 1234), ข้อมูล ธันวาคม 2569 เดิมไม่ถูกแก้, saveDataToLocalStorage เขียน key currentMonth; (2) ไม่มี stored month fallback ตามรอบ 16-15 ครบ 10/16/17 ธ.ค. 2569 → 10=ธ.ค. 2569, 16/17=ม.ค. 2570 (ข้ามปี), 1/16 ม.ค. 2570 → ม.ค./ก.พ. 2570; (3) stored month 'ตุลาคม 2569' ชนะ fallback และ hydrate แม้เรียก loadData ตรง ๆ; (4) เปลี่ยนเดือน/บันทึก/เปิดใหม่กลับมาเดือนที่เลือก + ไม่เขียนข้ามเดือน; (5) stored month ขยะ fallback ปลอดภัย
  - `tests/web-push.test.js`: อัปเดต cache assertion/comment/log เป็น v63 และตรวจ v62/v61/v60 ไม่เหลือ
  - Docs: `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` อัปเดต bugfix/คีย์ `salary_hub_current_month`/cache v63/สถานะ production `523f03f` + งานนี้ยังใน working tree รอ owner
* **ไฟล์ที่แก้ไข:** `app.js`, `sw.js`, `tests/new-features.test.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` (`www/` rebuild sync)
* **สถานะ:** แก้ใน working tree บน HEAD `523f03f` แล้ว ยังไม่ commit/push/deploy — ต่อมา owner commit/deploy production ที่ `5ee42e2` (SW v63)

---

## 📅 2026-12-17 (iteration: OT prompt skip border non-text contrast low fix)
* **คำสั่ง:** Ledger แจ้ง Probe PASS และ Audit PASS-WITH-NOTES เหลือ 1 note Low: ปุ่ม "ไม่ทำ" `.ot-btn-skip` โหมดสว่างตัวหนังสือ contrast 17:1 แต่ขอบ #cbd5e1/#94a3b8 ต่ำกว่า non-text 3:1; แก้ใน working tree บน HEAD `c33daf2` ห้าม commit/push/deploy/แตะ logic/HTML/ID/dark mode/หน้าอื่น; คง cache `salaryhub-v62`
* **สิ่งที่ทำ:**
  - `style.css` (light-mode `#otPromptModal` block): `.ot-btn-skip` เปลี่ยน border `#cbd5e1` → `#7b8794` (contrast 3.66:1 บน `#ffffff`, 3.50:1 บน `#f8fafc`) และ hover border-color `#94a3b8` → `#64748b` (contrast 4.76:1 บน `#ffffff`, 4.55:1 บน `#f8fafc`, 4.34:1 บน `#f1f5f9`); คงพื้น `#f8fafc`, ตัวหนังสือ `#0f172a`, hover bg `#f1f5f9`; dark rules/HTML/ID/หน้าอื่นไม่แตะ; ไม่ bump cache เพราะ `salaryhub-v62` ยังเป็นชุดเปลี่ยนแปลง light-mode ที่ยังไม่ commit/deploy
  - `tests/web-push.test.js`: อัปเดต assertion สีขอบ skip rest/hover เป็น `#7b8794`/`#64748b`; เพิ่มการคำนวณ non-text contrast ของขอบ skip rest/hover ≥3:1 กับพื้น `#ffffff`, `#f8fafc`, `#f1f5f9` + text contrast บน hover bg ≥4.5 และคง text contrast AA เดิมทั้งหมด
  - Docs: `docs/HANDOVER.md`, `PROGRESS.md`, `WORK_LOG.md` อัปเดตค่าสีขอบ skip และผล non-text contrast (README ไม่ได้ระบุค่าขอบปุ่มนี้ จึงไม่เปลี่ยน)
* **ไฟล์ที่แก้ไข:** `style.css`, `tests/web-push.test.js`, `docs/HANDOVER.md`, `PROGRESS.md`, `WORK_LOG.md` (`www/` rebuild sync; `sw.js`/cache คง `salaryhub-v62`)
* **สถานะ:** แก้ใน working tree แล้ว ยังไม่ commit/push/deploy

---

## 📅 2026-12-17 (iteration: light-mode OT prompt modal brighter colors + cache v62)
* **คำสั่ง:** Ledger แจ้งเจ้าของส่งภาพหน้าจอ iPhone ของป๊อปอัป "วันนี้คุณทำโอที (OT) หรือไม่?" โหมดสว่างแล้วสั่ง "ปรับสีให้มันขาวสว่างกว่านี้"; repo working tree สะอาดบน HEAD `c33daf2` (redesign + SW v61 ขึ้น production แล้ว); แก้เฉพาะ CSS/สีป๊อปอัป OT prompt ห้ามแตะ logic/ข้อความ/ID/HTML structure/payroll/OT/push/API/storage/ปุ่มหรือหน้าอื่น; bump cache v61→v62; อัปเดต docs/tests; ห้าม commit/push/deploy เอง
* **สิ่งที่ทำ:**
  - `style.css`: เพิ่ม block ท้ายไฟล์ "Light mode: OT prompt modal (bright clean white card)" selector ทุกตัวขึ้นต้น `[data-theme="light"] #otPromptModal` เท่านั้น: overlay `rgba(15,23,42,0.52)`; `.ot-prompt-modal-content` พื้น `#ffffff` border `#e2e8f0` color `#0f172a` shadow `0 24px 64px rgba(15,23,42,0.26), 0 8px 20px rgba(15,23,42,0.12)`; title `#0f172a`, desc `#475569`; date badge `#f1f5f9`/border `#e2e8f0`/text `#334155`; close button `#f1f5f9`/border `#e2e8f0`/icon `#475569` hover `#e2e8f0`/`#0f172a`; icon badge `linear-gradient(135deg,#eff6ff,#dbeafe)`/border `#bfdbfe`/icon `#005bb5`; confirm blue `linear-gradient(135deg,#0066cc,#0052a3)` text `#fff` (hover `#005bb5→#004a94`, filter none); skip `#f8fafc`/border `#7b8794`/text `#0f172a` hover `#f1f5f9`/border `#64748b`; later `#475569` hover `#0f172a` + `#f8fafc`; focus-visible outline `#0f766e`; dark-mode/other-modal rules ไม่แตะ
  - `sw.js`: `CACHE_NAME` `salaryhub-v61` → `salaryhub-v62` (push handlers ไม่แตะ)
  - `tests/web-push.test.js`: อัปเดต cache assertions/comment/log เป็น v62 และตรวจ v61/v60 ไม่เหลือ; เพิ่ม static block ตรวจ markup classes ของ `#otPromptModal` ครบ, ทุก selector ใน light block อยู่ใต้ `[data-theme="light"] #otPromptModal` (ไม่ leaked ไป id/หน้า/Modal อื่น), สีการ์ด/badge/close/confirm/skip/later/overlay ครบ, dark base rules เดิมยังอยู่, และคำนวณ WCAG contrast ของคู่สีหลัก ≥4.5 (title 17.85, desc 7.58, date 9.45, close 6.92, confirm 5.57/7.68, skip 17.06, icon 5.44, later 7.58)
  - Docs: `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` อัปเดตสี OT prompt light mode, cache v62, สถานะ production `c33daf2` + งานนี้ยังใน working tree รอ owner/deploy
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` (`www/` rebuild sync; `index.html`/`app.js`/API ไม่แก้)
* **สถานะ:** แก้ใน working tree บน HEAD `c33daf2` แล้ว ยังไม่ commit/push/deploy; ไม่ได้เปิด browser จริงรอบนี้ ตรวจด้วย static CSS + contrast calculation (Probe เคยตรวจ layout browser รอบ redesign ผ่าน desktop 1920px/mobile 375px) — ต่อมา owner commit/deploy production ที่ `523f03f` (SW v62)

---

## 📅 2026-12-16 (iteration: OT reminder UI Inspector low polish)
* **คำสั่ง:** Ledger แจ้ง Inspector PASS-WITH-NOTES ไม่มี blocker พร้อม 2 notes ระดับ Low ก่อนเสนอเจ้าของ: ปุ่ม secondary light mode กลืนการ์ดขาวเมื่อเปิด Push, docs ยังมีข้อความ stale ก่อน Probe browser check/deploy และ ESM fix; แก้ใน working tree บน HEAD `cbca5ce` ห้าม commit/push/deploy/แตะ logic-state-push-API-schema/ID เดิม
* **สิ่งที่ทำ:**
  - `style.css`: เพิ่ม light-mode rules เฉพาะ `#otPromptSettingsPanel`: `.ot-main-btn.btn-secondary` (สลับเป็นปุ่ม 'ปิดแจ้งเตือนนอกแอป' เมื่อ enabled) ใช้พื้น `#f1f5f9`, ขอบ `1.5px solid #64748b`, ตัวหนังสือ `#0f172a`, shadow เบา + hover `#e2e8f0`/ขอบ `#475569`; ปรับ `.ot-secondary-btn` light enabled เป็นพื้น `#f8fafc`/ขอบ `#0f766e` และ disabled เป็นพื้น `#f1f5f9`/ขอบ `#94a3b8`/ตัวหนังสือ `#475569` ให้เห็นขอบ/พื้นชัดบนการ์ดขาว; ไม่แตะ dark mode/ปุ่มนอกหน้า/CSS เก่าที่ไม่ใช้
  - `tests/web-push.test.js`: เพิ่ม static assertions ว่า CSS มี light-mode contrast rules สำหรับ `.ot-main-btn.btn-secondary` (surface/border) และ `.ot-secondary-btn` enabled/disabled
  - Docs stale (`PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md`, `README.md`): ระบุ Probe ตรวจ layout ใน browser จริงทั้ง desktop 1920px และ mobile 375px ผ่าน ไม่มี overflow (แต่ยังไม่ได้ทดสอบ iPhone จริง/standalone safe-area), ESM `web-push` fix ถูก deploy production ที่ `cbca5ce` และ GitHub Actions `workflow_dispatch` ผ่าน HTTP 200/counts แล้ว, UI redesign + SW v61 ยังอยู่ใน working tree รอ owner อนุมัติ commit/push/deploy
* **ไฟล์ที่แก้ไข:** `style.css`, `tests/web-push.test.js`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md`, `README.md` (`www/` rebuild sync; cache คง `salaryhub-v61`; `index.html`/`app.js`/`sw.js`/API ไม่แก้รอบนี้)
* **สถานะ:** แก้ใน working tree แล้ว ยังไม่ commit/push/deploy

---

## 📅 2026-12-16 (iteration: OT reminder UI Audit low fixes)
* **คำสั่ง:** Ledger แจ้ง Probe PASS และ Audit PASS-WITH-NOTES มี 3 findings ระดับ Low ก่อนส่ง Inspector/เจ้าของ: ปุ่มไม่ reset height เมื่อข้อความสองบรรทัด, disabled hint ซ้ำ guide/ข้อความ pending คลาดและ aria-describedby ผูกทั้งสองปุ่มแม้ปุ่มเดียว disabled, privacy wording กว้างกว่าจริง; แก้ใน working tree บน HEAD `cbca5ce` ห้าม commit/push/deploy
* **สิ่งที่ทำ:**
  - `style.css`: เพิ่ม `height: auto` ใน rule ร่วม `.ot-main-btn/.ot-secondary-btn/.ot-ghost-btn` (คง `min-height: 46px`, primary 48px, padding 10px 14px) เพื่อให้ปุ่มยืดตามข้อความหลายบรรทัดไม่ล้นกล่อง 48px และยังสูง ≥46/48px เมื่อบรรทัดเดียว
  - `app.js` (`syncPushSettingsUI` presentation hook): ตัด disabled hint ที่ซ้ำกับ guide (`!otEnabled`, `ios_install_required`, `unsupported`, `denied`, `pendingOptOut`, `!canEnable`); แสดง hint เฉพาะเมื่อเพิ่มข้อมูลจริง: busy ("กำลังทำงาน กรุณารอสักครู่"), pending ("รอซิงก์กับเซิร์ฟเวอร์ก่อน จึงจะทดสอบได้") และ disabled ปกติ ("เปิดแจ้งเตือนนอกแอปก่อน จึงจะทดสอบได้"); คำนวณ `hintForToggle/hintForTest` แล้วตั้ง `aria-describedby` ของแต่ละปุ่มเป็น `pushStatusText` อย่างเดียว หรือ `pushStatusText pushDisabledHint` เฉพาะปุ่มที่ disabled และมี hint; ซ่อน hint (`hidden`) เมื่อไม่ได้ใช้
  - `index.html`: ข้อความ privacy เปลี่ยนเป็น "ส่งเฉพาะข้อมูลสมัครรับแจ้งเตือน ไม่ส่งข้อมูลเงินเดือน"; static `aria-describedby` ของปุ่มทั้งสองเหลือ `pushStatusText` (JS ผูก hint เพิ่มเฉพาะเมื่อแสดงจริง)
  - `tests/web-push.test.js`: อัปเดต static assertions (privacy wording, aria-describedby, CSS `height: auto`, hint logic/ข้อความ pending ใหม่, ไม่มี hint ซ้ำเก่า) + เพิ่ม VM tests 4 สถานะ (disabled ปกติ→hint ผูก test อย่างเดียว, ปิดเตือนในแอป→hint ซ่อน, pending→"รอซิงก์กับเซิร์ฟเวอร์ก่อน จึงจะทดสอบได้" ผูก test, busy→hint ผูกทั้งสองปุ่มชั่วคราว)
  - Docs: `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` อัปเดตถ้อยคำ privacy/ปุ่มยืดตามเนื้อหา/hint ไม่ซ้ำ; `npm run build` rebuild `www/`
* **ไฟล์ที่แก้ไข:** `index.html`, `style.css`, `app.js`, `tests/web-push.test.js`, `WORK_LOG.md`, `PROGRESS.md`, `README.md`, `docs/HANDOVER.md` (`www/` rebuild sync; `sw.js`/cache คง `salaryhub-v61`; ไม่แตะ logic/state/push/API)
* **สถานะ:** แก้ใน working tree แล้ว ยังไม่ commit/push/deploy

---

## 📅 2026-12-16 (iteration: daily OT reminder settings UI redesign + cache v61)
* **คำสั่ง:** Ledger แจ้งเจ้าของสั่งออกแบบหน้า "เตือนบันทึกโอทีใหม่" ให้เรียบง่าย มือถือมาก่อน (375-430px) ย่อเนื้อหาที่ไม่จำเป็น ปุ่มตั้งค่าใช้ง่าย รักษา ID/พฤติกรรม logic เดิม ห้ามแตะ payroll/OT/push logic, storage, API, `lib/push.js`, SW push handlers; bump cache v61, rebuild www, เพิ่ม regression checks, docs, ห้าม commit/push/deploy
* **สิ่งที่ทำ:**
  - `index.html`: `#otPromptSettingsPanel` ใหม่เป็น `.ot-page`: header back button + title สั้น "เตือนบันทึกโอที" + status pill; การ์ดสรุป `ot-summary-card` แสดงสถานะเตือนในแอป (`#otSummaryAppStatus`) และนอกแอป (`#otSummaryPushStatus`) + note สั้น; การ์ด "เตือนในแอป" สวิตช์ `#setOtPromptEnabled`/`#toggleOtPromptText` + เวลา `#setOtPromptTime` + `<details class="ot-help-details">` ย่อคำอธิบายการทำงาน (ยังมี `#otPromptConfigHours`); การ์ด `#pushNotificationSubgroup.push-settings-card` สถานะ `#pushStatusPill/#pushStatusLabel`, คำอธิบายสั้น + privacy note สั้น ("ส่งเฉพาะข้อมูลสมัครรับแจ้งเตือน ไม่ส่งข้อมูลเงินเดือน"), ปุ่มหลักเต็มกว้าง `#btnTogglePush`, ปุ่มรอง outline `#btnTestPushNotification` ("ส่งแจ้งเตือนทดสอบ"), hint `#pushDisabledHint`; การ์ดสถานะวันนี้/ทดสอบ `#otPromptTodayDateLabel/#otPromptTodayStatusText` + ปุ่ม ghost `#btnResetTodayOtPrompt`/`#btnTestOtPrompt`; ลบข้อความยาว `การทำงานของการแจ้งเตือน`, `In-App Prompt`, subtitle ซ้ำ, คำว่า timezone; อัปเดตแถวเมนู `otPromptMenuBadge` เป็น active/time หรือ "ปิด" และคำอธิบายสั้น
  - `app.js` (เฉพาะ presentation hook): `syncOtPromptSettingsUI` อัปเดต summary app/note, pill label, today status ใช้ class `.ot-today-answer.is-yes/is-no/is-waiting`, badge เมนู class active; `updateSettingsMenuPreviews` badge เวลาหรือ "ปิด" + class; `syncPushSettingsUI` อัปเดต `#otSummaryPushStatus`, ข้อความ guide สั้นลงคงคำสำคัญ, คำนวณ `#pushDisabledHint` อธิบายเหตุผลที่ปุ่มถูกปิด, รักษา label/aria-pressed/aria-busy/class เดิม; ไม่แตะ logic การทำงาน
  - `style.css`: เพิ่ม CSS scoped `#otPromptSettingsPanel` + `.settings-cat-btn[data-settings-page="otPrompt"]` (การ์ด summary/in-app/push/tools, custom switch, time input, details, ปุ่ม primary 48px/secondary/ghost ≥44px, disabled hint, privacy note, status pill contrast dark/light, focus-visible, touch targets, `prefers-reduced-motion: reduce`, desktop ≥600px grid/row, mobile ≤420px padding)
  - `sw.js`: bump `CACHE_NAME` `salaryhub-v60` → `salaryhub-v61` เท่านั้น (push/notificationclick/pushsubscriptionchange handlers ไม่แตะ)
  - `tests/web-push.test.js`: อัปเดต assertion cache v61 (ห้าม v60 ค้าง) + log v61; เพิ่ม static regression block ตรวจ ID สำคัญครบ/unique, ลำดับ summary→in-app→push→tools, ข้อความยาวเก่าถูกตัด, details/privacy note, ปุ่ม type=button/aria/label, CSS touch targets/focus/theme/reduced-motion/menu badge, presentation hooks ใน app.js, และ root↔www sync (เมื่อ www ถูก build)
  - Docs: `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` อัปเดต UI ใหม่/cache v61/สถานะ working tree ยังไม่ commit; `npm run build` rebuild `www/` sync
* **ไฟล์ที่แก้ไข:** `index.html`, `style.css`, `app.js`, `sw.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` (`www/` rebuild)
* **สถานะ:** แก้ใน working tree บน HEAD `cbca5ce` แล้ว ยังไม่ commit/push/deploy; Probe ตรวจ layout browser จริงแล้ว (desktop 1920px และ mobile 375px ผ่าน ไม่มี overflow); ยังไม่ได้ทดสอบ iPhone จริง/standalone safe-area

---

## 📅 2026-12-16 (iteration: production dispatch 500 ESM web-push fix round 8)
* **คำสั่ง:** Ledger แจ้ง weak-ETag fix commit `1760ba7` deploy production แล้ว และ smoke CAS กับ Vercel Blob จริงผ่านทั้งหมด (subscribe C 200, subscribe ซ้ำ 200, resubscribe C→D 200, test D 502 fake FCM, unsubscribe D 200/ซ้ำ 200, subscribe หลัง tombstone 200, unsubscribe 200) แต่ GitHub Actions workflow_dispatch จริงเรียก POST /api/push/dispatch ได้ 500 internal_error (curl exit 22); สาเหตุ `web-push@4.0.0` เป็น ESM package แต่โค้ดใช้ `require('web-push')` บน Vercel Node 26; แก้ minimal ใน working tree ห้าม commit/push/deploy เอง
* **สิ่งที่ทำ:**
  - `lib/push.js`: เพิ่ม `async function loadWebPush(options = {})` คืน `options.webpush` ถ้ามี, ไม่งั้นเรียก loader (`options.loadWebPush` ถ้า inject หรือ `() => import('web-push')` literal เพื่อให้ bundler/trace จับได้), รองรับทั้ง named ESM export `sendNotification` และ `.default`, ตรวจว่ามี `sendNotification` เป็น function ไม่งั้น throw `webpush_unavailable`; export helper
  - `createTestNotificationHandler`: เปลี่ยนเป็น `const webpush = await loadWebPush(options); await sendPushNotification(webpush, ...)` ภายใน try/catch เดิม → โหลดล้มได้ 502 `push_failed` เหมือนเดิม
  - `createDispatchHandler`: ย้ายการโหลดเป็น `webpush = await loadWebPush(options)` หลังตรวจ method/secret/auth/env/blob/vapid ผ่านแล้ว (ข้อผิดพลาดก่อนหน้า 405/401/503 คงเดิม), ถ้าโหลดล้มตอบ 500 `internal_error`; ลบ `require('web-push')` ออกทั้ง 2 จุด (ไม่เหลือใน `lib/push.js`)
  - `tests/web-push.test.js`: เพิ่มเทสต์ `loadWebPush`: inject `options.webpush` คืนตรง object เดิม, `import('web-push')` จริงคืน object มี `sendNotification`/`generateRequestDetails` เป็น function, default export fallback, module ไม่มี `sendNotification` reject, loader throw; test handler ใช้ `options.loadWebPush` ส่งผ่าน fake webpush ได้ 200, loader ล้มได้ 502 + record คงอยู่; dispatch ใช้ default dynamic import กับ state ว่างได้ 200 ไม่ throw, loader ล้มได้ 500 หลัง auth ผ่าน, และ method/auth/config errors เกิดก่อนเรียก loader; เพิ่ม config assert ไม่มี `require('web-push')` และมี `import('web-push')` + `loadWebPush(options)`
  - Docs: `docs/HANDOVER.md`, `README.md`, `PROGRESS.md`, `WORK_LOG.md` บันทึกสาเหตุ production dispatch 500 (ESM web-push บน Node 26), วิธี dynamic import, ผล smoke CAS จริงที่ผ่านบน `1760ba7`, ต่อมา fix นี้ถูก deploy production ที่ `cbca5ce` และ workflow_dispatch ผ่าน HTTP 200/counts แล้ว
* **ไฟล์ที่แก้ไข:** `lib/push.js`, `tests/web-push.test.js`, `docs/HANDOVER.md`, `README.md`, `PROGRESS.md`, `WORK_LOG.md` (`app.js`/`sw.js`/API wrappers/www ไม่แก้; `www/` build sync, cache คง `salaryhub-v60`)
* **สถานะ:** แก้ใน working tree แล้ว ยังไม่ commit/push/deploy; รอ Ledger push/deploy แล้วรัน workflow_dispatch ยืนยัน 200 + ทดสอบ iPhone จริง

---

## 📅 2026-12-16 (iteration: production smoke weak-ETag fix round 7)
* **คำสั่ง:** Ledger แจ้ง owner อนุมัติ deploy, push commit `bff4ffe` + deploy production + ตั้ง Vercel Blob/env/GitHub secret แล้ว smoke test กับ Vercel Blob จริงพบ BUG: หลังสร้าง state ครั้งแรก ทุก CAS write ได้ 503 busy เพราะ GET ETag เป็น weak `W/"<hash>"` แต่ PUT `ifMatch` ต้องใช้ strong `"<hash>"` (weak ได้ 412); แก้ minimal ใน working tree ห้าม commit/push/deploy เอง
* **สิ่งที่ทำ:**
  - `lib/push.js`: เพิ่ม `normalizeStrongEtag(etag) = etag.trim().replace(/^W\//i, '').trim()` และ export; `writeState` ส่ง `ifMatch: normalizeStrongEtag(etag)` (strong) ทุก conditional overwrite, ถ้า normalize แล้วว่าง throw/fail closed `state_etag_missing`; `readState` ตรวจ etag หลัง normalize; creation path `allowOverwrite:false` คงเดิม; `extractEtag` ยังอ่าน `result.blob.etag` ก่อน fallback headers เหมือนเดิม; retry conflict เดิมคงอยู่
  - `tests/web-push.test.js`: fake Vercel Blob เปลี่ยนให้ตรง production จริง: `get()` คืน weak content-hash `W/"<sha256(body)>"` ทั้ง headers และ `blob.etag`, `put()` คืน strong `"<sha256(body)>"` (body เดิม etag เดิม), `put`/`del` ที่ได้ ifMatch weak `W/...` throw `BlobPreconditionFailedError` จริง, strong but stale ก็ throw; เพิ่ม regression production weak-ETag: GET weak → `normalizeStrongEtag` = strong, weak raw ifMatch 412, identical body same strong ETag, sequential subscribe/update/resubscribe/test/unsubscribe หลัง state มีอยู่แล้วได้ 200 ทั้งหมด (ไม่ 503 busy) และทุก conditional write ส่ง strong `ifMatch` ไม่มี `W/`; อัปเดต config assert เป็น `ifMatch: strongEtag` + normalize; คงเทสต์ raw req/res และอื่น ๆ ผ่านครบ
  - Docs: `docs/HANDOVER.md`, `README.md`, `PROGRESS.md`, `WORK_LOG.md` บันทึกสาเหตุ production, วิธี normalize weak→strong, ระบุ CAS creation + conditional overwrite ยืนยันกับ Vercel Blob จริงแล้วบางส่วนบน production (rate limit/cap/tombstone/lineage ยังไม่ครบทุกกรณี, iPhone/GitHub Actions cron ยังไม่ทดสอบ), working-tree fix นี้ยังไม่ commit/push/deploy
* **ไฟล์ที่แก้ไข:** `lib/push.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md`
* **สถานะ:** แก้ใน working tree แล้ว ยังไม่ commit/push/deploy; ต้องให้ Ledger push/deploy แล้ว rerun smoke (subscribe ซ้ำ/resubscribe/unsubscribe/test ไม่ busy) และทดสอบ GitHub Actions/iPhone จริง

---

## 📅 2026-12-16 (iteration: Web Push Inspector FAIL fixes round 6)
* **คำสั่ง:** Ledger แจ้ง Inspector ตรวจรับ verdict FAIL พบ blocker `parseJsonBody` ยังไม่รองรับ raw Node `IncomingMessage` (req.body undefined / getter throw → 500) + low host suffix `.push.apple.com` และ `.vercelignore` ยังไม่ตัด `.github`; แก้แบบ minimal ใน working tree ห้าม commit/push/deploy
* **สิ่งที่ทำ:**
  - Blocker (`lib/push.js`): `parseJsonBody` เป็น async ครอบการอ่าน `req.body` ใน try/catch (getter throw / Promise reject → `{ok:false}` → 400 `invalid_body`), ถ้า `req.body === undefined` และ req เป็น stream จะอ่าน chunk ผ่าน `readRequestBody(req)` แบบ async จำกัดรวม `MAX_BODY_LENGTH` 8192 bytes (เกินแล้วเคลียร์ chunk, cleanup listeners, resume drain และคืน 400 ทันที), จัดการ `error`/`aborted`/`close` ไม่ complete → `{ok:false}`; อัปเดต call sites ทั้ง 4 จุดใน subscribe/unsubscribe/resubscribe/test เป็น `await parseJsonBody(req)`; คง validation เดิม
  - Tests (`tests/web-push.test.js`): raw HTTP server ส่ง `(req,res)` เข้า handler ตรง ๆ (ไม่ pre-collect body), เพิ่มเคส raw IncomingMessage จริง: valid JSON subscribe ใหม่ 200 + persisted, invalid/malformed 400, no body 400, oversized 9000 bytes 400 ไม่ crash, req.body getter throw → 400 ไม่ใช่ 500, stream `aborted`/`error` → 400 ภายในเวลาไม่ hang; เคส unsubscribe/resubscribe/test/dispatch/status/headers เดิมผ่านครบ; เพิ่ม host tests `x.push.apple.com`/`web.push.apple.com` ผ่าน, `evilpush.apple.com`/`notpush.apple.com`/`push.apple.com`/`push.apple.com.evil.example`/`.push.apple.com` ไม่ผ่าน; assert `.vercelignore` มี `.github` และ `www` ไม่มี `.github`
  - Low: `ALLOWED_PUSH_HOST_SUFFIXES` เพิ่ม `.push.apple.com` (logic `.endsWith(suffix) && host.length > suffix.length` มี leading-dot boundary อยู่แล้ว); `.vercelignore` เพิ่ม `.github`
  - Docs: `docs/HANDOVER.md`, `README.md`, `PROGRESS.md`, `WORK_LOG.md` อัปเดต raw body parsing/status, host suffix, `.vercelignore`
* **ไฟล์ที่แก้ไข:** `lib/push.js`, `.vercelignore`, `tests/web-push.test.js`, `docs/HANDOVER.md`, `README.md`, `PROGRESS.md`, `WORK_LOG.md` (`www/` rebuild; `app.js`/`sw.js`/API wrappers ไม่แก้รอบนี้, cache คง `salaryhub-v60`)
* **สถานะ:** แก้ครบ blocker + low 2 ข้อใน working tree แล้ว ยังไม่ commit/push/deploy/สร้าง resource หรือ secret จริง

---

## 📅 2026-12-16 (iteration: Web Push Probe FAIL fixes round 5)
* **คำสั่ง:** Ledger แจ้ง Probe ตรวจอิสระ verdict FAIL พบ blocker `sendJson` ไม่ตั้ง `res.statusCode` บน raw Node ServerResponse ทำให้ error กลายเป็น 200 และ secondary 3 ข้อ + docs note; แก้แบบ minimal ใน working tree ห้าม commit/push/deploy
* **สิ่งที่ทำ:**
  - Blocker (`lib/push.js`): `sendJson` ตั้ง `res.statusCode = status` ก่อนทั้ง Express branch (`res.status().json()`) และ fallback raw Node (`setHeader` + `end`) คง Content-Type/Cache-Control/Allow/Retry-After เดิม; เพิ่มเทสต์ `tests/web-push.test.js` ยิงผ่าน `node:http.createServer` จริงด้วย raw `http.ServerResponse` (ไม่มี status()/json()) ครบ public-key POST→405 Allow GET, dispatch ไม่มี/ผิด Bearer→401, dispatch ถูก→200, missing env→503, subscribe invalid→400, test missing→404, resubscribe conflict→409, tombstone→410, unsubscribe ครั้งที่ 11→429 Retry-After 60 และตรวจ JSON body
  - Concurrency (`app.js`): `withPushBusy` ใช้ `pushOperationTail` promise queue + `pushActionBusy` เดียวกันครอบ enable/disable/flush/sync/reconcile/test; `flushPendingPushUnsubsLocked` + `flushPendingPushUnsubs` ใช้ withPushBusy; enable ขณะมี pendingOptOut จะ flush unsubscribe endpoint เดิมก่อน (ปุ่ม disabled ระหว่าง busy), ถ้า flush ล้มไม่ subscribe ใหม่ + คงสถานะรอซิงก์การปิด, ถ้าสำเร็จจึง subscribe B + schedule reconcile; visibility/init รอ flush แล้วจึง reconcile; เพิ่มเทสต์ fast/slow/fail ว่า unsubscribe ต้องมาก่อน subscribe เสมอ
  - Test click (`app.js` sendTestPushNotification): ถ้า browser endpoint != stored endpoint เรียก `requestPushEndpointSync(subscription, payload, {updateSchedule:true})` (resubscribe A→B ก่อน) แล้วจึงบันทึก B + POST test; เพิ่มเทสต์ client + backend handler จริงให้ server เหลือเฉพาะ B
  - 409 (`app.js` requestPushEndpointSync): เมื่อ resubscribe ตอบ 409 ให้ POST `/api/push/subscribe` payload (อัปเดต B + ล้าง tombstone/lineage ที่ชี้เข้า B) แล้ว best-effort POST `/api/push/unsubscribe {endpoint: A}` (ถ้าล้มเก็บ A ใน pending outbox) จึง save B; เพิ่มเทสต์ state มี A+B+lineage A→B → reconcile 409 → subscribe B → unsubscribe A → เหลือ B enabled, tombstone A, ไม่มี tombstone B, lineage ว่าง และ dispatch วันถัดไปส่งแค่ B
  - Docs: `docs/HANDOVER.md` เพิ่มหมายเหตุ 404/410 budget หมด→failed+เลื่อนลบ, revert claim ล้ม→คง claim at-most-once; อัปเดต `README.md`, `PROGRESS.md`, `WORK_LOG.md`
* **ไฟล์ที่แก้ไข:** `lib/push.js`, `app.js`, `tests/web-push.test.js`, `docs/HANDOVER.md`, `README.md`, `PROGRESS.md`, `WORK_LOG.md` (`www/` rebuild; `sw.js` คง `salaryhub-v60`)
* **สถานะ:** แก้ครบ blocker + secondary 3 + docs note ใน working tree แล้ว ยังไม่ commit/push/deploy/สร้าง resource หรือ secret จริง

---

## 📅 2026-12-16 (iteration: Web Push audit round 4 notes)
* **คำสั่ง:** Ledger แจ้ง Audit รอบสี่ PASS-WITH-NOTES ไม่มี blocker แต่ให้เก็บ 4 notes แบบ minimal: endpoint rotation ตอน reconcile/sync, dispatch budget clamp/check, SW message persist fail pending/toast, CAS retry jitter
* **สิ่งที่ทำ:**
  - `app.js`: เพิ่ม `requestPushEndpointSync()` ให้ reconcile/sync/resync ตรวจ stored endpoint vs browser endpoint; ถ้าต่างกันเรียก `POST /api/push/resubscribe { oldEndpoint: stored, subscription }` ก่อน (200 → บันทึก B; sync time ตามด้วย `/api/push/subscribe` เพื่ออัปเดตเวลา; 404/410 → fallback `/api/push/subscribe` โดย 410 unsubscribe stored endpoint เก่าก่อนกัน record ค้าง; error อื่น เช่น network/5xx โยนต่อไม่สร้าง B และคง pending state)
  - `app.js`: `handlePushEndpointChangedMessage` ถ้า `savePushLocalState` ล้มตั้ง `pushSyncPending = true` + toast เตือนว่าหน้าโหลดใหม่อาจเห็นสถานะเก่า (in-memory ยังเป็น B)
  - `lib/push.js`: dispatch เปลี่ยนเป็น budget เป้าหมาย 20 วิ, เช็ก remaining ก่อน claim/send และก่อนลบ record 404/410, clamp send timeout = `Math.max(1, Math.min(sendTimeoutMs, remaining))`, ถ้าหมดเวลาก่อน claim หยุดโดยไม่ claim, ถ้าหมดหลัง claim ก่อนส่ง revert `lastClaimDate` best-effort แล้วคืน `processed`/`remaining`; `mutateState` retry ใช้ exponential backoff สั้น + jitter (`computeStateRetryDelayMs`, ปิด delay เมื่อ `retryDelayMs: 0`)
  - `tests/web-push.test.js`: เพิ่มเทสต์ client stored A/browser B แบบ SW ล้ม (reconcile resubscribe 200→มีแค่ B, 404/410 fallback subscribe, 5xx ไม่สร้าง B + pending, sync time resubscribe+subscribe), SW message save fail pending/toast, dispatch budget pre-claim/post-claim/clamp timeout/delete deferral, CAS retry jitter; อัปเดตเทสต์ budget เดิม
  - Docs: `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` อัปเดตพฤติกรรม rotation/persist/budget/jitter และถ้อยคำ budget 20 วิเป็นเป้าหมาย + send timeout ≤5 วิ clamp ตามเวลาเหลือ
* **ไฟล์ที่แก้ไข:** `app.js`, `lib/push.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` (`www/` rebuild; `sw.js` คง `salaryhub-v60`)
* **สถานะ:** แก้ครบ 4 notes ใน working tree แล้ว ยังไม่ commit/push/deploy/สร้าง resource หรือ secret จริง

---

## 📅 2026-12-16 (iteration: Web Push audit fixes round 3 - single CAS state)
* **คำสั่ง:** Ledger แจ้ง Audit รอบสาม verdict FAIL ว่า CAS/locks หลายไฟล์ใช้กับ `@vercel/blob` จริงไม่ได้เพราะอ่าน ETag ผิดที่ (`get()` คืน ETag ใต้ `result.blob.etag` ไม่ใช่ `result.etag`) และมี race/ไฟล์ขยะไม่มี TTL/prune race; ให้ลดความซับซ้อนกลับไปใช้ state เดียวแบบ atomic CAS + แก้ client seq/persist
* **สิ่งที่ทำ:**
  - Storage ใหม่ (`lib/push.js`): เก็บทุกอย่างใน private Blob ไฟล์เดียว `salaryhub/push/state.json` (`{ version:1, subs, tombstones, lineage, rateLimits }`) แทน record/claim/lock/tombstone/ratelimit แยกไฟล์ทั้งหมด; record มี `lastClaimDate` แทน claim markers; ลบโค้ด lock/claim/cleanupOldClaims/listAllClaims/pruneCandidate เดิม
  - `readState`: ใช้ `blob.get` shape จริงของ `@vercel/blob@2.9.0` (`{ statusCode, stream, headers, blob:{ etag } }`), อ่าน ETag จาก `result.blob.etag` (fallback `headers.get('etag')`), `get` คืน `null` หรือ `BlobNotFoundError` = state ว่าง ETag null; มี blob แต่ ETag ว่าง/JSON เสีย/version ผิด = fail closed (503, ไม่เขียนทับ)
  - `mutateState`: clone state ทุก attempt, mutator เขียนเฉพาะเมื่อจำเป็น, สร้างใหม่ด้วย `allowOverwrite:false, addRandomSuffix:false, access:'private'`, เขียนทับด้วย `{ ifMatch: etag, allowOverwrite:true }` เท่านั้น; จับ `BlobPreconditionFailedError`/already-exists (constructor name/message จริง/409/412) แล้ว retry ไม่เกิน 5 ครั้ง ครบแล้ว 503 `busy`
  - Rate limit: 10/นาที/IP ต่อ scope (`subscribe`, `resubscribe`, `unsubscribe`, `test`) ใน `state.rateLimits["<scope>:<sha256(ip)>"]` (`windowStart,count`) ผ่าน CAS เดียวกัน ใช้ร่วมทุก instance; เกิน 429 + `Retry-After` โดยไม่เขียน; prune entry เกิน 2 windows; store error 503 `rate_limit_unavailable`
  - Cap 500 + prune: subscribe record ใหม่นับใน `mutateState` เดียวกัน; เต็มให้ prune record `updatedAt` เกิน 180 วันพร้อม tombstone/lineage ที่เกี่ยวข้องก่อน; ยังเต็ม 429 `limit_reached`
  - Tombstones/lineage: unsubscribe(old) revoke ตัวเอง + descendants ตาม `lineage` ทั้งหมด (ลบ subs + ตั้ง tombstone + ลบ edges; ไม่มี record เลยไม่เขียนอะไร 200; unknown endpoint ไม่สร้าง tombstone); resubscribe ตรวจ tombstone new → 410, old หาย/disabled → 404/410, new ซ้อน → 409, สำเร็จย้าย record + `lineage[old]={newHash,createdAt}` + `tombstones[old]`; same-endpoint update in place; direct subscribe ล้าง tombstone/lineage ของตัวเอง; tombstone/lineage เกิน 7 วันถูกลบใน `mutateState`
  - Dispatch: POST/timing-safe Bearer เดิม; อ่าน state ครั้งเดียว; due = local minutes >= reminderTime และ `lastClaimDate !== localDate`; claim แบบ atomic ด้วย `mutateState` (ตรวจซ้ำ tombstone/record/keys/due/ยังไม่ claim แล้วตั้ง `lastClaimDate` + เขียน ifMatch) ก่อนส่ง; claim ล้ม/conflict = ไม่ส่ง; ส่งล้มหลัง claim = ข้ามถึงวันถัดไป; 404/410 ลบ record (ไม่ตั้ง tombstone); budget 20 วิ/send timeout 5 วิ เดิม
  - Client (`app.js`): `handlePushEndpointChangedMessage` เพิ่ม `++pushActionSeq` ยกเลิกงานค้าง, บันทึก endpoint ใหม่ และ `schedulePushReconcile()`; ทุกจุด save ตรวจ seq ก่อน, response เก่าของ A ไม่ทับ B; reconcile/sync ที่ seq เปลี่ยนจะไม่ unsubscribe A เอง (กัน lineage revoke B) แต่ schedule reconcile ใหม่; disable เคารพผล `savePushLocalState` + persist outbox: ถ้า localStorage ล้มเก็บ pending ใน memory, ยังส่ง server unsubscribe, toast "บันทึกสถานะในเครื่องไม่สำเร็จ...", retry flush ในเซสชัน
  - Tests (`tests/web-push.test.js`): fake SDK blob คืน `get()` shape จริง (`{statusCode,stream,headers,blob:{etag}}`, etag เปลี่ยนทุกเขียน), `put` รองรับ `ifMatch` และ throw `BlobPreconditionFailedError`/`BlobError` already-exists จริง, `del` throw `BlobNotFoundError` จริง; เพิ่มเทสต์ sequential ifMatch, ETag จาก blob.etag/fail-closed missing etag/corrupt, concurrent rate limit 5 calls จาก count 9, concurrent subscribe ที่ 499→สำเร็จ 1 อีก 429 limit_reached, subscribe ซ้ำหลังถึงเวลา/due guard, resubscribe/unsubscribe race สองลำดับ + concurrent, tombstone new → 410, lineage cascade, idempotent unsubscribe, 7-day cleanup, dispatch concurrent single claim/claim fail/CAS conflict/404-410 removal/isolation/budget/timeout, client message ระหว่าง reconcile + persist fail; คงเทสต์ SW/client/build hygiene เดิม
  - Docs: อัปเดต `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` ตามสถาปัตยกรรม state เดียว + CAS จริง (ไม่ overclaim ว่าทดสอบกับ Vercel Blob จริงแล้ว) และ residual risks
* **ไฟล์ที่แก้ไข:** `lib/push.js`, `app.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` (`www/` rebuild; `sw.js` คง `salaryhub-v60`)
* **สถานะ:** แก้ตาม Audit รอบสามใน working tree แล้ว ยังไม่ commit/push/deploy/สร้าง resource หรือ secret จริง; ต้องตั้ง env 5 ตัวบน Vercel + GitHub secret, deploy, ยืนยัน conditional write `ifMatch` กับ Vercel Blob จริง และทดสอบ iPhone 16.4+ standalone จริง

---

## 📅 2026-12-16 (iteration: Web Push audit fixes round 2)
* **คำสั่ง:** Ledger แจ้ง Audit ตรวจซ้ำ verdict FAIL พบ blocker จากการพิสูจน์ด้วย error class จริงของ @vercel/blob + fake blob และปัญหา race/opt-out/storage leak ต้องแก้ก่อนไปต่อ
* **สิ่งที่ทำ:**
  - Error detection (`lib/push.js`): ตรวจ error ของ `@vercel/blob@2.9.0` ด้วย constructor name/class และข้อความจริง (`BlobNotFoundError` "The requested blob does not exist", `BlobPreconditionFailedError` "Precondition failed: ETag mismatch."/already exists/409/412) เพราะคลาสจริงมี `err.name === "Error"` และไม่มี `statusCode`; แก้ทำให้ subscribe ซ้ำหลังถึงเวลา (claim มีอยู่แล้ว) ได้ 200, dispatch ข้าม claim เดิมโดย failed ไม่เพิ่ม, unsubscribe ซ้ำ idempotent 200, resubscribe ลบ old ที่หายไปแล้วได้ 200 พร้อม new active
  - Shared Blob rate limit: ย้ายจาก in-memory ต่อ instance เป็น `salaryhub/push/ratelimit/<scope>/<sha256(ip)>.json` เก็บ `windowStart`, `count` อัปเดตด้วย CAS `ifMatch` ใช้ร่วมกันทุก serverless instance, hash IP ด้วย SHA-256 (ไม่เก็บ raw IP), 10 ครั้ง/นาทีต่อ scope (subscribe/resubscribe/unsubscribe/test), เกินได้ 429 + `Retry-After`, store error/contention เกิน retries ตอบ 503 `rate_limit_unavailable` (fail closed)
  - Atomic cap: subscribe ใหม่ถือ per-endpoint lock `ep-<hash>` และ lock `subs-cap` (`salaryhub/push/locks/<name>.json` เก็บ `owner`, `expiresAt` TTL 10 วินาที, สร้างด้วย `allowOverwrite:false`, เคลียร์ lock หมดอายุด้วย `ifMatch`); cap 500 active records; เมื่อเต็ม prune record ที่ `updatedAt` เกิน 180 วันพร้อม claims เพื่อเปิดช่อง; ถ้ายังเต็ม 429 `limit_reached`; lock ที่ยังถืออยู่ 429 `busy` + `Retry-After`
  - Race/opt-out: unsubscribe/resubscribe ใช้ per-endpoint lock ร่วมกัน + tombstone `salaryhub/push/tombstones/<hash>.json` เก็บ `{ revokedAt }`; unsubscribe ลบ record + เขียน tombstone + ลบ claims ทั้งหมดของ endpoint; resubscribe ตรวจ tombstone (ตอบ 410 ไม่สร้าง B), สร้าง B, ลบ A + claims A; direct subscribe ลบ tombstone ของตนเอง; dispatch ตรวจ tombstone ก่อนส่งและข้ามถ้าพบ; client disable ส่ง unsubscribe ทั้ง stored endpoint และ current browser subscription endpoint (await browser cleanup แบบมี timeout 1.5 วินาที), SW หลัง resubscribe สำเร็จส่ง `postMessage({ type: "salaryhub-push-endpoint-changed", oldEndpoint, endpoint })` ให้ clients อัปเดต localStorage
  - Pending opt-out outbox: client เก็บ endpoint ที่ unsubscribe ไม่สำเร็จใน localStorage `salary_hub_push_pending_unsubs`, แสดงสถานะ "รอซิงก์การปิด" (ไม่ toast ว่าปิดสมบูรณ์), retry ตอน init/`online`/`visibilitychange` แม้ Push ปิดอยู่, เคลียร์เมื่อ server ตอบ ok หรือ 404 เท่านั้น
  - Storage leak: unsubscribe/resubscribe ลบ claims ของ endpoint เดิม; dispatch ทำ cleanup claims เก่ากว่า 7 วันทั้ง per-record และ global (list prefix `salaryhub/push/claims/` + parse วันที่) ภายใต้ time budget
  - Tests (`tests/web-push.test.js`): ใช้ `BlobNotFoundError`/`BlobPreconditionFailedError` จริงจาก `@vercel/blob` ใน fake blob SDK (ตรวจว่า `name === "Error"` และข้อความจริง), fake SDK blob store ครอบ handler จริง (subscribe ซ้ำ 200, dispatch skip failed 0, unsubscribe ซ้ำ 200, resubscribe old notfound 200), shared rate limit สอง instance + CAS retry + fail-closed 503, cap concurrent + lock expiry/busy + 180d prune, tombstone lifecycle + resubscribe/unsubscribe race ทั้งสองลําดับ, global/per-record claim cleanup, client outbox disable/retry online+visibility+init, SW postMessage + endpoint-changed message, bounded disable cleanup
  - Docs: อัปเดต `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` ระบุ shared Blob rate limit (ไม่ใช่ WAF), atomic locks/cap + 180 วัน prune, tombstone/outbox, claim cleanup, at-most-once tradeoff และ residual risks ตามจริง
* **ไฟล์ที่แก้ไข:** `lib/push.js`, `app.js`, `sw.js`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `WORK_LOG.md`, `docs/HANDOVER.md` (`www/` rebuild)
* **สถานะ:** แก้ครบทุกข้อ 1-7 ใน working tree ยังไม่ commit/push/deploy และไม่ได้สร้าง resource/secret จริง; ต้องตั้ง env 5 ตัวบน Vercel + GitHub secret และทดสอบกับ Vercel Blob/serverless + iPhone จริง

---

## 📅 2026-12-16 (iteration: Web Push audit fixes)
* **คำสั่ง:** Ledger แจ้ง Audit ตรวจ Web Push รอบแรกแล้ว FAIL พบ blocker ด้านความปลอดภัย/ความน่าเชื่อถือ ต้องแก้ก่อนส่ง Probe/Inspector รอบถัดไป
* **สิ่งที่ทำ:**
  - Storage เปลี่ยนจากไฟล์ JSON เดียว `subscriptions.json` เป็น per-endpoint private Blob: `salaryhub/push/subs/<sha256(endpoint)>.json` และ claim marker แยกต่อวัน `salaryhub/push/claims/<sha256(endpoint)>/<YYYY-MM-DD>.json` เก็บเฉพาะ `{ claimedAt }`; record เก็บ `endpoint`, `expirationTime`, `keys.p256dh`, `keys.auth`, `reminderTime`, `timezone`, `enabled`, `createdAt`, `updatedAt` (ตัด `lastNotifiedDate` ออก); subscribe/unsubscribe/resubscribe เขียน/ลบเฉพาะ record ของ endpoint ตัวเอง; dispatch ไม่เขียนทับ subscription record เลย
  - กันส่งซ้ำแบบ at-most-once: dispatch สร้าง claim marker ด้วย `allowOverwrite: false` ก่อนส่งทุกครั้ง; ถ้า marker มีอยู่แล้ว/เขียนไม่สำเร็จ/ส่งล้มหลัง claim จะข้าม (ไม่ retry วันเดิม) และ best-effort ลบ marker เก่ากว่า 7 วัน; subscribe/resubscribe หลังเวลาท้องถิ่นถึงกำหนดจะสร้าง claim ของวันนี้กันส่งย้อนหลัง; บันทึก tradeoff ใน docs
  - Dispatch: POST เท่านั้น (405 Allow: POST), timing-safe Bearer, timeout ต่อ send 5 วินาที, budget รวม 20 วินาที หยุดแล้วคืน `processed`/`remaining`, 404/410 ลบ record, error อื่นไม่ลบ, `vercel.json` ตั้ง `functions["api/push/dispatch.js"].maxDuration = 30`, workflow `curl --max-time 45`
  - Validation/SSRF: allowlist host push service (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, host ใต้ `.notify.windows.com`), HTTPS เท่านั้น, ห้าม username/password/port อื่นนอกจาก 443/IP literal, p256dh ต้อง decode ได้ 65 bytes ขึ้นต้น `0x04`, auth 16 bytes, `expirationTime` เป็น null หรืออนาคต, subscribe ปฏิเสธ `enabled !== true` และไม่เก็บ disabled record, test endpoint ส่งเฉพาะ record `enabled: true` (404 ถ้าไม่มี/disabled, 502 ถ้าส่งล้ม)
  - Abuse mitigation: cap 500 active records, in-memory rate limit 10 ครั้ง/นาทีต่อ IP (`x-forwarded-for`/`x-real-ip`) สำหรับ subscribe/resubscribe/unsubscribe/test ตอบ 429 + `Retry-After`; บันทึกว่าเป็น best-effort ต่อ serverless instance ไม่ใช่ distributed/WAF
  - Client: `savePushLocalState` คืนผลสำเร็จ/ล้มเหลว, rollback server+browser เมื่อ save local ล้มหลัง subscribe สำเร็จ, busy lock ปิดปุ่มระหว่างทำงานกันคลิกซ้อน, fetch/SW timeout ด้วย `AbortController`/promise race, disable ส่ง unsubscribe ทันทีด้วย endpoint ที่เก็บไว้ไม่รอ `serviceWorker.ready`, reconcile ตอน init และ `visibilitychange` (sync ซ้ำ/ล้างสถานะถ้า subscription หาย/สถานะ pending `รอซิงก์` เมื่อ sync ล้ม), ปุ่มทดสอบได้ 404 จะ resubscribe ใหม่และแจ้งผู้ใช้
  - Service Worker bump cache เป็น `salaryhub-v60`: เพิ่ม `pushsubscriptionchange` ขอ public key จาก `/api/push/public-key`, subscribe ใหม่ด้วย `userVisibleOnly` + `applicationServerKey`, POST `/api/push/resubscribe` ด้วย `{ oldEndpoint, subscription }`; เพิ่ม API `api/push/resubscribe.js` + handler ตรวจ record เดิม (404 ถ้าไม่พบ), สร้าง record ใหม่ keyed hash(newEndpoint) ด้วย reminderTime/timezone/createdAt เดิม, อัปเดต `updatedAt`, ลบ record เดิม, มี claim guard และ rate limit
  - Workflow: ส่ง secret ผ่าน `env`, curl ใช้ `$PUSH_DISPATCH_SECRET`, เพิ่ม `permissions: {}`, `concurrency` group `push-dispatch` (`cancel-in-progress: false`), `timeout-minutes: 5`, POST, cron */15 + workflow_dispatch
  - Deploy: `.vercelignore` เอา `package-lock.json` ออก, `vercel.json` ใช้ `npm ci --omit=dev`
  - Tests: เขียน `tests/web-push.test.js` ใหม่ครอบ validation/SSRF/key bytes/expiration/enabled, subscribe/unsubscribe/resubscribe/test/dispatch, rate limit 429, cap 500, claim marker at-most-once (write fail/send fail ไม่ retry วันเดิม/วันถัดไป retry/duplicate skip), 404/410 cleanup, claim cleanup 7 วัน, send timeout + total budget, concurrency/isolation (concurrent subscribe, dispatch เดียวกันส่งครั้งเดียว, ไม่ปลุก record ที่ปิด/ลบ), Blob per-record/claim adapter, SW VM (v60, push, click, /api bypass, pushsubscriptionchange), client VM flows (save fail, timeout, busy lock/UI disable, rollback, disable ไม่ค้าง, reconcile/pending, 404 resubscribe, time sync), workflow/vercel/lockfile/secret hygiene; ยังผูกเข้า `npm test` (7 ชุด) และ `npm run test:all` (11 ชุด)
  - Docs: อัปเดต `README.md`, `PROGRESS.md`, `docs/HANDOVER.md`, `WORK_LOG.md` ให้ระบุข้อมูลที่เก็บครบทุก field, per-endpoint + claim marker, at-most-once tradeoff, residual risks (in-memory rate limit, cap, last-writer-wins ต่อ endpoint, GitHub Actions delay/disable, ยังไม่ทดสอบ iPhone จริง) และเลิกเรียก race ว่าเล็กน้อย
* **ไฟล์ที่เพิ่ม:** `api/push/resubscribe.js`
* **ไฟล์ที่แก้ไข:** `lib/push.js`, `app.js`, `sw.js`, `vercel.json`, `.vercelignore`, `.github/workflows/push-dispatch.yml`, `tests/web-push.test.js`, `README.md`, `PROGRESS.md`, `WORK_LOG.md`, `docs/HANDOVER.md`, `www/` (build)
* **ผลตรวจ:** `node --check` ผ่านทุกไฟล์ JS, `tests/web-push.test.js` ผ่าน (exit 0), `npm test` ผ่าน 7/7 ชุด, `npm run test:all` ผ่าน 11/11 ชุด, `npm run build` exit 0, `git diff --check` exit 0
* **สถานะ:** แก้ครบทุกข้อ A-F ใน working tree ยังไม่ commit/push/deploy และยังไม่ได้สร้าง env/Blob/GitHub secret จริง; ต้องตั้ง env 5 ตัวบน Vercel (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_DISPATCH_SECRET`, `BLOB_READ_WRITE_TOKEN`) + GitHub Actions secret `PUSH_DISPATCH_SECRET` และทดสอบบน iPhone จริง

---
---

## 📅 2026-12-16 (iteration: Web Push)
* **คำสั่ง:** เจ้าของสั่ง "ผมอยากให้มันแจ้งเตือนนอกแอพ" และเลือกทางเลือกเพิ่มระบบ Web Push ให้แอป (มีเซิร์ฟเวอร์เล็ก ๆ บน Vercel)
* **สิ่งที่ทำ:**
  - Client (`app.js`, `index.html`, `style.css`): เพิ่มส่วน "แจ้งเตือนนอกแอป (Push)" แยกจาก in-app เดิมในหน้าตั้งค่าเตือนบันทึกโอที มีสถานะ/คำอธิบายว่าต้องมีอินเทอร์เน็ต ปุ่มเปิด-ปิดแบบ opt-in ชัดเจน ปุ่มทดสอบแจ้งเตือนนอกแอป และคำแนะนำเฉพาะกรณี iOS ต้องติดตั้งที่หน้าจอโฮมก่อน / ถูกปฏิเสธใน Settings / เบราว์เซอร์ไม่รองรับ; ขอ public key จาก `GET /api/push/public-key`, ขออนุญาต `Notification.requestPermission()` ใน click flow, subscribe ด้วย `userVisibleOnly: true` + `applicationServerKey` (Uint8Array จาก base64url), POST `/api/push/subscribe` เฉพาะ `{ subscription, reminderTime, timezone, enabled: true }`; ถ้า server error ให้ unsubscribe local และ rollback สถานะ; ปิดแล้ว unsubscribe local + POST `/api/push/unsubscribe` แบบ best-effort; เปลี่ยนเวลาขณะเปิดอยู่ให้ POST subscribe ซ้ำด้วย subscription เดิม; ปิด toggle หลัก "เปิดระบบเด้งถามโอที" ให้ปิด push ด้วย; เก็บสถานะเฉพาะ `{ enabled, endpoint }` ใน localStorage คีย์ใหม่ `salary_hub_push_state`; แยก pure helpers (`base64UrlToUint8Array`, `buildPushSubscriptionPayload`, `getPushSupportInfo`) และไม่ส่งข้อมูลเงินเดือน/รายจ่าย/ประวัติ/คำตอบ OT ขึ้น server
  - Service Worker (`sw.js`): bump `CACHE_NAME` เป็น `salaryhub-v59`; เพิ่ม `push` listener อ่าน `event.data.json()` แบบกัน error แล้ว `showNotification` พร้อม icon/badge `./icon-192.png`, tag `salaryhub-ot-reminder`, data `{ url: './' }`; เพิ่ม `notificationclick` โฟกัสหน้าต่างเดิมของ origin หรือ `openWindow('./')`; fetch handler ข้ามทุก request ที่ pathname ขึ้นต้นด้วย `/api/` โดยไม่แตะ static cache เดิม
  - Backend Vercel (`lib/push.js`, `api/push/public-key.js`, `api/push/subscribe.js`, `api/push/unsubscribe.js`, `api/push/test.js`, `api/push/dispatch.js`): validation เข้มของ subscription/เวลา/timezone, จำกัด record 1000 รายการ, เก็บ JSON เดียว `salaryhub/push/subscriptions.json` บน Vercel Blob แบบ private (`@vercel/blob`), กันส่งย้อนหลังด้วย `lastNotifiedDate` ตามวันท้องถิ่น/timezone, dispatch ตรวจ Bearer secret แบบ timing-safe, ส่งผ่าน `web-push` พร้อม TTL 3600, ตอบ 200 พร้อม `{ checked, sent, removed, failed }` โดยไม่คืน endpoint/secret, ลบ record เมื่อ push ตอบ 404/410, error อื่นไม่ลบและไม่ทำให้ batch ล้ม, รองรับ POST/GET, method อื่น 405, input ผิด 400, env ขาด 503; เพิ่ม dependencies `web-push` และ `@vercel/blob`; ปรับ `vercel.json` `installCommand` เป็น `npm install --omit=dev` โดยคง static config เดิม
  - Scheduler: เพิ่ม `.github/workflows/push-dispatch.yml` รัน cron `*/15 * * * *` + `workflow_dispatch` ยิง `POST https://mysalary-hazel.vercel.app/api/push/dispatch` ด้วย `Authorization: Bearer ${{ secrets.PUSH_DISPATCH_SECRET }}` (เพราะ Vercel Hobby cron รันราย 15 นาทีไม่ได้)
  - Tests: เพิ่ม `tests/web-push.test.js` ครอบ validation subscribe/unsubscribe/test, public-key, dispatch auth (ไม่มี/ผิด/ถูก), timezone/due logic (ก่อนเวลาไม่ส่ง, ถึงเวลา/เลยเวลาส่งครั้งเดียว, วันเดิมไม่ซ้ำ, วันถัดไปส่งอีก, lastNotifiedDate ตอน subscribe หลังเวลาวันนี้), 404/410 ลบ record, error อื่นไม่ลบ, store ว่าง, env ขาด 503, Blob adapter, SW push/click/ข้าม `/api/`/v59 ใน VM, UI/pure helpers/ไม่ส่งข้อมูลเงินเดือน, ไม่มี private key ใน repo, route/workflow/vercel config ครบ; ผูกเข้า `npm test` (7 ชุด) และ `npm run test:all` (11 ชุด); build `www/` ให้ตรง root
  - Docs: อัปเดต `PROGRESS.md`, `README.md` (ฟีเจอร์ Web Push, ข้อจำกัด iOS 16.4+ ติดตั้งหน้าจอโฮม, ต้องมีอินเทอร์เน็ต, env/Blob/GitHub secret, ข้อมูลที่ออกจากเครื่องมีแค่ push subscription + เวลา + timezone) และ `docs/HANDOVER.md`
* **ไฟล์ที่เพิ่ม:** `lib/push.js`, `api/push/public-key.js`, `api/push/subscribe.js`, `api/push/unsubscribe.js`, `api/push/test.js`, `api/push/dispatch.js`, `.github/workflows/push-dispatch.yml`, `tests/web-push.test.js`
* **ไฟล์ที่แก้ไข:** `app.js`, `index.html`, `style.css`, `sw.js`, `vercel.json`, `package.json`, `package-lock.json`, `WORK_LOG.md`, `PROGRESS.md`, `README.md`, `docs/HANDOVER.md`, `www/` (build)
* **ผลตรวจ:** `node --check` ไฟล์ใหม่/ที่แก้ผ่าน, `npm test` ผ่าน 7/7 ชุด (exit 0), `npm run test:all` ผ่าน 11/11 ชุด (exit 0), `npm run build` exit 0 (`www/` ตรง root), `git diff --check` exit 0
* **สถานะ:** โค้ด/เทสต์/เอกสารพร้อมส่งตรวจ ยังไม่ commit/push/deploy และยังไม่ได้สร้าง env/Blob store/GitHub secret จริง; ต้องตั้งค่า `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_DISPATCH_SECRET`, `BLOB_READ_WRITE_TOKEN` บน Vercel และ `PUSH_DISPATCH_SECRET` ใน GitHub Actions secrets ก่อนใช้งานจริง; ยังไม่ได้ทดสอบมือบน iPhone Safari จริง

---

## 📅 2026-12-16 (iteration)
* **คำสั่ง:** เจ้าของสั่ง "ทำงานค้างให้เสร็จก่อน" เก็บงานค้างรอบ UI ล่าสุดในแท็บเงินเดือนให้เสร็จสมบูรณ์และพร้อมส่งตรวจ
* **สิ่งที่ทำ:**
  - ตรวจ diff ค้าง 4 ไฟล์ (`app.js`, `index.html`, `style.css`, `sw.js`) ให้ markup/CSS/JS ตรงกันทั้ง dark และ light theme: การ์ดรวมยอดรายรับ (`salary-total-card` / `#tableTotalRevenue`) อยู่เหนือการ์ดมือถือและตาราง, การ์ดเงินเดือนบนมือถือใช้ `.has-value` เมื่อยอดมากกว่า 0 และ `.is-zero` เมื่อยอดเป็น 0 พร้อม footer ป้าย "รวม"
  - ตรวจแล้วไม่พบ id ซ้ำ, `#tableTotalRevenue` มีเพียงจุดเดียวและยังอัปเดตค่าจาก `calculations.totalRevenue`, asset ใน `sw.js` ครบทั้ง root และ `www/`
  - เพิ่ม `tests/salary-ui-regression.test.js` ครอบลำดับการ์ดรวมยอดก่อนการ์ดมือถือ/ตาราง, การ render จริงผ่าน VM (สถานะ `has-value`/`is-zero`, footer รวม, จำนวนแถวตาราง, การอัปเดต `#tableTotalRevenue` รวมถึงกรณีเป็นศูนย์), กฎ CSS ของทั้งสองสถานะและทั้งสองธีม, ความตรงกันของ `CACHE_NAME` ระหว่าง root กับ `www` และ asset ที่ระบุใน `sw.js` มีอยู่จริง
  - ผูกเทสต์ใหม่เข้ากับ `npm test` และ `npm run test:all`; build `www/` ด้วย `npm run build` ให้ตรงกับ root
  - อัปเดต `PROGRESS.md` และ `README.md` ให้ตรงกับโค้ดปัจจุบัน (cache `salaryhub-v58`, จำนวนชุดเทสต์, ไม่มี Savings Goal tracker แล้ว)
  - แก้ตาม Audit notes (PASS-WITH-NOTES): เพิ่ม guard ใน `tests/salary-ui-regression.test.js` ให้ตรวจ `www/` เฉพาะเมื่อมีโฟลเดอร์ที่ build แล้ว (ถ้าไม่มีจะพิมพ์ข้อความ SKIP ชัดเจนโดยยังตรวจ root ตามปกติ แต่ถ้ามี `www/` ต้องมีองค์ประกอบครบ โดยไฟล์หลัก 6 ไฟล์ (`index.html`, `app.js`, `style.css`, `sw.js`, `manifest.json`, `manifest.webmanifest`) ต้องตรงกับ root ทุกไฟล์ และ asset อื่นที่อ้างอิงใน `sw.js` ต้องมีอยู่จริงครบทั้ง root และ `www/`); เปิดให้ `.salary-item-badge` wrap ได้ในการ์ดมือถือ 2 คอลัมน์ (`.salary-card-body` `flex-wrap: wrap`, badge `white-space: normal` + `overflow-wrap: anywhere` + `min-width: 0`) เพื่อให้ข้อความ "ลาครึ่งวัน N วัน หัก ฿..." แสดงครบ; ลบ opacity ซ้อนของ `.salary-card-item.is-zero` และ `.salary-item-amount` แล้วใช้สี `--text-muted` + น้ำหนัก 500 แทน ทำให้คอนทราสต์ยอดเงิน zero ผ่าน WCAG AA (light 5.20:1, dark 6.42:1 ขั้นต่ำ); ปรับเทสต์ CSS เป็นการตรวจเชิงความหมาย (rule ของ state/ธีม, ลำดับ light override, คุณสมบัติสำคัญ, คอนทราสต์ที่คำนวณจริง, badge wrap) แทนการล็อกค่าสี/เงา/px
* **ไฟล์ที่แก้ไข:** `app.js` (ค้างเดิม), `index.html` (ค้างเดิม), `style.css` (ค้างเดิม + แก้ตาม Audit notes), `sw.js` (ค้างเดิม), `tests/salary-ui-regression.test.js`, `package.json`, `WORK_LOG.md`, `PROGRESS.md`, `README.md`, `www/` (build)
* **สถานะ:** เรียบร้อย พร้อมส่งตรวจ (ยังไม่ commit; ยังไม่ได้ทดสอบมือบน iPhone Safari)

---

## 📅 2026-11-15 (iteration)
* **คำสั่ง:** ปรับการ์ดสรุปรายปีให้คล้ายรายการบันทึกรายเดือน / ตัดปุ่ม +/- ออก (โอทีเพิ่มที่ปฏิทินโอทีเท่านั้น) / ลบปุ่ม mobile top bar / ออกแบบการ์ดเงินเดือนใหม่ / ลบข้อความในวงเล็บของชื่อรายการ / จัดโครงสร้างภายใน `app.js`
* **สิ่งที่ทำ:**
  - สรุปรายปีใช้โครง `history-card` เดียวกับรายการรายเดือน
  - ลบ stepper `.stepper-wrap` / `stepSlider` ออก; โอทีเพิ่มผ่านปฏิทินโอที
  - ลบ `#mobileQuickLockBtn` และ `#mobileCalendarBtn`; อัปเดตเทสต์ให้สอดคล้อง
  - การ์ดเงินเดือน mobile จัดเป็น head/body/foot; ลบข้อความในวงเล็บออกจากชื่อรายการ
  - `app.js`: ลบฟังก์ชันซ้ำ `getThaiMonthSortKey`, ใช้ `THAI_MONTHS` กลาง, จัดกลุ่ม/หมายเหตุ section และ subsection, ย้าย `syncCurrentMonthToHistory` ไปกลุ่ม History
  - Bump Service Worker cache `salaryhub-v37` → `salaryhub-v52`
  - รัน `npm run test:all` ผ่าน 9/9 ทุกรอบ
* **ไฟล์ที่แก้ไข:** `index.html`, `app.js`, `style.css`, `sw.js`, `tests/new-features.test.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-11-15 01:20:00
* **คำสั่ง:** "ออกแบบหน้านี้ใหม่ (แท็บประวัติ)" โดยใช้ design system ที่มีอยู่
* **สิ่งที่ทำ:**
  - ออกแบบหน้า **ประวัติ** ใหม่: hero header, บล็อกสรุปภาพรวมรายปี, และบล็อกรายการบันทึกรายเดือน
  - ปรับโครงสร้าง `#history-tab` และสไตล์ให้เน้นรายการรายเดือน (การ์ดชัดขึ้น, metric grid, empty state ใหม่)
  - ปรับ `renderAnnualSummary` / `renderHistoryList` ให้ส่ง markup ใหม่ โดยคง id/handler เดิม (`annualSummaryToggle`, `annualSummary`, `clearHistoryBtn`, `loadHistoryRecord`, `deleteHistoryRecord`)
  - ล้าง CSS history แบบเก่าที่ชนกัน, bump Service Worker cache `salaryhub-v37` → `salaryhub-v38`
  - รัน `npm run test:all` ผ่าน 9/9 และตรวจบนเบราว์เซอร์ (toggle สรุปปี, empty state, ไม่มี console error)
* **ไฟล์ที่แก้ไข:** `index.html`, `app.js`, `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย (ยังไม่ commit/push)

---

## 📅 2026-11-15 01:28:00
* **คำสั่ง:** "ปรับตามที่คอมเม้นท์" (ย้ายปุ่มล้างประวัติ, สลับลำดับบันทึกรายเดือนขึ้นก่อนสรุปรายปี)
* **สิ่งที่ทำ:**
  - ย้าย `#clearHistoryBtn` จาก hero ด้านบนไปไว้ที่ header ของบล็อก **รายการบันทึกรายเดือน**
  - จัดลำดับใหม่: รายการบันทึกรายเดือนอยู่ด้านบน, สรุปภาพรวมรายปีอยู่ด้านล่าง
  - Bump Service Worker cache `salaryhub-v38` → `salaryhub-v39`
  - รัน `npm run test:all` ผ่าน 9/9 และตรวจในเบราว์เซอร์ (ลำดับ/ตำแหน่งปุ่มถูกต้อง)
* **ไฟล์ที่แก้ไข:** `index.html`, `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย (ยังไม่ commit/push)

---

## 📅 2026-11-15 01:36:00
* **คำสั่ง:** ปรับตามคอมเมนต์เพิ่ม — ย้ายปุ่มล้างประวัติให้อยู่ header เดียวกับรายการบันทึก (ขวา), ลบไอคอนใน empty state สรุปรายปี
* **สิ่งที่ทำ:**
  - จัด `#clearHistoryBtn` ให้อยู่ใน `.history-block-header` เดียวกับหัวข้อ "รายการบันทึกรายเดือน" ชิดขวา
  - ลบ `.annual-empty-icon` ออกจาก empty state สรุปรายปี
  - Bump Service Worker cache `salaryhub-v39` → `salaryhub-v40`
  - รัน `npm run test:all` ผ่าน 9/9 และตรวจในเบราว์เซอร์
* **ไฟล์ที่แก้ไข:** `index.html`, `app.js`, `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย (ยังไม่ commit/push)

---

## 📅 2026-11-15 01:45:00
* **คำสั่ง:** ปรับการ์ดประวัติ — ตัวเลขรายรับ/รายจ่าย/คงเหลืออยู่แถวเดียว, ย้ายปุ่มเปิด/ลบไปขวาของส่วนเดือน
* **สิ่งที่ทำ:**
  - ปรับ `renderHistoryList` ให้ปุ่มเปิด/ลบอยู่ใน `.history-month` (ชิดขวา) และ stats แสดงเป็นแถวเดียว 3 คอลัมน์
  - ปรับ CSS ให้ `.history-card-stats` เป็นแถวเดียว, จัด label/value ในบรรทัดเดียว, responsive คง 1 แถวแบบกระชับบนจอเล็ก
  - Bump Service Worker cache `salaryhub-v41` → `salaryhub-v42`
* **ไฟล์ที่แก้ไข:** `app.js`, `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย (ยังไม่ commit/push)

---

## 📅 2026-11-15 00:56:00
* **คำสั่ง:** "ในหน้าประวัติยังไม่ถูกใจผมเท่าไหร่ย้ายประมาณการภาษีไปไว้ที่อื่น" → เลือก "เอาไปไว้เป็นหัวข้อในหน้าตั้งค่า"
* **สิ่งที่ทำ:**
  - ย้ายการ์ด "ประมาณการภาษี ภ.ง.ด.91" ออกจากแท็บ **ประวัติ** ไปเป็นหน้าใหม่ใน **ตั้งค่า** (`data-settings-page="tax"`)
  - เพิ่มเมนูกลุ่ม "ภาษี & ค่าลดหย่อน" พร้อมแถว "ประมาณการภาษี ภ.ง.ด.91"
  - เปลี่ยนจาก accordion เป็นหน้าตั้งค่าเต็ม (ใช้ `settings-page-header` + ปุ่มย้อนกลับเดิม) ไม่ต้องกดกาง
  - ลบ handler accordion ที่ไม่ใช้แล้ว (`taxAccordionToggle` / `taxAccordionBody` / `taxChevronIcon`) และ CSS ที่ตายแล้ว
  - คง id เดิมทั้งหมด (`taxEstimatedAnnual`, `taxBracketBadge`, `taxPvdInput` ฯลฯ) — สูตรคำนวณไม่แตะ
  - Bump Service Worker cache `salaryhub-v36` → `salaryhub-v37`
  - รัน `npm run test:all` ผ่านครบทั้ง 9 ชุด และทดสอบบนเบราว์เซอร์ (เปิดหน้า/กรอกลดหย่อน/ปุ่มย้อนกลับ)
* **ไฟล์ที่แก้ไข:** `index.html`, `app.js`, `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-11-14 23:55:39
* **คำสั่ง:** "ต้องแก้ส่วนไหนก่อน" → เลือกแนวทาง "ตัด Backup ออกถาวร"
* **สิ่งที่ทำ:**
  - ลบฟีเจอร์ Backup Export/Import (JSON) ออกถาวรตามที่ผู้ใช้ยืนยัน
  - ลบ dead code `buildBackupPayload()` และ `validateBackupPayload()` ออกจาก `app.js`
  - ปรับ `tests/phase3-regression.test.js`, `tests/phase3-dataflow.test.js`, `tests/pwa-pin-regression.test.js` ให้สอดคล้องกับการลบฟีเจอร์ (ไม่ให้ test พัง)
  - อัปเดต `README.md` และ `PROGRESS.md` ให้ตรงกับสถานะจริง
  - Bump Service Worker cache `salaryhub-v34` → `salaryhub-v35`
  - รัน `npm run test:all` ผ่านครบทั้ง 9 ชุด
* **ไฟล์ที่แก้ไข:** `app.js`, `tests/phase3-regression.test.js`, `tests/phase3-dataflow.test.js`, `tests/pwa-pin-regression.test.js`, `README.md`, `PROGRESS.md`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-09-05 23:43:25
* **คำสั่ง:** "push up"
* **สิ่งที่ทำ:** 
  - สเตจไฟล์การเปลี่ยนแปลงทั้งหมดเข้า git staging
  - Commit การแก้ปัญหาไอคอน iOS Safari ("fix: resolve iOS Safari Home Screen monogram icon issue")
  - Push การเปลี่ยนแปลงขึ้น GitHub repository (`main`)
* **ไฟล์ที่แก้ไข:** `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-09-05 23:42:00
* **คำสั่ง:** "พบปัญหาคือตอนนี้ เว็บแอพไอคอนไม่ขึ้น ผมdeploy งานแล้วเปิดผ่านบราวเซอร์ในไอโฟน ผมกดเพิ่มไปยังหน้าจอโฮม ตอนให้ตั้งชื่อรูปไอคอนไม่ยอมเปลี่ยน มันเป็นรูปตัวหนังสือตัวแรกของชื่อแทนแก้ยังไข"
* **สาเหตุที่พบ:** 
  1. ไฟล์ `manifest.json` มี `icon.svg` อยู่ใน array `icons` ตัวแรก ซึ่ง WebKit บน iOS ไม่รองรับ SVG เป็นไอคอนหน้าจอโฮม ทำให้ WebKit ประมวลผลล้มเหลวและ fallback ไปใช้ตัวอักษรตัวแรก (Monogram)
  2. แท็ก `<link rel="manifest">` อยู่ก่อนหน้า `<link rel="apple-touch-icon">` ทำให้ Safari ตีความ manifest ก่อน
  3. Safari บน iOS มีการแคชประวัติไอคอนที่เคยโหลดไม่ผ่าน (404/Fail cache) อย่างฝังแน่น ต้องใส่ version query string (`?v=2`) เพื่อบังคับให้ Safari ดึงไอคอนใหม่
  4. Service Worker ยังเป็นเวอร์ชัน v29 และไม่มี `ignoreSearch: true` สำหรับค้นหาแคชเมื่อมี query string
* **สิ่งที่ทำ:** 
  - ลบ SVG ออกจาก `manifest.json` `icons` และกำหนดเฉพาะไฟล์ PNG (`192x192`, `512x512`) พร้อมระบุ `purpose: "any"` และ `"maskable"` อย่างถูกต้อง
  - สลับลำดับใน `index.html` ให้ `<link rel="apple-touch-icon">` อยู่ก่อน manifest พร้อมใส่ query parameter `?v=2` เพื่อเคลียร์แคช Safari
  - อัปเดต `sw.js` เป็น `salaryhub-v30` และเพิ่ม `{ ignoreSearch: true }` ให้ระบบค้นหาไฟล์แคชได้แม้มี query string
  - ปรับปรุง `scripts/generate-icons.js` และทดสอบชุด Regression Test ผ่านฉลุย 100% ทั้ง 9 ชุด
* **ไฟล์ที่แก้ไข:** `manifest.json`, `index.html`, `sw.js`, `scripts/generate-icons.js`, `tests/pwa-pin-regression.test.js`, `TASK.md`, `PROGRESS.md`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย พร้อมทดสอบบน Safari

---

## 📅 2026-09-05 23:19:33
* **คำสั่ง:** "อัพขึ้น git"
* **สิ่งที่ทำ:** 
  - เพิ่มไฟล์การเปลี่ยนแปลงทั้งหมดเข้า git staging
  - Commit การจัดระเบียบโครงสร้างไฟล์เข้า branch main
  - Push การเปลี่ยนแปลงขึ้น GitHub repository
* **ไฟล์ที่แก้ไข:** `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-09-05 23:18:00
* **คำสั่ง:** "ไฟล์ในโฟลเดอร์นี้เยอะมากเลยจัดการให้สะอานหน่อยโดยไม่กระทบกับโปรเจกต์"
* **สิ่งที่ทำ:** 
  - จัดระเบียบแยกโครงสร้างโฟลเดอร์ root จาก 31 ไฟล์เหลือ 17 ไฟล์ที่จำเป็น
  - ย้ายชุด Regression Tests 9 ไฟล์ไปไว้ใน `tests/` และปรับ Path ให้ชี้ไปที่ root อย่างถูกต้อง
  - ย้ายสคริปต์เจนเนอเรตไอคอนไปไว้ใน `scripts/`
  - ย้ายไฟล์ข้อมูลและ Excel อ้างอิงไปไว้ใน `data/`
  - ย้ายคู่มือส่งต่องานไปไว้ใน `docs/`
  - อัปเดต `package.json` คำสั่ง `test`, `test:all`, `icons:gen` และอัปเดตเอกสาร `AGENTS.md`, `PROJECT.md`, `README.md`
  - รันการทดสอบผ่านฉลุย 100% ทั้ง 9 ชุดการทดสอบ
* **ไฟล์ที่แก้ไข:** `package.json`, `AGENTS.md`, `PROJECT.md`, `README.md`, `TASK.md`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:48:00
* **คำสั่ง:** "ใส่สีให้หน่อยแต่ไม่ต้องเด่นมากให้เข้ากับภาพรวมด้วย"
* **สิ่งที่ทำ:** 
  - เพิ่มสีสันแบบละมุน (Subtle Harmonious Color Accents) ให้กับการ์ดรายจ่ายแต่ละหมวดหมู่
  - เพิ่ม Soft Icon Badge ที่มีพื้นหลังโปร่งแสง 12% และสัญลักษณ์ไอคอนสีพาสเทลแยกตามประเภทหมวดหมู่ (ค้ารถ, ค่าน้ำมัน, ค่าไฟ, ค่ากิน, เงินเก็บ ฯลฯ)
  - เพิ่มเส้นขอบข้างบางๆ 3px สีนุ่มนวลสบายตา เข้ากับภาพรวมทั้งโหมดมืดและโหมดสว่างอย่างลงตัว
  - อัปเดต Cache Name เป็น v27 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `app.js`, `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:46:00
* **คำสั่ง:** "เวลาอยู่โหมดสว่าง มองไม่ค่อยเห็นช่องให้เลื่อน"
* **สิ่งที่ทำ:** 
  - เพิ่มการตั้งค่าสีพื้นหลังแถบสไลเดอร์ (`.sim-slider` และ `.custom-slider`) ในโหมดสว่าง (Light Mode) ให้เป็นสีเทาตัดขอบ `#cbd5e1 / #94a3b8` ชัดเจน มองเห็นรางสไลด์ได้ 100%
  - ปรับสีปุ่มเลื่อน (Thumb) ในโหมดสว่างให้เป็นสีเขียวเข้ม `#0d9488` สวยงาม คมชัด และคอนทราสต์สูง
  - อัปเดต Cache Name เป็น v26 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:42:00
* **คำสั่ง:** "แบ่งเป็นสองช่อง"
* **สิ่งที่ทำ:** 
  - แก้ไขการบังคับแสดงผลหน้าบันทึกรายจ่ายต่อเดือน (Monthly Expenses) ให้เป็น 2 คอลัมน์ (2 Cards per Row) ทั้งบนหน้าจอมือถือและคอมพิวเตอร์
  - นำคำสั่ง `grid-template-columns: 1fr !important` ใน Media Query ออก และตั้งค่าเป็น `repeat(2, minmax(0, 1fr)) !important` ทุกขนาดหน้าจอ
  - อัปเดต Cache Name เป็น v25 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:39:00
* **คำสั่ง:** "วางปุ่มใหม่เรียงปุ่มให้สวย"
* **สิ่งที่ทำ:** 
  - จัดเรียงปุ่มคำสั่งในหน้าประวัติบันทึกรายเดือน (ส่งออก, นำเข้า, ล้างประวัติ) ให้อยู่ในแถวเดียวกันอย่างสวยงาม สมมาตร และไม่ตกบรรทัด
  - กำหนดขนาดปุ่มกะทัดรัด (สูง 32px ฟอนต์ 11.5px) พร้อมปรับ Responsive บนจอมือถือให้กระจาย 3 คอลัมน์เท่ากันเป๊ะ
  - อัปเดต Cache Name เป็น v24 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `index.html`, `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:36:00
* **คำสั่ง:** "หน้าการคำนวนเอาปุ่มส่งออกข้อมูลกับนำเข้าข้อมูลออก เอาไปใส่ไว้ที่อื่น"
* **สิ่งที่ทำ:** 
  - นำปุ่ม "ส่งออกข้อมูลสำรอง" และ "นำเข้าข้อมูลสำรอง" ออกจากหน้าตั้งค่าการคำนวณ (Calculation Settings) เพื่อให้หน้าการคำนวณกระชับ สะอาดตา
  - ย้ายปุ่มสำรองข้อมูลและนำเข้าข้อมูลไปไว้ในแถบเมนูของแท็บ "ประวัติบันทึกรายเดือน" (History Tab) ซึ่งเป็นหมวดหมู่จัดการข้อมูลโดยตรง
  - อัปเดต Cache Name เป็น v23 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `index.html`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:32:00
* **คำสั่ง:** "ออกแบบใหม่ให้กระชับขึ้น"
* **สิ่งที่ทำ:** 
  - ออกแบบหน้า "บันทึกรายจ่ายต่อเดือน (Monthly Expenses)" ใหม่เป็นเลย์เอาต์ 2 คอลัมน์ (Compact 2-Column Grid)
  - ปรับขนาดการ์ดรายจ่ายแต่ละรายการให้กะทัดรัด ไอคอน ชื่อหมวดหมู่ ปุ่มลบ และช่องกรอกจำนวนเงินเรียงตัวอย่างสวยงาม ประหยัดพื้นที่แนวตั้ง
  - อัปเดต Cache Name เป็น v22 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:28:00
* **คำสั่ง:** "อันนี้ยังดูไม่โอเคเท่าไหร่"
* **สิ่งที่ทำ:** 
  - ปรับปรุงการ์ดจำลองวันทำงาน & โอที ให้สวยงาม เรียบร้อย สมส่วน และไร้ปัญหาปุ่มสไลเดอร์เรืองแสงขนาดใหญ่บังข้อความ
  - ปรับขนาด Slider Thumb ให้มีขนาด 13px พอดี สวยงาม นุ่มนวล
  - จัดระยะ Spacing, Stepper Buttons `[-]` `[+]`, และการ์ดโบนัสพิเศษให้ได้ขนาดความสูงเท่ากันทุกการ์ด
  - อัปเดต Cache Name เป็น v21 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:26:00
* **คำสั่ง:** "ปรับให้เล็กลงหน่อย เรียงให้เรียบร้อย"
* **สิ่งที่ทำ:** 
  - ปรับขนาดและเลย์เอาต์ส่วนหัว (Header) และแผงควบคุมด้านบนให้กะทัดรัด เรียบร้อย และสวยงาม
  - จัดปุ่มคำสั่ง (บันทึกรายเดือน, ปฏิทินโอที, พิมพ์สลิป PDF) ให้เรียงเสมอในแถวเดียวกันแบบ 3 คอลัมน์สมมาตร
  - ปรับการ์ดสรุป KPI (รายรับรวม, รายจ่ายรวม, ยอดคงเหลือสุทธิ) ให้แสดงผลเคียงข้างกัน 3 คอลัมน์ (Compact 3-Column Grid) ขนาดพอดี สบายตา มองเห็นยอดครบจบในแถวเดียว
  - อัปเดต Cache Name เป็น v20 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:18:00
* **คำสั่ง:** "ปรับหน้าภาพรวมให้ประชับดูง่ายๆปรับง่ายๆ"
* **สิ่งที่ทำ:** 
  - ออกแบบหน้า "ภาพรวม (แผงควบคุม)" ใหม่ให้กระชับ กะทัดรัด สวยงาม สบายตา และปรับค่าง่ายขึ้น
  - ปรับการ์ดสรุป KPI ด้านบนให้กะทัดรัด มีระดับความคมชัดสูง
  - เพิ่มปุ่ม Stepper `[-]` `[+]` ควบคู่กับสไลเดอร์และช่องกรอกตัวเลข ช่วยให้กดปรับวันทำงาน/โอที/กะ ได้สะดวกรวดเร็วในคลิกเดียว
  - จัดเลย์เอาต์ตัวแปรทำงานเป็น Compact Grid 2 คอลัมน์ ลดความยาวหน้าเว็บ และแสดงผลสัดส่วนกราฟรายรับ-รายจ่ายอย่างลงตัว
  - อัปเดต Cache Name เป็น v19 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `index.html`, `style.css`, `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-27 00:04:00
* **คำสั่ง:** "ไม่ต้องแยกหัวข้อ"
* **สิ่งที่ทำ:** 
  - นำหัวข้อย่อย ("ฐานเงินเดือนหลัก", "เบี้ยเลี้ยงรายวัน", "สวัสดิการรายเดือน") ออก และรวมการ์ดอัตราเงินได้ทั้งหมด (ทั้งแบบตั้งต้นและรายการที่เพิ่มใหม่) เข้าเป็น 2 คอลัมน์ต่อเนื่องใน Grid เดียวกันอย่างสวยงามและเรียบร้อย
  - อัปเดต Cache Name เป็น v18 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `index.html`, `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:59:00
* **คำสั่ง:** "หน้านี้ด้วย"
* **สิ่งที่ทำ:** 
  - ปรับเลย์เอาต์การ์ดในแท็บ "จำแนกรายละเอียดรายรับ" (`.salary-mobile-cards`) ให้แสดงผลเป็น 2 คอลัมน์ (2 การ์ดต่อแถว) สวยงาม เป็นระเบียบ ชัดเจน
  - จัดรูปแบบภายในการ์ดให้มีไอคอน ชื่อรายการ อัตราอ้างอิง และยอดเงินที่ได้ชัดเจนในขนาดที่กะทัดรัด
  - อัปเดต Cache Name เป็น v17 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:57:00
* **คำสั่ง:** "ปรับให้เป็นสองแถว"
* **สิ่งที่ทำ:** 
  - ปรับเลย์เอาต์การ์ดตั้งค่าอัตรา (`.rates-cards-grid`) ให้แสดงผลเป็น 2 คอลัมน์ (2 การ์ดต่อแถว) ทั้งในหมวดฐานเงินเดือน เบี้ยเลี้ยงรายวัน และสวัสดิการรายเดือน
  - ปรับระยะ Padding และขนาดตัวอักษรให้พอดี สวยงาม และรองรับการแสดงผลทุกหน้าจอ
  - อัปเดต Cache Name เป็น v16 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:45:00
* **คำสั่ง:** "อัพเดทให้รายละเอียดรายรับด้วย"
* **สิ่งที่ทำ:** 
  - เชื่อมโยงรายการเงินได้และเบี้ยเลี้ยงเพิ่มเติม (`customRates`) เข้ากับฟังก์ชันคำนวณ `calculatePayroll` และแสดงผลในหน้า "รายละเอียดรายรับ" (Salary Breakdown) ทั้งแบบ Table บน Desktop และ Card บน Mobile
  - อัปเดตยอดรวมรายรับทั้งหมด (`tableTotalRevenue`) ให้รวมทุกรายการอัตโนมัติ
  - อัปเดต Cache Name เป็น v15 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:40:00
* **คำสั่ง:** "ผมอยากให้มันรวมอยู่ด้วยกันไม่ต้องแยก ออกแบบใหม่ให้ดูง่ายเรียบร้อยก็ได้"
* **สิ่งที่ทำ:** 
  - ออกแบบหน้า "ตั้งค่าอัตราหลัก" ใหม่ให้รวมรายการเงินเดือน เบี้ยเลี้ยงรายวัน และเงินได้คงที่รายเดือน (ทั้งแบบตั้งต้นและรายการที่เพิ่มใหม่) อยู่ในโครงสร้างเดียวกันอย่างเป็นระเบียบ สวยงาม เข้าใจง่าย
  - จัดกลุ่มชัดเจนเป็น "อัตราตามวันทำงาน (Daily Rates)" และ "อัตราคงที่รายเดือน (Monthly Rates)" พร้อมปุ่มเพิ่มรายการเงินได้ใหม่อย่างกลมกลืน
  - อัปเดต Cache Name เป็น v14 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `index.html`, `style.css`, `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:34:00
* **คำสั่ง:** "ปุ่มหลายๆปุ่มในเว็บไม่ตอบสะนอง เกิดอะไรขึ้น"
* **สิ่งที่ทำ:** 
  - แก้ไขตำแหน่งฟังก์ชัน Global Scope ให้ประกาศก่อน `initEventListeners` ป้องกันข้อผิดพลาด `ReferenceError` ที่ทำให้ Event Listeners ทั่วทั้งเว็บหยุดทำงาน
  - ตรวจสอบการผูก Event ของปุ่มทั้งหมดในเว็บให้ทำงานได้ครบถ้วน 100%
  - อัปเดตแคช Service Worker เป็น v13 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:28:00
* **คำสั่ง:** "ผมกดเพิ่มไม่ได้"
* **สิ่งที่ทำ:** 
  - ย้ายฟังก์ชันการทำงานของอัตราเงินได้ (`openNewRateModal`, `closeNewRateModal`, `saveNewCustomRateItem`, `deleteCustomRateItem`, `updateCustomRateValue`, `renderCustomRatesInputs`) ขึ้นมาเป็น Global Scope เพื่อให้เรียกใช้ได้ทันที
  - เพิ่มการดักจับข้อผิดพลาด (try-catch) และอัปเดตแคช Service Worker เป็น v12
* **ไฟล์ที่แก้ไข:** `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:23:00
* **คำสั่ง:** "เพิ่มชื่อไฟล์ที่แก้ด้วย"
* **สิ่งที่ทำ:** เพิ่มรายการชื่อไฟล์ที่แก้ไขสั้นๆ ในทุกบันทึกของ Work Log
* **ไฟล์ที่แก้ไข:** `WORK_LOG.md`, `.agents/rules/work_logging.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:22:00
* **คำสั่ง:** "เวลาบันทึก log ไม่ต้องใส่เส้นทางของไฟล์ ขอกระชับๆ เข้าใจง่ายๆ"
* **สิ่งที่ทำ:** ปรับรูปแบบ Work Log ให้กระชับ สรุปสั้นๆ เข้าใจง่าย และตัดลิงก์เส้นทางไฟล์ออก
* **ไฟล์ที่แก้ไข:** `WORK_LOG.md`, `.agents/rules/work_logging.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:19:00
* **คำสั่ง:** "กดยืนยันการเพิ่มอัตราไม่ได้"
* **สิ่งที่ทำ:** 
  - แก้ไขปุ่มยืนยันให้เรียกใช้ฟังก์ชันตรง `saveNewCustomRateItem`
  - เปลี่ยนการแจ้งเตือนเป็น Toast notification และรองรับการกด Enter
  - อัปเดต Cache เป็น v11 และ Push ขึ้น GitHub
* **ไฟล์ที่แก้ไข:** `index.html`, `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 23:05:00
* **คำสั่ง:** "ตั้งค่าอัตราหลัก อยากให้เพิ่มค่าอื่นๆได้หรือลบค่าออกได้"
* **สิ่งที่ทำ:** 
  - เพิ่มระบบเพิ่ม/ลบรายการเงินได้และเบี้ยเลี้ยงเพิ่มเติมในหน้าตั้งค่า
  - รองรับทั้งแบบรายเดือนคงที่ และคำนวณตามวันทำงานจริง
  - นำรายการใหม่ไปคำนวณในรายรับรวมและตารางเงินเดือนอัตโนมัติ
* **ไฟล์ที่แก้ไข:** `index.html`, `style.css`, `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 22:59:00
* **คำสั่ง:** "เอาถังขยะออกจากเลือกปฏิทิน"
* **สิ่งที่ทำ:** ลบปุ่มไอคอนถังขยะออกจากกล่องเลือกเดือนบนแถบ Header
* **ไฟล์ที่แก้ไข:** `index.html`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 22:56:00
* **คำสั่ง:** "Push up งาน ขึ้น GitHub"
* **สิ่งที่ทำ:** ตั้งค่า Git remote และ Push โค้ดทั้งหมดขึ้น Branch main
* **ไฟล์ที่แก้ไข:** `.gitignore`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 22:51:00
* **คำสั่ง:** "ออกแบบใหม่เรียงให้เรียบร้อย (สรุปสถิติ 5 ช่องในปฏิทิน)"
* **สิ่งที่ทำ:** ปรับโครงสร้างและดีไซน์กล่องสถิติปฏิทิน 5 ช่องให้มีความสูงและแนวระดับตรงกันทุกช่อง
* **ไฟล์ที่แก้ไข:** `index.html`, `style.css`, `app.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 22:47:00
* **คำสั่ง:** "เปลี่ยนสีจุดของลาครึ่งวันเป็นสีน้ำเงิน"
* **สิ่งที่ทำ:** เปลี่ยนสีจุดและสัญลักษณ์ลาครึ่งวันจากสีส้มเป็นสีน้ำเงิน
* **ไฟล์ที่แก้ไข:** `style.css`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย

---

## 📅 2026-08-26 22:34:00
* **คำสั่ง:** "เป้าหมายเงินออมประจำเดือน เอาอันนี้ออก"
* **สิ่งที่ทำ:** ลบการ์ดและฟอร์มตั้งค่าเป้าหมายเงินออมออกจากระบบ
* **ไฟล์ที่แก้ไข:** `index.html`, `new-features.test.js`, `sw.js`, `WORK_LOG.md`
* **สถานะ:** เรียบร้อย
