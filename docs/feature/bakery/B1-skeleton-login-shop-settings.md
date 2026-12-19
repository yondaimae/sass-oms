# B1 · ขึ้นโครง Bakery จาก Dorm: ล็อกอิน → หน้าตั้งค่าร้าน

> **สถานะ: ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้** · รอเจ้าของ approve
> เจ้าของแผน: **Crumb · PO + Senior Dev (แชต dev แอป Bakery)** · เขียน 19 ธ.ค. 2569
> ที่มา: P05 ข้อ 7 "ขอบเขตรุ่นแรก" (เจ้าของ OK 18 ธ.ค. 21:08 + โครงตาราง 19 ธ.ค. 11:13)
> ⚠️ **(19 ธ.ค. 12:10) ต้องปรับก่อนทำ:** ลำดับใหม่คือ S2a → S2b → B1 · การลบหน้าหอย้ายไป S2a · **ไม่ตัด onboarding แล้ว** (เก็บกลไก เปลี่ยนรายการเป็นของร้าน — S2a)
> · เก็บส่วน platform ทั้งหมด (signup/แผนราคา/platformAdmin ซ่อนจากผู้ใช้ ไม่ลบ) · Crumb จะเขียน B1 ใหม่หลัง S2b เสร็จ
> ขนาด: ชิ้นเดียว ไม่มี CRUD ใหม่ · **ไม่แก้ Prisma schema / ไม่มี migration** · ประเมิน ~3–4 ชม. (1 ช่วงเช้า)

## บริบท/ปัญหา

repo นี้โคลนมาจาก Dorm ทั้งก้อน (`ade1fd7 Initial commit`, branch `develop`, remote = `sass-oms` ไม่ใช่ repo Dorm ✅)
สิ่งที่ Dorm ทำตอนนี้ และขัดกับขอบเขตรุ่นแรกของ Bakery:

| # | พฤติกรรม Dorm ตอนนี้ | อ้างอิงโค้ด | ขอบเขต Bakery (P05) |
|---|---|---|---|
| 1 | ล็อกอินสำเร็จแล้วไป `/` (หน้าแดชบอร์ดหอ) | `app/signin/page.tsx:47` `router.push("/")` · `server/share/libs/supabase/proxy.ts` (คนล็อกอินแล้วเข้า /signin → `/`) | ล็อกอินแล้วเจอหน้าตั้งค่าร้าน |
| 2 | มีหน้าสมัคร `/signup` + ลิงก์จากหน้า signin · proxy เปิด `/signup`, `/verify-email/` ให้คนไม่ล็อกอิน | `app/signup/*` · `proxy.ts` | ตัดหน้าสมัคร (ร้านเดียว) |
| 3 | บังคับ onboarding 6 ข้อของหอ (ข้อมูลหอ · ช่องทางชำระ · ค่าส่วนกลาง · ค่าน้ำไฟ · รอบบิล · ห้อง) ก่อนเข้า route อื่น | `app/(dashboard)/(protected)/layout.tsx` → redirect `/settings` · `app/(dashboard)/settings/page.tsx` `REQUIRED_PAGE_PRIORITY` · `app/(dashboard)/layout.tsx` เลือก `OnboardingShell` · checklist อยู่ใน domain billing (`server/billing/applications/dto/onboardingChecklist.dto.ts`) | ไม่มีเรื่องหอ — ตั้งค่าร้านไม่ต้องผ่าน checklist หอ |
| 4 | ทุก action เช็ค tenant หมดอายุ (trial 30 วัน / แผน) | `server/auth/applications/authorize/authorize.orchestrator.ts:60` `checkExpired` | ร้านเดียว ไม่มีแผนราคา → ห้ามหมดอายุ |
| 5 | ร้าน/tenant/workspace/profile ถูกสร้างตอนสมัครเท่านั้น | `server/auth/applications/sigup-email/signupEmail.orchestrator.ts:56–93` (Supabase user → tenant → workspace → profile → `assignOwner`) | ไม่มีหน้าสมัคร → ต้องมีสคริปต์สร้างร้านเริ่มต้น 1 ครั้ง |
| 6 | เมนู sidebar มาจากตาราง `Menu`/`Feature`/`Permission` (seed) + ลิงก์ hardcode "คู่มือการใช้งาน" (มีตารางราคาแผน) | `prisma/seed.ts` · `components/dashboard/sidebar.tsx:31` | เมนูเหลือ "ตั้งค่าร้าน" อย่างเดียวในชิ้นนี้ |
| 7 | หน้าเรื่องหอ/แผน/เก็บเงิน: `/rooms` `/meter-record` `/billing/**` `/users` `/help` `/settings/{plan,payment-methods,common-expenses,utility-rates,billing-config,rooms,room-subscription,adjustment,special-charge}` `/workspaces` `/(admin)/admin/**` | `app/**` | ตัดทั้งหมด |
| 8 | หน้าข้อมูลหอใช้คำว่า "หอพัก" | `app/(dashboard)/settings/information/page.tsx` · `components/workspace/profileForm` | ใช้ฟอร์มเดิม เปลี่ยนคำเป็น "ร้าน" |

