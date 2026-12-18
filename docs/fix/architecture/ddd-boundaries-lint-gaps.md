# Fix: ช่องโหว่ของ ESLint rule `ddd-boundaries/no-cross-domain-import` (C3, รวม C4)

> **สถานะ:** ✅ Implemented (2026-09-30, branch `fix/architecture/ddd-boundaries-lint-gaps`) — ยังไม่ commit, รอ code
> review + manual verification — ดู "ส่วนที่ implement ต่างจากแผนเดิม" ท้ายไฟล์
>
> ที่มา: `docs/fix/security/tenant-and-cross-domain-leak-audit.md` ข้อ C3 (🟡) และ C4 (🟢)

## บริบท/ปัญหา

`eslint-rules/ddd-boundaries.mjs` เป็นตัวบังคับ boundary ระหว่าง domain ใน `server/` (ผ่าน `pnpm lint`) — ปัจจุบัน
ยกเว้นให้ import ข้าม domain ได้ 4 กรณี แต่เงื่อนไขของแต่ละกรณีกว้างกว่าที่ CLAUDE.md § ESLint Guard ตั้งใจไว้ และ **rule นี้ไม่มี
test เลย** (ไม่มีไฟล์ spec — การ verify ครั้งก่อนใช้ "RuleTester สคริปต์ทดสอบชั่วคราว" ตาม `docs/fix/endpoint-gap.md:450`)

ภาพ import ข้าม domain จริงทั้งหมดใน `di/*.container.ts` และ `infrastructure/actions/*.action.ts` (ไม่นับ `share`/`logger`):

| ไฟล์ | import | สถานะตาม CLAUDE.md |
|---|---|---|
| billing/meter/notification/rooms/tenant/users/workSpaces containers (22 จุด รวม `authorize.container` → `tenantExpiryPublic`) | `server/<d>/di/*Public.container` | ✅ ตาม pattern |
| `auth/di/auth.container.ts`, `auth/di/authorize.container.ts` | `tenant`/`users`/`workSpaces` `infrastructure/prisma/*` และ `users/infrastructure/memberShip.prisma.repository` | legacy allowlist (C2 — นอกขอบเขตแผนนี้) |
| `tenant/di/tenant.container.ts:26` | `notification/di/notification.container` (`planPurchaseNotificationHandlers`) | ⚠️ ไม่ใช่ Public container — แต่เป็นการผูก event handler ตาม § Domain Events |
| `billing/infrastructure/actions/billingConfigRead.action.ts:5` | `auth/di/authorize.container` (`authorizedHelper`) | ⚠️ pattern เก่า (C4) |
| `platformAdmin/infrastructure/actions/platformAdminSignOut.action.ts:5` | `auth/di/auth.container` (`authContainer`) | ⚠️ container เต็มของ auth ไม่ใช่ `authorize.container` |

### Root cause — ช่องโหว่ 5 ข้อ

**ช่องโหว่ 1 — container ตรวจแค่ path `infrastructure/(prisma|supabase)/`** (`ddd-boundaries.mjs` บรรทัด 91)
- `server/users/infrastructure/memberShip.prisma.repository.ts` อยู่นอกโฟลเดอร์ `prisma/` → regex ไม่ match → container
  ใหม่ตัวไหนก็ import repository นี้ได้โดยไม่โดน error (ตอนนี้มีแค่ `authorize.container.ts` ที่อยู่ใน legacy อยู่แล้ว)
- import อย่างอื่นของ domain อื่นจาก container ผ่านหมด — `applications/**` (orchestrator/usecase), `domain/repositories/**`,
  `domain/entities/**`, `infrastructure/services/**` (Public Service class ตรงๆ แทน factory) ไม่มีอะไรกันเลย

**ช่องโหว่ 2 — container import container ไหนของ domain อื่นก็ได้** — CLAUDE.md ระบุให้ import ได้เฉพาะ
**Public Service factory** (`di/*Public.container.ts`) แต่ rule ปล่อย `di/**` ทั้งหมด เช่น `tenant.container.ts` →
`notification.container.ts` (กรณีนี้ถูกต้องตามเจตนา § Domain Events แต่ไม่มีอะไรแยกมันออกจาก container ทั่วไป)

