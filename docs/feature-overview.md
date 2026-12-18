# ภาพรวมฟีเจอร์ปัจจุบัน — CodeNormal Dorm

> สถานะ ณ 2026-10-26 (branch `develop` @ `a927f6f`) — สรุปจากโค้ดจริง (`server/*/applications`, `app/**/page.tsx`,
> `prisma/seed.ts`, `prisma/planCatalog.ts`) ไม่ใช่จากแผน
> รายละเอียดการใช้งานฝั่งผู้ใช้ดู `docs/manual/user-manual.md`, roadmap ดู `docs/backlog/backlog.md`

ระบบบริหารหอพักแบบ multi-tenant: **tenant** (บัญชีลูกค้า ถือแผน) → **workspace** (หอพัก 1 แห่ง ข้อมูลแยกขาดจากกัน) →
ห้องพัก → มิเตอร์น้ำ-ไฟ → ค่าใช้จ่ายรายเดือน → ใบแจ้งหนี้

---

## 1. บัญชีและการยืนยันตัวตน (`server/auth`)

| ฟีเจอร์ | หน้า | หมายเหตุ |
|---|---|---|
| สมัครสมาชิกด้วยอีเมล+รหัสผ่าน | `/signup`, `/signup/check-email` | สร้าง tenant + workspace + profile ในขั้นเดียว (rollback auth user ถ้าขั้นไหนพัง) |
| ยืนยันอีเมล | `/verify-email/[token]` | ลิงก์จากอีเมล Confirm signup, ส่งอีเมลยืนยันซ้ำได้ |
| กันสมัครทดลองใช้ซ้ำ | — | อีเมลเดิมรับ trial ซ้ำไม่ได้ |
| เข้าสู่ระบบ / ออกจากระบบ | `/signin` | |
| ลืมรหัสผ่าน / ตั้งรหัสใหม่ | `/forgot-password`, `/reset-password/[token]` | token ใช้ได้ครั้งเดียว (claim แบบ atomic), รีเซ็ตแล้ว revoke ทุก session |
| เปลี่ยนรหัสผ่าน | `/settings/security` | revoke session อื่นทั้งหมด |
| Rate limiting | — | sign-in, signup, ลืมรหัส, ตรวจรหัสปัจจุบัน, อัปโหลดไฟล์ |
| สลับ workspace | `/workspaces` | เก็บ workspace ที่ active ไว้ใน cookie, กันใช้หลายแท็บคนละ workspace |

## 2. พื้นที่ทำงาน (หอพัก) และแผนการใช้งาน (`server/tenant`)

### 2.1 Workspace
- สร้าง / แก้ไข / ลบ workspace (หน้า `/workspaces` แบบเต็มจอ) — จำนวนจำกัดตามแผน
- ข้อมูลหอพัก (ชื่อ ที่อยู่ โลโก้ ฯลฯ ใช้เป็นหัวจดหมายของบิล) — `/settings/information`
- **ตัวช่วยตั้งค่าครั้งแรก** (6 ขั้น) บังคับทำก่อนใช้งาน รวมวิซาร์ดสร้างห้องแบบ batch — `/settings/rooms` ปิดหลังตั้งค่าครบ
- **Product tour** ครั้งแรก (เมนูหลัก, ภาพรวม, ห้องพัก, รอบบิล, มิเตอร์, ตั้งค่า) — `/help` ดูคู่มือ

### 2.2 แผนและโควตา (`prisma/planCatalog.ts`)

| แผน | ราคา / 30 วัน | ห้อง | หอพัก | ผู้ใช้ (รวมทุกหอ) |
|---|---|---|---|---|
| Free Trial (30 วัน) | 0 | ไม่จำกัด | 1 | 3 |
| Basic | 99 | 10 | 1 | 3 |
| Starter | 199 | 20 | 1 | 3 |
| Growth | 499 | 50 | 2 | 5 |
| Pro | 899 | 100 | 5 | 10 |
| Reference (หออ้างอิง ซื้อไม่ได้) | 0 | ไม่จำกัด | ไม่จำกัด | 3 |

- ทุกแผนได้ทุก feature — ต่างกันแค่โควตา (ห้อง/หอ/ผู้ใช้) ที่ประเมินโดย tenant
- **หมดอายุ:** ผ่อนผัน 3 วัน แล้วเป็นโหมดดูอย่างเดียวทั้งแอป (กัน mutation ฝั่ง server) + แบนเนอร์แจ้งเตือนก่อนหมดอายุ
- อีเมลเตือนแผนใกล้หมดอายุ (cron `tenant-expiry-reminder`)

