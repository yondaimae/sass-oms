# Phase 1: กติกา data ownership + กติกา log + เครื่องมือบังคับ + generator

> **สถานะ:** ✅ Implemented (2026-10-01, branch `refactor/architecture/phase1-boundary-rules-and-tooling`) — ยังไม่ commit,
> รอ code review + manual — ผู้ใช้อนุมัติ D1-D3 ตามคำแนะนำ — ดู "ผลการ implement" ท้ายไฟล์
>
> ที่มา: `docs/fix/architecture/schema-boundary-separation.md` หัวข้อ 10 (Phase 1) — ต่อจาก phase 0
> (`docs/fix/architecture/merge-workspaces-into-tenant.md`, merge แล้ว)

## บริบท/ปัญหา

1. **กติกา "ห้าม join ข้าม domain" ยังไม่อยู่ใน `CLAUDE.md`** และไม่มีเครื่องมือตรวจ — lint `ddd-boundaries` ตรวจแค่ import ขณะที่
   Prisma client เปิดทุก model ให้ทุก domain — ผู้ใช้เคยระบุกติกานี้แล้ว 2 ครั้งแต่ยังมี join ใหม่หลุดเข้ามา (รวมที่ Claude เพิ่มเอง)
   → **ต้องบังคับด้วย test ไม่ใช่ความจำ** (โปรเจกต์ยังไม่มี CI pipeline — `pnpm test` คือ quality gate ตาม `CLAUDE.md` §4)
2. **กติกา log ที่ตกลงแล้ว** (mutation + ล้มเหลว → `AuditLog`, read → debug) ยังไม่ถูกเขียนและโค้ดยังเป็นแบบเดิม
3. **wiring ที่ค้างจาก phase 0** — workspace เรียก `tenantLimitPublicService()` ของ domain ตัวเอง
4. **boilerplate** — Public Service method ละ 1 คู่ Orchestrator/UseCase + spec (C2 สร้าง 9 คู่จากตาราง ด้วย script ชั่วคราว)

### ตัวเลขจากโค้ดจริง (หลัง phase 0)

**baseline การข้าม domain ที่ยังเหลือ** (ownership ตาม domain — ดูข้อ A):

| ประเภท | จำนวน | รายละเอียด |
|---|---|---|
| Prisma relation ข้าม domain (ฝั่งที่ถือ FK) | **16** | billing → tenant 7, billing → rooms 4, rooms → tenant 1, users → tenant 1, meter → rooms 1, platformAdmin → users 1, logger → users 1 (`AuditLog.user`) |
| อ่าน model ของ domain อื่นตรงๆ (`client.<model>`) | **12** | billing → `Room` 10, rooms → `WorkSpaces` 1, users → `WorkSpaces` 1 |
| join/connect ผ่าน relation ข้าม domain | **42** | billing 30, users 4, meter 5, rooms 2, platformAdmin 1 |

ของ tenant เหลือ 0 แล้วหลัง phase 0 — ทั้งหมดนี้จะถูกเก็บใน phase 3-5

**ownership ไม่ตรงกับไฟล์ schema 2 จุด:**

| model | ไฟล์ | Postgres schema | domain เจ้าของจริง |
|---|---|---|---|
| `AuthAttempt`, `PasswordResetToken`, `PasswordResetAttempt` | `logger.prisma` | `logger` | **auth** |
| `PlatformAdmin` | `platformAdmin.prisma` | `users` | platformAdmin |

**UseCase ทั้งหมด 136 ตัว** — read ที่เขียน `AuditLog` ทุกครั้งที่สำเร็จ **31 ตัว** (เช่น `roomList`, `tenantSummaryRead`,
`tenantExpiryCheck` ทุก gated mutation, `paymentMethodList`, `profileFindNamesByIds`, …) — read ที่ใช้ debug อยู่แล้ว 5 ตัว
(authorization จาก C2) — mutation 75 ตัวลง `AuditLog` ถูกต้องอยู่แล้ว

## ต้องตัดสินก่อน implement

