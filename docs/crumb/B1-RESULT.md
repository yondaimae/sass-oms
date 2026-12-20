# B1 · ร้านพร้อมใช้ — RESULT (ส่งให้ Crumb)

> **สถานะ: ✅ Implemented 20 ธ.ค. 2569 · ยังไม่ commit** · branch `feature/bakery-b1` (แตกจาก `develop` `6c13a8e` — เนื้อไฟล์เท่ากับ S2b `ea32c0a`, `git diff` ว่าง)
> แผน: `docs/feature/bakery/B1-skeleton-login-shop-settings.md` (มีมติหลังตรวจโค้ด + ผลการ implement ละเอียดท้ายไฟล์) · คนลงมือ: Claude Code
> เวลา (นาฬิกาเครื่อง): เริ่ม 11:19 · architect ตรวจแผน ~5 นาที → หยุดถามเจ้าของ → เจ้าของ approve ข้อเสนอทั้งหมด → TDD + gate + review เสร็จ 11:47

---

## สรุปสั้น
- **ร้านไม่หมดอายุ:** มีสคริปต์ `make activate-bakery-shop` แล้ว — **เจ้าของยังไม่ได้รัน** (ต้องรันก่อนสร้างบัญชีอื่น)
- **ปิดการสมัคร + ซ่อนส่วน platform:** คุมที่ `server/share/config/product.ts` ที่เดียว · ไม่ลบโค้ด platform · ไม่แตะ `AuthorizeOrchestrator`/`TRIAL_DAYS`
- **OPERATOR ไม่ติดวน access-denied** อีก (รวมทางเข้า `/settings` ตรงๆ และลิงก์ใน checklist)
- **ชื่อแอป Bakery · คำว่า "หอ" → "ร้าน"** ในหน้าที่ร้านใช้ทุกวัน มี architecture spec กันคำกลับมา
- **Gate:** lint ✅ · unit test 405 ไฟล์ / 2416 test ✅ · build ✅ · tsc ✅ (มีหมายเหตุเรื่อง type ที่ Next สร้างค้าง — ดูหัวข้อ Gate) · code review ไม่มี Critical/High
- **ไม่มี int/e2e ใหม่** (ไม่แตะการคำนวณออเดอร์ ตามกติกา 20 ธ.ค.)

---

## มติที่เจ้าของ approve ระหว่างทาง (หลัง architect ตรวจแผน)
architect เจอจุดที่ต้องหยุดตามคำสั่ง 1 ข้อ (ไฟล์ในข้อ D ไม่ใช่หน้าที่ร้านใช้ทุกวัน) + ถ้อยคำแผนที่ต้องแก้ 3 ข้อ → เจ้าของตอบ "ทำตามข้อเสนอทั้งหมด":
1. แตก branch จาก `develop` ได้ (S2b อยู่ใน develop แล้ว)
2. ข้อ D: ย้าย `components/workspace/manageForm.tsx` (ใช้แค่ `/workspaces`) ไป backlog · เพิ่ม `app/(dashboard)/layout.tsx:51` · key `dorm.tour.progress` คงไว้ และไม่รวม `tour-provider.tsx` ใน Rule E
3. Rule A: ทำตามสัญญาสคริปต์ข้อมูลเป๊ะแบบ `seed-paid-plans` (ตัวสคริปต์ไม่มี flag = เขียน · runner รัน dry-run เป็นค่าเริ่ม) · test เปลี่ยนเป็น "planner (pure) คืนแผนและไม่เขียนอะไร"
4. `/signup`: ใช้ server `app/signup/layout.tsx` เรียก `notFound()` (หน้า signup เป็น Client Component)
5. `sidebar.tsx:260` "หอพักคุณ" → "ร้านคุณ"
6. ข้อ C เพิ่ม: `/settings` ข้ามหน้าบังคับที่ role เปิดไม่ได้
7. backlog: `seed-platform-admin.ts` ใช้ไม่ได้ระหว่างปิด signup
8. ข้อ E: เขียนขั้นตอนสร้าง 2 bucket ใน Dashboard + ทางเลือกสคริปต์
9. ขั้นตอนเจ้าของต้องบอกชัด: รันสคริปต์ activate ทันทีหลัง B1 ก่อนสร้างบัญชีอื่น