**ช่องโหว่ 3 — action import `auth/di/**` ได้ทุกไฟล์** (บรรทัด 106) — CLAUDE.md ระบุเฉพาะ `authorize.container`
(`authorizedHelper()`) และตั้งแต่มี `getAuthorizedActionContext()` (`server/share/libs/actionContext.ts`) action ใหม่ไม่ควร
import `auth` เลย แต่ rule ยังปล่อย `platformAdminSignOut.action.ts` → `auth.container.ts` (container เต็มที่สร้าง
use case ของ auth ทั้งชุด) ผ่าน

**ช่องโหว่ 4 — `server/share` ไม่ถูกตรวจเลยในฐานะผู้ import** (บรรทัด 66: `EXEMPT_DOMAINS.has(currentDomain)` → `return {}`)
— `share` import domain อื่นได้อิสระ ทำให้เป็นทางอ้อมให้ domain ใดก็ได้เข้าถึง internals ของ domain อื่นผ่าน `share`
ปัจจุบันมี 3 ไฟล์:
- `share/libs/actionContext.ts` → `auth/di/authorize.container` ✅ ตั้งใจ (จุดเดียวที่ authorize ทุก action)
- `share/libs/adminActionContext.ts` → `platformAdmin/di/platformAdmin.container` + `platformAdmin/domain/errors/*` ✅ ตั้งใจ
- `share/libs/onboardingChecklist.ts` → `billing/applications/dto/onboardingChecklist.dto` ⚠️ helper ของ billing ที่วางไว้ใน
  `share` — ผู้ใช้มีแค่ layout ใน `app/` 3 ไฟล์ (`app/(dashboard)/layout.tsx`, `app/(dashboard)/(protected)/layout.tsx`,
  `app/(dashboard)/settings/layout.tsx`)

**ช่องโหว่ 5 — `import()` แบบ dynamic ไม่ถูกตรวจ** — visitor มีแค่ `ImportDeclaration`/`ExportNamedDeclaration`/
`ExportAllDeclaration` ปัจจุบันยังไม่มี dynamic import ใน `server/` แต่เป็นทางเลี่ยง rule ที่ง่ายที่สุด

## แนวทางแก้ไข

### กติกาใหม่ของ rule (แทนข้อยกเว้น 4 ข้อเดิม)

| ผู้ import | import ข้าม domain ได้เฉพาะ |
|---|---|
| ทุกไฟล์ | `server/<d>/domain/events/**` (เหมือนเดิม) |
| `di/*.container.ts` | `server/<d>/di/*Public.container` (Public Service factory) และ `server/<d>/di/*Handlers.container` (factory ของ event handler ที่ domain เจ้าของ event ผูกเข้า event bus — ใหม่) — **อย่างอื่นทั้งหมด error** ไม่ว่าจะอยู่โฟลเดอร์ไหน |
| `infrastructure/services/*Public.service.ts` | `server/<d>/domain/contracts/**` (เหมือนเดิม) |
| `infrastructure/actions/*.action.ts` | **ไม่มี** — ใช้ `getAuthorizedActionContext()`/`getPlatformAdminContext()` จาก `share` แทน |
| `server/share/**` | เฉพาะคู่ใน `SHARE_ALLOWED_CROSS_DOMAIN_IMPORTS` (allowlist แบบระบุไฟล์ต้นทาง → path ปลายทาง) |
| legacy (`auth/di/auth.container.ts`, `auth/di/authorize.container.ts`) | ยกเว้นกติกาของ container ทั้งหมดเหมือนเดิม จนกว่าจะทำ C2 |

- ใช้ allowlist ด้วยรูปแบบ path ของ **ไฟล์ปลายทาง** (`/di/[^/]+Public\.container(\.ts)?$`) แทน blocklist ตามโฟลเดอร์
  → ปิดช่องโหว่ 1 (ไฟล์ repository ที่วางผิดโฟลเดอร์ก็โดน) และช่องโหว่ 2 ในคราวเดียว
- `resolveImportPath` คืน path ไม่มีนามสกุล — regex ต้องรองรับทั้งมีและไม่มี `.ts`
- เพิ่ม visitor `ImportExpression` (ช่องโหว่ 5) — ตรวจเฉพาะเมื่อ argument เป็น string literal
- `logger` ยังยกเว้นทั้งสองทิศทางเหมือนเดิม (เป็น cross-cutting infra ที่ทุก UseCase ใช้)
- ข้อความ error เพิ่ม 2 แบบ: `crossDomainInAction` (ชี้ไปที่ `getAuthorizedActionContext`) และ `crossDomainInShare`
  (ให้ย้าย helper ไปอยู่ใน domain เจ้าของ หรือเพิ่ม allowlist ถ้าเป็นจุดกลางจริง)