**D1 — read ที่ "ให้สิทธิ์เข้าถึงไฟล์" ลง `AuditLog` ต่อหรือไม่?** `storageCreateSignedUrl`, `storageCreateSignedUrls`,
`tenantPlanPurchaseSlipRead` สร้าง signed URL ให้เปิดไฟล์สลิป/รูปได้ — ถ้าเป็น debug จะไม่มีร่องรอยว่าใครเปิดไฟล์อะไรเมื่อไร
**แนะนำ: ลง `AuditLog` ต่อ** (เป็นข้อยกเว้นเดียวของกติกา read → debug: "read ที่ให้สิทธิ์เข้าถึงข้อมูลที่ sensitive")

**D2 — `AuditLog.user → Profile` (logger → users)?** logger เป็น cross-cutting infra ที่ lint ยกเว้นทั้งสองทิศทางอยู่แล้ว
(`EXEMPT_DOMAINS`) — **แนะนำ: ยกเว้น relation นี้ไว้ในกติกา** (FK ช่วยให้ actor ใน audit ชี้คนจริงเสมอ) แต่ห้าม join ผ่านมัน —
ชื่อ actor ใน report ต้องอ่านผ่าน `ProfilePublicService` เหมือน domain อื่น

**D3 — ย้าย Postgres schema ของ auth (`logger` → ?) และ PlatformAdmin (`users` → ?) ให้ตรง domain ไหม?**
ownership ในกติกานี้ยึด **domain ของโค้ด** ไม่ใช่ชื่อ Postgres schema — การย้าย Postgres schema ต้องใช้ migration
`SET SCHEMA` แบบ phase 0 และชื่อ `auth` ใช้ไม่ได้ (Supabase จองไว้สำหรับ Supabase Auth) — **แนะนำ: ยังไม่ย้ายใน phase 1**
(ไม่มีผลต่อการบังคับขอบเขต) ทำตอนแยก service จริง

## แนวทางแก้ไข

### A. ownership = domain ของโค้ด (1 ไฟล์ schema ต่อ 1 domain)

- ย้าย 3 model ของ auth จาก `logger.prisma` ไปไฟล์ใหม่ `prisma/schema/auth.prisma` **คง `@@schema("logger")` ไว้** (ตาม D3) —
  เป็นการย้ายไฟล์ล้วน **ไม่มี migration** (ตรวจด้วย `prisma migrate diff --from-config-datasource --to-schema prisma/schema` →
  ต้องไม่มี diff)
- หลังจากนี้ "ไฟล์ schema = domain เจ้าของ" ทุกไฟล์ (`auth`, `billing`, `logger`, `meter`, `platformAdmin`, `rooms`, `tenant`, `users`)

### B. architecture test — บังคับใน `pnpm test` (ratchet)

ไฟล์ใหม่ `architecture/schemaOwnership.spec.ts` (+ เพิ่ม `architecture/**/*.spec.ts` ใน `vitest.config.ts` `include`) อ่าน
`prisma/schema/*.prisma` สร้าง map model → domain แล้วตรวจ 3 อย่าง:

1. **relation ข้าม domain ใน schema** — ทุก field ที่ type เป็น model ของ domain อื่น
2. **อ่าน model ของ domain อื่นตรงๆ** — `client.<model>.` / `tx.<model>.` / `prisma.<model>.` ใน `server/<domain>/**`
3. **join/connect ผ่าน relation ข้าม domain** — `<relationField>: {` ใน `server/<domain>/infrastructure/**`

ทำงานแบบ **ratchet** กับ baseline ในไฟล์ `architecture/schemaOwnership.baseline.ts` (รายการ 16/12/42 ข้างบน แยกตาม domain):
- เจอการข้ามใหม่ที่ไม่อยู่ใน baseline → **fail** พร้อมบอกไฟล์/บรรทัด และให้ไปใช้ Public Service
- รายการใน baseline หายไปแล้ว (ถูกแก้ใน phase 3-5) แต่ยังค้างใน baseline → **fail** ให้ลบออก — baseline ลดได้อย่างเดียว
- ข้อยกเว้นตาม D2 ระบุชื่อตรงๆ ในไฟล์ test (ไม่ใช่ใน baseline)

