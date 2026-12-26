# 💼 SalaryHub — ระบบบันทึกรายรับ-รายจ่ายเงินเดือน & PWA

> เว็บแอปพลิเคชันจัดการเงินเดือน บันทึกกะและโอทีรอบ 16-15 ติดตามรายจ่าย และคำนวณภาษี ภ.ง.ด.91 แบบ Client-Side 100% พร้อมรองรับ PWA ออฟไลน์

---

## ✨ ไฮไลท์ฟีเจอร์เด่น (Key Features)

- 💰 **คำนวณเงินเดือนแม่นยำ:** คำนวณฐานเงินเดือน, ค่าจ้างรายวัน, ค่ากะดึก, ค่าล่วงเวลา (OT 1.5x), ค่าอาหารเช้า, ค่าเดินทาง, เบี้ยขยัน, ค่าเป้าหมาย และค่าอาหารโอที
- 🌓 **รองรับการลาครึ่งวัน (Half-Day Leave):** หักค่าจ้างฐาน 50% แต่ยังได้รับเบี้ยเลี้ยงเดินทางและอาหารเช้าครบถ้วนตามระเบียบ
- 📅 **ปฏิทินบันทึกกะ/OT รอบตัดวิก 16-15 (Pay Period Auto-Sync):** คำนวณรอบวิกอัตโนมัติตามวันที่จริง พร้อมปุ่มบันทึกและซิงก์เข้าสูตรคำนวณทันที
- 🗓️ **จำเดือนที่เลือก/ซิงก์ล่าสุด:** เปิดแอปใหม่ออกจากแอปแล้วกลับมาเดือนเดิมที่ใช้อยู่ (คีย์ `salary_hub_current_month`) และถ้ายังไม่เคยเลือกจะเริ่มที่รอบเงินเดือน 16-15 เช่น วันที่ 17 ธ.ค. เปิดมาเป็นมกราคม 2570 ไม่ใช่ธันวาคมที่มียอดว่าง
- 🛡️ **คำนวณประกันสังคม & ภาษี ภ.ง.ด.91:** ตัดประกันสังคมตามเพดาน และประมาณการภาษีเงินได้บุคคลธรรมดาแบบขั้นบันได (Progressive Tax)
- 📊 **บันทึกรายจ่าย & กราฟสรุปรายรับ-รายจ่าย (Expense Tracker):** แยกหมวดหมู่ค่าใช้จ่าย พร้อมกราฟวงกลมสัดส่วนรายจ่ายและกราฟแท่งเปรียบเทียบรายรับ-รายจ่าย-คงเหลือสุทธิ; เพิ่มหมวดหมู่เองได้โดยเลือกไอคอนจาก 24 ตัวเลือก (8 ตัวเดิม + 16 หมวดที่ใช้บ่อย เช่น ค่าบ้าน ค่าอาหาร ค่ารถ ค่าไฟ ค่าน้ำ ค่าเน็ต ค่าโทรศัพท์ บัตรเครดิต เงินออม ครอบครัว สัตว์เลี้ยง ฟิตเนส ความงาม ซ่อมบำรุง ประกัน/ภาษี) และป๊อปอัป "เพิ่มหมวดหมู่รายจ่ายใหม่" โหมดสว่างเป็นการ์ดขาวสะอาดอ่านชัด contrast ผ่าน AA (dark mode เดิมไม่เปลี่ยน)
- 📱 **PWA & Offline Ready:** ติดตั้งลงบนมือถือแบบ App ได้ และใช้งานได้โดยไม่ต้องต่อเน็ต
- 🔔 **แจ้งเตือนนอกแอป (Web Push):** เมื่อผู้ใช้เปิดใช้และอนุญาต ระบบจะแจ้งเตือนให้บันทึกโอทีตามเวลาที่ตั้งไว้แม้ไม่ได้เปิดแอป (ต้องมีอินเทอร์เน็ต; iPhone/iPad ต้องใช้ iOS 16.4 ขึ้นไปและติดตั้งแอปที่หน้าจอโฮมก่อน)
- ⚙️ **หน้าตั้งค่า "เตือนบันทึกโอที" แบบมือถือมาก่อน:** สรุปสถานะในแอป/นอกแอปด้านบน, สวิตช์เตือนในแอป + เวลาเริ่มเตือน, การ์ดแจ้งเตือนนอกแอปแยกปุ่มหลัก/ปุ่มรองชัดเจน, รายละเอียดการทำงานย่อใน `<details>`, ปุ่มทดสอบ/รีเซ็ตแบบ ghost, touch target ≥44px, ป้ายเมนูแสดงเวลาหรือ "ปิด", รองรับ dark/light, focus-visible และ reduced-motion; ป๊อปอัป OT prompt โหมดสว่างเป็นการ์ดขาวสะอาด `#ffffff` พื้นปุ่ม/ป้ายอ่านชัด contrast ผ่าน AA (dark mode เดิมไม่เปลี่ยน); ตอบคำถามโอทีแล้วระบบบันทึกวันนั้นในปฏิทินรอบ 16-15 ทันที — กด "ไม่ทำ" ในวัน จ.-ศ. นับเป็นวันทำงานปกติ ส่วนวันเสาร์-อาทิตย์เพิ่มเป็นวันหยุด (weekend) ในปฏิทินเสมอทั้งตอบทำและไม่ทำโอที และตัวเลขวันทำงาน/โอที/วันหยุดอัปเดตตามคำตอบโดยไม่นับซ้ำ
- 🔒 **PIN Lock Screen:** ล็อกหน้าจอด้วยรหัส PIN (SHA-256) และระบบ Auto-Lock ป้องกันผู้อื่นแอบดูข้อมูลเงินเดือน
- 📳 **สั่นเตือนเมื่อถึงเวลาโอที:** ป๊อปอัปเตือนในแอปเรียก Vibration API (`navigator.vibrate([200, 100, 200])` ครั้งเดียวตอนเปิดใหม่ หยุดเมื่อตอบ/ปิด/เลื่อน) ใช้ได้บนเบราว์เซอร์ที่รองรับ Vibration API เช่น Chrome บน Android ที่รองรับ (Safari/iOS ไม่รองรับ); ส่วน notification นอกแอปส่งตัวเลือก `vibrate: [200, 100, 200]` เป็นแบบ best-effort/legacy ตามระบบและ notification channel ของอุปกรณ์ (Android 8+ ระบบ/channel เป็นตัวควบคุมการสั่น ค่าอาจไม่มีผล; desktop ไม่มีฮาร์ดแวร์สั่น; iPhone อาศัยการตั้งค่าการแจ้งเตือนของเครื่องเมื่อมี push เข้ามา; ต้องมีอินเทอร์เน็ต)
- 💾 **Privacy-First:** ข้อมูลเงินเดือน รายรับ-รายจ่าย ประวัติ และคำตอบ OT ทั้งหมดเก็บใน `localStorage` ของเครื่องผู้ใช้เท่านั้น หากเลือกเปิด Web Push ระบบจะส่งเฉพาะข้อมูลการสมัครรับแจ้งเตือน (push endpoint และ keys), เวลาแจ้งเตือน, timezone และสถานะเปิด/ปิด ไปยังเซิร์ฟเวอร์ Vercel เท่านั้น ไม่ส่งข้อมูลเงินเดือนหรือรายจ่าย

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
npm test          # ชุดหลัก 7 ชุด
npm run test:all  # ครบทั้ง 11 ชุด (รวม regression เฉพาะทาง)
```

### การตั้งค่า Web Push นอกแอป (ไม่บังคับ สำหรับ Vercel):
1. สร้าง VAPID keys ด้วย `npx web-push generate-vapid-keys` แล้วเก็บ private key ไว้เป็นความลับ (ห้ามใส่ใน repo)
2. สร้าง Vercel Blob store แบบ private และผูกกับโปรเจกต์ `mysalary` เพื่อให้ได้ `BLOB_READ_WRITE_TOKEN`
3. ตั้ง Environment Variables บน Vercel (Production): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (เช่น `mailto:you@example.com`), `PUSH_DISPATCH_SECRET` (สุ่มยาว), `BLOB_READ_WRITE_TOKEN`
4. Deploy แล้วตรวจว่า `GET https://mysalary-hazel.vercel.app/api/push/public-key` ตอบ 200 พร้อม public key
5. เพิ่ม GitHub Actions secret `PUSH_DISPATCH_SECRET` ค่าเดียวกับ Vercel (Settings → Secrets and variables → Actions) เพื่อให้ `.github/workflows/push-dispatch.yml` เรียก `POST /api/push/dispatch` ทุก 15 นาทีได้ (workflow ส่ง secret ผ่าน env, ตั้ง `permissions: {}`, `concurrency` ไม่ยกเลิกงานที่กำลังรัน, `curl --max-time 45`, Vercel function `maxDuration: 30`; Vercel Hobby cron รันราย 15 นาทีไม่ได้ และ GitHub cron อาจคลาดเคลื่อน/ถูกปิดถ้า repo ไม่มีกิจกรรม 60 วัน แต่สั่ง Run workflow เองได้)
6. ทดสอบบนมือถือ: iPhone/iPad ใช้ iOS 16.4+ เปิด Safari → แชร์ → เพิ่มไปที่หน้าจอโฮม → เปิดแอปจากไอคอน → ตั้งค่า → การแจ้งเตือน → เปิด "แจ้งเตือนนอกแอป (Push)" แล้วกด "ทดสอบแจ้งเตือนนอกแอป" (ต้องมีอินเทอร์เน็ต)
7. ข้อมูลที่เก็บบน Vercel Blob แบบ private ไฟล์เดียว `salaryhub/push/state.json` (`{ version: 1, subs: { <sha256(endpoint)>: record }, tombstones: { <hash>: revokedAtISO }, lineage: { <oldHash>: { newHash, createdAt } }, rateLimits: { "<scope>:<sha256(ip)>": { windowStart, count } } }` โดย record เก็บ `endpoint`, `expirationTime`, `keys.p256dh`, `keys.auth`, `reminderTime`, `timezone`, `enabled`, `createdAt`, `updatedAt`, `lastClaimDate` — ไม่มีข้อมูลเงินเดือน/รายจ่าย/คำตอบ OT และไม่เก็บ raw IP (ไม่มีไฟล์ claim marker/lock/tombstone/ratelimit แยกอีก)
8. Single-state CAS: อ่าน state ด้วย `blob.get` แล้วเอา ETag จาก `result.blob.etag` (fallback `result.headers.get('etag')`); ถ้ามี blob แต่ ETag ว่างหรือ state เสียจะ fail closed (ไม่เขียนทับ), ถ้าไม่มี blob (get คืน null หรือ `BlobNotFoundError`) ถือเป็น state ว่างแล้วสร้างด้วย `allowOverwrite: false`; การเขียน state เดิมใช้ `ifMatch: etag` + `allowOverwrite: true` เสมอ, ถ้าเจอ `BlobPreconditionFailedError`/already-exists จะอ่านใหม่แล้วลองใหม่ไม่เกิน 5 ครั้งด้วย backoff+jitter สั้น ๆ (ครบแล้วตอบ 503 `busy`), ทุก request ที่ mutate จะ prune tombstone/lineage เกิน 7 วันและ rate limit เกิน 2 รอบทิ้งใน state เดียวกัน
9. Rate limit / cap / opt-out: rate limit 10 ครั้ง/นาที/IP ต่อ scope (`subscribe`, `resubscribe`, `unsubscribe`, `test`) เพิ่ม count ใน `state.rateLimits["<scope>:<sha256(ip)>"]` ผ่าน CAS เดียวกัน (ใช้ร่วมทุก instance, เกินตอบ 429 + `Retry-After`, store error ตอบ 503); cap 500 นับจาก `subs` ใน state นั้นเมื่อ subscribe record ใหม่: ถ้าเต็มจะ prune record ที่ `updatedAt` เกิน 180 วันพร้อม tombstone/lineage ที่เกี่ยวข้องก่อน ถ้ายังเต็มตอบ 429 `limit_reached`; unsubscribe และ resubscribe ใช้ `lineage` (oldHash → newHash) + `tombstones` ใน state เดียวกัน: unsubscribe(old) ลบ record ของ old และ descendants ทั้งหมดตาม lineage + ตั้ง tombstone ทุกตัว (ถ้าไม่มี record เลยไม่เขียนอะไร ตอบ 200 idempotent), resubscribe ถ้า new ถูก tombstone ตอบ 410, ถ้า old หาย/disabled ตอบ 404 (มี tombstone เป็น 410), ถ้า new มี record อยู่แล้วตอบ 409, สำเร็จแล้วย้าย record ไป new + ตั้ง lineage/tombstone ของ old; direct subscribe ล้าง tombstone/lineage ของ endpoint ตัวเอง; validation อนุญาตเฉพาะ host push service จริง (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `web.push.apple.com`, subdomain ใต้ `.push.apple.com` แบบมีขอบเขตจุด, subdomain ใต้ `.notify.windows.com`); POST JSON อ่าน raw Node `IncomingMessage` แบบ async จำกัด 8192 bytes (req.body getter throw/stream aborted/error/body เกิน → 400 `invalid_body` ไม่ค้างหรือ 500) และ `.vercelignore` ตัด `.github` ไม่ให้ workflow ถูกเสิร์ฟ; client เก็บ pending opt-out outbox ใน `salary_hub_push_pending_unsubs` แล้ว retry ตอน init/online/visibilitychange แม้ Push ถูกปิด; enable/disable/flush ใช้ busy mutex เดียวกัน: ถ้ามี pending opt-out อยู่ enable จะส่ง unsubscribe endpoint เดิมให้จบก่อนแล้วจึง subscribe endpoint ใหม่ (ถ้า flush ล้มจะไม่ subscribe ใหม่และคงสถานะรอซิงก์การปิด); ถ้า browser subscription เปลี่ยน endpoint (stored A → browser B) ตอน reconcile/sync/ทดสอบ client จะเรียก `/api/push/resubscribe` (`{ oldEndpoint: A, subscription }`) ก่อนแล้วจึงบันทึก B (404/410 fallback `/api/push/subscribe` โดย 410 unsubscribe A เก่าก่อน; 409 ให้ subscribe B เพื่อเคลียร์ lineage เข้า B ก่อนแล้ว unsubscribe A เก่าแบบ best-effort; 5xx/network ไม่สร้าง B และคง pending), ถ้า SW message บันทึก endpoint ใหม่ลง localStorage ไม่สำเร็จจะตั้ง pending + แจ้งเตือนผู้ใช้ว่าเปิดแอปใหม่อาจเห็นสถานะเก่า; `sendJson` ตั้ง HTTP `res.statusCode` จริงทั้ง Express-style และ raw Node `http.ServerResponse`
10. การกันส่งซ้ำเป็นแบบ at-most-once: dispatch อ่าน state ครั้งเดียว หา record ที่ถึงเวลาและ `lastClaimDate !== วันนี้ตาม timezone` แล้ว claim แบบ atomic ด้วย `mutateState` (อ่าน state ใหม่ + ตรวจ tombstone/record/เวลา/ยังไม่ถูก claim + ตั้ง `lastClaimDate = วันนี้` + เขียนด้วย `ifMatch`) ก่อนส่ง; ถ้า claim ไม่สำเร็จหรือ conflict จะไม่ส่ง, ถ้าส่งล้มเหลวหลัง claim จะข้ามถึงวันถัดไป (อาจพลาดวันนั้นแต่ไม่ส่งซ้ำ), subscribe/resubscribe ที่ถึงเวลาอยู่แล้วจะตั้ง `lastClaimDate` วันนี้กันส่งย้อนหลัง, 404/410 ลบ record ออกจาก state (ไม่ตั้ง tombstone); dispatch ใช้ budget เป้าหมาย 20 วินาทีโดยเช็กเวลาเหลือก่อน claim/send/delete และ clamp send timeout เป็น `min(5000, เวลาเหลือ)` (ไม่พอจะหยุดโดยไม่ claim/revert claim ก่อนส่ง และคืน `remaining`), retry CAS ของ `mutateState` มี backoff+jitter สั้น ๆ
11. ข้อจำกัด/residual risks: production smoke commit `1760ba7` ยืนยัน CAS กับ Vercel Blob จริงผ่านแล้ว (subscribe ซ้ำ/resubscribe/unsubscribe/subscribe หลัง tombstone ได้ 200; GET ETag เป็น weak `W/"<hash>"` ต้อง normalize เป็น strong `"<hash>"` ก่อน ifMatch); ต่อมา ESM `web-push` dynamic import fix ถูก deploy production ที่ `cbca5ce` และ GitHub Actions `workflow_dispatch` ผ่าน HTTP 200/counts แล้ว (Probe ตรวจ layout UI redesign ใน browser จริง desktop 1920px/mobile 375px ผ่าน ไม่มี overflow); หน้า redesign + SW v61 ขึ้น production ที่ `c33daf2` แล้ว; งานปรับสี light-mode ของป๊อปอัป OT prompt + SW v62 ขึ้น production ที่ `523f03f` แล้ว; งาน bugfix จำเดือนที่เลือก/ค่าเริ่มต้นรอบ 16-15 + SW v63 ขึ้น production ที่ `5ee42e2` แล้ว; งานเพิ่มระบบสั่นแจ้งเตือนตอนถึงเวลาโอที + SW v64 ขึ้น production ที่ `a442f63` แล้ว; งาน bugfix บันทึกคำตอบ OT prompt (กด "ไม่ทำ" แล้วบันทึกวันทำงาน/เคลียร์ record วันหยุด) + SW v65 ขึ้น production ที่ `799d399` แล้ว; งานปรับสีป๊อปอัป "เพิ่มหมวดหมู่รายจ่ายใหม่" โหมดสว่าง + เพิ่มตัวเลือกไอคอนหมวดรายจ่าย 16 ตัว + SW v66 ถูก commit ที่ `e626df6` แล้ว; รอบล่าสุดเพิ่ม audit fixes (core/UI/backend/docs) และ bump SW เป็น `salaryhub-v67` ใน working tree รอ owner อนุมัติ commit/push/deploy (Vibration API และ notification `vibrate` ไม่รองรับบน Safari/iOS — iPhone ใช้การสั่น/เสียงตามการตั้งค่าเครื่องเมื่อมี push เข้ามาแทน); rate limit/cap/tombstone/lineage semantics ยังไม่ทดสอบครบทุกกรณีบน production และไม่ใช่ WAF (แนะนำ Vercel Firewall/WAF สำหรับกันโจมตีจริง), cap 500 ยังถูกถมได้ด้วยหลาย IP ถ้าไม่มี WAF/Turnstile, push ที่ส่งค้างก่อน opt-out อาจถึงเครื่องได้ครั้งหนึ่ง, ต้องมีอินเทอร์เน็ต, GitHub Actions cron อาจช้า/ถูกปิดหลัง 60 วัน และยังไม่ได้ทดสอบบน iPhone จริง/standalone safe-area

---

## 📁 โครงสร้างโปรเจกต์ (Project Structure)

```
.
├── index.html                   # โครงสร้างหน้าเว็บหลัก (Tabs, Modals, PIN Overlay)
├── app.js                       # Logic หลักของระบบ (State, Payroll, Calendar, Storage)
├── style.css                    # สไตล์ดีไซน์ (Glassmorphism, Dark/Light Mode, Mobile Responsive)
├── sw.js                        # Service Worker (salaryhub-v67) รองรับ Offline PWA + Web Push/Notification Click/pushsubscriptionchange
├── api/push/                    # Vercel Serverless Functions: public-key, subscribe, unsubscribe, resubscribe, test, dispatch
├── lib/push.js                  # Validation, private Blob store และ handler logic ของ Web Push
├── .github/workflows/           # GitHub Actions scheduler (push-dispatch.yml ทุก 15 นาที)
├── manifest.json                # PWA App Configuration
├── package.json                 # คำสั่ง scripts และ dependencies (web-push, @vercel/blob) สำหรับ dev & test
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
