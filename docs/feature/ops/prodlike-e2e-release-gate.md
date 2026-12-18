# Prod-like local Docker + E2E เป็น release gate

> **สถานะ:** ✅ Implemented (2026-11-19) — `REF=develop` fail, branch นี้ pass (ผลในหัวข้อ "ผลการพิสูจน์") — รอ review ของผู้ใช้ก่อน commit
> (approve 2026-11-19 พร้อมเงื่อนไข: header ปิดเป็นค่าเริ่มต้น + test ยืนยัน, ไม่มีอีเมลจริงจาก profile นี้ → Mailpit)
>
> ที่มา: incident 2026-11-19 (`docs/fix/cache/onboarding-checklist-stale-across-replicas.md`) — บั๊กเกิดเฉพาะ prod (2 replica) และการแก้บน branch
> `fix/cache/onboarding-checklist-stale-across-replicas` ผ่าน gate แค่บน `pnpm dev` และ production build โปรเซสเดียว — **ยังไม่ถือว่าเสร็จจนกว่า E2E
> บน profile นี้จะ fail กับ `develop` และ pass กับ branch นี้**

## บริบท/ปัญหา

- `pnpm test:e2e` รันกับ `pnpm dev` (โปรเซสเดียว, cache เดียว, `Cache-Control` ต่างจาก prod) และ staging อยู่บน Vercel (data cache แชร์ทุก function)
  → ไม่มีที่ไหนจำลอง "2 replica หลัง Caddy round_robin ที่ cache แยกกัน" ได้ บั๊กจึงหลุดถึง prod
- **มี setup ใกล้เคียงอยู่แล้ว:** `scripts/local-docker.sh` (`make docker-local*`) รัน `docker-compose.yml` + `Dockerfile` + `deploy/Caddyfile` **ไฟล์เดียวกับ prod**
  (2 replica, `lb_policy round_robin`, `next build` → `node server.js` ใน image) บน Docker Desktop ต่อ Supabase ตาม `.env` — แต่ไม่มี E2E รันกับมัน และ
  `e2e/global-setup.ts` hardcode `http://localhost:3000` (บรรทัด 28, 93, 100, 121) จึงชี้ไปที่ `pnpm dev` เสมอ
- ไม่ต้องสร้าง compose profile ใหม่ — **ใช้ compose ของ prod ตรงๆ** คือ parity สูงสุด (ไม่มีไฟล์ที่สองให้ drift) เพิ่มแค่ส่วนที่ขาด: E2E, baseline จาก ref อื่น, คำสั่งเดียว

## ตาราง parity

| | **Production (VPS)** | **Prod-like local (profile นี้)** | `pnpm dev` (E2E เดิม) | Staging (Vercel) |
|---|---|---|---|---|
| web replica | 2 (`web-1`, `web-2`) | **2 — compose เดียวกัน** | 1 โปรเซส | serverless หลาย instance |
| Load balancer | Caddy `caddy:2-alpine`, `deploy/Caddyfile`, `lb_policy round_robin` | **Caddy ไฟล์เดียวกัน, round_robin** | ไม่มี | Vercel edge |
| ด้านหน้า | Cloudflare proxy (trusted proxies, CF-Connecting-IP) | ไม่มี — ต่อ Caddy ตรง (`client_ip` = IP ของ Docker) | ไม่มี | Vercel |
| HTTPS | Let's Encrypt (`DOMAIN=dorm.codenormal.com`) | Caddy internal CA (`DOMAIN=localhost`) — Playwright `ignoreHTTPSErrors` | http | Vercel |
| Build | `next build` ใน `Dockerfile` (CI, GitHub Actions) → `node server.js` | **`Dockerfile` เดียวกัน** build บนเครื่อง → `node server.js` | `next dev` (Turbopack dev) | `next build` ของ Vercel |
| Node | `node:22-alpine` ณ วันที่ CI build | `node:22-alpine` ณ วันที่ build บนเครื่อง (patch อาจต่าง — ดู "ช่องว่าง") | เครื่อง dev (v25.2.1) | Vercel 22.x |
| Postgres / DB | Supabase **production** (17.x — ยืนยันใน dashboard; backup ใช้ `pg_dump` 17 ได้) | Supabase **dev** ตาม `.env` (17.6) | Supabase dev | Supabase staging |
| Cache ของ Next | `unstable_cache` แยกต่อ container, ไม่มี `cacheHandler` | **เหมือน prod** | ก้อนเดียว | data cache แชร์ |
| `Cache-Control` หน้า login | `private, no-cache, no-store, max-age=0, must-revalidate` | **เหมือน prod** | `no-store` | Vercel |
| env | ชื่อเดียวกันทั้งหมด (`docker-compose.yml` `env_file: .env`), ค่าเป็นของ production: `DATABASE_URL`/`DIRECT_URL`, `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_BASE_URL` (ฝังตอน build), `EMAIL_*`, `PROFILE_PII_ENCRYPTION_KEY`, `CRON_SECRET`, `IMAGE`, `DOMAIN` | ชื่อเดียวกัน ค่าจาก `.env` dev, `IMAGE=dorm-web:local`, `DOMAIN=localhost` | `.env` dev | env ของ Vercel |
| `NODE_ENV` | production | **production** | development | production |
| Cron | container `cron` (busybox crond, `deploy/cron/crontab`, UTC) เรียก web-1 → web-2 | **container เดียวกัน** — ทำงานตามเวลาจริงกับ DB dev ระหว่างที่ stack เปิดอยู่ | ไม่มี | ไม่มี |
| Email (แอป/cron) | SMTP production (ลูกค้าจริง) | **Mailpit ในเครื่อง** (`EMAIL_SERVER=mailpit:1025` ใน override) — ไม่มีอีเมลจริงออก, ดูที่ http://localhost:8025 | SMTP dev | SMTP staging |
| Email (Supabase Auth) | SMTP ของ Supabase production | SMTP ของ Supabase dev — spec ใน profile นี้ไม่เรียก flow ที่ส่งอีเมล auth (สมัคร/ลืมรหัสผ่าน) | Supabase dev | Supabase staging |
| File storage | Supabase Storage production | Supabase Storage dev | Supabase Storage dev | Supabase Storage staging |
| Resource | `mem_limit 768m`, `cpus 1.0` ต่อ web (compose) | **ค่าเดียวกัน** (CPU ของ Mac เร็วกว่า droplet) | ไม่จำกัด | Vercel |
| Deploy | `make release` ทีละ replica | `docker compose up -d` พร้อมกัน | — | auto |