**ข้อจำกัดที่รู้แล้ว:** ข้อ 2-3 ตรวจจากข้อความ (ถ้า assign client ไปตัวแปรชื่ออื่นจะหลุด) — เมื่อ phase 3-5 ลบ relation ข้าม domain
หมดแล้ว Prisma type จะปฏิเสธ join เอง ข้อ 3 จะเหลือไว้เป็น guard เท่านั้น

### C. กติกา log

- เปลี่ยนชื่อ `logHotPathReadSuccess` → **`logReadSuccess`** (`server/logger/logging.helper.ts`) — ไม่ใช่ข้อยกเว้นของ authorization
  อีกต่อไป แต่เป็นกติกาทั่วไปของ read
- เปลี่ยน read UseCase 31 ตัวจาก `logAuditSuccess` → `logReadSuccess` (ยกเว้น 3 ตัวตาม D1) + 5 ตัวของ C2 ใช้ชื่อใหม่
- failure ทุกตัวยังใช้ `logAuditFail` ลง `AuditLog` เหมือนเดิม — ไม่แตะ mutation 75 ตัว

### D. wiring ในโดเมนเดียวกัน (ค้างจาก phase 0)

- `WorkSpaceListOrchestrator`/`WorkSpaceCreateOrchestrator` รับ `TenantWorkspaceLimitCheckOrchestrator` (โดเมนเดียวกัน) แทน
  port `ITenantLimitRepository` — ลบ `domain/repositories/workspaceLimit.repository.ts`
- `TenantLimitPublicService` ตัด `checkCanCreateWorkspace` และลบ `TenantWorkspaceLimitCheckUseCase` (ผู้ใช้เดียวคือ method นี้)
  — orchestrator คงไว้

### E. generator — `pnpm gen:usecase`

`scripts/generate-usecase.ts` สร้าง Orchestrator + UseCase + spec 2 ไฟล์ จาก argument:

```
pnpm gen:usecase --domain users --folder profile-find-by-id --name ProfileFindById \
  --repo IProfileRepository --repo-import @/server/users/domain/repositories/profile.repository \
  --method findById --kind read
```

- `--kind read` → `logReadSuccess`, `--kind mutation` → `logAuditSuccess` (กติกา log อยู่ใน template จึงทำผิดไม่ได้)
- spec ที่สร้างมี test ของกติกา log ในตัว (แบบเดียวกับ C2: read ไม่ลง `AuditLog`, failure ลง)
- ไม่เขียนทับไฟล์ที่มีอยู่แล้ว
- ตรรกะ template แยกเป็นฟังก์ชัน pure (`scripts/generateUseCase.template.ts`) ให้ test ได้

### F. เอกสาร

- `CLAUDE.md` — หัวข้อใหม่ **"Data Ownership (ห้ามข้าม domain ระดับข้อมูล)"**: กติกา, ownership = domain, architecture test +
  baseline, ข้อยกเว้น D2, วิธีแก้เมื่อ test fail (ใช้ Public Service แบบ batch) — แก้หัวข้อ Public Service: "ทุก call ข้าม domain
  มี record ใน AuditLog" → mutation/failure เท่านั้น + กติกา log ใหม่ (แทนข้อยกเว้นของ C2) + ข้อยกเว้น D1 — เพิ่ม
  `pnpm gen:usecase` ในหัวข้อ Development Commands
- `schema-boundary-separation.md` — Phase 1 ✅ เมื่อเสร็จ

## Tests

### Business rule tests

**Rule A — การข้าม domain ใหม่ทำให้ `pnpm test` fail** (`architecture/schemaOwnership.spec.ts`, test ตัว scanner ด้วย fixture)
- `it('Rule A: flags a new relation to another domain model in the Prisma schema')`
- `it('Rule A: flags a repository reading another domain model directly')`
- `it('Rule A: flags a join through a cross-domain relation')`
- `it('Rule A: allows models of the same domain, including tenant <-> WorkSpaces after phase 0')`

