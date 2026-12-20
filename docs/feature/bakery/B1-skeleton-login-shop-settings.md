# B1 · ร้านพร้อมใช้: ไม่หมดอายุ · ซ่อนส่วน platform · คำเป็นของร้าน

> **สถานะ: ✅ Implemented (20 ธ.ค. 2569 · ยังไม่ commit)** — lint · tsc · test (405 ไฟล์ / 2416 test) · build ผ่าน · code review ไม่มี Critical/High · **เหลืองานเจ้าของ:** รันสคริปต์ activate (ทันที ก่อนสร้างบัญชีอื่น) · สร้าง bucket · ตรวจด้วยมือ — ดู "ผลการ implement" ท้ายไฟล์ · เขียนใหม่ทั้งฉบับ 20 ธ.ค. 2569 (แทนฉบับ 19 ธ.ค. ที่เขียนก่อน S2a/S2b) · เจ้าของ OK ให้ทำต่อ 10:33
> เจ้าของแผน: **Crumb · PO + Senior Dev** · คนลงมือ: **Claude Code** · branch: `feature/bakery-b1` (agent สร้างเอง)
> ต่อจาก S2b (`ea32c0a` = `6c13a8e` บน `develop` เนื้อไฟล์เท่ากัน — branch แตกจาก `develop`) · อ่าน "📦 ส่งต่อ (B1 และถัดไป)" ใน `S2b-schema-baseline-seed.md` ประกอบ
> ลำดับ: S1 ✅ → S2a ✅ → S2b ✅ → **B1 (ชิ้นนี้)** → B2 สินค้า/ตัวเลือก → B3 แพ็ก/สูตร → B4–B6 ออเดอร์/ทำ/แพ็ก

## บริบท/ปัญหา (สภาพหลัง S2b)
| # | ตอนนี้ | อ้างอิง | ต้องการ (P05 ข้อ 7 + มติ 19–20 ธ.ค.) |
|---|---|---|---|
| 1 | เจ้าของสมัครผ่าน `/signup` (20 ธ.ค.) → tenant เป็น `TRIALING` 30 วัน → **ประมาณ 19 ม.ค. 2570 ถูกบล็อกทุก action** (ตรงช่วงขายกล่องปีใหม่ถึง 15 ม.ค.) | `server/auth/applications/sigup-email/signupEmail.orchestrator.ts:20` `TRIAL_DAYS = 30` · `authorize.orchestrator.ts` `checkExpired` | ร้านเดียวไม่มีวันหมดอายุ |
| 2 | หน้าล็อกอินมีลิงก์สมัคร · `/signup` เปิดให้ใครก็สมัครได้ (ได้ร้านใหม่ของตัวเอง) | `app/signin/page.tsx:205` · `app/signup/**` · `proxy.ts` | ปิดการสมัคร — พนักงานเข้ามาทางคำเชิญจากหน้าเจ้าหน้าที่ (`/users`) |
| 3 | ส่วน platform ยังโผล่ให้ร้านเห็น: ลิงก์ "จัดการแผนการใช้งาน" · "คู่มือการใช้งาน" · ลิงก์จัดการพื้นที่ทำงาน · แถบแจ้งเตือนแผน | `components/dashboard/sidebar.tsx:32,267` · `components/settings/workspace-manage-link.tsx` · `components/tenant/tenant-notice.tsx` | ซ่อนจากร้าน — **โค้ดคงไว้** (platform) |
| 4 | ชื่อแอป `CodeNormal Dorm - Dormitory Management` · คำว่า "หอ/ห้องพัก" ในหน้าที่ร้านใช้ทุกวัน ~16 ไฟล์ + ข้อความใน `messages/locales/th` | `app/layout.tsx:11` และรายการในข้อ D | ชื่อแอป **Bakery** · คำเป็น "ร้าน" |
| 5 | OPERATOR ในร้านที่ข้อมูลร้านยังไม่ครบ วน `/access-denied` ↔ `/` | `app/(dashboard)/(protected)/layout.tsx:21-24` · `app/access-denied/page.tsx:21` (ส่งต่อจาก S2b) | ไม่มีใครติดวน |
| 6 | อัปโหลดโลโก้ร้าน/รูปโปรไฟล์ error — ยังไม่มี bucket ใน Supabase Storage ของโปรเจกต์ Bakery | `server/share/constants/storageBuckets.ts` | เจ้าของสร้าง bucket ตามขั้นตอน (ไม่ใช่งานโค้ด) |

