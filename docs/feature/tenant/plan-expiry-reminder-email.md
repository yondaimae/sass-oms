# Feature: อีเมลเตือนแผน/ทดลองใช้ใกล้หมดอายุ (Plan Expiry Reminder Email) — B5

> **สถานะ:** ✅ Implemented (2026-10-05) — เหลือ review ของผู้ใช้ก่อน commit + ทดสอบ container `cron` ด้วย Docker (ดู Verification) — branch
> `feature/tenant/b5-expiry-reminder-email` แตกจาก `develop`
>
> ที่มา: ข้อ B5 ของ `docs/release/production-readiness-2026-10-03.md` — ดราฟต์เดิมออกแบบสำหรับ Vercel Cron (`vercel.json` +
> `CRON_SECRET` ที่ Vercel ส่งให้) แต่ production ตอนนี้เป็น Docker 2 replica หลัง Caddy (`docker-compose.yml`) — กติกาการส่ง/schema เดิมยังใช้ได้
> ส่วนที่เขียนใหม่คือ **ตัวตั้งเวลา (scheduler)** และการกันเรียกจากภายนอก

## บริบท/ปัญหา

- ในแอปมี banner เตือนอยู่แล้ว (`evaluateTenantNotice()` — `server/tenant/domain/services/tenantStatusEvaluation.service.ts:52-76`:
  `TRIAL_ENDING`/`PLAN_ENDING` เมื่อเหลือ ≤ `TRIAL_ENDING_WARNING_DAYS` (3) วัน, `PAST_DUE` ช่วงผ่อนผัน `GRACE_PERIOD_DAYS` (3) วัน, `EXPIRED`) แต่
  **banner เห็นเฉพาะคนที่ login** — owner ที่เลิกเข้าแอปจะไม่รู้เลยจน trial หมด = เสียลูกค้าที่อาจจ่ายเงิน
- สถานะหมดอายุเป็นแบบ lazy (`evaluateTenantEffectiveStatus()` คำนวณจาก `trialEndsAt`/`currentPeriodEnd` ตอนอ่าน ไม่มี job เขียน status ลง DB) →
  ไม่มี user action ไหน trigger อีเมลได้ **ต้องมี scheduled job**
- `evaluateTenantEffectiveStatus()`/`evaluateTenantNotice()` อ่าน `Date.now()` ข้างใน — test ด้วยเวลาที่กำหนดเองไม่ได้
- โครงส่งอีเมลมีครบแล้ว: `server/notification` (`NotificationDispatcher` + `EmailNotificationChannel`) — handler ประกอบใน
  `server/notification/di/notificationHandlers.container.ts` แล้ว `tenant.container.ts` ผูกเข้า event bus (pattern ของ plan purchase)
- **หาผู้รับยังไม่มี:** `ProfilePublicService.findRecipientByProfileId()` หาได้ทีละ profile — ไม่มี "owner ทุกคนของ tenant" —
  `Membership` มี `tenantId` แล้ว (phase 2) จึง query ใน users domain ได้โดยไม่ join ข้าม domain
- **ไม่มี infra ตั้งเวลาเลย:** ไม่มี `app/api/**`, ไม่มี cron ใน `docker-compose.yml` — และ **2 replica (`web-1`/`web-2`)** แปลว่า timer ในตัวแอปจะทำงาน 2 ครั้ง
- `server/share/libs/supabase/proxy.ts:53-65` redirect ทุก path ที่ไม่มี session ไป `/signin` — route ของ job ต้องถูกยกเว้น
- B6 (`AuditLog` retention) ต้องการ job รายวันแบบเดียวกัน — ตัวตั้งเวลาควรสร้างครั้งเดียวแล้วใช้ร่วม

## การตัดสินใจ (approved 2026-10-04)

