# Production readiness check (2026-10-03)

> **สถานะ:** ผลการตรวจเท่านั้น — ยังไม่มีโค้ดถูกแก้ (นอกจากแก้บรรทัดสถานะของ doc ที่ค้าง 4 ไฟล์) — แต่ละข้อที่จะแก้ต้องเขียนแผนแยกตาม workflow
> Trace → Plan → Approve → TDD
>
> ทำบน `develop` หลัง merge งานแยก schema (phase 0-6), add-existing-member และ PII-in-logs — ตรวจจากโค้ดจริง/คำสั่งจริงทุกข้อ ไม่อ้างจากความจำหรือ
> doc เก่า

## สรุป

พร้อม**ด้านโค้ดและความถูกต้องของข้อมูล**เกือบทั้งหมด (quality gate ผ่านครบ, tenant isolation และขอบเขต domain บังคับด้วย test) — สิ่งที่ขวาง launch
คือ **dependency ที่มีช่องโหว่**, **cache ที่ไม่แชร์ระหว่าง 2 replica**, **ช่องทางติดต่อตาม PDPA** และ **ขั้นตอน/สำรองข้อมูลของ production** ที่ยังไม่มี

## A. ต้องแก้ก่อน launch

| # | เรื่อง | สิ่งที่พบ | แนวทาง |
|---|---|---|---|
| A1 | ✅ **Next.js / Nodemailer มีช่องโหว่** — แก้แล้ว (`docs/fix/deps/a1-security-upgrades.md`) | `pnpm audit --prod`: 34 รายการ (critical 3, high 13) — `next@16.2.6`: Proxy bypass บน App Router + Turbopack (proxy คือด่าน redirect ไป `/signin`), RCE ใน Image Optimization API/`next/og`, DoS/SSRF ใน Server Actions (แก้ใน ≥16.2.11, critical ใน ≥16.3.6) — `nodemailer@^7`: high หลายรายการ (แก้ใน ≥10.0.6, major) — `postcss`/`sharp` ตาม | อัปเกรด `next` ≥16.3.6 (+ `eslint-config-next`), `nodemailer` ≥10.0.6 แล้วรัน lint/tsc/test/int/E2E/build ใหม่ทั้งหมด — `server actions` อื่นยังเช็คสิทธิ์เองอยู่ (98/103) proxy bypass จึงไม่เปิดข้อมูล แต่ยังต้องอัปเกรด |
| A2 | ✅ **cache ไม่แชร์ระหว่าง 2 replica** — แก้แล้ว: guard อ่านสด ไม่ผ่าน cache (`docs/fix/cache/a2-uncache-guard-reads.md`) | `docker-compose.yml` รัน `web-1`/`web-2` หลัง Caddy round-robin — `unstable_cache` 4 จุด (`workspace-profile`, `billing-config`, `onboarding-checklist`, `workspace-tenant`) ใช้ cache ของแต่ละ instance และ `revalidateTag`/`updateTag` ล้างได้แค่ instance ที่รับ request — ไม่มี `cacheHandler` กลาง → แก้วันตัดรอบที่ web-1 แล้ว request ถัดไปไป web-2 ยังเห็นค่าเก่าได้ถึง 5 นาที **และ guard ของการบันทึกมิเตอร์ใช้ค่านี้** (`MeterRecordCreateOrchestrator` → `billingConfigPublicService` → `CachedBillingConfigReader`) | เลือก 1 ใน: (1) cache handler กลาง (Redis) — ถูกต้องที่สุด ต้องเพิ่ม container, (2) ไม่ cache การอ่านที่ guard ใช้ (billing config) เหลือ cache เฉพาะหน้าจอที่ค้าง 5 นาทีได้, (3) launch ด้วย 1 replica ก่อน — `workspace-tenant` (tenantId ของ workspace ไม่เคยเปลี่ยน) ไม่เป็นปัญหา |
| A3 | ✅ **ช่องทางติดต่อตาม PDPA** — แก้แล้ว (2026-10-06): ผู้ควบคุมข้อมูล นายภัทระ เคียนทอง (แบรนด์ CodeNormal), อีเมล admin@codenormal.com (ไม่มี LINE) ใน `/privacy` ข้อ 9 และ `/terms` ข้อ 10 + ระยะเวลาเก็บข้อมูลจาก B6/C2 ใน `/privacy` ข้อ 7 | `/privacy` (ข้อ 9) และ `/terms` (ข้อ 10) เขียนว่า "ติดต่อทีมสนับสนุน…ผ่านช่องทางที่ระบุไว้ในระบบ" แต่**ไม่มีอีเมล/ช่องทางจริง** และไม่มีชื่อผู้ควบคุมข้อมูล — การใช้สิทธิ์ลบ/เข้าถึงข้อมูลทำผ่านการติดต่อเท่านั้น (ไม่มี self-service) | ใส่ผู้ควบคุมข้อมูล + อีเมล/LINE จริงในทั้งสองหน้า |
| A4 | ✅ **ขั้นตอนขึ้น production ครั้งแรก (runbook)** — เขียนแล้ว: `docs/deploy/production-runbook.md` (ยังต้องซ้อมขั้น 0) | ไม่มีเอกสาร — pipeline build image อย่างเดียว ไม่รัน migration — ต้องรู้ลำดับ: `prisma migrate deploy` กับ `DIRECT_URL`, seed ครั้งแรก (`prisma/seed.ts` role/permission/feature/plan/menu), `prisma/seed-platform-admin.ts`, ตั้งค่า Supabase (Site URL, SMTP, การยืนยันอีเมล, bucket ทั้ง 4 — `avatars`/`workspace`/`slips`/`platFormSlip` — แบบ private), สร้าง `PROFILE_PII_ENCRYPTION_KEY` | เขียน `docs/deploy/production-runbook.md` |
| A5 | **สำรองข้อมูล + key** | ไม่มีแผน backup/restore — และ `PROFILE_PII_ENCRYPTION_KEY` ใช้เข้ารหัสชื่อ/นามสกุลใน DB และ derive key ของ hash ใน log: **key หาย = อ่านชื่อผู้ใช้ทั้งหมดไม่ได้** | Supabase แผนที่มี daily backup/PITR + ทดลอง restore 1 ครั้ง + เก็บ key ไว้นอกเครื่อง (password manager) แยกจาก `.env` |