## มติหลังตรวจแผนกับโค้ด (architect 20 ธ.ค. · เจ้าของ approve)
1. **ซ่อนทุกอย่างได้ด้วย config โดยไม่ลบโค้ด platform** — gate ที่จุดที่ render (sidebar · `dashboard-shell` · `onboarding-shell`) ไม่แก้ตัว component ของ platform (`tenant-notice.tsx`, `workspace-manage-link.tsx`)
2. **ข้อ D:** เอา `components/workspace/manageForm.tsx` ออก (ใช้แค่ `/workspaces` — `app/workspaces/workspaces-portal.tsx:27`) → backlog · เพิ่ม `app/(dashboard)/layout.tsx:51` ("โปรไฟล์หรือหอพัก") · key `dorm.tour.progress` (`components/tour/tour-provider.tsx:13`) คงไว้ (ผู้ใช้ไม่เห็น เปลี่ยนแล้ว progress หาย) — ไม่รวมไฟล์นี้ใน Rule E
3. **ข้อ A / Rule A:** ทำตามสัญญาสคริปต์ข้อมูลเป๊ะแบบ `seed-paid-plans` — ตัวสคริปต์ไม่มี flag = เขียนจริง · `--dry-run` = ไม่เขียน · `--dry-run --expect-none` = exit 1 ถ้ายังมีงานค้าง · "ค่าเริ่มต้นเป็น dry-run" เป็นหน้าที่ของ runner (`make … ENV=dev` ไม่ใส่ `APPLY=1` รันแค่ `--dry-run` — `scripts/data-ops/plan.ts:9-12`, มี spec แล้ว) · test เปลี่ยนเป็น "planner (pure) คืนแผนและไม่เขียนอะไร"
4. **`/signup`:** `app/signup/page.tsx` เป็น Client Component — Next 16 ให้ `notFound()` ใช้ใน server เท่านั้น → เพิ่ม server `app/signup/layout.tsx` เรียก `notFound()` เมื่อ `signupEnabled = false` (ครอบ `check-email` ด้วย · หน้า signup + spec ไม่แตะ)
5. **`sidebar.tsx:260`** "หอพักคุณ" → "ร้านคุณ" (Rule E สแกน source — ข้อความที่ซ่อนอยู่ก็ยังนับ)
6. **ข้อ C เพิ่ม:** `/settings` ข้ามหน้าบังคับที่ role เปิดไม่ได้ (เดิม `settings/page.tsx:16-19` ไม่ดู permission → OPERATOR เข้า `/settings` ตรงๆ หรือกดลิงก์ checklist แล้วไป access-denied)
7. **ข้อ E:** หน้าร้านใช้ 2 bucket (`workspace` · `avatars`) ทุกตัว private · ขนาด/ชนิดไฟล์ตรวจในแอป ไม่ใช่ที่ bucket
8. **guard ของสคริปต์ activate:** หยุดถ้ามี tenant > 1 → **เจ้าของต้องรันทันทีหลัง B1 ก่อนสร้างบัญชีอื่น** (`seed-platform-admin.ts` / บัญชี e2e ที่สมัครเองจะสร้าง tenant ทดลองเพิ่ม)

## แนวทางแก้ไข

### A) ร้านไม่หมดอายุ — สคริปต์ข้อมูล (เจ้าของรันเอง)
- ไฟล์ใหม่ `prisma/activate-bakery-shop.ts` ตามสัญญาสคริปต์ข้อมูลใน CLAUDE.md แบบเดียวกับ `seed-paid-plans` (ไม่มี flag = เขียน · `--dry-run` · `--dry-run --expect-none` · ลง `scripts/data-ops/registry.ts` + target `make activate-bakery-shop ENV=dev [APPLY=1]` — runner รัน dry-run เป็นค่าเริ่ม)
- ทำ: tenant ของร้าน → `status = ACTIVE`, `currentPeriodEnd = 2099-12-31`, `trialEndsAt = null`, `planId = 'Reference'` (แผนที่ไม่ขาย — limit ผู้ใช้/workspace ตาม catalog)
- **guard:** ฐานต้องมี tenant ที่ยังไม่ถูกลบ**ตัวเดียว** ไม่งั้นหยุดไม่เขียนอะไร · รันซ้ำได้ (ถ้า ACTIVE ถึง 2099 แล้ว = ไม่ทำอะไร → `--expect-none` ผ่าน)
- logic ตัดสินใจแยกเป็น pure function ให้ unit test ได้ · ไม่แตะ `AuthorizeOrchestrator`/`TRIAL_DAYS` (platform)