| คำถาม | เสนอ |
|---|---|
| ตัวตั้งเวลา | **container `cron` ใน `docker-compose.yml`** (busybox `crond` ใน `alpine`) เรียก `http://web-1:3000/api/cron/<job>` ผ่าน network ภายในของ compose (ไม่ผ่าน Caddy/อินเทอร์เน็ต) — `web-1` ไม่ตอบ → ลอง `web-2` — container เดียว = รันครั้งเดียวต่อรอบแน่นอน ไม่ขึ้นกับบริการภายนอก |
| ทางเลือกที่ไม่เลือก | **GitHub Actions `schedule`** (ต้องเปิด endpoint สู่อินเทอร์เน็ต, GitHub หน่วงเวลาได้และปิด schedule เองเมื่อ repo เงียบ 60 วัน) — **Supabase `pg_cron` + `pg_net`** (config อยู่นอก repo, ต้องเปิด endpoint สู่อินเทอร์เน็ต) — **timer ในตัวแอป** (2 replica = รัน 2 ครั้ง ต้องมี lock, และรันใน `pnpm dev` ด้วย) |
| กันคนนอกเรียก | 2 ชั้น: (1) Caddy ตอบ `404` ทุก path `/api/cron/*` จากภายนอก (2) route ตรวจ `Authorization: Bearer ${CRON_SECRET}` แบบ constant-time — ผิด/ไม่มี → `401` ไม่รันอะไร |
| เวลา | วันละครั้ง **09:00 เวลาไทย** (`0 2 * * *` UTC) |
| กันส่งซ้ำ | **ด้วยข้อมูล ไม่ใช่เวลา** — ตาราง `TenantExpiryReminder` unique `(tenantId, stage, periodEnd)` จองก่อนส่ง — job รันซ้ำ/ทับกัน/retry ก็ไม่ส่งซ้ำ |
| ส่งให้ใคร | `OWNER` ทุกคนของ tenant (ทุก workspace, dedupe ต่อ profile) — ไม่ส่ง `OPERATOR`/`USER` |
| ใช้ร่วมกับ B6 | `cronRoute()` helper (ตรวจ secret + `withTrace` + audit context ของระบบ) และ crontab ไฟล์เดียว — B6 แค่เพิ่ม route + 1 บรรทัดใน crontab |

## แนวทางแก้ไข

### กติกาการส่ง (2 ครั้งต่อรอบ) — คงจากดราฟต์เดิม

| stage | trial (`TRIALING`) | แผนจ่ายเงิน (`ACTIVE`/`PAST_DUE` ที่มี `currentPeriodEnd`) |
|---|---|---|
| `ENDING_SOON` | notice = `TRIAL_ENDING` (เหลือ ≤3 วัน) | notice = `PLAN_ENDING` (เหลือ ≤3 วัน) |
| `ENDED` | trial หมดแล้ว (`EXPIRED`) | เข้าช่วงผ่อนผัน (`PAST_DUE`) — "ต่ออายุภายใน N วันก่อนถูกล็อก" |

- **ใช้ `evaluateTenantNotice()` ตัวเดิมตัดสิน** — อีเมลกับ banner ใช้กติกาเดียวกันเสมอ
- ไม่มี `currentPeriodEnd` (Reference/internal), `CANCELED`, tenant ที่ถูกลบ → ไม่ส่ง
- **ส่งครั้งเดียวต่อ (tenant, stage, periodEnd)** — ต่ออายุแล้ว `periodEnd` ใหม่ → รอบถัดไปเตือนได้อีก
- **จำกัดหน้าต่าง** — พิจารณาเฉพาะ tenant ที่ `periodEnd` อยู่ใน `[now − (GRACE_PERIOD_DAYS + 1) วัน, now + 3 วัน]` — กัน deploy ครั้งแรกแล้วยิงอีเมลใส่
  tenant ที่หมดอายุไปนานแล้ว; job พลาดไป 1-2 วันยังส่งทัน (หน้าต่างกว้างกว่า 1 วัน)
- **at-most-once** — จอง (insert แถวกันซ้ำ) ก่อน แล้วค่อย publish event; อีเมลส่งไม่สำเร็จ = log ไว้ ไม่ retry (อีเมลซ้ำแย่กว่าอีเมลหาย 1 ฉบับที่ banner
  ในแอปยังชดเชยให้ — สอดคล้องกับ `NotificationDispatcher` ที่เป็น best-effort อยู่แล้ว)

### Schema (tenant) — ผู้ใช้รัน migration เอง