---

## สิ่งที่เปลี่ยน
| ข้อ | ไฟล์ | ทำอะไร |
|---|---|---|
| A | `prisma/activateBakeryShop.ts` (ใหม่ · pure) · `prisma/activate-bakery-shop.ts` (ใหม่) · `scripts/data-ops/registry.ts` · `Makefile` | tenant → `ACTIVE` · `currentPeriodEnd 2099-12-31` · `trialEndsAt null` · `planId Reference` · guard: tenant ที่ไม่ถูกลบต้องมีตัวเดียว + มีแผน Reference ไม่งั้นหยุด exit 1 · idempotent · เขียนด้วย `updateMany({id, deletedAt: null})` แล้วอ่านกลับยืนยัน · พิมพ์แค่ id/field/ค่า |
| B | `server/share/config/product.ts` (ใหม่) | `PRODUCT = {name: "Bakery", signupEnabled: false, showPlanUi: false, showWorkspaceSwitcher: false, showHelp: false}` — ค่าคงที่ ไม่ใช่ env |
| B | `app/signin/page.tsx` · `app/signup/layout.tsx` (ใหม่) · `signupEmail.action.ts` · `auth.error.ts` · `messages/key|locales/th/error/auth.ts` | ปิดสมัคร 3 ชั้น: ไม่มีลิงก์ · `/signup` + `/signup/check-email` = 404 · action โยน `SignUpDisabledError` (403, `error.auth.signUpDisabled`) ก่อนแตะ Supabase |
| B | `components/dashboard/sidebar.tsx` · `dashboard-shell.tsx` · `components/settings/onboarding-shell.tsx` | gate คู่มือ · การ์ดแผนราคา · `TenantNotice` · ลิงก์/เมนู `/workspaces` ที่จุด render — `tenant-notice.tsx`/`workspace-manage-link.tsx` ไม่แตะ |
| C | `app/(dashboard)/(protected)/layout.tsx` | checklist ไม่ครบ → `settingsHomeFor(permissions)` (อ่านสดเฉพาะตอนไม่ครบ · อ่านพัง = หน้าโปรไฟล์) |
| C | `app/(dashboard)/settings/page.tsx` | หน้าบังคับมี `permission` · ข้ามหน้าที่ role ไม่มีสิทธิ์ |
| C | `app/access-denied/page.tsx` | ปุ่ม "ไปหน้าโปรไฟล์" → `/settings/profile` |
| C | `components/settings/forced-setup-checklist.tsx` (หลัง review) | role ไม่มีสิทธิ์เห็น "ข้อมูลร้าน (รอเจ้าของร้านตั้งค่า)" แทนลิงก์ — อ่าน `hasPermission` จาก `useDashboardProfile()` |
| D | `app/layout.tsx` (title = `PRODUCT.name`) · signin · forgot-password · reset-password · access-denied · no-workspace (ชื่อแอป + ไอคอน `Store`) · `(dashboard)/layout.tsx` · information · `profileForm.tsx` · users · workspace-tab-guard · forced-setup-checklist · onboarding-complete-redirect · onboarding-shell · `th/error/{auth,user,workSpaces}.ts` | หอ/หอพัก → ร้าน |
| E | แผน B1 ข้อ E | ขั้นตอนสร้าง bucket |

**ไม่แตะ:** `AuthorizeOrchestrator` · `TRIAL_DAYS` · โค้ด signup ฝั่ง server · `/settings/plan/**` · `/help` · `/workspaces` · platform admin · อีเมล · notification