### B) ปิดการสมัคร + ซ่อนส่วน platform — ค่าตั้งของ product ที่เดียว
- ไฟล์ใหม่ `server/share/config/product.ts` (ค่าคงที่ ไม่ใช่ env):
  ```ts
  export const PRODUCT = {
      name: "Bakery",
      signupEnabled: false,      // ร้านเดียว — พนักงานเข้าทางคำเชิญ
      showPlanUi: false,         // ลิงก์/แถบแจ้งเตือนแผนราคา
      showWorkspaceSwitcher: false,
      showHelp: false,           // คู่มือยังเป็นของหอ
  } as const
  ```
  (ตรงกับบทเรียนจาก S2a ข้อ 4: ค่าที่ต่างกันต่อ product ควรมาจาก config ไม่ hardcode กระจาย)
- `signupEnabled: false`:
  - `app/signin/page.tsx` ไม่แสดงลิงก์สมัคร
  - server `app/signup/layout.tsx` ใหม่ → `notFound()` (ครอบ `/signup` + `/signup/check-email`)
  - `signupEmailAction` → ปฏิเสธด้วย DomainError (กันยิง action ตรง) — **โค้ด signup ทั้งหมดคงไว้**
- `showPlanUi: false` → ซ่อนลิงก์ "จัดการแผนการใช้งาน" (sidebar), `TenantNotice`, ลิงก์แผนอื่นที่ร้านเห็น · หน้า `/settings/plan/**` ยังเข้าทาง URL ได้ (เจ้าของเท่านั้น — ไม่ gate เพิ่ม)
- `showWorkspaceSwitcher: false` → ซ่อน `workspace-manage-link` + รายการ "พื้นที่ทำงาน" ใน sidebar (ถ้ามี)
- `showHelp: false` → ไม่ใส่ "คู่มือการใช้งาน" ใน `staticNavigation`

### C) OPERATOR ไม่ติดวน
- `(protected)/layout.tsx`: ข้อมูลร้านยังไม่ครบ → ไปหน้าที่ role เปิดได้จริงตาม `settingsHomeFor(permissions)` (มีแล้วจาก S2a) ไม่ใช่ `/settings` ตรงๆ
- `app/access-denied/page.tsx`: ปุ่มกลับ → `/settings/profile` (เปิดได้ทุก role) แทน `/`
- `app/(dashboard)/settings/page.tsx`: หน้าบังคับที่ยังไม่ครบ redirect ไปเฉพาะหน้าที่ role มีสิทธิ์ `view_*` ของหน้านั้น ไม่งั้นไป `settingsHomeFor(permissions)`
- permission อ่านสดจาก DB ทุก request (ห้าม cache — CLAUDE.md)
- (เพิ่มหลัง code review) checklist บังคับข้างหน้าตั้งค่า (`components/settings/forced-setup-checklist.tsx`): role ที่เปิดหน้านั้นไม่ได้เห็นเป็นข้อความ "(รอเจ้าของร้านตั้งค่า)" ไม่ใช่ลิงก์ที่เด้ง access-denied — อ่าน `hasPermission` จาก `useDashboardProfile()`

