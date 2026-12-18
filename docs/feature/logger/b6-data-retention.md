# B6: ลบ log และข้อมูล auth ชั่วคราวที่หมดอายุ (data retention)

> **สถานะ:** ✅ Implemented (2026-10-05) — เหลือ review ของผู้ใช้ก่อน commit — branch `feature/logger/b6-auditlog-retention` แตกจาก `develop`
>
> ที่มา: ข้อ B6 ของ `docs/release/production-readiness-2026-10-03.md` — ใช้ container `cron` + `cronRoute()` ที่สร้างใน B5
> (`docs/feature/tenant/plan-expiry-reminder-email.md`)

## บริบท/ปัญหา

### ตาราง log (logger domain) — โตไม่จำกัด

- `logger.AuditLog` — 1 แถวต่อ mutation/ความล้มเหลว/การเปิดไฟล์ (`PrismaTransport` ระดับ `info`, `server/logger/infrastructure/winston/prisma.winston.ts:194`)
  และ `logger.ErrorLog` (`:143`) — **ไม่มีโค้ดลบเลย**
- **ไม่มีฟีเจอร์ไหนอ่านสองตารางนี้** (ตรวจ `server/`, `app/`, `components/`: มีแค่ `create`) — หน้า "audit log" ของบิลอ่าน `BillingCycleEvent` ของ
  billing (เก็บถาวร ไม่เกี่ยว) — ใช้เพื่อสืบย้อนเหตุการณ์เท่านั้น
- ทั้งสองตารางมี index `createdAt` อยู่แล้ว (`prisma/schema/logger.prisma`) — **ไม่ต้องมี migration**
- ขนาดจริงบน DB dev (2026-10-05, อ่านอย่างเดียว): `AuditLog` 4,206 แถว / 4.9 MB (~900 bytes ต่อแถว), ~2,100 แถวต่อเดือน; `ErrorLog` 231 แถว —
  แถวที่มากที่สุดคือ `StorageCreateSignedUrl` (การเปิดไฟล์ — ต้อง audit) — read ปกติหยุดลง `AuditLog` แล้วตั้งแต่ 2026-10-02 (ไม่มีรั่ว)
- production โตตามจำนวนหอพักที่ใช้งาน — ประมาณ (ไม่ใช่ผลวัด): หอพักละ ~100-300 แถว/วันช่วงทำบิล → 50 หอพัก ≈ 2-5 ล้านแถว/ปี ≈ 2-4 GB/ปี
  (แผน Supabase Pro รวม DB 8 GB)

### ตารางชั่วคราวของ auth (auth domain) — มีอีเมล ไม่ถูกลบ

| ตาราง | ใช้ทำอะไร | ต้องเก็บนานแค่ไหน | ลบอยู่ไหม |
|---|---|---|---|
| `AuthAttempt` (key มีอีเมล/IP) | rate limit sign-up/sign-in — window ยาวสุด 24 ชม. (`authRateLimit.service.ts:17` Rule C) | 48 ชม. | มี `deleteOlderThan()` + `scripts/cleanup-auth-attempts.ts` แต่**ไม่มีใครเรียก** (ต้องรันมือ) |
| `PasswordResetAttempt` (**อีเมลเต็ม**) | rate limit ลืมรหัสผ่าน — window 15 นาที (`forgotPassword.orchestrator.ts:12`) | 48 ชม. | **ไม่มี** |
| `PasswordResetToken` (userId + hash) | ลิงก์ reset อายุ 60 นาที ใช้ครั้งเดียว (`:13`) | หมดอายุแล้ว 1 วัน | **ไม่มี** |

เก็บอีเมลไว้นานเกินจุดประสงค์ (rate limit) ขัดกับหลัก PDPA เรื่องเก็บเท่าที่จำเป็น — ไม่ใช่แค่เรื่องขนาด

## การตัดสินใจ (approved 2026-10-05)