### แก้โค้ดที่จะผิดกติกาใหม่ (3 จุด)

1. **`tenant.container` → `notification.container`** — rename `server/notification/di/notification.container.ts` เป็น
   `server/notification/di/notificationHandlers.container.ts` (export `planPurchaseNotificationHandlers` เหมือนเดิม) แล้วแก้
   import ใน `tenant.container.ts` — ชื่อบอกบทบาทชัดว่าเป็น factory ของ handler ที่ให้ domain อื่นผูก ไม่ใช่ container ทั่วไป
2. **`billingConfigRead.action.ts` (C4)** — เปลี่ยนเป็น `getAuthorizedActionContext(traceId)` แบบไม่ใส่ permission
   (action กลางที่ Dashboard/Meter เรียก — ห้าม gate ด้วย permission ของ domain ใด ตาม CLAUDE.md กฎข้อ 6) ได้
   `setAuditContext()` มาด้วย
3. **`platformAdminSignOut.action.ts`** — ย้ายไปเป็น action ของ auth: `server/auth/infrastructure/actions/platformAdminSignOut.action.ts`
   (auth เป็นเจ้าของ sign-out อยู่แล้ว ใช้ `getPlatformAdminContext()` จาก `share` + `authContainer` ของตัวเอง) แล้วแก้
   import ใน `components/admin/admin-shell.tsx` และ mock ใน `components/admin/admin-shell.spec.tsx`
4. **`share/libs/onboardingChecklist.ts`** — ย้าย `isOnboardingComplete()` ไปไว้กับ DTO ของมันที่
   `server/billing/applications/dto/onboardingChecklist.dto.ts` (pure function ของ DTO นั้นเอง) แล้วแก้ import ใน layout 3 ไฟล์
   ลบไฟล์เดิม — `share` เหลือ import ข้าม domain แค่ 2 ไฟล์ที่อยู่ใน allowlist

### Test infrastructure

- `eslint-rules/ddd-boundaries.spec.ts` (ใหม่) ใช้ `RuleTester` ของ ESLint 10 บน vitest (`globals: true` ทำให้
  `describe`/`it` ที่ RuleTester เรียกใช้ได้) — `filename` ของแต่ละ case เป็น absolute path ใต้ `process.cwd()`
  เพราะ rule resolve `@/` จาก `context.cwd`
- เพิ่ม `'eslint-rules/**/*.spec.ts'` ใน `include` ของ `vitest.config.ts`

### Docs