### D) ชื่อแอป + คำของร้าน (เฉพาะหน้าที่ร้านใช้ทุกวัน)
- ชื่อแอป: `app/layout.tsx` metadata = `PRODUCT.name` · หน้าล็อกอิน/ลืมรหัส/ตั้งรหัสใหม่ แสดง "Bakery" · ชื่อร้านใน sidebar มาจาก workspace อยู่แล้ว (ขนมบ้านใจฟู)
- เปลี่ยน หอ/หอพัก/ห้องพัก → ร้าน/ข้อมูลร้าน ในไฟล์เหล่านี้ (ไล่จาก grep จริง ไม่จำกัดแค่รายการนี้ถ้าเป็นหน้าที่ร้านเห็น):
  `app/signin/page.tsx`, `app/layout.tsx`, `app/(dashboard)/layout.tsx`, `app/(dashboard)/settings/information/page.tsx`, `app/(dashboard)/(protected)/users/users-page-client.tsx`,
  `components/dashboard/{sidebar,workspace-tab-guard}.tsx`, `components/workspace/profileForm.tsx`,
  `components/settings/{onboarding-shell,onboarding-complete-redirect,forced-setup-checklist}.tsx`, `app/no-workspace/*`, `app/access-denied/page.tsx`,
  `app/forgot-password/page.tsx`, `app/reset-password/[token]/page.tsx` + key ใน `messages/locales/th` ที่หน้าพวกนี้ใช้
- **ไม่แตะ** (backlog ตอนขาย SaaS): หน้าแผนราคา · `/help` · อีเมล · notification · หน้า platform admin · ข้อความที่หน้าพวกนี้ใช้
- อีเมลเชิญพนักงานยังพูดถึง "หอ" → **จดใน backlog** (ใช้จริงเมื่อเจ้าของเชิญพนักงาน — ถ้าจะเชิญก่อนชิ้นอื่น ให้บอก Crumb)

### E) เตรียม Supabase Storage (เจ้าของทำ — Claude Code เขียนขั้นตอนลง doc นี้)
- อ่านชื่อ bucket + public/private + ขนาด/ชนิดไฟล์ จาก `server/share/constants/storageBuckets.ts` และ `storageUploadLimit.service.ts` → เขียนขั้นตอนสร้างใน Dashboard (หรือ SQL) เฉพาะ bucket ที่หน้าร้านใช้ (โลโก้ร้าน · รูปโปรไฟล์) · bucket ของ platform อื่น (`platFormSlip`) ไว้ทีหลัง

#### ขั้นตอนสร้าง bucket (เจ้าของทำ — อ่านจากโค้ดจริง)
| bucket | ใช้ที่ | โฟลเดอร์ในโค้ด | Public? | ขนาดสูงสุด (แอปตรวจ) | ชนิดไฟล์ (แอปตรวจจาก byte จริง) |
|---|---|---|---|---|---|
| `workspace` | โลโก้ร้าน — หน้า ข้อมูลร้าน (`components/workspace/profileForm.tsx:62`) · QR ช่องทางชำระ (platform) | `logos`, `payment-method` | **ไม่ (private)** | 2 MB | jpeg · png · gif · webp · heic · heif |
| `avatars` | รูปโปรไฟล์ — หน้า โปรไฟล์ (`components/settings/profileInfoForm.tsx:57`) | `avatars` | **ไม่ (private)** | 2 MB | jpeg · png · gif · webp · heic · heif |

ที่มา: ชื่อ `server/share/constants/storageBuckets.ts:12,15` · private ตาม `scripts/local-docker/create-storage-buckets.ts:23` · ขนาด `server/storage/domain/services/storageFileGuard.service.ts:9-15` · ชนิดไฟล์ `storageFileGuard.service.ts:24-36` · จำกัด 20 ครั้ง/ชม. ต่อ bucket `storageUploadLimit.service.ts:6-11` · อัปโหลดโลโก้ต้องมี `change_setting` (`storageScope.service.ts:55-59`)

