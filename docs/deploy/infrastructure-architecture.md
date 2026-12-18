# Infrastructure Architecture — CodeNormal Dorm

> **สถานะ:** เอกสารอธิบายสถาปัตยกรรม ณ 2026-10-05 — เขียนจาก config จริงใน repo (`Dockerfile`, `docker-compose.yml`, `deploy/`,
> `.github/workflows/`, `prisma/`, `server/share/`) — container `cron` และ `/api/cron/*` มาจาก B5 (branch
> `feature/tenant/b5-expiry-reminder-email`, ยังไม่ merge)
>
> เอกสารที่เกี่ยวข้อง: ขั้นตอนขึ้นระบบ `docs/deploy/production-runbook.md` · สเปกเครื่อง `docs/deploy/vps-spec-recommendation.md` ·
> สิ่งที่ยังขาดก่อน launch `docs/release/production-readiness-2026-10-03.md` · โครงสร้างโค้ด/กติกา domain `CLAUDE.md`

## 1. ภาพรวม

ระบบเป็น **modular monolith** (Next.js 16 App Router ตัวเดียว แยก domain ภายในด้วยโฟลเดอร์ `server/<domain>/`) รันเป็น container บน
**VPS เครื่องเดียว** ส่วนข้อมูลทั้งหมด (Postgres, Auth, ไฟล์) อยู่บน **Supabase Cloud** — VPS ไม่มี state ของตัวเอง

```mermaid
flowchart LR
    user([ผู้ใช้ / เจ้าของหอ<br/>browser])

    subgraph vps[VPS — docker compose]
        caddy[Caddy<br/>HTTPS + round-robin<br/>:80 / :443]
        web1[web-1<br/>Next.js standalone]
        web2[web-2<br/>Next.js standalone]
        cron[cron<br/>busybox crond]
    end

    subgraph supa[Supabase Cloud — region เดียวกับ VPS]
        pooler[Supavisor pooler<br/>:6543 transaction<br/>:5432 session]
        pg[(Postgres<br/>schema ต่อ domain)]
        auth[Supabase Auth]
        storage[Storage<br/>4 private buckets]
    end

    smtp[SMTP<br/>อีเมลของแอป]
    gh[GitHub Actions + GHCR]

    user -->|HTTPS| caddy
    caddy --> web1 & web2
    caddy -.->|/api/cron/* → 404| user
    cron -->|http ภายใน + CRON_SECRET| web1
    cron -.->|fallback| web2
    web1 & web2 -->|Prisma + pg pool| pooler --> pg
    web1 & web2 -->|session / getUser| auth
    web1 & web2 -->|service role, signed URL| storage
    web1 & web2 -->|nodemailer| smtp
    gh -->|docker compose pull| vps
```