| คำถาม | เสนอ |
|---|---|
| อายุ `AuditLog` | **365 วัน** — พอสำหรับสืบย้อนข้อพิพาทรอบบิลย้อนหลังทั้งปีและการเปิดไฟล์สลิป — ⚠️ พ.ร.บ.คอมพิวเตอร์ฯ (ม.26) กำหนดให้ผู้ให้บริการเก็บข้อมูลจราจรทางคอมพิวเตอร์ไม่น้อยกว่า 90 วัน — `AuditLog` มี actor/IP/user agent/เวลา จึงถือเป็นขั้นต่ำ (ไม่ใช่คำปรึกษากฎหมาย — ถ้าต้องการความชัดเจนควรถามผู้เชี่ยวชาญ) — test ล็อกไม่ให้ตั้งต่ำกว่า 90 วันโดยไม่ตั้งใจ |
| อายุ `ErrorLog` | **90 วัน** — ใช้ debug ปัญหาที่เพิ่งเกิด |
| ลบหรือย้ายไปเก็บ (archive) | **ลบ** — ไม่มีใครอ่าน และ backup/PITR ของ Supabase ยังมีข้อมูลช่วงสั้นๆ — archive (เช่น export ลง Storage) ทำทีหลังถ้ามีความต้องการจริง |
| ตาราง auth | **รวมในงานนี้** — `AuthAttempt`/`PasswordResetAttempt` เก่ากว่า 48 ชม., `PasswordResetToken` ที่หมดอายุเกิน 1 วัน — ลบ `scripts/cleanup-auth-attempts.ts` (job แทนแล้ว) |
| แบ่ง job | **2 job ตาม domain เจ้าของตาราง** — `log-retention` (logger) และ `auth-retention` (auth) — แต่ละ domain ลบเฉพาะตารางของตัวเอง ล้มแยกกัน |
| เวลา | `0 20 * * *` และ `15 20 * * *` UTC = 03:00/03:15 เวลาไทย (คนใช้น้อยสุด) |
| ลบตารางใหญ่ยังไง | **ทีละชุด** — `DELETE … WHERE id IN (SELECT id … WHERE "createdAt" < :cutoff ORDER BY "createdAt" LIMIT 5000)` (ใช้ index `createdAt`) วนจนหมดหรือครบ 50 ชุด (250,000 แถว) ต่อรอบ — ไม่ lock ตารางนาน ค้างวันนี้ก็ต่อพรุ่งนี้ — **ไม่ใช้ช่วง id** (แผนเดิม: หา `max(id)` ที่เก่ากว่า cutoff แล้วลบ `id <= ขอบ`) เพราะ id ไม่รับประกันว่าเรียงตามเวลา (แถวที่ insert ย้อนหลัง/backfill) จะลบแถวใหม่ทิ้งได้ — ตาราง auth เล็ก ใช้ `deleteMany` ครั้งเดียว |
| ตรวจสอบย้อนหลังได้ไหมว่าลบอะไร | job แต่ละรอบเขียน `AuditLog` 1 แถว (จำนวนที่ลบต่อตาราง, cutoff, ยังเหลือค้างไหม) — ไม่มีข้อมูลส่วนบุคคล |

## แนวทางแก้ไข

### logger domain (ครั้งแรกที่ logger มี use case — ใช้โครงเดียวกับ domain อื่น)

- `server/logger/domain/services/logRetention.policy.ts` — `AUDIT_LOG_RETENTION_DAYS = 365`, `ERROR_LOG_RETENTION_DAYS = 90`,
  `RETENTION_BATCH_SIZE = 5000`, `RETENTION_MAX_BATCHES = 50`, `cutoffOf(now, days)`
- `server/logger/domain/repositories/logRetention.repository.ts` — `ILogRetentionRepository.deleteAuditLogsBatch(cutoff, limit)` /
  `deleteErrorLogsBatch(cutoff, limit)` คืนจำนวนที่ลบในชุดนั้น
- `server/logger/infrastructure/prisma/logRetention.prisma.repository.ts` — `$executeRaw` ระบุ `logger."AuditLog"`/`logger."ErrorLog"` (Prisma
  `deleteMany` ไม่มี `LIMIT`) — `ErrorLog` ใช้คอลัมน์ `created_at`