```prisma
enum ExpiryReminderStage {
  ENDING_SOON
  ENDED
  @@schema("tenant")
}

// กันส่งอีเมลเตือนซ้ำ — 1 แถว = ส่งแล้ว 1 ครั้งต่อ (tenant, stage, วันหมดอายุของรอบนั้น) — relation ไป Tenant อยู่ใน domain เดียวกัน
model TenantExpiryReminder {
  id        String              @id @default(cuid())
  tenantId  String
  stage     ExpiryReminderStage
  periodEnd DateTime            // trialEndsAt หรือ currentPeriodEnd ของรอบที่เตือน
  sentAt    DateTime            @default(now())
  tenant    Tenant              @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@unique([tenantId, stage, periodEnd])
  @@schema("tenant")
}
```

### Backend — tenant domain (use-case `tenant-expiry-reminder-run`)

1. **Domain service** (`tenantStatusEvaluation.service.ts`): ให้ `evaluateTenantEffectiveStatus`/`isTenantEffectivelyExpired`/`evaluateTenantNotice` รับ
   `now: number = Date.now()` (optional — caller เดิมไม่ต้องแก้) + ฟังก์ชันใหม่ `evaluateExpiryReminder(ctx, now): {stage, periodEnd, daysLeft} | null`
   map จาก `evaluateTenantNotice()` ตามตารางด้านบน
2. **Repository** แยก (`ITenantExpiryReminderRepository`/`TenantExpiryReminderPrismaRepository` — ไม่เพิ่มใน `ITenantRepository` ที่ใหญ่และมี mock หลายที่):
    - `findCandidates(from, to)` — tenant ที่ (`TRIALING` และ `trialEndsAt` ในหน้าต่าง) หรือ (`ACTIVE`/`PAST_DUE` และ `currentPeriodEnd`
      ในหน้าต่าง), `deletedAt: null`, ชื่อแผน (relation `plan` อยู่ใน tenant domain เดียวกัน)
    - `claim(keys)` — `createManyAndReturn({data, skipDuplicates: true})` ครั้งเดียว (ไม่ loop) คืนเฉพาะแถวที่ insert ได้จริง แล้ว
      correlate กลับด้วย natural key `(tenantId, stage, periodEnd)`
3. **Event** `server/tenant/domain/events/tenantExpiryReminderDue.event.ts` — `{tenantId, planName, stage, periodEnd, daysLeft, isTrial}` — **ไม่มีชื่อ tenant** (เป็น placeholder "Default" — อีเมลของ plan purchase ก็ไม่ใส่)
4. **Orchestrator** `TenantExpiryReminderRunOrchestrator.execute(now)` — candidates → `evaluateExpiryReminder` → `claim` → publish event ต่อแถวที่
   claim ได้ → คืน `{evaluated, claimed}`; **UseCase** = mutation → `logAuditSuccess` ด้วย**จำนวนเท่านั้น** (ไม่มีชื่อ/อีเมล)

### Backend — users domain (ผู้รับ)

5. use-case ใหม่ `profile-find-owner-recipients` — `Membership` ที่ `tenantId` ตรง, role `OWNER`, `deletedAt: null` → profile ที่ไม่ถูกลบ, dedupe ตาม
   profile → `NotificationRecipient[]` (read → `logReadSuccess`, เพิ่มเข้า `architecture/readUseCaseLogging.spec.ts`)
6. `ProfilePublicService.listOwnerRecipientsByTenantId(tenantId)` → implements contract ใหม่ของ notification

### Backend — notification domain

7. **Contract** `server/notification/domain/contracts/tenantOwnerRecipient.repository.ts` — `listOwnerRecipientsByTenantId(tenantId)`
8. **Handler** `server/notification/applications/tenant-expiry-reminder/tenantExpiryReminder.handler.ts` — pattern เดียวกับ `PlanPurchaseReviewedHandler`
   (try/catch ไม่ throw, ไม่มี owner → ข้าม, log error ไม่มีอีเมล) ข้อความไทยต่อ stage + ลิงก์ `${baseUrl}/settings/plan`:
    - ENDING_SOON (trial): "ช่วงทดลองใช้งานจะสิ้นสุดในอีก {n} วัน (วันที่ {วันที่})"
    - ENDING_SOON (paid): "แผน {planName} จะครบกำหนดในอีก {n} วัน (วันที่ {วันที่})"
    - ENDED (trial): "ช่วงทดลองใช้งานสิ้นสุดแล้วเมื่อวันที่ {วันที่}" + "ข้อมูลทั้งหมดยังอยู่ครบ — เลือกแผนเพื่อกลับมาแก้ไขข้อมูลได้อีกครั้ง"
    - ENDED (paid): "แผน {planName} ครบกำหนดแล้ว ต่ออายุภายใน {n} วันก่อนระบบจะปิดการแก้ไขข้อมูล"