### ช่องว่างที่ยอมรับ (บันทึกไว้ ไม่แก้ในงานนี้)

- **DB คนละ project** (dev แทน prod) — ตั้งใจ: ห้ามแตะข้อมูล prod; schema ต้อง migrate ให้ทันก่อน (user รัน `make migrate`)
- **ไม่มี Cloudflare** — พฤติกรรม cache ของ Cloudflare/`client_ip` จาก CF ไม่ถูกทดสอบ (แอปไม่พึ่ง CF cache สำหรับ HTML)
- **`node:22-alpine` เป็น tag ลอย** — CI กับเครื่องอาจได้ patch ต่างกัน → **follow-up แยก (ไม่ทำใน branch นี้):** pin `node:22-alpine@sha256:…` ใน `Dockerfile`
  (แตะ prod image — ทำผ่าน release ปกติ)
- **`NEXT_PUBLIC_BASE_URL` ฝังตอน build** จาก `.env` dev — ลิงก์ในอีเมลชี้ dev

## แนวทางแก้ไข

### 1. Playwright รันกับ base URL ใดก็ได้

- `e2e/global-setup.ts`: ใช้ `baseURL` จาก config (`E2E_BASE_URL`) แทน `http://localhost:3000` ทั้ง 4 จุด + `ignoreHTTPSErrors` เมื่อเป็น https
- `playwright.prodlike.config.ts` (ใหม่): `baseURL: https://localhost`, `ignoreHTTPSErrors: true`, **ไม่มี `webServer`** (ไม่เปิด `pnpm dev`), `storageState` แยก
  (`e2e/.auth/prodlike-user.json`), project `prodlike` (`e2e/prodlike/**`) แล้ว project `signout` (`signOutBack.e2e-spec.ts`) `dependencies: ['prodlike']`
- `playwright.config.ts` เดิมไม่เปลี่ยนพฤติกรรม (dev)

### 2. Workspace ทดสอบแยก "E2E Replicas"

- spec ต้องเริ่มจาก state ที่รู้แน่ (ขั้น onboarding ยังไม่ครบ 1 ขั้น, วันตัดรอบยังไม่ถูกล็อก — `billingConfigUpdate` ล็อกเมื่อมีรอบบิลแล้ว
  `BillingConfigCutoffDayLockedError`) → ใช้ workspace แยกใน tenant ของบัญชี E2E แบบเดียวกับ "E2E Billing" (`e2e/support/billingWorkspace.ts`)