### Tests
- **ใหม่:** `prisma/activateBakeryShop.spec.ts` (Rule A) · `server/share/config/product.spec.ts` · `app/signup/layout.spec.tsx` · `app/access-denied/page.spec.tsx` · `architecture/shopWording.spec.ts` (Rule E — รายการไฟล์คุมในตัว spec · ตัดคอมเมนต์ก่อนตรวจ · regex `หอ(?!ม)|ห้องพัก|dorm` ให้ "หอม" ผ่าน)
- **ปรับ:** signin · signupEmail.action · sidebar · dashboard-shell · onboarding-shell · `(protected)/layout` · settings page/layout · forced-setup-checklist
- **ไม่ลบ/ไม่ skip test ใด** — test เดิมของ signup/แผน/พื้นที่ทำงานรันโดยเปิด flag ผ่าน `vi.hoisted` mock + เพิ่ม test ตอนปิด flag · test "คลิกเมนูแล้วปิด sidebar" เปลี่ยนจาก "คู่มือ" (ซ่อนแล้ว) เป็นเมนู "เจ้าหน้าที่"
- **e2e:** แก้แค่ข้อความใน `multiTabGuard`/`signOutBack` ให้ตรงคำใหม่ (ไม่ได้รัน — นอกขอบเขต)
- **TDD:** red 33 test + 3 ไฟล์ import ไม่ได้ → green · หลัง review: red 1 (checklist) → green

---

## Gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ 0 warning |
| `pnpm test` | ✅ 405 ไฟล์ / 2416 test |
| `pnpm build` | ✅ (คืน `next-env.d.ts` แล้ว) |
| `pnpm exec tsc --noEmit` | ✅ ก่อน build · ⚠️ หลัง build ฟ้อง `"/signup" is not assignable to LayoutRoutes` — `next-env.d.ts` (commit ไว้) import `.next/dev/types/routes.d.ts` ที่ `pnpm dev` สร้างไว้ 10:12 ก่อนมี `app/signup/layout.tsx` · ตรวจซ้ำกับ route types ใหม่ (`next typegen`) = **0 error** · หายเองเมื่อรัน `pnpm dev` ครั้งถัดไป |
| `pnpm test:int` / `test:e2e` | ไม่รัน — ไม่แตะการคำนวณออเดอร์ |
| code-reviewer | Critical/High 0 · Medium 1 (ลิงก์ checklist พา OPERATOR ไป access-denied) **แก้แล้ว** · Low 4 → backlog |

---

## งานของเจ้าของ (ตามลำดับ)
1. รีวิวโค้ด (`git diff` บน `feature/bakery-b1`)
2. **รันสคริปต์ activate ทันที ก่อนสร้างบัญชีอื่นใด** (guard หยุดถ้า tenant > 1 — บัญชี platform admin/e2e ที่สมัครเองจะเพิ่ม tenant ทดลอง)
   - `make activate-bakery-shop ENV=dev` → dry-run ควรเห็น `status TRIALING -> ACTIVE` · `planId FreeTrial -> Reference` · `trialEndsAt … -> null` · `currentPeriodEnd … -> 2099-12-31…`
   - `make activate-bakery-shop ENV=dev APPLY=1` → ต้องจบด้วย "ไม่มีอะไรเปลี่ยน" (runner ตรวจซ้ำด้วย `--dry-run --expect-none`)
   - ถ้าเห็น "หยุด ไม่เขียนอะไร" → แจ้ง Crumb ก่อน
3. **สร้าง bucket `workspace` และ `avatars`** — private · ไม่ต้องตั้ง size/MIME (แอปตรวจเอง 2 MB, jpeg/png/gif/webp/heic/heif) · ไม่ต้องสร้าง RLS policy (ขั้นตอนเต็มในแผน B1 ข้อ E) · หรือ `pnpm exec tsx scripts/local-docker/create-storage-buckets.ts` (สร้าง `platFormSlip` ด้วย — ไม่มีผล)
4. **ตรวจด้วยมือ** (`pnpm dev` แล้ว `git checkout -- next-env.d.ts` ถ้าเปลี่ยน):
   - แท็บ browser / หน้าล็อกอิน / ลืมรหัสผ่าน ขึ้น "Bakery" ไม่มีคำว่า หอ
   - sidebar มีแค่ ตั้งค่าระบบ › ข้อมูลร้าน + เจ้าหน้าที่ · ไม่มีคู่มือ · ไม่มีการ์ดแผน · ไม่มีแถบทดลองใช้
   - อัปโหลดโลโก้ร้าน (≤ 2 MB) และรูปโปรไฟล์ได้
   - ออกจากระบบ → ไม่มี "สร้างบัญชี" · `/signup`, `/signup/check-email` = 404
   - `/access-denied` → ปุ่มไป `/settings/profile`
   - (ถ้าทดสอบ OPERATOR — หลังรัน activate และเชิญผ่าน `/users` เท่านั้น) ล็อกอินแล้วไปหน้าโปรไฟล์ ไม่วน · อีเมลเชิญยังพูดถึง "หอ"