9. **Wiring** — `server/notification/di/notificationHandlers.container.ts` เพิ่ม factory `tenantExpiryReminderNotificationHandlers()`; container ของ use-case
   (`tenantExpiryReminder.container.ts` ใน tenant) subscribe `TENANT_EXPIRY_REMINDER_DUE_EVENT` (ESLint อนุญาต `*Handlers.container` ข้าม domain)

### Entry point — route ภายใน + scheduler

10. `server/share/libs/cronRoute.ts` (ใหม่, ใช้ร่วมกับ B6) — `cronRoute(job: (now: Date) => Promise<object>)` คืน `GET` handler:
    ตรวจ `Authorization` เทียบ `CRON_SECRET` ด้วย `timingSafeEqual` → ไม่ผ่าน `401`; ผ่าน → `withTrace` + `setAuditContext({ip: 'system', userAgent: 'cron'})`
    → รัน job → `200 {…ผล}`; error → `500 {code, traceId}` (ไม่มีรายละเอียด) — ไม่ใช่ server action (ไม่มี session) จึงไม่ใช้ `getAuthorizedActionContext`
11. `app/api/cron/tenant-expiry-reminder/route.ts` — `export const dynamic = 'force-dynamic'`, `export const GET = cronRoute(...)` เรียก usecase
12. `server/share/libs/supabase/proxy.ts` — ยกเว้น `/api/cron/` จาก redirect ไป `/signin` (route ตรวจ secret เอง)
13. `deploy/Caddyfile` — `@cron path /api/cron/*` → `respond @cron 404` ก่อน `reverse_proxy`
14. `deploy/cron/crontab` + `deploy/cron/run-job.sh` — `0 2 * * * /run-job.sh tenant-expiry-reminder` — สคริปต์เรียก `web-1` แล้ว fallback `web-2`
    (`wget --header "Authorization: Bearer …"`) อ่าน secret จาก env ที่ entrypoint เขียนลงไฟล์สิทธิ์ 600 (busybox `crond` ไม่ส่ง env ของ container
    ให้ job) — log ผลลง stdout ของ container (`docker compose logs cron`) ไม่พิมพ์ secret
15. `docker-compose.yml` — service `cron` (`alpine`, `mem_limit: 32m`, `env_file: .env` เฉพาะ `CRON_SECRET`, `depends_on` web, `TZ` ไม่ตั้ง — crontab
    เป็น UTC)
16. `server/share/dto/env.schema.ts` — `CRON_SECRET: z.string().min(32)` (B3 pattern — build/เริ่มแอปล้มถ้าไม่มี); ผู้ใช้เพิ่มใน `.env` dev และ
    secret `PRODUCTION_DOTENV`
17. `docs/deploy/production-runbook.md` — เพิ่ม `CRON_SECRET`, ตรวจ `docker compose logs cron`, วิธียิง job ด้วยมือ

## Tests

### Business rule tests

`tenantStatusEvaluation.service.spec.ts` (`evaluateExpiryReminder`, unit, `now` คงที่):

- **Rule A** — `it('sends ENDING_SOON when a trial has 3 days or less left')`, `it('sends nothing when a trial has more than 3 days left')`
- **Rule B** — `it('sends ENDING_SOON when a paid plan has 3 days or less left')`
- **Rule C** — `it('sends ENDED when a trial has expired')`, `it('sends ENDED with grace days left when a paid plan enters the grace period')`
- **Rule D** — `it('sends nothing for plans without an end date or canceled tenants')`
- **Rule E — อีเมลกับ banner ใช้กติกาเดียวกัน** — `it('agrees with evaluateTenantNotice for every status')`

`tenantExpiryReminderRun.orchestrator.spec.ts` (unit, mock repo + event bus):