- `e2e/support/replicasWorkspace.ts` (ใหม่): resolve + guard (ชื่อ + tenant หลัก + เป็นสมาชิก — แบบ `billingWorkspaceGuard`) + `reset()` ใน `beforeAll`:
  ข้อมูลหอพักครบ, ค่าส่วนกลาง/สาธารณูปโภค/รอบบิล (วันตัดรอบ = 25)/ห้อง ครบ, **ช่องทางชำระเงิน = ไม่มี** (ขั้นที่ spec จะทำ), ไม่มีรอบบิล
- สร้าง workspace: เพิ่มเข้า `prisma/seed-e2e-workspace.ts` (idempotent, **user รันเอง** ครั้งเดียว) — spec ไม่สร้าง workspace เอง
- spec สลับ active workspace ด้วย cookie แบบที่ billing E2E ทำ

### 3. E2E specs (`e2e/prodlike/*.e2e-spec.ts`)

หลักการเดียวกันทุกข้อ: **อุ่น cache ทั้ง 2 replica ก่อนเปลี่ยนค่า** (โหลดหน้า ≥ 4 ครั้งให้ round_robin กระจายไปทั้ง web-1/web-2 — บน `develop` ทั้งคู่จะถือค่าเก่า)
→ เปลี่ยนค่าผ่าน UI → reload 10 ครั้ง ตรวจทุกครั้ง (ไม่ใช่แค่ครั้งสุดท้าย) — ทุก spec ต้องยืนยันด้วยว่าเห็น**ทั้ง 2 replica** ระหว่าง reload (ข้อ 5) ไม่งั้น pass
อาจเป็นเพราะโชคดีไปตัวเดียว

### 4. Baseline จาก ref อื่น + คำสั่งเดียว

- `scripts/e2e-prodlike.sh` + `make e2e-prodlike [REF=<git ref>] [KEEP=1]`:
  1. ตรวจ Docker, port 80/443 ว่าง, `.env` (ใช้ `check` ของ `scripts/local-docker.sh`)
  2. build image: ไม่มี `REF` = working tree ปัจจุบัน (`dorm-web:prodlike`); มี `REF` = `git worktree add --detach` ของ ref นั้นใน temp dir แล้ว `docker build` จาก
     worktree (`dorm-web:prodlike-<sha>`) → ลบ worktree
  3. `IMAGE=<tag> DOMAIN=localhost docker compose up -d` ด้วย compose/Caddyfile **ของ working tree** (เหมือนกันทุก ref ที่ยังไม่แก้ deploy/) → รอ `https://localhost/signin` = 200
  4. `pnpm exec playwright test -c playwright.prodlike.config.ts`
  5. `docker compose down` (เว้น `KEEP=1`) — exit code = ผลของ Playwright
- **ไม่ migrate/seed/แก้ DB** — ใช้ DB dev ตามที่ migrate ไว้แล้ว (`make docker-local` เดิมยังมีขั้น migrate/seed ให้ user รันเอง)
- ใช้ port 80/443 เดียวกับ `make docker-local` — รันพร้อมกันไม่ได้ (script ตรวจให้)

### 5. ยืนยันว่า round_robin กระจายจริง (ไม่แตะ Caddyfile ของ prod)

- spec นับว่า reload 10 ครั้งไปถึง replica ไหนบ้าง: อ่าน `docker compose logs web-1 web-2` ไม่ได้จาก browser → ใช้ **access log ของ Caddy ไม่ได้** (prod Caddyfile ไม่เปิด)
  → เพิ่ม response header `X-Served-By` (`server/share/libs/replicaHeader.ts`, เรียกใน `updateSession` ของ proxy ทุก response รวม redirect)
  **เฉพาะเมื่อ env `EXPOSE_REPLICA_HEADER` เป็น `"1"` เท่านั้น** (ค่าอื่น/ไม่ตั้ง = ไม่ส่ง) ค่า = `REPLICA_NAME` (`web-1`/`web-2` ตั้งใน override — ชัดกว่า
  `os.hostname()` ที่เป็น container id) — prod ไม่ตั้ง → ไม่ส่ง header
  - ทางเลือก (ถ้าไม่อยากแตะ `proxy.ts`): ข้ามการนับ ใช้ผล "develop ต้อง fail" ของข้อ 6 เป็นหลักฐานว่ากระจายจริง — **แนะนำทำ header** เพราะเป็น gate ถาวร
    ทุก release ไม่ใช่แค่ครั้งนี้