5. commit เอง

---

## Backlog ที่ชิ้นนี้สร้าง
- คำ "หอ" ใน: หน้าแผนราคา · `/help` (+ ลิงก์ `/meter-record`) · อีเมล (เชิญ/ยืนยัน/เตือนหมดอายุ) · notification · platform admin · `components/workspace/manageForm.tsx` (`/workspaces`)
- **อีเมลเชิญพนักงานยังพูดถึง "หอ"** — ถ้าจะเชิญก่อนชิ้นอื่นต้องแก้ก่อน
- หน้า `/settings/payment-methods` (เข้าทาง URL เท่านั้น) ยังมีคำ "หอ" (`page.tsx:56,131`, `components/payment-method/form.tsx:138`, `th/content/paymentMethodPage.ts:5-6`, `th/error/billing.ts:21`)
- `components/auth/auth-page-shell.tsx:37` ยังเป็น "CodeNormal Dorm" (`/verify-email/<token>` จากลิงก์เก่ายังเปิดได้)
- หัวข้อ onboarding ชวน "ตั้งค่าให้ครบ" ทั้งที่ OPERATOR ตั้งค่าไม่ได้ (UX)
- ข้อความ i18n ของหอที่ไม่มีผู้ใช้ (ค้างจาก S2a): `th/content/setup.ts`, `th/error/room.ts`, `th/error/meter.ts`, บรรทัดหอใน `th/error/billing.ts`, `th/validate.ts:42`
- `prisma/seed-platform-admin.ts` ใช้ไม่ได้ระหว่างปิด signup (และจะสร้าง tenant ทดลองเพิ่มจน guard ของ activate หยุด)
- สคริปต์ activate: นับ tenant ตอนอ่าน ไม่อยู่ใน transaction เดียวกับการเขียน — มี tenant แทรกระหว่างทาง = เขียนตัวเดิมแล้วอ่านกลับ exit 1 (มองเห็นได้ · ยอมรับได้สำหรับรันครั้งเดียว)
- เปิด signup กลับ = เปลี่ยน `PRODUCT.signupEnabled` + ทบทวน `TRIAL_DAYS`

## 📦 ส่งต่อ B2/B3
- เพิ่มหน้าบังคับ (สินค้า/แพ็ก) ต้องแก้ 3 จุดพร้อมกัน: `REQUIRED_PAGE_PRIORITY` (`app/(dashboard)/settings/page.tsx`) + `items` ใน `ForcedSetupChecklist` — ทั้งคู่มี field `permission` (สิทธิ์ `view_*` ของหน้านั้น)
- `(protected)/layout.tsx` ตอนนี้ส่ง OWNER ไป `/settings/information` ตรงๆ (`settingsHomeFor`) — เมื่อมีหน้าบังคับมากกว่า 1 ให้ OWNER ไปทาง `/settings` (เลือกหน้าแรกที่ยังไม่ครบ) แทน
- ค่าที่ต่างต่อ product ใส่ `server/share/config/product.ts` (import จาก Client Component ได้ — ห้ามใส่ secret)
- คำใหม่ในหน้าที่ร้านใช้ทุกวัน → เพิ่มไฟล์เข้า `SHOP_DAILY_FILES` ใน `architecture/shopWording.spec.ts`