1. เปิด Supabase Dashboard ของ**โปรเจกต์ Bakery** (เช็คว่า Project ref ตรงกับ `NEXT_PUBLIC_SUPABASE_URL` ใน `.env` — ห้ามเป็นโปรเจกต์ Dorm)
2. เมนู **Storage** → **New bucket**
3. Name: `workspace` (ตัวพิมพ์เล็ก ตรงตัว) · **Public bucket: ปิด** · Restrict file size / Allowed MIME types: **ไม่ต้องตั้ง** (แอปตรวจเองแล้ว — ถ้าอยากตั้งกันอีกชั้น ใช้ 2 MB และ `image/jpeg, image/png, image/gif, image/webp, image/heic, image/heif`) → **Create**
4. ทำซ้ำข้อ 2–3 ด้วย Name: `avatars`
5. **ไม่ต้องสร้าง policy (RLS)** — แอปอัปโหลด/อ่านผ่าน service role ฝั่ง server (`server/storage/infrastructure/supabase/storage.supabase.repository.ts`) และแสดงรูปด้วย signed URL
6. ตรวจ: ล็อกอิน → ข้อมูลร้าน → อัปโหลดโลโก้ (≤ 2 MB) → บันทึก → รีโหลดแล้วโลโก้ยังขึ้น · โปรไฟล์ → อัปโหลดรูปโปรไฟล์

**ทางเลือก:** `pnpm exec tsx scripts/local-docker/create-storage-buckets.ts` สร้างให้ทีเดียว (idempotent · ใช้ `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` จาก `.env`) — สคริปต์นี้สร้าง `platFormSlip` (สลิปซื้อแผนของ platform) ด้วย: ไม่มีผลกับร้าน (private · ร้านไม่เห็นหน้าซื้อแผน)

## Tests (ตามกติกาใน CLAUDE.md: unit/lint/tsc/build บังคับ · int/e2e เฉพาะการคำนวณออเดอร์ → ชิ้นนี้ไม่มี int/e2e ใหม่)

### Business rule tests
- **Rule A — ร้านไม่หมดอายุ** (`prisma/activateBakeryShop.spec.ts` — pure function)
  - `it('tenant ทดลองใช้ → ACTIVE ถึง 2099-12-31 แผน Reference และไม่มีวันจบทดลอง')`
  - `it('tenant ที่ ACTIVE ถึง 2099 แล้ว → ไม่มีอะไรต้องแก้ (expect-none ผ่าน)')`
  - `it('มี tenant มากกว่า 1 หรือไม่มีเลย → หยุดและไม่เขียน')`
  - `it('planner (pure) คืนแผนและไม่เขียนอะไร')`
- **Rule B — สมัครเองไม่ได้**
  - `it('หน้าล็อกอินไม่มีลิงก์สมัคร เมื่อ signupEnabled = false')`
  - `it('/signup ตอบ notFound')`
  - `it('signupEmailAction ปฏิเสธ และไม่สร้าง user/tenant')`
- **Rule C — ร้านไม่เห็นส่วน platform**
  - `it('sidebar ไม่มีคู่มือ ลิงก์แผนราคา หรือพื้นที่ทำงาน')` · `it('ไม่แสดงแถบแจ้งเตือนแผน')`
- **Rule D — ไม่มีใครติดวน**
  - `it('OPERATOR ในร้านที่ข้อมูลยังไม่ครบ ไปหน้าโปรไฟล์ ไม่ใช่ access-denied')`
  - `it('/settings ไม่ส่ง OPERATOR ไปหน้าบังคับที่ไม่มีสิทธิ์เปิด')`
  - `it('OPERATOR ไม่เห็นลิงก์ไปหน้าบังคับที่ไม่มีสิทธิ์เปิด แต่ยังเห็นว่ารอเจ้าของร้านตั้งค่า')` (checklist — เพิ่มหลัง code review)
  - `it('ปุ่มกลับในหน้า access-denied ไปหน้าโปรไฟล์')`
- **Rule E — คำของร้าน**
  - architecture spec: `it('หน้าที่ร้านใช้ทุกวันไม่มีคำว่า หอ / หอพัก / ห้องพัก / Dorm')` — รายการไฟล์คุมไว้ในตัว spec (ไม่รวมหน้าที่อยู่ใน backlog และ `tour-provider.tsx`)

### Wiring/plumbing
- spec เดิมของ signup/plan/workspace ต้องผ่าน (ถ้า spec เดิมคาดว่ามีลิงก์สมัคร ให้ปรับตาม config — ห้ามลบ test ของ signup orchestrator)