- CLAUDE.md § ESLint Guard — เขียนรายการข้อยกเว้นใหม่ตามตารางด้านบน (เดิมระบุ 4 ข้อ รวม "action import
  `auth/di/authorize.container`" ที่จะถูกตัด) และเพิ่ม convention `di/*Handlers.container.ts` ใน § Domain Events
  (ตัวอย่างโค้ดเดิมใน § Domain Events ที่ `meterRecord.container.ts` import handler class ของ billing ตรงๆ ไม่ตรงกับโค้ดปัจจุบัน
  แล้ว — แก้ให้ตรงพร้อมกัน)
- `docs/fix/security/tenant-and-cross-domain-leak-audit.md` — mark C3 และ C4 ✅

### ลำดับ branch

`fix/storage/storage-path-ownership` แก้ `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` ในไฟล์ rule เดียวกันอยู่แล้ว (ลบ
`workSpace.container.ts`/`user.container.ts`) — **implement แผนนี้บน branch ใหม่จาก `develop` หลัง storage branch merge แล้ว**
ไม่งั้นจะ conflict ในไฟล์ rule และ legacy allowlist จะไม่ตรง (ก่อน merge `workSpace`/`user` container ยัง import
`StorageSupabaseRepository` ตรงๆ ซึ่งกติกาใหม่จะจับทันที)

### นอกขอบเขต

- **C2** — migrate `auth.container.ts`/`authorize.container.ts` ออกจาก legacy allowlist (ต้องออกแบบ rollback ข้าม domain ของ
  signup ใหม่) — แผนแยก
- import ข้าม domain จาก `app/`/`components/` — rule ครอบเฉพาะ `server/` โดยตั้งใจ (frontend import action/DTO ของทุก domain
  เป็นเรื่องปกติ)

## Tests

rule ของ lint เป็นกติกาเชิงสถาปัตยกรรม — "business rule" ของแผนนี้คือกติกาว่า domain หนึ่งเข้าถึงอีก domain ได้ทางไหน
(`eslint-rules/ddd-boundaries.spec.ts`)

### Business rule tests

**Rule A — container เข้าถึง domain อื่นได้เฉพาะผ่าน Public Service factory / Handlers factory / domain events**
- valid: `billing/di/billing.container.ts` → `@/server/rooms/di/roomPublic.container`
- valid: `tenant/di/tenant.container.ts` → `@/server/notification/di/notificationHandlers.container`
- valid: container ใดๆ → `@/server/meter/domain/events/meterRecordSaved.event`
- invalid: `rooms/di/room.container.ts` → `@/server/users/infrastructure/memberShip.prisma.repository`
  (`it('flags a repository imported from outside the prisma folder')` — ช่องโหว่ 1)
- invalid: container → `@/server/notification/di/notification.container` (ไม่ใช่ Public/Handlers — ช่องโหว่ 2)
- invalid: container → `@/server/rooms/applications/room-find-exist/roomFindExist.usecase`
- invalid: container → `@/server/storage/infrastructure/services/storagePublic.service` (class ตรงๆ แทน factory)
- invalid: container → `@/server/rooms/infrastructure/prisma/room.prisma.repository` (กรณีเดิม ต้องยังโดน)
- valid: `auth/di/auth.container.ts` → `@/server/tenant/infrastructure/prisma/tenant.prisma.repository` (legacy — ยังผ่านจนกว่า C2)

**Rule B — action ไม่ import domain อื่นเลย**
- invalid: `billing/infrastructure/actions/x.action.ts` → `@/server/auth/di/authorize.container` (ช่องโหว่ 3)
- invalid: `platformAdmin/infrastructure/actions/x.action.ts` → `@/server/auth/di/auth.container`
- valid: action → `@/server/share/libs/actionContext`

**Rule C — `share` import domain อื่นได้เฉพาะคู่ใน allowlist**
- valid: `share/libs/actionContext.ts` → `@/server/auth/di/authorize.container`
- valid: `share/libs/adminActionContext.ts` → `@/server/platformAdmin/di/platformAdmin.container`
- invalid: `share/libs/onboardingChecklist.ts` → `@/server/billing/applications/dto/onboardingChecklist.dto` (ช่องโหว่ 4)
- invalid: `share/libs/actionContext.ts` → `@/server/billing/di/billing.container` (ไฟล์ใน allowlist import ปลายทางอื่นไม่ได้)

**Rule D — dynamic import ถูกตรวจเหมือน static import**
- invalid: `billing/applications/x/x.orchestrator.ts` มี `await import('@/server/rooms/infrastructure/prisma/room.prisma.repository')`
  (ช่องโหว่ 5)

### Wiring/plumbing tests (regression ของพฤติกรรมเดิม)

- valid: import ภายใน domain เดียวกัน / `@/server/share/**` / `@/server/logger/**`
- invalid: orchestrator → repository ของ domain อื่น (`crossDomain` message เดิม)
- valid: `*Public.service.ts` → `@/server/billing/domain/contracts/room.repository`
- invalid: `*Public.service.ts` → `@/server/billing/domain/repositories/*` (contracts เท่านั้น)
- invalid: import ข้าม domain ด้วย relative path (`../../../rooms/...`)
- `pnpm lint` บนโค้ดจริงทั้ง repo ต้อง 0 error หลังแก้ 4 จุดข้างบน (พิสูจน์ว่ากติกาใหม่ไม่ false-positive กับ 22 จุดที่ถูก pattern)
- `components/admin/admin-shell.spec.tsx` ต้องยังผ่านหลังย้าย action

## Verification

- `pnpm lint` — 0 error
- `pnpm exec tsc --noEmit` — ผ่าน (import path ที่ย้าย/rename ครบ)
- `pnpm test` — ผ่านทั้งหมด รวม `eslint-rules/ddd-boundaries.spec.ts`
- ทดลองย้อน: เพิ่ม import ที่ผิดกติกาชั่วคราว 1 บรรทัดต่อ Rule (A–D) ในโค้ดจริง → `pnpm lint` ต้อง error แล้วลบออก

**Manual (dev):**
1. Platform admin: กดออกจากระบบใน admin shell → ออกได้ปกติ
2. Dashboard/Meter: หน้าที่เรียก `billingConfigReadAction` โหลด cutOffDay ได้ปกติ
3. Layout ที่เช็ค onboarding (dashboard/protected/settings) — redirect/แสดง checklist เหมือนเดิม
4. ส่งคำขอซื้อแผน → email แจ้ง platform admin ยังถูกส่ง (handler ผ่าน `notificationHandlers.container`)

## ส่วนที่ implement ต่างจากแผนเดิม

1. **Spec ใน `server/share` 2 ไฟล์ละเมิดกติกาใหม่ด้วย** (แผนไม่ได้คาดไว้):
   - `share/libs/adminActionContext.spec.ts` → `platformAdmin/domain/errors` — **rule ให้ spec ของไฟล์ใน allowlist ใช้
     allowlist เดียวกับไฟล์ที่มันทดสอบ** (`x.spec.ts` → `x.ts`) เพิ่ม Rule C test 2 case (valid: spec ของไฟล์ใน allowlist,
     invalid: spec ของไฟล์ที่ไม่อยู่ใน allowlist)
   - `share/libs/error-mapper.spec.ts` → `auth/domain/errors` (`TooManyAuthAttemptsError` → 429) — เป็น regression test
     ของ auth rate limiting จึง**ย้ายไปอยู่ใน auth** เป็น `server/auth/domain/errors/auth.error.spec.ts` (auth import `share`
     ได้) แทนการเปลี่ยนเป็น error ปลอมซึ่งจะเสีย coverage ของ class จริง
2. **message id `crossDomainPrismaInContainer` เปลี่ยนชื่อเป็น `crossDomainInContainer`** — ครอบทุก import ที่ไม่อยู่ใน
   allowlist ไม่ใช่แค่ Prisma/Supabase แล้ว
3. **`platformAdminSignOut.action.spec.ts` ย้ายตามไปที่ `server/auth/infrastructure/actions/`** ด้วย (mock ใช้ alias path
   อยู่แล้ว ไม่ต้องแก้)
4. **`onboardingChecklist.spec.ts` ย้ายเป็น `server/billing/applications/dto/onboardingChecklist.dto.spec.ts`** ตาม helper
5. **เพิ่ม `billingConfigRead.action.spec.ts`** (ไฟล์ใหม่) สำหรับ C4 — ยืนยัน red ก่อนแก้ action
6. **ตัวอย่าง § Domain Events ใน CLAUDE.md** เปลี่ยนเฉพาะส่วน composition root ให้ตรงกับโค้ดจริง
   (`notificationHandlers.container` + `tenant.container`) — ตัวอย่าง event/handler class ของ meter→billing ด้านบนของ
   section นั้นยังเป็นของเดิม (ไม่ได้ตรวจว่ายังตรงกับโค้ดปัจจุบันหรือไม่ — นอกขอบเขต)
7. **T2/T5 ใน audit doc ยังไม่ได้อัปเดต** (mark เฉพาะ C3/C4 ตามแผนนี้)

## ผล Verification (2026-09-30)

- `eslint-rules/ddd-boundaries.spec.ts` — 26 tests (ช่องโหว่ 1–5 ทุก case ยืนยัน red ก่อนแก้ rule)
- `pnpm exec tsc --noEmit` — ผ่าน
- `pnpm lint` — 0 errors (34 warnings เดิม ไม่มี warning ในไฟล์ที่แก้)
- `pnpm test` — 310 files / 1754 tests ผ่านทั้งหมด
- ทดลองย้อน — วางไฟล์ละเมิดชั่วคราวใน `server/` 1 ไฟล์ต่อ Rule (container → repository นอกโฟลเดอร์ prisma, action →
  `auth/di`, share → billing container, dynamic import ข้าม domain) → `eslint` จับได้ครบทั้ง 4 แล้วลบทิ้ง
- Manual verification ข้อ 1-4 — **ยังไม่ได้ทำ**
