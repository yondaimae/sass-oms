# อีเมลสรุป error ประจำวัน (Error digest)

> **สถานะ:** ✅ Implemented (2026-10-06) — เหลือ review ของผู้ใช้ก่อน commit — branch `feature/logger/error-digest-email` แตกจาก `develop` — ผู้ใช้สั่ง implement ทันที (ไม่รอ approve แผน)
>
> ที่มา: B4 ของ `docs/release/production-readiness-2026-10-03.md` — ผู้ใช้ตัดสินใจ (2026-10-06): **ยังไม่ใช้ Sentry** เก็บ error ใน DB (`ErrorLog`)
> ไปก่อน — อนาคตจะ "เปิด ticket อัตโนมัติเมื่อเจอ error ที่ระบบไม่ได้จัดการ" — งานนี้คือขั้นแรก: ให้รู้ว่ามี error โดยไม่ต้องเข้าไปดู DB เอง

## บริบท/ปัญหา

- `logError()` (`server/logger/logging.helper.ts:84`) ถูกเรียกใน catch ของ **ทุก** use case → `PrismaTransport` เขียน `logger.ErrorLog` — รวม error ที่คาดไว้แล้ว
  (`DomainError` เช่น รหัสผิด, แผนหมดอายุ) ปนกับ bug จริง
- `buildErrorMeta()` (`server/logger/errorMeta.ts`) แยกได้อยู่แล้ว (`isExpected = error instanceof DomainError`, `code`, `type`) แต่
  `PrismaTransport.buildErrorLogData()` (`server/logger/infrastructure/winston/prisma.winston.ts:111-136`) **ทิ้ง `isExpected`/`code`/`type`** ก่อนเขียน —
  ตาราง `ErrorLog` จึงแยก bug จริงออกจาก error ปกติของผู้ใช้ไม่ได้
- ไม่มีใครเห็น `ErrorLog` นอกจากเข้า DB เอง — ไม่มีหน้า admin
- มี infra พร้อมแล้ว: container `cron` + `cronRoute()` (B5), อีเมลผ่าน `server/notification` + ผู้รับ = platform admin (`IPlatformAdminRecipientRepository`)

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| "error ที่ระบบไม่ได้จัดการ" คืออะไร | ไม่ใช่ `DomainError` (`isExpected = false`) — ตรงกับที่ `mapErrorToResponse` แปลงเป็น `SERVER_ERROR`/`UNKNOWN_ERROR` (500) |
| เก็บอย่างไร | `ErrorLog` เพิ่ม `isExpected Boolean?` + `code String?` (nullable — แถวเก่าไม่รู้ค่า = null ไม่นับ) — migration ผู้ใช้รัน |
| ส่งเมื่อไหร่ | วันละครั้ง **08:00 เวลาไทย** (`0 1 * * *` UTC) — ครอบคลุม 24 ชม. ก่อนหน้า — **ไม่มี error = ไม่ส่ง** (ไม่สร้างอีเมลที่ต้องเปิดอ่านทุกวันโดยไม่มีเรื่อง) |
| จัดกลุ่ม | ตาม (action, layer, message) — แต่ละกลุ่ม: จำนวน, เวลาเจอล่าสุด, `traceId` ตัวอย่าง (ล่าสุด) — เรียงจากเยอะสุด แสดง 20 กลุ่มแรก + จำนวนกลุ่มที่เหลือ — กลุ่มนี้คือ fingerprint ที่ระบบ ticket ในอนาคตจะใช้ต่อ |
| ส่งให้ใคร | platform admin ทุกคน (Public Service เดิมของ platformAdmin) — ผ่าน domain event ไป `server/notification` (logger ไม่ส่งอีเมลเอง) |
| ข้อมูลในอีเมล | ไม่มี stack — message ตัดที่ 200 ตัวอักษร — มี `traceId` ให้ตามต่อใน DB/log — นอกจากนี้บอกจำนวน error ที่คาดไว้แล้ว (expected) รวมเป็นตัวเลขเดียว |

## แนวทางแก้ไข