### 2.3 ซื้อแผนด้วยตัวเอง (`/settings/plan`, `/settings/plan/orders/[id]`) — เฉพาะ OWNER
- ซื้อ / ต่ออายุ (เหลือ ≤ 7 วัน, ต่อจากวันสิ้นสุดเดิม) / อัปเกรด (หักส่วนลดวันคงเหลือ) — ลดระดับได้หลังรอบสิ้นสุดเท่านั้น
- หน้ายืนยันราคาก่อนออกใบสั่งซื้อ `PO…` (ยอดล็อก, อายุ 3 วัน, ค้างได้ทีละ 1 ใบ)
- ชำระผ่านบัญชีของแพลตฟอร์ม + QR พร้อมเพย์ใส่ยอดอัตโนมัติ → แนบสลิป (เตือนสลิปซ้ำ) → รอตรวจสอบ
- ยกเลิกใบ, พิมพ์ใบ, ประวัติการซื้อ, ลิงก์ติดต่อเจ้าหน้าที่ทาง LINE
- อีเมลแจ้งผลเมื่ออนุมัติ / ปฏิเสธ (แนบสลิปใหม่ที่ใบเดิมได้) / ยกเลิก

## 3. ผู้ใช้และสิทธิ์ (`server/users`)
- **จัดการเจ้าหน้าที่** `/users` — เชิญผู้ใช้ทางอีเมล, เพิ่มสมาชิกที่มีบัญชีอยู่แล้ว (รวมจาก tenant อื่น), เปลี่ยน role, นำออก — นับโควตาผู้ใช้รวมทุกหอของ tenant
- Role: `SUPER_ADMIN` / `OWNER` / `OPERATOR` / `USER` — permission แบบ `view_/add_/change_/delete_<x>` ต่อ feature
  (`user`, `dashboard`, `room`, `meter`, `billing`, `setting`, `workspace`) + `change_profile`, `purchase_plan`
- **เมนู sidebar แบบไดนามิก** จาก DB (`Feature` → `Menu`) แสดงเฉพาะเมนูที่ role มีสิทธิ์ `view_*`
- Route guard ต่อหน้า + ซ่อน/ปิดปุ่มตามสิทธิ์ (permission-aware UI) + server action ตรวจสิทธิ์ทุกตัว
- โปรไฟล์ส่วนตัว `/settings/profile` (ชื่อ เบอร์ รูป) — **PII ในโปรไฟล์เข้ารหัสใน DB**

## 4. แดชบอร์ด (`/`)
- ภาพรวมหอพัก สถานะห้องล่าสุด
- **"ต้องดำเนินการ" (Needs attention)** — ถึงวันตัดรอบแล้วยังจดมิเตอร์ไม่ครบ / ยังไม่สร้างรอบบิล, บิลฉบับร่างที่ยังไม่เผยแพร่, บิลเลยกำหนดชำระ (จำนวน+ยอดรวม)
- Onboarding checklist สำหรับหอที่ยังตั้งค่าไม่ครบ

## 5. ห้องพัก (`server/rooms`, `/rooms`)
- สร้าง / แก้ไข / ลบห้อง, ค้นหาและกรองตามสถานะ
- สร้างห้องแบบ batch (วิซาร์ดตามชั้น, ยกเว้นบางห้องต่อชั้นได้)
- ชื่อห้องห้ามซ้ำในหอเดียวกัน (ทั้งแบบเดี่ยวและ batch พร้อมบอกห้องที่ซ้ำ) — จำนวนห้องจำกัดตามแผน

## 6. มิเตอร์น้ำ-ไฟ (`server/meter`, `/meter-record`)
- บันทึกเลขมิเตอร์น้ำ+ไฟรายเดือนแบบ bulk ทั้งหอ — เปิดให้บันทึกเมื่อถึงวันตัดรอบ (cutoff day)
- บันทึกมิเตอร์เพิ่มให้ห้องที่ตกหล่นจากบิล (ผูกกับการสร้าง invoice)
- แก้ไขค่ามิเตอร์ผ่าน **correction** (ไม่เขียนทับ) — แจ้ง billing ผ่าน domain event `MeterRecordSavedEvent` เพื่อปรับบิลที่เผยแพร่แล้ว
- ไม่มีการแก้/ลบมิเตอร์ตรงๆ และไม่รับข้อมูลข้ามรอบปนกัน

## 7. ตั้งค่าค่าใช้จ่าย (`server/billing`, `/settings/*`)