- `server/logger/applications/log-retention-run/` — Orchestrator วนชุดจน `deleted < batch` หรือครบ `RETENTION_MAX_BATCHES` แยกต่อตาราง →
  `{auditLog: {deleted, more}, errorLog: {deleted, more}}`; UseCase = mutation → `logAuditSuccess` ด้วยจำนวนเท่านั้น (`ErrorDomain.LOGGER` ใหม่)
- `server/logger/di/logRetention.container.ts`

### auth domain

- `IAuthAttemptRepository.deleteOlderThan` (มีแล้ว), เพิ่ม `IPasswordResetAttemptRepository.deleteOlderThan(cutoff)` และ
  `IPasswordResetTokenRepository.deleteExpiredBefore(cutoff)` (`expiresAt < cutoff` — ครอบทั้งที่ใช้แล้วและไม่ได้ใช้)
- `server/auth/domain/services/authRetention.policy.ts` — `AUTH_ATTEMPT_RETENTION_HOURS = 48`, `RESET_TOKEN_GRACE_HOURS = 24` + export window ยาวสุดของ
  rate limit จาก `authRateLimit.service.ts` ให้ test เทียบได้
- `server/auth/applications/auth-retention-run/` — Orchestrator ลบ 3 ตาราง → `{authAttempt, passwordResetAttempt, passwordResetToken}`; UseCase เหมือนด้านบน
- `server/auth/di/authRetention.container.ts` (ไม่ต้องใช้ Supabase client ต่างจาก `authContainer`)
- ลบ `scripts/cleanup-auth-attempts.ts`

### entry point (ใช้โครงจาก B5)

- `app/api/cron/log-retention/route.ts`, `app/api/cron/auth-retention/route.ts` — `export const GET = cronRoute(...)`
- `deploy/cron/crontab` — 2 บรรทัดใหม่ (`architecture/cronEndpoint.spec.ts` ตรวจคู่ route ↔ crontab ให้อัตโนมัติ)
- `docs/deploy/production-runbook.md` + `docs/deploy/infrastructure-architecture.md` — เพิ่ม job ใหม่, อายุข้อมูล
- `/privacy` — ไม่แก้ในงานนี้ (ข้อความระยะเวลาเก็บข้อมูลรวมกับ A3 ที่รอข้อมูลติดต่อจากผู้ใช้) — ระบุไว้ใน readiness

## Tests

### Business rule tests

`logRetention.prisma.repository.int-spec.ts` (DB จริง, rollback ทุกข้อ):

- **Rule A — ลบ audit log ที่เกินอายุ เก็บที่ยังไม่เกิน** — `it('deletes audit rows older than the cutoff and keeps newer ones')`
- **Rule B — error log เหมือนกัน** — `it('deletes error rows older than the cutoff and keeps newer ones')`
- **Rule E (DB) — ลบทีละชุด** — `it('deletes at most the batch size per call, oldest first')`

`logRetentionRun.orchestrator.spec.ts` (mock repo):

- **Rule A/B** — `it('uses 365 days for audit logs and 90 days for error logs')`
- **Rule E — ไม่ลบรวดเดียว** — `it('repeats batches until a batch comes back short')`, `it('stops after the max batches and reports that more remain')`

`logRetention.policy.spec.ts`:

- **Rule F — ห้ามตั้งอายุ audit ต่ำกว่าขั้นต่ำตามกฎหมาย** — `it('keeps audit logs for at least 90 days')`

auth (`*.prisma.repository.int-spec.ts` + `authRetentionRun.orchestrator.spec.ts` + `authRetention.policy.spec.ts`):

- **Rule C — ไม่ลบ attempt ที่ rate limit ยังนับอยู่** — `it('keeps attempts younger than 48 hours')` (int) +
  `it('keeps attempts longer than the longest rate-limit window')` (policy เทียบกับ window ยาวสุดของ `authRateLimit.service`)
- **Rule D — ลิงก์ reset ที่ยังใช้ได้ไม่ถูกลบ** — `it('deletes tokens that expired more than a day ago and keeps live ones')` (int)
- **Rule G — ลบอีเมลใน attempt เมื่อหมดหน้าที่** — `it('deletes password reset attempts older than 48 hours')` (int)

### Wiring/plumbing tests