- compose override `docker-compose.prodlike.yml` (ใหม่) — web-1/web-2 ได้แค่ `environment` (`EXPOSE_REPLICA_HEADER`, `REPLICA_NAME`, `EMAIL_SERVER=mailpit`,
  `EMAIL_PORT=1025`) + `depends_on: mailpit` และเพิ่ม service `mailpit` (`axllent/mailpit:v1.27.0`, รับ SMTP AUTH ทุกค่า, UI ที่ `127.0.0.1:8025`) —
  ไฟล์ prod ไม่เปลี่ยน; ใช้ compose project แยก `dorm-prodlike` (ไม่ชน `make docker-local`)
- `architecture/prodlikeParity.spec.ts` บังคับ: override แตะได้แค่นี้ (image/replica/caddy/cron/env อื่น = fail), อีเมลของ web ต้องไป Mailpit, และไม่มีไฟล์ production
  (`docker-compose.yml`, `Dockerfile`, `deploy/`, `.github/workflows/`, `next.config.ts`) ตั้ง `EXPOSE_REPLICA_HEADER`

### 6. พิสูจน์

1. `make e2e-prodlike REF=develop` → **ต้อง FAIL** ทั้ง 4 spec (ค่าเก่าบน replica อีกตัว / Back เห็นข้อมูล)
2. `make e2e-prodlike` (branch นี้) → **ต้อง PASS** ทั้ง 4
3. รายงานผลทั้งสองรอบ (จำนวน reload ที่ผิด, replica ที่เห็น)

> spec ใหม่อยู่บน branch นี้ — รอบ `REF=develop` ใช้ **spec ของ working tree** ยิงใส่ image ของ develop (header `X-Served-By` ไม่มีใน develop → การนับ
> replica ข้ามได้ในรอบนั้น แต่ spec ต้อง fail ด้วยเหตุผลของค่าเก่าอยู่แล้ว)

### 7. เอกสาร + CLAUDE.md

- `docs/ops/e2e-prodlike.md` (ใหม่): ทำอะไร, ตาราง parity (ย่อ), ก่อนรัน (Docker Desktop, migrate DB dev, seed E2E Replicas ครั้งเดียว), คำสั่ง, อ่านผล, ข้อจำกัด
- `CLAUDE.md` หัวข้อ Quality Gates เพิ่มข้อ 7 `make e2e-prodlike` + กติกา (ข้อความตามที่ผู้ใช้กำหนด):
  > Rule (2026-11-19): staging must look like prod. Until we have a real staging server, the prod-like local Docker profile is the release gate. Every
  > release must pass `make e2e-prodlike` before deploy, then a manual smoke test on prod after deploy (failure = rollback). Never use `next dev` or a
  > single replica to verify behaviour that depends on caching, sessions, files or scheduled jobs.
- `docs/deploy/production-runbook.md` "Release ครั้งถัดไป": เพิ่มขั้น `make e2e-prodlike` ก่อน merge `staging → main`

## Tests

### Business rule tests (E2E บน prod-like — คุณค่าหลักของงานนี้)

- **Rule R1 — ขั้น onboarding ที่บันทึกแล้วไม่ย้อนกลับไม่ว่า request ไปตกที่ replica ไหน** (`e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts`)
  - ขั้นที่ทำ: ปุ่ม "หอนี้ไม่เก็บค่าส่วนกลาง" (คลิกเดียว) — reset ตั้งให้ขาดขั้นนี้ขั้นเดียว
  - `test('Rule R1: after adding the last setup step, 10 reloads never show the forced setup checklist again')`
- **Rule R2 — ข้อมูลหอพักที่บันทึกแล้วแสดงค่าใหม่ทุก replica** (`workspaceProfileAcrossReplicas.e2e-spec.ts`)
  - แก้ช่อง "รายละเอียด" (ไม่ใช่ชื่อ — ชื่อคือสิ่งที่ guard ของ reset ใช้ยืนยันตัวตน workspace)
  - `test('Rule R2: after saving a new dorm name, 10 reloads of ข้อมูลหอพัก always show the new name')`
- **Rule R3 — วันตัดรอบใหม่มีผลกับหน้า meter ทุก replica** (`cutOffDayAcrossReplicas.e2e-spec.ts`)
  - `test('Rule R3: after changing the cut-off day, 10 reloads of /meter-record always show the matching banner and default month')`
  - 25 → 28 ผ่าน UI `/settings/billing-config`; ทุก reload ตรวจ (1) `cutOffDay` ที่ server ส่งให้หน้า (props ใน RSC payload ของ HTML) = 28, (2) เดือนเริ่มต้น =
    `defaultCycle(28, now, false)` และ (3) banner "ยังไม่ถึงวันที่กำหนด…" ตรงกับ `isCycleOpen` — กติกาเดียวกับแอป (`server/share/libs/billingMonth.ts`)
  - **ข้อจำกัด:** วันตัดรอบเลือกได้แค่ 25–31 — วันที่ 1–24 ของเดือนทุกค่าให้ banner/เดือนเริ่มต้นเหมือนกัน หน้าจอจึงแยกค่าเก่า/ใหม่ได้เฉพาะวันที่ 25–31;
    ตัวที่จับค่าค้างได้ทุกวันคือข้อ (1) ส่วน (2)(3) ยืนยันว่าหน้าจอสอดคล้องกับค่าใหม่เสมอ