| หน้า | ใช้ทำอะไร |
|---|---|
| `/settings/billing-config` | วันตัดรอบ (cutoff day) และแนวกระดาษใบแจ้งหนี้ (แนวตั้ง/แนวนอน) |
| `/settings/utility-rates` | อัตราค่าน้ำ / ค่าไฟต่อหน่วย |
| `/settings/common-expenses` | ค่าส่วนกลาง (ต่อห้อง, กำหนดรายห้องได้, ตั้ง "ไม่เก็บ" ได้) |
| `/settings/room-subscription` | ค่าบริการเสริมรายเดือน (จัดกลุ่มตามชื่อ ผูกหลายห้อง) |
| `/settings/special-charge` | ค่าใช้จ่ายพิเศษครั้งคราว |
| `/settings/adjustment` | ส่วนลด / ส่วนเพิ่ม |
| `/settings/payment-methods` | ช่องทางรับชำระของหอ (บัญชีธนาคาร / QR) แสดงบนบิล |

## 8. ใบแจ้งหนี้ (`server/billing`, `/billing`)
- **รอบบิล:** พรีวิวช่วงเวลา → generate ทั้งหอ (คำนวณใน `BillingCalculationService`, เขียนแบบ batch ใน transaction เดียว) → ตรวจ → เผยแพร่ทั้งรอบหรือทีละห้อง → ลบรอบที่ยังไม่เผยแพร่
- **ใบแจ้งหนี้รายห้อง:** พรีวิว, สร้างเพิ่มให้ห้องที่ตกหล่นหลังเผยแพร่, regenerate, ยกเลิก
- **แก้บิลหลังเผยแพร่:** revise รายการ (มิเตอร์, ค่าบริการเสริม, ค่าพิเศษ, ส่วนลด) แบบมี lineage — ปิดรายการเดิมแล้วสร้างใหม่ ไม่เขียนทับ
- **รับชำระ:** mark paid ต่อใบหรือทั้งรอบ, แนบ/แก้/ลบสลิปผู้เช่า (ดูผ่าน signed URL ที่ลง audit log)
- แชร์ / พิมพ์ใบแจ้งหนี้รายห้อง พร้อมหัวจดหมายของหอ
- **รายงานบิล** `/billing/report` — สรุปยอดรอบบิล แยกตามห้อง พิมพ์/ส่งออก
- **ประวัติการดำเนินการ** `/billing/audit-log` — timeline ใครแก้อะไร เมื่อไร ของแต่ละรอบบิล

## 9. Platform Admin (`server/platformAdmin`, `/admin`)
- ตรวจคำสั่งซื้อแผน `/admin/plan-purchases` — ดูสลิป อนุมัติ / ปฏิเสธพร้อมเหตุผล
- ตั้งค่าบัญชีรับเงินของแพลตฟอร์ม + LINE OA `/admin/payment-settings` (ไม่มีเลขบัญชีในโค้ด/seed)

## 10. ระบบพื้นฐาน (Cross-cutting)

| ด้าน | รายละเอียด |
|---|---|
| Storage (`server/storage`) | อัปโหลดผ่าน server, สิทธิ์อัปโหลดต่อโฟลเดอร์, path ผูก workspace, signed URL, ลบไฟล์ที่ไม่ถูก claim (cron `upload-cleanup`), bucket หลักฐานลบไม่ได้ |
| Logging (`server/logger`) | `AuditLog` สำหรับ mutation/ความล้มเหลว, debug log สำหรับ read, redact PII อัตโนมัติ, `ErrorLog` + อีเมลสรุป error รายวัน (cron `error-digest`) |
| Data retention | ลบ log/ข้อมูล auth เก่าตามรอบ (cron `log-retention`, `auth-retention`) |
| Notification (`server/notification`) | ช่องทางอีเมล — แจ้งสมาชิกถูกเพิ่ม, ผลคำสั่งซื้อแผน, เตือนหมดอายุ, error digest |
| Security | HSTS, IP จริงหลัง Cloudflare, rate limit, tenant scope ทุก query |
| Architecture guard | ESLint `ddd-boundaries`, `architecture/*.spec.ts` (schema ownership, PII ใน log, read logging, cache ใน Public Service) |
| Deploy | Docker + VPS (`dorm.codenormal.com`), staging บน Vercel + Supabase แยก, GitHub Actions: migrate/seed/backup (age-encrypted) |
| Tests | Vitest (unit/component/architecture), integration บน DB dev แบบ rollback, Playwright E2E |

---

## 11. ยังไม่มี / อยู่ใน roadmap (`docs/backlog/backlog.md`)
- **Phase 2** (พ.ย. 2569): จ่ายรายปี, ปรับประสบการณ์ trial, ติดตาม funnel ลูกค้า
- **Phase 3** (ธ.ค. 2569): ฟีเจอร์ค่าน้ำไฟตามกฎ สคบ.
- **Phase 4**: ช่องทางผู้เช่า — ผู้เช่าเปิดลิงก์บิลและส่งสลิปเอง
- **Phase 5**: LINE OA, ลดขั้นตอนสมัคร (social login), PDPA ครบ
- ยังไม่มี notification center ในแอป, ค่าส่วนกลางแบบคิดต่อคน