## แนวทางแก้ไข

**หลัก:** ชิ้นนี้ตัดที่ "ทางเข้า" (route · เมนู · gate) ก่อน · **ยังไม่ลบ domain หลังบ้าน** (`server/billing`, `server/rooms`, `server/meter`, …) และยังไม่ drop ตาราง —
ลบหลังบ้านเป็นชิ้นแยก (B-cleanup) ตอนรู้แล้วว่าอะไรไม่ใช้จริง (ตรงกับ P05: "ยังไม่แยกเทมเพลตร้านเดียวออกจาก Dorm")
→ ไม่มี migration · ฐาน Supabase ใหม่รัน migration เดิมของ Dorm ได้ตรงๆ

### 0) เตรียมเครื่อง (เจ้าของทำเอง — agent ห้ามแตะ .env / DB)
1. สร้างโปรเจกต์ Supabase ใหม่ที่ว่าง (org เดียวกับ Dorm) — **key ใหม่ทั้งหมด ห้ามใช้ key/URL ของ Dorm**
2. `cp .env.dev.example .env` แล้วใส่ค่าของโปรเจกต์ใหม่ (รวม PII key ชุดใหม่ ไม่ใช้ของ Dorm)
3. `pnpm install` → `make migrate` → `pnpm seed` (seed ที่ตัดแล้วตามข้อ 4)
4. Supabase Dashboard → Authentication → Add user (อีเมลเจ้าของร้าน · ตั้งรหัสเอง · ติ๊ก Auto Confirm) — รหัสผ่านไม่ผ่านแชต/เอกสาร
5. รันสคริปต์สร้างร้าน (ข้อ 3) ครั้งเดียว

### 1) Frontend / routing
- **ล็อกอิน → ตั้งค่าร้าน**
  - `app/signin/page.tsx`: `router.push("/")` → `router.push("/settings")` · ลบลิงก์ "สมัครสมาชิก"
  - `app/(dashboard)/(protected)/page.tsx` (หน้าแรก `/`): ยังไม่มีแท็บออเดอร์ → `redirect("/settings")` ไว้ก่อน (ชิ้นแท็บ 1 ค่อยเปลี่ยนเป็นหน้ากรอกออเดอร์)
  - `app/(dashboard)/settings/page.tsx`: ตัด `REQUIRED_PAGE_PRIORITY` → `redirect("/settings/information")` ตรงๆ
- **ตัด onboarding หอ**
  - `app/(dashboard)/(protected)/layout.tsx`: ลบ checklist gate (คง redirect platform admin ไว้ก่อน ไม่กระทบร้าน)
  - `app/(dashboard)/settings/layout.tsx`: ลบ `ForcedSetupChecklist` → render children ตรงๆ
  - `app/(dashboard)/layout.tsx`: เลิกเรียก `onboardingChecklistReadAction` · ใช้ `DashboardShell` เสมอ (ไม่มี `OnboardingShell`) · ส่ง `checklist={null}` ถ้า prop ยังบังคับ
- **ลบหน้า** (ลบไฟล์ใน `app/` + spec ของหน้านั้นไปด้วย — เป็นการลบ test ของฟีเจอร์ที่ถูกตัด ไม่ใช่ skip เพื่อให้ผ่าน):
  `app/signup/**` · `app/verify-email/**` · `app/(dashboard)/(protected)/{rooms,meter-record,billing,users,help}/**` ·
  `app/(dashboard)/settings/{plan,payment-methods,common-expenses,utility-rates,billing-config,rooms,room-subscription,adjustment,special-charge}/**` ·
  `app/workspaces/**` · `app/(admin)/**` · e2e spec ที่เดิน flow เหล่านี้ใน `e2e/`
  **คงไว้:** `/signin` `/forgot-password` `/reset-password` `/no-workspace` `/access-denied` `/privacy` `/terms` `/settings/information` `/settings/(account)/{profile,security}`