- **Rule R4 — ออกจากระบบแล้วกด Back ไม่เห็นข้อมูลเดิม บน 2 replica** — ใช้ `e2e/auth/signOutBack.e2e-spec.ts` เดิม (project `signout` ของ config prod-like)
  — บน prod-like assert `private` ใน `Cache-Control` ได้ด้วย (production build)

### Wiring/plumbing tests

- `e2e/support/replicasWorkspaceGuard.spec.ts` (Vitest): guard ปฏิเสธ workspace ที่ไม่ใช่ "E2E Replicas" ของ tenant หลัก (แบบ `billingWorkspaceGuard.spec.ts`)
- **Rule R5** `server/share/libs/supabase/proxy.spec.ts`: ไม่มี `X-Served-By` เมื่อไม่ตั้ง `EXPOSE_REPLICA_HEADER` (production) และเมื่อเป็น `0`/`true`/`yes`/ว่าง
  ทั้ง redirect, หน้า guest, หน้าที่ login — มีเฉพาะ `"1"` (ค่า = `REPLICA_NAME`); `architecture/prodlikeParity.spec.ts`: ไม่มีไฟล์ production ตั้ง env นี้
- **Rule R6/R7** `architecture/prodlikeParity.spec.ts`: override ไม่แตะ image/replica/Caddy/env อื่น และอีเมลของ web ไป Mailpit เท่านั้น
- spec ทุกตัวใน `e2e/prodlike/` ต้อง assert ว่าเห็น ≥ 2 replica เมื่อ header มี

## Verification

```bash
pnpm lint && pnpm exec tsc --noEmit && pnpm test && pnpm test:int && pnpm build && git checkout -- next-env.d.ts
make e2e-prodlike REF=develop     # ต้อง FAIL (หลักฐานว่า spec จับบั๊กได้)
make e2e-prodlike                 # ต้อง PASS
pnpm test:e2e                     # E2E เดิมบน dev ยังผ่าน (ยกเว้น plan-purchase ที่ fail บน develop อยู่แล้ว — งานแยก)
```

ก่อนรันครั้งแรก (user รันเอง): DB dev migrate ล่าสุด + `pnpm exec tsx prisma/seed-e2e-workspace.ts` (สร้าง "E2E Replicas")

### ผลการพิสูจน์ (2026-11-19)

| | `make e2e-prodlike REF=develop` (image `prodlike-83778da`) | `make e2e-prodlike` (branch นี้) |
|---|---|---|
| ผลรวม | **FAIL** — 3 failed, 1 did not run | **PASS** — 4 passed (5.6 นาที) |
| R3 วันตัดรอบ | ✘ 5/10 reload ค่าเก่า (reload #2, 3, 6, 7, 10 — สลับตาม round_robin) | ✓ 10/10, เห็นทั้ง web-1/web-2 |
| R1 onboarding | ✘ ตกที่ precondition: ได้ `/meter-record` แทน `/settings/common-expenses` — checklist "ครบ" ที่ทั้ง 2 replica cache ไว้ตอน R3 ยังค้างหลัง reset (บั๊กเดียวกัน ผ่าน write ตรงลง DB) | ✓ 10/10, เห็นทั้ง 2 replica |
| R2 ข้อมูลหอพัก | ✘ 5/10 reload ค่าเก่า (#2, 3, 6, 7, 10) | ✓ 10/10, เห็นทั้ง 2 replica |
| R4 sign out + Back | ไม่ได้รัน (project `signout` ขึ้นกับ `prodlike` ที่ fail) | ✓ |

develop ไม่มี header `X-Served-By` → คอลัมน์ replica ในรอบนั้นเป็น `?`

### Cache question: ถ้าอีก replica เสิร์ฟค่าที่ค้าง 5 นาที จะเกิดอะไร?

งานนี้ไม่เพิ่ม cache — และคือเครื่องมือที่ตอบคำถามนี้ได้จริงสำหรับงานในอนาคต (spec R1–R3 คือคำตอบเชิงทดสอบ)
