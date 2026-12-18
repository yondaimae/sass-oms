# A1: อัปเกรด dependency ที่มีช่องโหว่ (Next.js, Nodemailer, PostCSS, sharp)

> **สถานะ:** ✅ Implemented (2026-10-03) — เหลือ manual verification + review ของผู้ใช้ก่อน commit — branch `fix/deps/a1-security-upgrades` แตกจาก `develop`
>
> ที่มา: ข้อ A1 ของ `docs/release/production-readiness-2026-10-03.md`

## บริบท/ปัญหา

`pnpm audit --prod` (2026-10-03): 34 รายการ — critical 3, high 13, moderate 17, low 1 — มาจาก 4 package:

| package | ตอนนี้ | advisory ที่เกี่ยวกับแอปนี้ | แก้ใน |
|---|---|---|---|
| `next` | `16.2.6` (pin) | Proxy bypass บน App Router + Turbopack (`proxy.ts` คือด่าน redirect ไป `/signin`), RCE ใน Image Optimization API (AVIF) และ `next/og`, DoS ใน Server Actions, SSRF ใน Server Actions/rewrites, cache confusion ของ response ที่มี body, เปิดเผย endpoint ของ Server Function | ≥16.2.11 (critical ≥16.3.6) |
| `nodemailer` | `^7.0.11` | high: `raw` ข้าม `disableFileAccess`, ReDoS ใน addressparser — moderate: CRLF/SMTP command injection, ข้าม allow-list โดเมนผู้รับ ฯลฯ | ≥10.0.6 |
| `postcss` | `8.5.10` (pin, dev dep ที่ build ใช้) | high: อ่านไฟล์โดยพลการจาก input ที่ควบคุมได้ | ≥8.5.12 |
| `sharp` | `0.34.5` (ผ่าน `next`) | high: libvips CVE | ≥0.35.0 (`next@16.3.8` ใช้ `^0.35.4`) |

ผลกระทบจริงตอนนี้: server action 98/103 เช็คสิทธิ์เองผ่าน `getAuthorizedActionContext` proxy bypass จึงไม่เปิดข้อมูล แต่ไม่ควรขึ้น production ทั้งที่มี
advisory ระดับ critical/high ค้าง

**ตรวจ breaking change แล้ว (จาก CHANGELOG ใน package จริง ไม่ใช่ความจำ):**

- **Nodemailer 8 → 10** (แอปใช้ที่เดียว: `server/share/email/infrastructure/repository/nodemailer.repository.ts` — SMTP transport host/port/auth +
  `sendMail({from, to, subject, replyTo, html})` ผ่าน `after()`):
  - v8: เปลี่ยนชื่อ error code `NoAuth` → `ENOAUTH` — แอปไม่เช็ค code นี้
  - v9: ตรวจ TLS certificate ตอนดึง remote content (attachment URL/OAuth2/proxy) — แอปไม่ใช้
  - v10: ต้อง Node ≥20 — Docker (`node:22-alpine`) และ CI (`node-version: 22`) ผ่าน — ย้ายเป็น TypeScript แต่ `exports` ไม่มี `types` จึงยังใช้
    `@types/nodemailer` (changelog ระบุว่าคง layout ของ `@types` ไว้) → อัปเกรดเป็น `@types/nodemailer@8`
- **Next 16.2 → 16.3** (minor): API ที่แอปใช้ยังอยู่ครบใน 16.3.8 — `unstable_cache`/`revalidateTag`/`updateTag` (`next/cache`), `after`
  (`next/server`), `logging.serverFunctions` (config schema), engines `node >=20.9.0` — `eslint-config-next` ไม่มีใน package.json (ไม่ต้องอัปเกรดคู่)
- **ไม่มี test คุม 2 จุดที่เสี่ยงที่สุดของการอัปเกรดนี้:** ไม่มี spec ของ `NodemailerRepository` และของ `updateSession()`
  (`server/share/libs/supabase/proxy.ts` — กติกา redirect ทั้งหมด)
- **ไม่มีอะไรกันไม่ให้ช่องโหว่กลับมา:** CI (`.github/workflows/docker-image.yml`) รัน lint/tsc/unit แต่ไม่รัน audit

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| version | `next` **16.3.8** (patch ล่าสุดของ 16.3 — pin แบบเดิม), `nodemailer` **^10.0.13**, `@types/nodemailer` **^8**, `postcss` **8.5.28** (pin แบบเดิม) — `sharp` ตาม `next` |
| test ก่อนอัปเกรด | เขียน spec คุมพฤติกรรมเดิมของ email sender และ proxy **ก่อน** อัปเกรด (ต้องเขียวกับ version เดิม) แล้วอัปเกรด → ต้องยังเขียว — เป็น characterization test ไม่ใช่ red → green (ไม่มีพฤติกรรมใหม่) |
| กันกลับมา | CI รัน `pnpm audit --prod --audit-level=high` ก่อน build image — ล้มถ้ามี high/critical |
| moderate ที่เหลือ | ไม่บล็อก (ตั้ง `--audit-level=high`) — ถ้ายังเหลือหลังอัปเกรดจะบันทึกไว้ใน doc นี้ |

## แนวทางแก้ไข

1. spec ใหม่ (เขียวกับ version เดิมก่อน):
   - `server/share/email/infrastructure/repository/nodemailer.repository.spec.ts` (mock `nodemailer` + `next/server`)
   - `server/share/libs/supabase/proxy.spec.ts` (mock `@supabase/ssr`)