1. **schema** `prisma/schema/logger.prisma` — `ErrorLog.isExpected Boolean? @map("is_expected")`, `code String? @db.VarChar(100)`
2. **`PrismaTransport.buildErrorLogData`** — เขียน `isExpected`/`code` ลงคอลัมน์ (ไม่ทิ้ง)
3. **logger domain** (`server/logger/`): `domain/repositories/errorDigest.repository.ts` (`summarizeSince(since, limit)` → `{unexpectedTotal,
   expectedTotal, groups[]}`) + `infrastructure/prisma/errorDigest.prisma.repository.ts` (raw SQL `GROUP BY`) + use case `error-digest-run` (orchestrator
   publish `ErrorDigestReadyEvent` เมื่อ `unexpectedTotal > 0`) + `di/errorDigest.container.ts`
4. **notification**: handler `ErrorDigestHandler` (ผู้รับ = platform admin, ข้อความไทย, ไม่ throw) + factory ใน `notificationHandlers.container.ts`
5. **entry**: `app/api/cron/error-digest/route.ts` (`cronRoute`) + 1 บรรทัดใน `deploy/cron/crontab`

## Tests

### Business rule tests

- **Rule A — นับเฉพาะ error ที่ระบบไม่ได้จัดการ** — transport: `it('stores whether the error was expected and its code')`; repository (DB):
  `it('counts unexpected errors and keeps expected ones out of the groups')`
- **Rule B — รวม error ซ้ำเป็นกลุ่ม** — repository (DB): `it('groups identical errors with a count, last seen time and the latest trace id, most frequent first')`
- **Rule C — ไม่มี error ไม่ส่ง** — orchestrator: `it('sends nothing when there were no unexpected errors')`
- **Rule D — ครอบคลุม 24 ชม. ล่าสุด** — orchestrator: `it('summarizes the 24 hours before the run')`
- **Rule E — อีเมลถึง platform admin ไม่มี stack และ message ไม่ยาวเกิน** — handler: `it('emails every platform admin a grouped summary with trace ids')`,
  `it('cuts long messages and never includes stack traces')`, `it('does not throw when sending fails')`

### Wiring/plumbing tests

- use case log จำนวน, container subscribe handler, `cronEndpoint.spec.ts` (route ↔ crontab อัตโนมัติ)

## Verification

1. ผู้ใช้: `make migrate-create name=error-log-expected` → `make migrate` → `make prisma-generate`
2. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e`
3. dev (ผู้ใช้ตัดสินใจ — ส่งอีเมลจริงถึง platform admin): `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/error-digest`

## ผลการ implement

ทำตามแผน — เพิ่มเติม/ต่างจากแผน:

- `PrismaTransport` ข้าม `AUTH_INVALID_CREDENTIALS` (รหัสผิด) ทั้งแถวอยู่แล้วก่อนงานนี้ — คงไว้ (test ใช้ `error.room.nameExist` เป็นตัวอย่าง expected แทน)
- อีเมลตัดข้อความเหลือบรรทัดแรกก่อนตัด 200 ตัวอักษร (stack ที่ติดมาใน message หลายบรรทัดจึงไม่หลุด) — handler เองล้มเหลวก็ `logError` → ปรากฏในสรุปวันถัดไป
- migration `20261006085528_error_log_expected` (2 คอลัมน์ nullable เท่านั้น)

**TDD:** red ก่อนแก้ — transport (Rule A), orchestrator (Rule C/D), handler (Rule E), `cronEndpoint.spec.ts` (crontab ก่อน route) — **ไม่ได้รัน red ก่อน:**
use case spec (สร้างพร้อม implementation จาก template ของ B6), container spec, integration ของ repository (Rule A/B — รอ migration; ผ่านหลัง migrate)

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error, `pnpm test` 422 files / 2333 tests (+12), `pnpm test:int` 55/55 (+2), `pnpm build` ผ่าน (`ƒ /api/cron/error-digest`) — ยังไม่ได้รัน `pnpm test:e2e` (ไม่แตะ UI)