## Verification
1. Claude Code: `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm build`
2. เจ้าของ (หลังรีวิวโค้ด):
   1. **รันทันทีหลังรับ B1 ก่อนสร้างบัญชีอื่นใด** (guard หยุดถ้ามี tenant มากกว่า 1): `make activate-bakery-shop ENV=dev` (ดู dry-run) → `make activate-bakery-shop ENV=dev APPLY=1`
   2. สร้าง bucket ตามข้อ E
   3. `pnpm dev` → ล็อกอิน → หน้าข้อมูลร้าน · แท็บ browser ขึ้น "Bakery" · ไม่มีคำว่า หอ · sidebar มีแค่ ตั้งค่าร้าน + เจ้าหน้าที่ · ไม่มีแถบแจ้งเตือนทดลองใช้
   4. อัปโหลดโลโก้ร้านได้
   5. ออกจากระบบ → หน้าล็อกอินไม่มีลิงก์สมัคร · เปิด `/signup` → 404
3. ไม่ commit

## Backlog ที่ชิ้นนี้สร้าง (ตอนขาย SaaS / ก่อนเชิญพนักงาน)
- คำ "หอ" ใน: หน้าแผนราคา · `/help` (+ ลิงก์ `/meter-record`) · อีเมล (เชิญ/ยืนยัน/เตือนหมดอายุ) · notification · platform admin
- เปิด signup กลับ = เปลี่ยน `PRODUCT.signupEnabled` + ทบทวน `TRIAL_DAYS`
- `components/workspace/manageForm.tsx` (หน้า `/workspaces`) ยังมีคำ "หอ"
- หัวข้อ onboarding (`components/settings/onboarding-shell.tsx`) ชวน "ตั้งค่าให้ครบ" ทั้งที่ OPERATOR ตั้งค่าไม่ได้ — UX (code review Low)
- `components/auth/auth-page-shell.tsx:37` ยังเป็น "CodeNormal Dorm" — ใช้แค่ `/verify-email/<token>` + `/signup/check-email` (404 แล้ว) · ลิงก์ยืนยันอีเมลเก่ายังเปิดได้ (code review Low)
- หน้า `/settings/payment-methods` (เข้าทาง URL เท่านั้น ไม่มีแถวเมนู) ยังมีคำ "หอ": `page.tsx:56,131`, `components/payment-method/form.tsx:138`, `messages/locales/th/content/paymentMethodPage.ts:5-6`, `th/error/billing.ts:21`
- ข้อความ i18n ของหอที่ไม่มีผู้ใช้แล้ว (S2a ค้าง): `th/content/setup.ts`, `th/error/room.ts`, `th/error/meter.ts`, บรรทัดของหอใน `th/error/billing.ts`, `th/validate.ts:42`
- **B2/B3:** `(protected)/layout.tsx` ส่งร้านที่ checklist ไม่ครบไป `settingsHomeFor(permissions)` = `/settings/information` เสมอสำหรับ OWNER — เมื่อเพิ่มหน้าบังคับ (สินค้า/แพ็ก) ให้ OWNER ไปทาง `/settings` (เลือกหน้าแรกที่ยังไม่ครบ) แทน และเพิ่มรายการใน `REQUIRED_PAGE_PRIORITY` + `ForcedSetupChecklist` พร้อม `permission`
- สคริปต์ activate: guard นับ tenant ตอนอ่าน ไม่อยู่ใน transaction เดียวกับการเขียน — ถ้ามี tenant ใหม่แทรกระหว่างอ่าน/เขียน จะเขียนตัวเดิมแล้วอ่านกลับเจอ `multiple-tenants` → exit 1 (มองเห็นได้ · รันครั้งเดียวในเครื่อง — ยอมรับได้)
- `prisma/seed-platform-admin.ts` ใช้ไม่ได้ระหว่างปิด signup (สร้าง admin ด้วยการสมัคร) — และถ้าใช้ได้จะสร้าง tenant ทดลองเพิ่มจน guard ของ activate หยุด

## ผลการ implement (20 ธ.ค. 2569)