- **Rule F — ไม่ส่งซ้ำ** — `it('publishes only for reminders that were newly claimed')`
- **Rule G — ต่ออายุแล้วเตือนใหม่ได้** — `it('claims a new reminder when periodEnd changes after renewal')`
- **Rule H — หน้าต่างเวลา** — `it('asks only for tenants whose period ends within the reminder window')`

`tenantExpiryReminder.prisma.repository.int-spec.ts` (integration, DB จริง):

- **Rule F (DB)** — `it('claims the same (tenant, stage, periodEnd) only once across runs')`
- **Rule H (DB)** — `it('ignores tenants whose period ended long before the window')`

`profileFindOwnerRecipients` (orchestrator unit + repository integration):

- **Rule I — ส่งเฉพาะ OWNER ของ tenant นั้น** — `it('returns each owner of the tenant once across workspaces')`, `it('excludes operators, users, removed members and other tenants')`

`tenantExpiryReminder.handler.spec.ts`:

- **Rule J — ข้อความถูก stage** — `it('tells a trial owner how many days are left and links to the plan page')` (+ อีก 3 stage)
- **Rule K — ไม่ล้ม** — `it('does not throw when there is no owner or the email fails')`

`cronRoute.spec.ts`:

- **Rule L — กันคนนอกเรียก** — `it('returns 401 and does not run the job when the secret is missing or wrong')`,
  `it('compares the secret in constant time')` (ใช้ `timingSafeEqual`)
- **Rule M — ข้อผิดพลาดไม่หลุดรายละเอียด** — `it('returns 500 with only a code and trace id when the job throws')`

`architecture/securityHeaders.spec.ts`/`Caddyfile` (อ่านไฟล์):

- **Rule N — endpoint ภายในไม่เปิดสู่อินเทอร์เน็ต** — `it('Caddy refuses /api/cron/* before proxying')`

### Wiring/plumbing tests

- usecase — log success ด้วยจำนวนเท่านั้น / re-throw error
- `ProfilePublicService.listOwnerRecipientsByTenantId` เรียก usecase พร้อม audit context
- container subscribe handler กับ event name ถูกตัว
- route — secret ถูก → เรียก usecase และคืน `{evaluated, claimed}`
- proxy — `/api/cron/*` ไม่ถูก redirect
- `env.schema.spec.ts` — `CRON_SECRET` สั้นกว่า 32 ตัว/ไม่มี → ปฏิเสธ
- `deploy/cron/run-job.sh` — `sh -n` ผ่าน, ทดสอบด้วย `docker compose run` (manual)

## Verification

1. ผู้ใช้รัน: `make migrate-create name=add-tenant-expiry-reminder` → `make migrate` → `make prisma-generate`; เพิ่ม `CRON_SECRET` (สุ่ม ≥32 ตัว เช่น
   `openssl rand -base64 48`) ใน `.env`
2. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e`
3. Manual (dev): ตั้ง `trialEndsAt` ของ tenant ทดสอบเป็นอีก 2 วัน → `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/tenant-expiry-reminder`
   → อีเมล 1 ฉบับถึง owner, เรียกซ้ำ → `claimed: 0`; ไม่ใส่ header → `401`
4. Docker (local): `docker compose up` → `docker compose exec cron /run-job.sh tenant-expiry-reminder` ได้ผลเหมือนข้อ 3;
   `curl -k https://localhost/api/cron/tenant-expiry-reminder` ผ่าน Caddy → `404`
5. หลัง deploy: ตั้ง `CRON_SECRET` ใน `PRODUCTION_DOTENV`, ดู `docker compose logs cron` วันถัดไปว่า job รันและได้ `200`

## ผลการ implement

ทำตามแผน ต่างจากแผน:

- **event/อีเมลไม่มีชื่อ tenant** — ชื่อ tenant เป็น placeholder "Default" (อีเมลของ plan purchase ก็ไม่ใส่) — ข้อความอ้างแผน/วันที่แทน
- **repository แยก** `ITenantExpiryReminderRepository` (`findCandidates`, `claim`) แทนการเพิ่มใน `ITenantRepository` — ไม่ต้องแก้ mock ของ tenant หลายสิบไฟล์
- **orchestrator คืน `{evaluated, due, claimed}`** (เพิ่ม `due` = ถึงเวลาเตือนตามกติกา) — `claimed` = จำนวนที่ส่งอีเมลจริงในรอบนี้
- container `cron` ได้แค่ `CRON_SECRET` (compose interpolate จาก `.env`) ไม่ใช่ `env_file` ทั้งไฟล์ — ไม่ต้องรู้ DB/key อื่น
- `IMemberShipRepository.findOwnerProfileIdsByTenantId` กรอง profile ที่ถูกลบใน query (relation ใน users domain เดียวกัน) — mock ของ membership 4 ไฟล์
  เพิ่ม method ใหม่
- runbook: เพิ่ม `CRON_SECRET`, วาง `deploy/cron/`, `docker compose logs cron`, ยิง job ด้วยมือ, checklist

ไฟล์หลัก: `tenantStatusEvaluation.service.ts` (`now` + `evaluateExpiryReminder`), `server/tenant/{domain/repositories,infrastructure/prisma}/tenantExpiryReminder.*`,
`server/tenant/applications/tenant-expiry-reminder-run/`, `tenantExpiryReminderDue.event.ts`, `tenantExpiryReminder.container.ts`,
`server/users/applications/profile-find-owner-recipients/`, `ProfilePublicService.listOwnerRecipientsByTenantId`,
`server/notification/applications/tenant-expiry-reminder/`, `notificationHandlers.container.ts`, `server/share/libs/cronRoute.ts`,
`app/api/cron/tenant-expiry-reminder/route.ts`, `proxy.ts`, `env.schema.ts`, `deploy/Caddyfile`, `deploy/cron/*`, `docker-compose.yml`,
`prisma/schema/tenant.prisma` + migration `20261005033403_add_tenant_expiry_reminder` (enum + ตาราง + unique + FK ภายใน tenant เท่านั้น)

**TDD:** red ก่อนแก้ — Rule A–E (ไม่มีฟังก์ชัน), owner recipients (ไม่มี module), `ProfilePublicService`, handler (Rule I–K), orchestrator (Rule F–H),
`cronRoute` (Rule L–M), env `CRON_SECRET`, proxy, Rule N (`architecture/cronEndpoint.spec.ts`) — **ไม่ได้รัน red ก่อน:** spec ของ
`TenantExpiryReminderRunUseCase` (เขียนพร้อม implementation) และ integration ของ `findOwnerProfileIdsByTenantId` (เขียนก่อนแต่ไม่ได้รันก่อน implement)

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error, `pnpm test` 400 files / 2256 tests, `pnpm test:int` 43/43 (รวม Rule F/H บน DB จริง),
`pnpm build` ผ่าน (`ƒ /api/cron/tenant-expiry-reminder`), `pnpm test:e2e` 18 passed / 2 failed / 1 skipped — 2 ตัวที่ fail เป็น meter
`beforeEach` timeout รอ `networkidle` เกิน 30s (รอบนั้นใช้ 29 นาที ปกติ ~7) รันไฟล์ meter ซ้ำ: 9 passed, 1 skipped — ไม่เกี่ยวกับ B5
— dev: ไม่ใส่ header / secret ผิด → `401 {"code":"UNAUTHORIZED"}`, `/api/other` ยัง redirect ไป `/signin`

**ยังไม่ได้ทำ (ผู้ใช้):**
- container `cron` ด้วย Docker (daemon ไม่ได้เปิดบนเครื่องตอนทดสอบ): `docker compose up` → `docker compose logs cron` เห็น `cron: started` →
  `docker compose exec cron /etc/cron-jobs/run-job.sh tenant-expiry-reminder` ได้ `ok via http://web-1:3000/...` และผ่าน Caddy ได้ `404`
- ยิง job ด้วย secret จริงบน dev (เขียนแถวกันซ้ำ + อาจส่งอีเมลจริงถึงบัญชี dev): ตั้ง `trialEndsAt` ของ tenant ทดสอบเป็นอีก 2 วัน →
  `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/tenant-expiry-reminder` → `claimed: 1` + อีเมล, ยิงซ้ำ → `claimed: 0`
- เพิ่ม `CRON_SECRET` ใน secret `PRODUCTION_DOTENV` (ไม่งั้น build image ล้ม)