**Rule B — baseline ลดได้อย่างเดียว**
- `it('Rule B: the current codebase has no cross-domain access outside the baseline')` — รันกับโค้ดจริง
- `it('Rule B: fails when a baseline entry no longer exists, so fixed violations must be removed from it')`

**Rule C — read ไม่ลง `AuditLog` ตอนสำเร็จ, mutation และ failure ลงเสมอ**
- `server/logger/readUseCaseLogging.spec.ts` (ใหม่, table-driven) — ทุก read UseCase ในรายการ: สำเร็จ → `logger.debug`
  ไม่ใช่ `logger.info`; ล้มเหลว → `logger.info` (`logAuditFail`)
- `it.each(D1)('Rule C: access-granting read %s still writes AuditLog on success')` (ถ้า D1 = ลงต่อ)

**Rule D — limit ของ workspace ยังบังคับเหมือนเดิมหลังเลิกผ่าน Public Service**
- `workSpaceCreate.orchestrator.spec.ts`, `workSpaceList.orchestrator.spec.ts` (เดิม) — เปลี่ยน mock เป็น limit-check
  orchestrator แต่ assertion ของกติกาเดิม (เกิน limit → error, `canCreateMore`) ต้องเหมือนเดิม

**Rule E — generator สร้างโค้ดตามกติกา**
- `scripts/generateUseCase.template.spec.ts` — `--kind read` ใช้ `logReadSuccess`, `--kind mutation` ใช้ `logAuditSuccess`,
  spec ที่สร้างมี test กติกา log, ไม่เขียนทับไฟล์เดิม

### Wiring/plumbing tests

- `tenantLimitPublic.service.spec.ts` — เหลือ room/user ครบ
- `tsc --noEmit` — import ของ `logReadSuccess` ทุกตัว, orchestrator ใหม่ของ workspace
- `prisma migrate diff` หลังย้าย 3 model ไป `auth.prisma` → No difference

## Verification

- `pnpm lint`, `tsc --noEmit`, `pnpm test` (รวม architecture test), `pnpm test:e2e`
- `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code` → No difference (ไม่มี migration
  ใน phase นี้)
- ลองเพิ่ม `client.room.findFirst` ใน repository ของ users ชั่วคราว → `pnpm test` ต้อง fail พร้อมชี้ไฟล์ (แล้วลบออก)
- `pnpm gen:usecase …` สร้างชุดตัวอย่างใน branch ทดลอง → `tsc` + spec ที่สร้างผ่าน (แล้วลบออก)
- Manual: เปิด dashboard + สร้าง workspace (เกิน limit ต้องถูกปฏิเสธ) — `AuditLog` ไม่มี row ใหม่จาก read (เช่น
  `tenantSummaryRead`, `RoomList`)

## ผลการ implement

**ตัดสินแล้ว:** D1 = read ที่ให้สิทธิ์เข้าถึงไฟล์ 3 ตัวลง `AuditLog` ต่อ, D2 = ยกเว้น `AuditLog.user` (ห้าม join ผ่าน), D3 = ยังไม่ย้าย
Postgres schema

**A — ownership:** ย้าย `AuthAttempt`/`PasswordResetToken`/`PasswordResetAttempt` ไป `prisma/schema/auth.prisma` (คง
`@@schema("logger")`) — บรรทัดที่ลบจาก `logger.prisma` ตรงกับเนื้อหา `auth.prisma` ทุกบรรทัด (ไม่นับ whitespace) และ
`prisma migrate diff --from-config-datasource` → **No difference detected** (ไม่มี migration; รันแบบ raw ได้แล้วหลังแก้
`prisma.config.ts`)