- `proxy.ts` (`server/share/libs/supabase/proxy.ts`): เอา `/signup`, `/verify-email/` ออกจาก allowlist ของคนไม่ล็อกอิน
- `components/dashboard/sidebar.tsx`: ลบ "คู่มือการใช้งาน" ออกจาก `staticNavigation`
- **คำบนหน้า:** `settings/information/page.tsx` "ข้อมูลหอพัก" → "ข้อมูลร้าน" · ป้ายช่องใน `components/workspace/profileForm` (หอพัก→ร้าน) · ชื่อแอปใน `app/layout.tsx` metadata + หน้า signin → **Bakery** · ช่อง description ใช้เป็น "คำอธิบายร้าน" — ไม่เพิ่มช่องใหม่ในชิ้นนี้

### 2) Backend — tenant ไม่หมดอายุ (ไม่แก้โค้ด)
- ไม่แตะ `AuthorizeOrchestrator` · ใช้ข้อมูลแทน: tenant ของร้านสร้างด้วย `status = ACTIVE`, `currentPeriodEnd = 2099-12-31`, `trialEndsAt = null`
- เหตุผล: ไม่ต้องแก้ logic ที่มีเทสต์ครอบอยู่ · ถ้าวันหลังขายต่อเป็น SaaS ระบบแผนยังใช้ได้ทันที
- ไม่รัน cron container (รัน local อย่างเดียว) → อีเมลเตือนหมดอายุไม่ทำงานอยู่แล้ว

### 3) สคริปต์สร้างร้านเริ่มต้น `prisma/seed-bakery-shop.ts` (ใหม่ · idempotent · เจ้าของรันเอง)
- อ่าน `BAKERY_OWNER_EMAIL` จาก `.env` (ไม่ hardcode อีเมลในโค้ด/เอกสาร)
- หา Supabase auth user จากอีเมล (service role) — ไม่เจอ → หยุด พร้อมบอกให้ไปสร้างใน Dashboard ก่อน (ขั้น 0.4)
- สร้างเฉพาะที่ยังไม่มี: Tenant (ตามข้อ 2) → WorkSpaces ชื่อ **"ขนมบ้านใจฟู"** → Profile (เข้ารหัส PII ผ่าน `writePII` แบบเดียวกับ repository) → Membership OWNER
  — ใช้ลำดับเดียวกับ `signupEmail.orchestrator.ts:62–93` และ pattern idempotent ของ `prisma/seed-e2e-workspace.ts`
- **guard กันชี้ผิดฐาน:** ถ้าฐานมี tenant อื่นอยู่แล้ว (มากกว่า 1 หรือชื่อไม่ใช่ร้านนี้) หรือมีแถวในตารางห้อง (`rooms`) → หยุดทันที ไม่เขียนอะไร (กันรันใส่ฐาน Dorm production)
- รองรับ `--dry-run` (พิมพ์สิ่งที่จะสร้าง) ตามสัญญาสคริปต์ข้อมูลใน CLAUDE.md

### 4) Seed เมนู/permission (`prisma/seed.ts` — fresh seed ของฐานใหม่)
- `Menu`: เหลือ row เดียว "ตั้งค่าร้าน" → `/settings/information` (icon เดิมของ settings) · ลบเมนูหอ/ห้อง/มิเตอร์/บิล/ผู้ใช้/พื้นที่ทำงาน
- `Feature`/`PlanFeature`/`Permission`: คงชุดเดิมไว้ทั้งหมด (ไม่ลบเพื่อไม่ให้ action เดิมที่ยังอยู่หลุด guard) — แค่ **ไม่ seed `view_workspace`/`add_workspace` ให้ OWNER** → `/workspaces` (ถ้าหลงเหลือ) เด้ง access-denied
- ไม่ทำสคริปต์ phase สำหรับฐานที่ seed แล้ว (ฐานใหม่ว่าง ใช้ `pnpm seed` ได้เลย)

## Tests

### Business rule tests (ออกแบบก่อน)
- **Rule A — ล็อกอินแล้วเจอหน้าตั้งค่าร้านเสมอ**
  - e2e `e2e/bakery/signin-lands-on-shop-settings.e2e-spec.ts`: `it('เจ้าของร้านล็อกอินสำเร็จ → อยู่ที่ /settings/information และเห็นหัวข้อ "ข้อมูลร้าน"')`
  - component `app/signin/page.spec.tsx`: `it('ล็อกอินสำเร็จแล้วพาไป /settings ไม่ใช่แดชบอร์ดหอ')`
  - `it('คนที่ล็อกอินอยู่แล้วเปิด / → ถูกพาไป /settings')`
- **Rule B — ไม่มีทางสมัครสมาชิก (ร้านเดียว)**
  - `it('หน้า signin ไม่มีลิงก์สมัครสมาชิก')` · e2e `it('/signup ตอบ 404')`
  - proxy spec: `it('คนไม่ล็อกอินเปิด /signup → ถูกพาไป /signin')`