## B. ควรแก้เร็ว (ก่อนลูกค้าเยอะ)

| # | เรื่อง | สิ่งที่พบ | แนวทาง |
|---|---|---|---|
| B1 | ✅ **ตรวจไฟล์ upload ฝั่ง server** — แก้แล้ว: ชนิดจาก magic bytes + ขนาดต่อ folder (`docs/fix/security/b1-b3-hardening.md`) | `storageUploadSchema` ตรวจแค่ว่าเป็น `File` + bucket/folder ที่อนุญาต — ขนาด/ชนิดตรวจเฉพาะฝั่ง browser (`MAX_AVATAR_SIZE_MB`, `accept="image/*"`) — server รับได้ทุกชนิดถึง 12 MB | allowlist MIME (+ ตรวจ magic bytes) และขนาดต่อ folder ใน `StorageUploadOrchestrator` |
| B2 | ✅ **Security headers** — แก้แล้ว: `headers()` ใน `next.config.mjs` (ยังไม่มี CSP เต็ม) (`docs/fix/security/b1-b3-hardening.md`) | ไม่มีทั้งใน `next.config.mjs`, proxy และ Caddy (ไม่มี HSTS, `X-Content-Type-Options`, `frame-ancestors`/`X-Frame-Options`, `Referrer-Policy`) | เพิ่มใน Caddyfile หรือ `headers()` ของ Next |
| B3 | ✅ **ตรวจ env ตอนเริ่ม** — แก้แล้ว: `envSchema` ตรวจ `PROFILE_PII_ENCRYPTION_KEY` + `DATABASE_URL` (`docs/fix/security/b1-b3-hardening.md`) | `envDto` (zod) ไม่ครอบ `PROFILE_PII_ENCRYPTION_KEY` และ `DATABASE_URL` — key ผิด/หายจะพังตอนเขียน profile ครั้งแรก ไม่ใช่ตอน deploy | เพิ่มเข้า schema (key ต้องเป็น base64 32 bytes) |
| B4 | ✅ **Monitoring/alert** — ตัดสินใจ (2026-10-06): ยังไม่ใช้ Sentry เก็บ error ใน DB + อีเมลสรุป error ประจำวัน (`docs/feature/logger/error-digest-email.md`) — อนาคตเปิด ticket อัตโนมัติ — uptime check ภายนอก (UptimeRobot ฯลฯ) ผู้ใช้ตั้งเอง | log มีแค่ json-file ของ container (10 MB × 3 แล้วหมุนทิ้ง) + `AuditLog` — ไม่มี error tracking/uptime alert | Sentry (หรือเทียบเท่า) + uptime monitor ที่ `/signin` |
| B5 | ✅ **อีเมลเตือนก่อนแผนหมด** — implement แล้ว: job รายวันผ่าน container `cron` + กันส่งซ้ำด้วย `TenantExpiryReminder` (`docs/feature/tenant/plan-expiry-reminder-email.md`) — ยังต้องทดสอบ container ด้วย Docker | `docs/feature/tenant/plan-expiry-reminder-email.md` ยังเป็นดราฟต์ — gating ตอนหมดอายุ implement แล้ว แต่ลูกค้าไม่ได้รับการเตือนล่วงหน้า | implement ตามแผนที่มี |
| B6 | ✅ **`AuditLog` โตไม่จำกัด** — แก้แล้ว: job รายวันลบ `AuditLog` >365 วัน, `ErrorLog` >90 วัน และข้อมูลชั่วคราวของ auth (`docs/feature/logger/b6-data-retention.md`) | ทุก mutation/ความล้มเหลว = 1 แถว ไม่มี retention | กำหนดอายุเก็บ + job ลบ/ย้าย |
| B7 | ✅ **E2E ของบิล** — แก้แล้ว: มิเตอร์ → สร้าง Invoice → เผยแพร่ → ยืนยันชำระ ใน workspace `E2E Billing` ที่ reset ทุกรัน (`docs/fix/e2e/b7-billing-e2e.md`) | E2E ครอบแค่หน้า meter-record และ profile — flow ที่เกี่ยวกับเงิน (generate → publish → mark paid) มีแค่ unit/integration | E2E happy path ของบิล 1 ชุด |