| ส่วน | อยู่ที่ | หน้าที่ | state |
|---|---|---|---|
| Caddy | VPS (`caddy:2-alpine`, 128 MB) | TLS อัตโนมัติ (Let's Encrypt), load balance แบบ round-robin, health check `/signin`, ปิด `/api/cron/*` จากภายนอก, จำกัด body 15 MB | cert ใน volume `caddy_data` |
| `web-1`, `web-2` | VPS (image จาก GHCR, 768 MB / 1 vCPU ต่อตัว) | Next.js standalone — หน้าเว็บ (RSC/SSR), server actions, route `/api/cron/*` | **ไม่มี** (cache ต่อ instance เท่านั้น — ดูข้อ 6) |
| `cron` | VPS (`alpine:3.20`, 32 MB) | ตั้งเวลา job รายวัน → เรียก `web-1` (fallback `web-2`) ผ่าน network ภายใน | ไม่มี |
| Postgres | Supabase | ข้อมูลธุรกิจทั้งหมด + `AuditLog`/`ErrorLog` + rate limit + token | **source of truth** |
| Auth | Supabase | บัญชี/รหัสผ่าน/session (cookie) | บัญชีผู้ใช้ |
| Storage | Supabase | ไฟล์รูป (avatar, โลโก้, QR, สลิป) — private ทั้งหมด | ไฟล์ |
| SMTP | ผู้ให้บริการอีเมล (ปัจจุบัน Gmail App Password) | อีเมลของแอป (ลืมรหัสผ่าน, แจ้งผลซื้อแผน, เตือนหมดอายุ) | — |
| GitHub | Actions + GHCR | CI (audit/lint/tsc/test) → build image → registry; workflow migrate production ด้วยมือ | environment secret `PRODUCTION_DOTENV` (environment `production`) |

## 2. Environments

| | dev | production |
|---|---|---|
| แอป | `pnpm dev` บนเครื่องนักพัฒนา | `docker compose` บน VPS (2 replica + Caddy + cron) |
| Supabase | project dev — **Sydney** (`ap-southeast-2`), ข้อมูลทิ้งได้ | project แยก — **Singapore** (`ap-southeast-1`) คู่กับ VPS |
| `.env` | `.env` ใน repo ที่ใช้พัฒนา | environment secret `PRODUCTION_DOTENV` (ตอน build + migrate/seed/backup) + `.env` บน VPS (ตอนรัน) + checkout แยกบนเครื่องเราสำหรับ migrate/seed |
| E2E | Playwright กับ `pnpm dev` + workspace ทดสอบใน DB dev | ไม่รัน |

**region สำคัญกว่าสเปกเครื่อง** — 1 request ยิง DB หลายรอบ: dev จากไทยไป Sydney ~190–300 ms ต่อรอบ (สาเหตุที่ E2E ช้า) — production
ต้องวาง VPS กับ Supabase ใน region เดียวกัน

## 3. เส้นทางของ request

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as Caddy
    participant W as web-1/web-2
    participant A as Supabase Auth
    participant P as Postgres (pooler :6543)

    B->>C: HTTPS GET /billing
    C->>W: HTTP (round-robin)
    W->>A: proxy.ts — getUser() (refresh session cookie)
    alt ไม่มี session
        W-->>B: 307 → /signin
    end
    W->>P: Server Component เรียก server action
    Note over W: withTrace → getAuthorizedActionContext()<br/>(user → workspace จาก cookie → permission → tenant ไม่หมดอายุ)<br/>→ zod → UseCase → Orchestrator → Repository
    P-->>W: ข้อมูล
    W-->>B: HTML (RSC) + security headers
```

- **`proxy.ts`** (Next middleware) ทุก path ยกเว้น static: refresh session ของ Supabase และ redirect คนที่ไม่ login ไป `/signin` — path ที่ไม่ต้อง
  login: `/signin`, `/signup`, `/forgot-password`, `/reset-password`, `/privacy`, `/terms`, `/api/cron/` (route ตรวจ secret เอง)
- **server action** ทุกตัว authorize เองผ่าน `getAuthorizedActionContext(traceId, permission?)` — proxy เป็นแค่ด่านแรก ไม่ใช่ด่านเดียว
- **mutation** → `revalidatePath()` ใน action แล้ว client เรียก `router.refresh()`
- **upload** (≤ 12 MB ต่อ action, Caddy ≤ 15 MB) → server ตรวจชนิดจาก magic bytes + ขนาดต่อ folder → Storage ด้วย service-role key
- **อ่านไฟล์** → signed URL อายุสั้นเสมอ (bucket private ทั้งหมด) และ log ลง `AuditLog` ว่าใครเปิดไฟล์ไหน

## 4. Data layer (Supabase Postgres)

### Postgres schema = domain

`prisma/schema/*.prisma` แยกไฟล์ต่อ domain (Prisma multi-file schema) และแต่ละ domain อยู่ใน Postgres schema ของตัวเอง:

| Postgres schema | domain / ตารางหลัก |
|---|---|
| `tenant` | `Tenant`, `Plan`, `Feature`/`PlanFeature`/`FeatureLimit`, `Menu`, `WorkSpaces`, `TenantPlanPurchase`, `TenantExpiryReminder` |
| `users` | `Profile` (ชื่อ/นามสกุล/เบอร์เข้ารหัส), `Membership`, `Role`, `Permission`, `RolePermission` + `PlatformAdmin` (domain `platformAdmin`) |
| `rooms` | `Room` |
| `billing` | `BillingConfig`, `UtilitySetting`, `CommonExpense`, `Adjustment`, `RoomSubscription`, `SpecialCharge`, `BillingCycle`, `Invoice`, `InvoiceItem`, `Slip`, `PaymentMethod`, `BillingCycleEvent` |
| `meter` | `MeterReading` |
| `logger` | `AuditLog`, `ErrorLog` + ตารางของ domain `auth` (`AuthAttempt`, `PasswordResetAttempt`, `PasswordResetToken`) |

- **ไม่มี relation/FK/join ข้าม domain** — FK ข้าม domain เก็บเป็น scalar + index, ข้อมูลของ domain อื่นได้ผ่าน Public Service เท่านั้น
  (บังคับด้วย `architecture/schemaOwnership.spec.ts`) — ownership ยึดไฟล์ `.prisma` (= domain ของโค้ด) ไม่ใช่ชื่อ Postgres schema — ข้อยกเว้นเดียว `AuditLog → Profile`
- ทุกตารางที่ต้อง scope มี `workSpaceId` ของตัวเอง — กรองได้โดยไม่ join

### การเชื่อมต่อ

| ใช้ทำอะไร | ตัวแปร | ปลายทาง | เหตุผล |
|---|---|---|---|
| runtime ของแอป | `DATABASE_URL` | transaction pooler `:6543` | connection สั้น เหมาะกับหลาย replica — `pg.Pool` + `@prisma/adapter-pg` (`server/share/libs/prisma.ts`) แทรก `traceId` เป็น comment ใน SQL |
| Prisma CLI (migrate/seed/studio) | `DIRECT_URL` | session pooler `:5432` | schema engine ใช้ prepared statement ผ่าน transaction pooler ไม่ได้ |

### การเปลี่ยน schema

- migration สร้างบนเครื่อง dev (`make migrate-create`) → commit → **production รันผ่าน workflow "Migrate Production Database" ด้วยมือ**
  (`status` ก่อน แล้ว `deploy` + `migrate diff --exit-code`) **ก่อน** เปลี่ยน image เสมอ
- กติกา expand → contract: migration ต้องเข้ากันได้กับ image ที่รันอยู่ (คอลัมน์ใหม่ nullable/มี default ก่อน แล้วค่อยบังคับใน release ถัดไป)
- ย้าย model ข้าม Postgres schema ห้ามใช้ SQL ที่ Prisma generate (`DROP`+`CREATE`) — เขียน `ALTER TABLE … SET SCHEMA` เอง

### ข้อมูลส่วนบุคคล

- เข้ารหัส AES-256-GCM: `Profile.firstName/lastName/phone`, `PaymentMethod`/`PlatformPaymentSetting` (ชื่อบัญชี/เลขบัญชี/PromptPay/QR payload), `WorkSpaces.address/mobile/phone` — key ring (`k1` = `PROFILE_PII_ENCRYPTION_KEY` + `PII_ENCRYPTION_KEYS` ตอน rotate), ciphertext `v2.<keyId>.…` (Profile เดิม `v1`) — hash ทุกตัว (log, trial claim, `AuthAttempt.key`/`PasswordResetAttempt.email`) เป็น HMAC ด้วย subkey ที่ derive จาก `k1` ดู `docs/fix/security/encrypt-remaining-pii-f5.md`
  — **key หาย = อ่านชื่อผู้ใช้ทั้งหมดไม่ได้** ต้องเก็บสำเนานอก VPS (A5)
- log ทุกชั้นไม่มีชื่อ/อีเมล/เบอร์/รหัสผ่าน/signed URL (redact อัตโนมัติใน `logging.helper` + architecture test)

## 5. Storage (Supabase)

| bucket | folder | ขนาดสูงสุด | scope ของ path |
|---|---|---|---|
| `avatars` | `avatars` | 2 MB | `actorId` (profile) |
| `workspace` | `logos`, `payment-method` | 2 MB | `workSpaceId` |
| `slips` | `payments` | 10 MB | `workSpaceId` |
| `platFormSlip` | `plan-purchases` | 10 MB | `workSpaceId` |

- private ทั้งหมด — server เป็นคนกำหนด bucket/folder/scope (ไม่รับ path จาก client) และอ่านผ่าน signed URL เท่านั้น
- รับเฉพาะรูป JPEG/PNG/WebP/GIF/HEIC ตรวจจาก byte จริง; นามสกุล/`contentType` ที่เก็บมาจากผลตรวจ ไม่ใช่จาก client
- แอปใช้ `SUPABASE_SERVICE_ROLE_KEY` ฝั่ง server เท่านั้น (ไม่มี `NEXT_PUBLIC_`)

## 6. State, cache และการขยาย

replica ทั้งสองตัวเหมือนกันทุกอย่างและ **ไม่เก็บ state ที่ต้องแชร์** — ทุกอย่างที่ต้องตรงกันอยู่ใน Postgres:

| เรื่อง | อยู่ที่ไหน | ผลกับ 2 replica |
|---|---|---|
| session ผู้ใช้ | cookie (Supabase Auth) | request ไป replica ไหนก็ได้ ไม่ต้อง sticky session |
| workspace ที่เลือก | cookie `active_workspace_id` (ตรวจ membership ทุก request) | เหมือนกัน |
| rate limit (sign-in, ลืมรหัสผ่าน) | ตาราง `AuthAttempt`/`PasswordResetAttempt` | นับรวมทุก replica |
| กันส่งอีเมลเตือนซ้ำ | ตาราง `TenantExpiryReminder` (unique) | job รันซ้ำ/retry ก็ไม่ส่งซ้ำ |
| `unstable_cache` | หน่วยความจำของแต่ละ instance | **ไม่แชร์** — `revalidateTag` ล้างได้แค่ instance ที่รับ request |
| domain event | in-memory event bus (`EVENT_BUS_DRIVER=memory`) | handler รันใน process/request เดียวกับผู้ publish |

**กติกา cache (A2):** cache ได้เฉพาะค่าที่แค่แสดงผลและค้างได้ไม่กี่นาที (workspace profile, billing config บนหน้าจอ, onboarding checklist —
300 วินาที) หรือค่าที่ไม่เคยเปลี่ยน (tenant ของ workspace — 1 วัน) — **ห้าม cache ค่าที่ใช้ตัดสินใจ (guard)** และ Public Service ห้ามห่อ cache
(บังคับด้วย `architecture/publicServiceCache.spec.ts`)

**ขยายแนวนอน:** เพิ่ม replica = เพิ่ม service ใน compose + upstream ใน Caddyfile — ไม่ต้องแก้โค้ด เพราะไม่มี state ในแอป สิ่งที่ต้องคิดก่อนขยายเกิน
เครื่องเดียว: connection ของ pooler, cache ที่ไม่แชร์ (ถ้าต้องการ cache ร่วมจริงต้องเพิ่ม `cacheHandler` กลาง เช่น Redis), และ event bus แบบ
queue (`QueueEventBus` มีจุดเสียบไว้แล้ว ยังไม่ได้ต่อ broker)

## 7. Job ตามเวลา (container `cron`)

```
deploy/cron/crontab ──(02:00 UTC = 09:00 ไทย)──> run-job.sh tenant-expiry-reminder
                    ──(20:00 / 20:15 UTC = 03:00 / 03:15 ไทย)──> run-job.sh log-retention / auth-retention
    └─ wget http://web-1:3000/api/cron/tenant-expiry-reminder  (Authorization: Bearer $CRON_SECRET)
         └─ ไม่ตอบ/ผิดพลาด → ลอง http://web-2:3000/...
              └─ app/api/cron/<job>/route.ts → cronRoute() → UseCase
```

- **container เดียว = แต่ละ job รันครั้งเดียวต่อรอบ** แม้แอปมี 2 replica — ไม่พึ่งบริการภายนอก
- **ปิดจากอินเทอร์เน็ต 2 ชั้น:** Caddy ตอบ `404` ให้ `/api/cron/*` ก่อน proxy และ route เทียบ `CRON_SECRET` แบบ constant-time
- container ได้แค่ `CRON_SECRET` (ไม่ได้ `.env` ทั้งไฟล์) — `entrypoint.sh` เขียน secret ลงไฟล์สิทธิ์ 600 เพราะ busybox `crond` ไม่ส่ง env ให้ job
- job ต้อง **idempotent ด้วยข้อมูล** (รันซ้ำ/fallback ไป web-2 แล้วไม่ทำงานซ้ำ):

| job | domain | ทำอะไร |
|---|---|---|
| `tenant-expiry-reminder` | tenant | อีเมลเตือนแผน/ทดลองใช้หมดอายุ (B5) |
| `log-retention` | logger | ลบ `AuditLog` เกิน 365 วัน, `ErrorLog` เกิน 90 วัน — ทีละ 5,000 แถว สูงสุด 250,000 แถวต่อรอบ (B6) |
| `auth-retention` | auth | ลบ `AuthAttempt`/`PasswordResetAttempt` เกิน 48 ชม., `PasswordResetToken` หมดอายุเกิน 1 วัน (B6) |

- เพิ่ม job ใหม่ = route ใหม่ที่ใช้ `cronRoute()` + 1 บรรทัดใน `crontab` — `architecture/cronEndpoint.spec.ts`
  ตรวจว่าทุก route มีในตาราง และทุกบรรทัดมี route

## 8. Build และ deploy

```mermaid
flowchart LR
    dev[develop] -->|push develop:staging| stg[staging]
    stg -->|PR merge commit| main
    main -->|push| tag[auto-tag.yml<br/>vX.Y.Z + GitHub Release]
    tag -->|workflow_run| check[docker-image.yml: check<br/>pnpm audit high · lint · tsc · unit test]
    check --> build[build-and-push<br/>BuildKit secret = PRODUCTION_DOTENV]
    build --> ghcr[(ghcr.io/&lt;repo&gt;<br/>X.Y.Z · X.Y · sha-xxx · latest)]
    mig[migrate-production.yml<br/>manual: ref=vX.Y.Z, status/deploy] -->|DIRECT_URL| prod[(Supabase production)]
    ghcr -->|docker compose pull<br/>web-1 แล้ว web-2| vps[VPS]
```

- **image:** multi-stage (`deps` → `builder` → `runner`), Node 22 alpine, user ไม่ใช่ root (`nextjs:1001`), `HEALTHCHECK` = `GET /signin`,
  copy email template เอง (Next file tracing ตามไม่เจอ) — ไม่มี Prisma CLI ใน image
- **`.env` ตอน build** ส่งเป็น BuildKit secret ไม่ติดใน layer — จำเป็นเพราะ `envSchema` ตรวจ env ตอน `next build` และค่า `NEXT_PUBLIC_*` ถูกฝังลง
  bundle → **image ผูกกับ environment ของมัน** (สร้าง image แยกต่อ environment)
- **env ผิด = build ล้ม** (B3): `PROFILE_PII_ENCRYPTION_KEY` ต้องเป็น base64 32 bytes (key ring `PII_ENCRYPTION_KEYS`/`PII_ENCRYPTION_KEY_ID` ถ้าตั้งต้องถูกรูปแบบ), `DATABASE_URL` ต้องเป็น Postgres, `CRON_SECRET` ≥ 32 ตัว
- **release:** migration (ถ้ามี) → pull image → เปลี่ยน `web-1` รอ healthy → `web-2` (Caddy ส่ง request ไปตัวที่ยังอยู่ ไม่ล่มทั้งระบบ)
- **rollback:** ตั้ง `IMAGE` เป็น tag ก่อนหน้า ทำแบบ release — DB ไม่ย้อนอัตโนมัติ (จึงต้อง expand → contract)
- CI ไม่รัน integration/E2E (ต้องใช้ DB/browser จริง) — รันบนเครื่องนักพัฒนาก่อน merge

## 9. ความปลอดภัยแต่ละชั้น

| ชั้น | กลไก | อยู่ที่ |
|---|---|---|
| transport | HTTPS อัตโนมัติ, HSTS 1 ปี | Caddy, `next.config.mjs` |
| browser | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `Referrer-Policy`, `Permissions-Policy` (ยังไม่มี CSP เต็ม) | `next.config.mjs` `headers()` |
| edge | ไม่มี session → `/signin`; `/api/cron/*` → 404 จากภายนอก | `proxy.ts`, Caddyfile |
| action | authorize ทุก action: user → membership ของ workspace → permission → tenant ไม่หมดอายุ | `getAuthorizedActionContext()` |
| auth | rate limit sign-in/ลืมรหัสผ่านใน DB, token reset ใช้ครั้งเดียว | `server/auth` |
| ข้อมูล | ไม่ join ข้าม domain, ทุก query scope ด้วย `workSpaceId` จาก context (ไม่รับจาก client), PII เข้ารหัส | `server/*`, architecture tests |
| ไฟล์ | bucket private, signed URL, path กำหนดโดย server, ตรวจชนิด/ขนาดจาก byte จริง | `server/storage` |
| secret | env ตรวจตอน build/เริ่ม, `.env` ไม่ติด image, service-role key ฝั่ง server เท่านั้น, cron ได้แค่ secret ของตัวเอง | `env.schema.ts`, Dockerfile, compose |
| dependency | `pnpm audit --prod --audit-level=high` ก่อน build ทุกครั้ง | `docker-image.yml` |

## 10. Logging และการเฝ้าระวัง

- **stdout ของ container** (Winston JSON + Next) → Docker `json-file` หมุนไฟล์ 10 MB × 3 (`cron` 1 MB × 3) — ดูด้วย `docker compose logs <service>`
- **`AuditLog`** (Postgres, เก็บ 365 วัน) — 1 แถวต่อ mutation/ความล้มเหลว/การเปิดไฟล์ พร้อม `traceId`, actor, ip — read ปกติ log ระดับ debug ไม่ลงตาราง
- **`ErrorLog`** (Postgres, เก็บ 90 วัน) — error พร้อมข้อมูลสำหรับ replay
- `traceId` เดียวกันอยู่ใน response error, log และ comment ของ SQL — ตามรอย request ข้ามทุกชั้นได้
- health check: Docker `HEALTHCHECK` + Caddy `health_uri /signin` ทุก 15 วินาที (ตัดตัวที่ล่มออกจาก rotation)

## 11. จุดเสี่ยง (single point of failure)

| ถ้าล่ม | ผล | มีอะไรรองรับ |
|---|---|---|
| replica 1 ตัว | ไม่กระทบผู้ใช้ | Caddy ส่งไปอีกตัว (`lb_try_duration 5s`, health check) |
| VPS ทั้งเครื่อง | ระบบใช้ไม่ได้ (ข้อมูลไม่หาย — อยู่ Supabase) | ขึ้นเครื่องใหม่จาก image + `.env` ตาม runbook ขั้น 6 — **ยังไม่มีเครื่องสำรอง** |
| Supabase | ระบบใช้ไม่ได้ | backup/PITR ของ Supabase (ต้องเปิดและซ้อม restore — A5) |
| SMTP | อีเมลไม่ออก (ลืมรหัสผ่าน, แจ้งเตือน) — ส่วนอื่นใช้ได้ | อีเมลแบบ best-effort, banner ในแอปยังเตือนหมดอายุ |
| container `cron` | job ไม่รัน | หน้าต่างเวลาของ job เตือนหมดอายุกว้างกว่า 1 วัน รันทันเมื่อกลับมา |
| GitHub/GHCR | release ใหม่ไม่ได้ (ระบบที่รันอยู่ไม่กระทบ) | — |

## 12. ช่องว่างที่รู้แล้ว

| เรื่อง | สถานะ | อ้างอิง |
|---|---|---|
| ไม่มี error tracking / uptime alert — รู้ว่าล่มจากลูกค้า | B4 ยังไม่ทำ | readiness |
| backup + ทดลอง restore + สำเนา key นอกเครื่อง | A5 (ผู้ใช้ตั้งค่า) | runbook ขั้น 1-2 |
| CSP เต็ม (font fontshare, รูปจาก Supabase, analytics, inline script ของ Next) | ยังไม่ทำ ใส่แค่ `frame-ancestors` | `docs/fix/security/b1-b3-hardening.md` |
| `@vercel/analytics` ใน `app/layout.tsx` — ออกแบบมาสำหรับ Vercel; บน VPS ควรตรวจว่าเก็บข้อมูลได้จริงหรือเป็นแค่ request ที่ 404 แล้วตัดสินใจเอาออก/เปลี่ยนเครื่องมือ | ยังไม่ตรวจ | — |
| ไม่มี staging — dev คือ Supabase dev + เครื่องนักพัฒนา | ซ้อม runbook ขั้น 0 กับ project ทดลองแทน | runbook |
| VPS เครื่องเดียว | ยอมรับได้ช่วงเริ่ม — ดูข้อ 11 | `vps-spec-recommendation.md` |