- **Rule C — ไม่เหลือหน้าหอ/แผน/เก็บเงินให้เข้าได้**
  - e2e วนรายการ route ที่ตัด: `it('route หอ/แผน/บิลทุกตัวตอบ 404 หลังล็อกอิน')`
  - `it('sidebar มีแค่ "ตั้งค่าร้าน"')`
- **Rule D — ตั้งค่าร้านไม่ถูกบล็อกด้วย checklist หอ**
  - `it('ร้านที่ไม่มีช่องทางชำระ/ค่าน้ำไฟ/ห้อง ยังเข้า /settings/information ได้ และไม่ถูก redirect ไป /settings/payment-methods')`
  - `it('/settings → /settings/information เสมอ')`
- **Rule E — ร้านไม่หมดอายุ**
  - int `prisma/seed-bakery-shop.int-spec.ts`: `it('tenant ที่สคริปต์สร้าง checkExpired = false แม้เวลาผ่านไป 31 วัน (เกิน trial)')`
- **Rule F — สคริปต์สร้างร้านปลอดภัยและรันซ้ำได้**
  - `it('รันสองครั้ง → มี tenant 1 · workspace "ขนมบ้านใจฟู" 1 · membership OWNER 1')`
  - `it('ฐานมี tenant อื่นหรือมีห้องพักอยู่แล้ว → หยุดและไม่เขียนอะไรเลย')`
  - `it('ไม่พบ auth user ของ BAKERY_OWNER_EMAIL → หยุดพร้อมข้อความบอกขั้นตอน')`
  - `it('--dry-run ไม่เขียนฐาน')`
  - `it('ชื่อ/เบอร์ใน profile ถูกเข้ารหัสในฐาน (อ่านดิบไม่ใช่ plaintext)')`
- **Rule G — บันทึกข้อมูลร้านได้จริง**
  - e2e: `it('แก้ชื่อร้าน/ที่อยู่/เบอร์ → บันทึก → รีเฟรชแล้วค่ายังอยู่')`

### Wiring/plumbing tests
- `app/(dashboard)/layout.spec.tsx`: ปรับให้ไม่ mock/เรียก `onboardingChecklistReadAction` แล้ว · render `DashboardShell` เสมอ
- `architecture/*.spec.ts`: ต้องผ่านหลังลบหน้า (ถ้ามี rule อ้าง path ที่ลบ → แก้ rule พร้อมเหตุผลใน doc นี้)
- ลบ spec ของหน้าที่ถูกลบ — แนบรายการไฟล์ที่ลบไว้ในหัวข้อ "ไฟล์ที่ลบ" ตอน implement เสร็จ ให้เจ้าของรีวิว

## Verification
1. `pnpm lint` (max-warnings=0) · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm test:int` · `pnpm build` · `pnpm test:e2e`
2. หลัง `pnpm dev`/`pnpm build`: `git checkout -- next-env.d.ts`
3. Manual (เจ้าของ):
   - เปิด http://localhost:3000 → เด้งไป /signin · ไม่มีลิงก์สมัคร
   - ล็อกอินด้วยบัญชีเจ้าของร้าน → อยู่หน้า "ข้อมูลร้าน" ชื่อ ขนมบ้านใจฟู · sidebar มีแค่ "ตั้งค่าร้าน"
   - แก้ข้อมูลร้าน → บันทึก → รีเฟรชยังอยู่
   - พิมพ์ /rooms, /billing, /settings/plan, /signup ในช่อง URL → 404 / เด้ง signin
   - ออกจากระบบ → ล็อกอินใหม่ได้
4. ไม่ commit — เจ้าของรีวิว diff แล้ว commit เอง (แนะนำ branch `feature/bakery-b1-skeleton`)

## ชิ้นถัดไป (ไม่อยู่ใน B1)
- **B2** ตาราง `products` + `product_attributes` + หน้าตั้งค่าสินค้า/ไส้ (migration แรกของ Bakery)
- **B3** `pack_types` + `presets`/`preset_items` (หน้าตั้งค่าแพ็ก/สูตร)
- **B4** แท็บ 1 กรอกออเดอร์ (`orders`/`order_items`/`order_packs`) → เปลี่ยน `/` จาก redirect เป็นหน้ากรอกออเดอร์
- **B5** แท็บ 2 ทำ · **B6** แท็บ 3 แพ็ก + สถานะ
- **B-cleanup** ลบ domain/ตารางหอที่ไม่ใช้ · อัปเดตภาพรวมใน `CLAUDE.md` (ตอนนี้ยังเขียนว่า "ระบบจัดการหอพัก")