### ไฟล์ที่เปลี่ยน
| ข้อ | ไฟล์ | ทำอะไร |
|---|---|---|
| A | `prisma/activateBakeryShop.ts` (ใหม่) · `prisma/activate-bakery-shop.ts` (ใหม่) · `scripts/data-ops/registry.ts` · `Makefile` | planner pure + สคริปต์ตามสัญญาแบบ `seed-paid-plans` · guard tenant เดียว + มีแผน Reference · เขียนด้วย `updateMany({id, deletedAt: null})` แล้วอ่านกลับยืนยัน · พิมพ์แค่ id/field/ค่า · target `make activate-bakery-shop` |
| B | `server/share/config/product.ts` (ใหม่) · `app/signup/layout.tsx` (ใหม่) · `signupEmail.action.ts` · `auth.error.ts` (`SignUpDisabledError` 403) · `messages/key|locales/th/error/auth.ts` (`signUpDisabled`) · `app/signin/page.tsx` | ปิดการสมัคร 3 ชั้น (ลิงก์ · หน้า 404 · action ปฏิเสธก่อนแตะ Supabase) |
| B | `components/dashboard/sidebar.tsx` · `dashboard-shell.tsx` · `components/settings/onboarding-shell.tsx` | gate คู่มือ · การ์ดแผน · `TenantNotice` · ลิงก์/เมนูพื้นที่ทำงาน ที่จุด render — component ของ platform ไม่แตะ |
| C | `app/(dashboard)/(protected)/layout.tsx` · `app/(dashboard)/settings/page.tsx` · `app/access-denied/page.tsx` · `components/settings/forced-setup-checklist.tsx` | ไปหน้าที่ role เปิดได้ (permission อ่านสด ไม่ cache) · `/settings` ข้ามหน้าบังคับที่ไม่มีสิทธิ์ · ปุ่มกลับ → `/settings/profile` · checklist ไม่ลิงก์ไปหน้าที่ไม่มีสิทธิ์ |
| D | `app/layout.tsx` (title = `PRODUCT.name`) · signin · forgot-password · reset-password · access-denied · no-workspace (ชื่อแอป + ไอคอนร้าน) · `(dashboard)/layout.tsx` · information · profileForm · users · workspace-tab-guard · forced-setup-checklist · onboarding-complete-redirect · onboarding-shell · `th/error/{auth,user,workSpaces}.ts` | หอ/หอพัก → ร้าน |
| E | doc นี้ | ขั้นตอนสร้าง bucket |
| test | ใหม่: `prisma/activateBakeryShop.spec.ts`, `server/share/config/product.spec.ts`, `app/signup/layout.spec.tsx`, `app/access-denied/page.spec.tsx`, `architecture/shopWording.spec.ts` · ปรับ: signin, signupEmail.action, sidebar, dashboard-shell, onboarding-shell, `(protected)/layout`, settings page/layout, forced-setup-checklist · e2e: ข้อความใน `multiTabGuard`/`signOutBack` ให้ตรงคำใหม่ (ไม่ได้รัน — ไม่อยู่ในขอบเขต) | spec เดิมของ signup/แผน/พื้นที่ทำงานรันโดยเปิด flag ด้วย mock — ไม่ลบ/ไม่ skip test ใด · test คลิกเมนูใน sidebar เปลี่ยนจาก "คู่มือ" (ซ่อนแล้ว) เป็นเมนู "เจ้าหน้าที่" ตรวจพฤติกรรมเดิม |

**ไม่แตะ:** `AuthorizeOrchestrator` · `TRIAL_DAYS` · `tenant-notice.tsx` · `workspace-manage-link.tsx` · โค้ด signup ฝั่ง server · หน้า `/settings/plan/**` `/help` `/workspaces` platform admin อีเมล notification

### TDD
- red: spec ใหม่/ที่ปรับ fail 33 test + 3 ไฟล์ import ไม่ได้ (โมดูลยังไม่มี) ก่อนเขียนโค้ด
- green: ทีละส่วน (A → B → C → D) · หลัง code review เพิ่ม Rule D ของ checklist (red 1 → green)