2. `package.json`: อัปเกรดตามตาราง → `pnpm install` (lockfile เปลี่ยน)
3. แก้โค้ดถ้า type/API เปลี่ยน (คาดว่าไม่ต้อง)
4. `.github/workflows/docker-image.yml` job `check`: เพิ่ม step `pnpm audit --prod --audit-level=high` ก่อน lint

## Tests

### Business rule tests

- **Rule A — อีเมลยังส่งออกด้วยค่าเดิม** (`nodemailer.repository.spec.ts`):
  `it('sends through the SMTP server, port and account from the environment')`,
  `it('sends from the organisation name and address with reply-to, subject and HTML body')`,
  `it('hands the send to after() so the request does not wait for SMTP')`
- **Rule B — ด่าน login ยังทำงานเหมือนเดิม** (`proxy.spec.ts`):
  `it('sends a signed-out visitor of a protected page to /signin')`,
  `it.each(['/signin', '/signup', '/forgot-password', '/reset-password/x', '/privacy', '/terms'])('lets a signed-out visitor open %s')`,
  `it('sends a signed-in user away from /signin to /')`, `it('lets a signed-in user through and keeps the refreshed session cookies')`
- **Rule C — ไม่มีช่องโหว่ระดับ high/critical ใน dependency ที่ใช้ production** — `pnpm audit --prod --audit-level=high` ผ่าน (ใน CI + Verification)
- **Rule D — พฤติกรรมเดิมทั้งหมดยังทำงาน** — `pnpm test`/`test:int`/`test:e2e`/`build` ผ่านหลังอัปเกรด (รวม test ของ cache decorator และ
  `logging.serverFunctions` ที่อิง API ของ Next)

### Wiring/plumbing tests

- workflow มี step audit ก่อน lint (ตรวจด้วยการอ่านไฟล์ใน review — ไม่ต้องมี unit test)

## Verification

1. ก่อนอัปเกรด: spec ใหม่เขียว
2. หลังอัปเกรด: `pnpm audit --prod --audit-level=high` ผ่าน, `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e`
   (warm `pnpm dev` ก่อน)
3. Manual: ส่งอีเมลจริง 1 ฉบับ (ลืมรหัสผ่าน หรือเชิญผู้ใช้) ถึงกล่องจดหมาย, เปิดหน้า protected ตอนยังไม่ login → ไป `/signin`, login แล้วเข้า `/signin`
   → ไป `/`, อัปโหลดสลิป/โลโก้ (body ใหญ่ผ่าน server action) ยังทำงาน

## ผลการ implement

- **ก่อนอัปเกรด:** spec ใหม่ 2 ไฟล์เขียวกับ version เดิม — `nodemailer.repository.spec.ts` 4 test, `proxy.spec.ts` 9 test (ล็อกพฤติกรรมเดิม)
- **อัปเกรด:** `next` 16.2.6 → **16.3.8**, `nodemailer` ^7.0.11 → **^10.0.13**, `@types/nodemailer` ^7 → **^8.0.2**, `postcss` 8.5.10 → **8.5.28**,
  `sharp` 0.34.5 → **0.35.4** (ผ่าน next) — ไม่ต้องแก้โค้ดของแอปเลย (แก้แค่ type ของ mock ใน spec ใหม่)
- **CI:** `.github/workflows/docker-image.yml` job `check` เพิ่ม step `Security audit` (`pnpm audit --prod --audit-level=high`) ก่อน lint

**ผล:** `pnpm audit --prod` → **No known vulnerabilities found** (เดิม 34 รายการ), `tsc --noEmit` 0 error, `pnpm lint` 0 error, `pnpm test` 384 files /
2176 tests, `pnpm test:int` 39/39, `pnpm build` ผ่าน (Next.js 16.3.8 Turbopack ไม่มี warning), `pnpm test:e2e` 13 passed, 1 skipped

**สิ่งที่เจอระหว่าง verify:**
- **E2E รอบแรกล้ม 1 test** (`prev reading inputs are editable…` หมดเวลา 30s ใน `beforeEach` ตอนรอ `networkidle`) ทั้ง run ใช้ 9.1 นาที — รันซ้ำ
  (DB round trip ~190ms) ผ่านครบใน 4.6 นาที ไม่ซ้ำ — dev server log `Error: The destination stream closed early.` 2-3 ครั้งต่อรอบ (Next log เมื่อ browser
  ยกเลิก response ที่กำลัง stream ตอน test เปลี่ยนหน้า — test ผ่านทั้งหมด) **ยังไม่ได้เทียบว่า 16.2.6 log ข้อความนี้ด้วยหรือไม่**
- **Next 16.3 เขียน block "nextjs-agent-rules" ลง `CLAUDE.md` เอง** ตอน `next dev` ตรวจเจอว่ารันโดย AI agent
  (`node_modules/next/dist/server/lib/generate-agent-files.js` — เงื่อนไข `getAgentName() !== null`, ไม่มี config ปิด) และเขียนซ้ำทุกครั้งถ้าถูกลบ —
  ไม่ได้ใส่ไว้ใน commit นี้ รอผู้ใช้ตัดสินใจ (commit ไว้ หรือปล่อยเป็นไฟล์แก้ค้างเฉพาะตอน agent รัน dev)

**ยังเหลือ:** manual (Verification ข้อ 3) — ผู้ใช้