## C. ต้องตัดสินใจ

| # | คำถาม | ข้อมูล |
|---|---|---|
| C1 | ✅ **บังคับยืนยันอีเมลตอนสมัครไหม** — ตัดสินใจ: บังคับ (2026-10-05), implement แล้ว (`docs/feature/auth/email-confirmation-and-trial-block.md`) — เหลือตั้งค่า Supabase | `signUpWithEmail` ใช้ `supabase.auth.signUp` — การยืนยันขึ้นกับ setting "Confirm email" ใน Supabase dashboard — หน้า `/verify-email/[token]` เป็น "Coming Soon" และไม่อยู่ใน path สาธารณะของ proxy, `VerifyEmailUseCase` ไม่มีหน้าเรียก — branch `feature/auth/block-repeat-signups` (กันสมัคร trial ซ้ำ) อิงอีเมลที่ยืนยันแล้ว |
| C2 | ✅ **branch กันสมัคร trial ซ้ำ** — ตัดสินใจ: เปิดตอน launch ทำใหม่บน develop พร้อม C1 (branch เก่า superseded) | ตั้งใจเก็บไว้จนมีลูกค้าจริง — launch คือจังหวะนั้น ต้องทำ migrate/backfill/manual ที่ค้างตาม memory |
| C3 | ✅ **หน้า landing** — ตัดสินใจ (2026-10-05): ทำเป็น project แยก ไม่แตะแอปนี้ (ลิงก์ไป `/signup`) | ทุก path ที่ไม่ใช่ auth/legal ถูก redirect ไป `/signin` — `docs/feature/marketing/landing-page.md` ยังเป็นดราฟต์ — ต้องมีถ้าจะหาลูกค้าจากเว็บนี้ (หรือใช้เว็บแยก) |
| C4 | A2 เลือกทางไหน | Redis / ไม่ cache ค่าที่ guard ใช้ / 1 replica |

## D. ตรวจแล้วผ่าน

- **Quality gate:** `pnpm build` (production) ผ่านไม่มี warning, `pnpm lint` 0 error, `tsc --noEmit` 0 error, `pnpm test` 2163, `pnpm test:int` 39, E2E 13 ผ่าน —
  CI (`docker-image.yml`) รัน lint + tsc + unit ก่อน build/push image
- **Container:** standalone multi-stage, user non-root (`nextjs`), healthcheck, จำกัด memory/CPU — Caddy ทำ HTTPS อัตโนมัติ + จำกัด body 15 MB
- **Authorization:** server action 98/103 ใช้ `getAuthorizedActionContext`/`getPlatformAdminContext` — 5 ตัวที่เหลือตั้งใจเป็นสาธารณะ (sign-in, forgot/reset
  password, verify, platform admin status ที่เช็คเอง) — sign-up ตั้ง audit context เองโดยตั้งใจ
- **Rate limit:** sign-in/sign-up (เก็บใน DB จึงใช้ได้ข้าม replica), forgot-password มีเพดานจำนวนครั้ง
- **Tenant isolation / ขอบเขต domain:** audit tenant leak ปิดครบ, ไม่มีการข้าม domain ระดับข้อมูล (test บังคับ ไม่มี baseline)
- **ข้อมูลส่วนบุคคล:** ชื่อ/นามสกุลเข้ารหัสใน DB, log ไม่มี PII (บังคับด้วย test) และ Next.js ไม่ log argument ของ server action แล้ว
- **แผนหมดอายุ:** app-wide EXPIRED gating implement แล้ว (`AuthorizeOrchestrator` บล็อก mutation ที่ผูก feature)
- **secret:** `SUPABASE_SERVICE_ROLE_KEY` ใช้ฝั่ง server เท่านั้น (ไม่มี `NEXT_PUBLIC_`)

## E. doc ที่สถานะค้าง (แก้แล้วในรอบนี้)

ตรวจจากโค้ดแล้วว่า implement แล้วทั้งหมด แต่บรรทัดสถานะยังเป็น "ดราฟต์":
`docs/feature/billing/edit-invoice-adjustment.md`, `edit-invoice-special-charge.md`, `edit-invoice-room-subscription.md`,
`docs/feature/auth/forgot-password.md` — ส่วน `docs/feature/users/navbar-profile.md` (ดราฟต์) ยังไม่ได้ตรวจลึก

## ลำดับที่แนะนำ

1. A1 (อัปเกรด dependency) — เล็กสุด เสี่ยงสุด
2. A2 ตามที่เลือกใน C4
3. A3 + A4 + A5 (เอกสาร/ตั้งค่า ไม่ใช่โค้ดเป็นหลัก)
4. B3 + B2 + B1 (เล็ก ทำรวมได้)
5. B4, B5, B7 ก่อนลูกค้าเยอะ — B6 ทำเมื่อ `AuditLog` เริ่มใหญ่