**B — architecture test:** `architecture/schemaOwnership.ts` (scanner) + `.spec.ts` (8 test) + `.baseline.ts` (36 รายการ:
relation 15, อ่าน model 12, join 42 — relation เป็น 15 ไม่ใช่ 16 เพราะยกเว้น `AuditLog.user` ตาม D2) — scanner วัดได้ตรงกับตัวเลข
ที่วัดตอนวางแผน และก่อนย้ายไฟล์ auth เจอเพิ่ม 9 จุด (auth อ่าน model ใน `logger.prisma`) ซึ่งหายไปหลังข้อ A — ทดลองเพิ่ม
`client.room.findFirst` ใน repository ของ users → test fail ชี้ไฟล์และ model (แล้วลบออก) — ข้อจำกัด: scanner อ่านข้อความ จึงนับ
code ที่ comment ไว้ด้วย (ฝั่งปลอดภัย)

**C — กติกา log:** `logHotPathReadSuccess` → `logReadSuccess`, read UseCase 27 ตัวเปลี่ยนเป็น `logReadSuccess` (+5 ตัวของ C2 ใช้
ชื่อใหม่), 3 ตัวตาม D1 คงเดิม — `architecture/readUseCaseLogging.spec.ts` (67 test) red 27 → green — spec เดิม 25 ไฟล์ต้องแก้:
- 17 ไฟล์: mock logger ไม่มี `debug` → เติม `debug: vi.fn()`
- 8 test ชื่อ "logs audit success (info) when …" ยืนยันกติกาเดิม → เปลี่ยนเป็น "logs success at debug level only (no AuditLog
  row) when …" (debug ถูกเรียก, info ไม่ถูกเรียก)
- 4 test กัน PII/secret (`platformAdminListContacts`, `profileFindContactsByIds`, `profileFindRecipient`,
  `tenantPlanPurchaseReviewList`) — ย้ายการตรวจไปที่ debug output + บังคับว่าไม่ลง `AuditLog` — PII ต้องไม่หลุดใน debug log ด้วย
- `profileFindByEmail` (C2 Rule D เดิม "writes an AuditLog entry") → read จึงเป็น debug ตามกติกาใหม่
- หมายเหตุ: `TenantPlanPurchaseReviewList` คืน signed URL ของสลิปให้ admin แต่เป็น debug ได้ เพราะ URL มาจาก
  `StorageCreateSignedUrls` (D1) ซึ่งลง `AuditLog` อยู่แล้ว — การเข้าถึงไฟล์ยังตามรอยได้ที่ระดับ storage

**D — wiring ในโดเมน:** `WorkSpaceList/CreateOrchestrator` รับ `TenantWorkspaceLimitCheckOrchestrator` ตรง — ลบ
`workspaceLimit.repository.ts`, `TenantWorkspaceLimitCheckUseCase` (+spec) และ `TenantLimitPublicService.checkCanCreateWorkspace` —
spec 2 ไฟล์ red 7 → green โดย assertion ของกติกา (เกิน limit/tenant หมดอายุ/ตรวจก่อนสร้าง/`canCreateMore`) เหมือนเดิม

**E — generator:** `scripts/generateUseCase.template.ts` + `scripts/generate-usecase.ts` + `pnpm gen:usecase` — spec 7 test —
ทดลองสร้างชุด read + mutation จริงใน `server/rooms/applications/zz-probe-*` → `tsc` ผ่าน, spec ที่สร้างผ่าน 6/6, รันซ้ำ →
ปฏิเสธเขียนทับ (exit 1) แล้วลบออก

**F — `CLAUDE.md`:** หัวข้อใหม่ "Data Ownership", ตารางกติกา log (แทนข้อยกเว้นของ C2), `pnpm gen:usecase` ใน Development
Commands — `vitest.config.ts` include `architecture/**` และ `scripts/**`

**ผล:** `pnpm lint` 0 error (34 warning เท่ากับ `develop`), `tsc --noEmit` ผ่าน, `pnpm test` **351 files / 1998 tests** ผ่าน,
`pnpm test:e2e` 13 passed / 0 failed / 1 skipped

**ยังเหลือ:** manual (Verification ข้อสุดท้าย) — dashboard + สร้าง workspace เกิน limit ต้องถูกปฏิเสธ + `AuditLog` ไม่มี row ใหม่จาก read
