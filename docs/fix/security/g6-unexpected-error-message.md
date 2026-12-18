# G6 — error ที่ไม่คาดคิดส่งข้อความดิบกลับไปที่ browser

> **สถานะ:** ✅ Implemented (2026-10-09) — เหลือ review ของผู้ใช้ก่อน commit
>
> ที่มา: G6 ใน `docs/risk/iso27001-asvs-gap-assessment.md` (ASVS — Error handling) — ไม่ขวาง launch แต่เล็ก

## บริบท/ปัญหา

- ทุก server action จบที่ `withTrace(action, (error, traceId) => mapErrorToResponse(error, traceId))` (`server/share/libs/withTrace.ts:20-31`)
- `mapErrorToResponse` (`server/share/libs/error-mapper.ts:28-35`): `Error` ทั่วไปที่ไม่ใช่ `DomainError`/`ZodError` → `{code: 'SERVER_ERROR',
  statusCode: 500, message: error.message}` — **ข้อความดิบออกไปใน response** เช่น error ของ Prisma (ชื่อตาราง/คอลัมน์/constraint), ของ Supabase
  (`storage.supabase.repository.ts:19` `throw new Error(error.message)`) หรือ invariant ภายใน (`throw new Error(...)` ~30 จุดใน entity/orchestrator)
- UI ส่วนใหญ่ไม่แสดงข้อความนี้อยู่แล้ว — `handleActionResponse` (`server/share/libs/handleActionResponse.ts:43-52`) แสดง `error.common.common` + `traceId`
  เมื่อ `statusCode === 500` — แต่ข้อความยังอยู่ใน payload ที่ใครก็เปิด DevTools ดูได้ และ `app/workspaces/workspaces-portal.tsx:77` แสดง
  `response.message` ตรงๆ (ไม่ผ่าน `t()` ด้วย — `DomainError` ก็แสดงเป็น key ดิบ)
- **ห้ามแค่ซ่อน:** `withTrace` ไม่ log อะไรเอง — error ที่ throw นอก UseCase (เช่น `authorize.orchestrator.ts:28,32` `User not found`) วันนี้มีร่องรอยแค่ใน
  response ถ้าซ่อนโดยไม่ log จะหายเงียบ

## แนวทางแก้ไข

### Backend — `server/share/libs/error-mapper.ts`

- `Error` ทั่วไป → `message: 'error.common.common'` (key เดียวกับที่ UI ใช้อยู่ — `messages/key/error/common.ts`) คง `code`/`statusCode`/`traceId`
- ก่อนคืนค่า log ฝั่ง server: `console.error('[unexpected-error] traceId=<id>', error)` (stdout ของ container — pattern เดียวกับ
  `server/share/events/publishSafely.ts:10`; `share` import logger ของ domain `logger` ไม่ได้ตาม ddd-boundaries) — กรณีที่ throw ผ่าน UseCase ก็มีใน
  `ErrorLog` อยู่แล้ว (log ซ้ำใน stdout ยอมรับได้)
- กรณี unknown (ไม่ใช่ `Error`) — ข้อความ generic อยู่แล้ว เพิ่ม log แบบเดียวกัน
- `DomainError`, `ZodError` — ไม่เปลี่ยน (ข้อความเป็น i18n key/รายการ issue ที่ตั้งใจให้ผู้ใช้เห็น)

### Frontend — `app/workspaces/workspaces-portal.tsx:77`

- `toast.error(response.message)` → `toast.error(t(response.message))` ให้เหมือนหน้าอื่น (`handleDeleteConfirm` ในไฟล์เดียวกันใช้ `t()` อยู่แล้ว)

### ผลต่อผู้ใช้

- ไม่มีหน้าที่แสดงข้อความต่างไปจากเดิม ยกเว้น toast ตอนสลับหอพักล้มเหลว (ได้ข้อความไทยแทน key/ข้อความอังกฤษ)
- `throw new Error(...)` ที่ใช้เป็น validation (เช่น `meterRecord.entity.ts:116`) วันนี้ก็แสดงเป็นข้อความทั่วไปอยู่แล้ว (500) — ไม่แก้ในงานนี้

## Tests

### Business rule tests — `server/share/libs/error-mapper.spec.ts` (ใหม่)

- **Rule A — error ที่ไม่คาดคิดไม่เปิดรายละเอียดภายใน** — `it('never returns the internal message of an unexpected error to the client')`
  (`new Error('Invalid prisma.room.findMany() … column "workSpaceId"')` → `message` เป็น `error.common.common`, ไม่มีข้อความเดิม)
- **Rule B — รายละเอียดไม่หาย** — `it('logs the unexpected error with its traceId on the server')`,
  `it('logs a thrown non-Error value too')`