### Quality gates
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ ผ่าน (0 warning) |
| `pnpm exec tsc --noEmit` | ✅ ผ่านก่อน build · ⚠️ หลัง `pnpm build` ฟ้อง `"/signup" is not assignable to LayoutRoutes` — ต้นเหตุคือ `next-env.d.ts` (commit ไว้) import `.next/dev/types/routes.d.ts` ที่สร้างตอน `pnpm dev` 10:12 ก่อนมี `app/signup/layout.tsx` · ตรวจซ้ำด้วย route types ใหม่ (`next typegen`) = ผ่าน 0 error แล้วคืน `next-env.d.ts` · หายเองเมื่อรัน `pnpm dev` ครั้งถัดไป |
| `pnpm test` | ✅ 405 ไฟล์ / 2416 test ผ่าน |
| `pnpm build` | ✅ ผ่าน (คืน `next-env.d.ts` แล้ว) |
| `pnpm test:int` · `pnpm test:e2e` | ไม่รัน — ชิ้นนี้ไม่แตะการคำนวณออเดอร์ (กติกาช่วงใช้ภายใน 20 ธ.ค.) |
| code-reviewer | ไม่มี Critical/High · Medium 1 (ลิงก์ checklist) แก้แล้ว · Low 4 → backlog |

### งานของเจ้าของ (ทำตามลำดับ)
1. **รีวิวโค้ด** (`git diff` บน `feature/bakery-b1`)
2. **รันสคริปต์ activate ทันที ก่อนสร้างบัญชีอื่นใด** — guard หยุดถ้ามี tenant มากกว่า 1 (บัญชี platform admin / e2e ที่สมัครเองจะเพิ่ม tenant ทดลอง):
   1. `make activate-bakery-shop ENV=dev` → ดู dry-run: ควรเห็น `tenant <id>: status TRIALING -> ACTIVE`, `planId FreeTrial -> Reference`, `trialEndsAt ... -> null`, `currentPeriodEnd ... -> 2099-12-31...` · ถ้าเห็น "หยุด ไม่เขียนอะไร" ให้บอก Crumb ก่อน
   2. `make activate-bakery-shop ENV=dev APPLY=1` → runner เขียนแล้วตรวจซ้ำด้วย `--dry-run --expect-none` ต้องจบด้วย "ไม่มีอะไรเปลี่ยน"
3. **สร้าง bucket `workspace` และ `avatars`** (private) ตามข้อ E
4. **ตรวจด้วยมือ** (`pnpm dev` — รอบนี้จะสร้าง `.next/dev/types` ใหม่ ทำให้ `tsc --noEmit` ผ่าน · หลังปิดให้ `git checkout -- next-env.d.ts` ถ้าเปลี่ยน):
   1. ล็อกอิน → แท็บ browser ขึ้น "Bakery" · หน้าล็อกอิน/ลืมรหัสผ่านขึ้น "Bakery" ไม่มีคำว่า หอ
   2. sidebar มีแค่ ตั้งค่าระบบ (› ข้อมูลร้าน) + เจ้าหน้าที่ · ไม่มีคู่มือ · ไม่มีการ์ด "จัดการแผนการใช้งาน" · ไม่มีแถบแจ้งเตือนทดลองใช้/หมดอายุ
   3. หน้าข้อมูลร้าน: หัวข้อ "ข้อมูลร้าน" · ฟอร์ม "ชื่อร้าน"/"โลโก้ร้าน" · อัปโหลดโลโก้ (≤ 2 MB) แล้วบันทึกได้ · โปรไฟล์ → อัปโหลดรูปได้
   4. หน้าเจ้าหน้าที่: ข้อความเชิญ/ลบพูดถึง "ร้าน"
   5. ออกจากระบบ → หน้าล็อกอินไม่มี "สร้างบัญชี" · เปิด `/signup` และ `/signup/check-email` → 404
   6. เปิด `/access-denied` → ปุ่ม "ไปหน้าโปรไฟล์" พาไป `/settings/profile`
   7. (ถ้ามีบัญชี OPERATOR ทดสอบในร้านเดียวกัน — **หลังรันสคริปต์ activate แล้วเท่านั้น** และเชิญผ่าน `/users` ไม่สร้าง tenant ใหม่) ล็อกอิน → ไปหน้าโปรไฟล์ ไม่วน access-denied · ถ้าข้อมูลร้านยังไม่ครบ checklist แสดง "ข้อมูลร้าน (รอเจ้าของร้านตั้งค่า)" ไม่ใช่ลิงก์ — ⚠️ อีเมลเชิญยังพูดถึง "หอ" (backlog)
5. commit เอง