- UseCase ทั้งสอง — log สำเร็จด้วยจำนวนเท่านั้น / re-throw error
- container — ประกอบ use case ได้
- `architecture/cronEndpoint.spec.ts` (มีแล้ว) — route ใหม่ใช้ `cronRoute` และอยู่ใน crontab
- `architecture/readUseCaseLogging.spec.ts`/`logPii.spec.ts` ยังผ่าน

## Verification

1. ไม่มี migration
2. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e`
3. dev: `curl` ไม่มี secret → `401`; ด้วย secret (ผู้ใช้ตัดสินใจ — ลบจริงบน DB dev: ตอนนี้ไม่มี log เก่ากว่า 90/365 วัน จะลบแค่ auth attempt เก่ากว่า
   48 ชม.) → `200` พร้อมจำนวน
4. Docker: `docker compose exec cron /etc/cron-jobs/run-job.sh log-retention` และ `auth-retention`

## ผลการ implement

ทำตามแผน ต่างจากแผน:

- **เลือกชุดที่จะลบด้วย `createdAt` ไม่ใช่ช่วง id** — ตอนเขียน integration test เห็นว่าแผนเดิม (`id <= max(id) ที่เก่ากว่า cutoff`) ลบแถวใหม่ได้ถ้า id
  ไม่เรียงตามเวลา (แถวที่ insert ย้อนหลัง/backfill) — อัปเดตตารางการตัดสินใจแล้ว
- `ErrorDomain.LOGGER` ใหม่ (ครั้งแรกที่ logger มี use case ของตัวเอง)
- `LONGEST_RATE_LIMIT_WINDOW_MINUTES` export จาก `authRateLimit.service.ts` และ `RESET_ATTEMPT_WINDOW_MINUTES` จาก `forgotPassword.orchestrator.ts`
  ให้ test ของ policy เทียบกับค่าจริง — mock ของ `IPasswordResetAttemptRepository`/`IPasswordResetTokenRepository` 3 ไฟล์เพิ่ม method ใหม่
- docs: `auth-rate-limiting.md` (script เดิม → job), runbook, `infrastructure-architecture.md` (ตาราง job + อายุ log, ลบแถว "AuditLog โตไม่จำกัด")

ไฟล์: `server/logger/{domain/services/logRetention.policy.ts, domain/repositories/logRetention.repository.ts,
infrastructure/prisma/logRetention.prisma.repository.ts, applications/log-retention-run/, di/logRetention.container.ts}`,
`server/auth/{domain/services/authRetention.policy.ts, applications/auth-retention-run/, di/authRetention.container.ts}` + method ลบใน repository
ของ `PasswordResetAttempt`/`PasswordResetToken`, `app/api/cron/{log-retention,auth-retention}/route.ts`, `deploy/cron/crontab`, ลบ
`scripts/cleanup-auth-attempts.ts` — **ไม่มี migration**

**TDD:** red ก่อนแก้ — policy (Rule F), orchestrator ของ logger (Rule A/B/E), integration ของ log (Rule A/B/E), policy/orchestrator ของ auth (Rule C/G),
use case ทั้งสอง, `cronEndpoint.spec.ts` (crontab ก่อน route) — **ไม่ได้รัน red ก่อน:** integration ของ auth (Rule C/D/G) — เขียน method ลบ 2 ตัว
พร้อม test ในขั้นเดียวกัน

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error, `pnpm test` 406 files / 2271 tests (+15), `pnpm test:int` 49/49 (+6), `pnpm build` ผ่าน (3 route
`/api/cron/*`), `pnpm test:e2e` 20 passed / 1 skipped (รอบแรก 6 fail จาก `net::ERR_NETWORK_IO_SUSPENDED` — เครื่องหลับระหว่างรัน, รันซ้ำด้วย
`caffeinate` ผ่านทั้งหมด) — dev: `/api/cron/log-retention` และ `/api/cron/auth-retention` ไม่มี secret/secret ผิด → `401`

**ยังไม่ได้ทำ (ผู้ใช้):** ยิง job ด้วย secret จริงบน dev (ลบจริง — ตอนนี้จะลบแค่ auth attempt เก่ากว่า 48 ชม.), ทดสอบใน container `cron` ด้วย Docker