- **Rule C — error ที่ตั้งใจให้ผู้ใช้เห็นไม่เปลี่ยน** — `it('keeps the code, status and message of a DomainError')`,
  `it('keeps validation issues of a ZodError')`, `it('does not log expected errors')`
- **Rule D — ยังตามรอยได้** — `it('keeps the traceId and SERVER_ERROR code so support can find the log')`

### Wiring/plumbing tests

- `workspaces-portal.spec.tsx` — `it('translates the error message when a switch fails')`

## Verification

1. `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build` — ไม่มี migration
2. Manual: ทำให้ action พังด้วย error ที่ไม่ใช่ `DomainError` (เช่น ปิด DB ชั่วคราวใน dev) → DevTools: response มี `error.common.common` + `traceId`
   ไม่มีข้อความดิบ → terminal ของ `pnpm dev` มีบรรทัด `[unexpected-error] traceId=…` พร้อม stack

## ผลการ implement

ทำตามแผน + ดีไซน์เปลี่ยน 2 รอบระหว่างทาง (คุยกับผู้ใช้แล้วทั้งสองรอบ):

1. **`withTrace` ปล่อยสัญญาณควบคุมของ Next ผ่าน** (ผู้ใช้เลือกทางที่ 1) — log ใหม่ทำให้เห็นว่า `withTrace` จับทุก error รวมถึงสัญญาณที่ Next throw
   เพื่อควบคุมการ render (`redirect()`/`notFound()`/dynamic server usage ตอน `next build` เมื่อหน้าเรียก `cookies()`/`headers()`) แล้วแปลงเป็น error
   response มาตลอด — ตอน build พิมพ์ `[unexpected-error]` เท็จ 169 บรรทัดใน 24 route — แก้ด้วย `unstable_rethrow(error)` จาก `next/navigation` บรรทัดแรก
   ของ `catch` (ตาม `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/unstable_rethrow.md`) — ผลจริงวันนี้ไม่มี (ทุก route เป็น dynamic อยู่แล้ว)
   แต่กัน `redirect()`/`notFound()` ใน action เงียบหายในอนาคต
2. **แยก `server/share/libs/traceContext.ts` ออกจาก `withTrace.ts`** (ผู้ใช้เลือกแยก) — E2E global setup (`e2e/global-setup.ts` → `prisma.ts`) โหลดโค้ด
   server นอก Next แล้ว resolve `next/navigation` ไม่ได้ เพราะ `traceStore`/`getAuditContext`/`setAuditContext` อยู่ไฟล์เดียวกับ `withTrace` —
   ย้าย 3 ตัวนี้ไป `traceContext.ts` (ไม่มี import ของ Next), `withTrace.ts` re-export ให้ action 101 ไฟล์เดิมไม่ต้องแก้, เปลี่ยน import ของ Public Service 13
   ไฟล์ + `prisma.ts`/`actionContext.ts`/`adminActionContext.ts` (และ mock ใน spec ของไฟล์เหล่านั้น) — guard ใหม่ `architecture/withTraceImports.spec.ts`:
   import `withTrace.ts` ได้เฉพาะ action, `cronRoute.ts` และ spec — `traceContext.ts` ห้าม import Next

**Tests ที่เพิ่มจากแผน:** `withTrace.spec.ts` — ปล่อย `redirect()`, `notFound()`, `DynamicServerError` ผ่านโดยไม่เรียก `onError`, error ของแอปยังไปที่ `onError`;
`architecture/withTraceImports.spec.ts` 2 ข้อ

**TDD:** red ก่อนแก้ — Rule A, B (2 ข้อ), toast ของ portal, `withTrace` 3 ข้อ, guard 2 ข้อ (red พร้อมรายชื่อ 16 ไฟล์) — **ผ่านตั้งแต่แรก (guard ของพฤติกรรมเดิม):**
Rule C (3 ข้อ), Rule D, `withTrace` "application errors still go to onError"

**ผล:** `pnpm lint` 0 error, `tsc --noEmit` 0 error, `pnpm test` 435 files / 2403 tests, `pnpm test:int` 58/58, `pnpm build` ผ่าน — `[unexpected-error]` 0 บรรทัด
และทุก route ยังเป็น dynamic (ƒ), `pnpm test:e2e` 22 passed / 1 skipped, script `tsx` ที่โหลด `prisma.ts` (`scripts/local-docker/is-seeded.ts`) รันได้

**ข้อสังเกต (ไม่ได้แก้ในงานนี้):** `memberShip.prisma.repository.int-spec.ts` Rule I timeout ที่ 5 วินาที (ค่า default ของ Vitest) เป็นบางรอบ — insert ต่อเนื่องหลายครั้งกับ
DB dev ที่อยู่ไกล ผ่านเมื่อเพิ่ม timeout — แก้ได้ด้วย `testTimeout` ใน `vitest.int.config.ts`

