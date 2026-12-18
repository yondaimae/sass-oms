# Production runbook — ขึ้นระบบครั้งแรกและ release ครั้งถัดไป

> **สถานะ:** ✅ เขียนแล้ว (2026-10-04) — ตรวจทุกขั้นกับ script/config จริงใน repo แล้ว ยังไม่เคยรันจริงกับ production — **ให้ซ้อมทั้งเอกสารกับ
> Supabase project ทดลองก่อน 1 รอบ (ขั้น 0)**
>
> ที่มา: ข้อ A4 (+ ส่วน backup ของ A5) ของ `docs/release/production-readiness-2026-10-03.md` — สเปกเครื่องดู `docs/deploy/vps-spec-recommendation.md`

## ภาพรวม

```
push main ──> auto-tag (vX.Y.Z) ──> docker-image.yml: audit + lint + tsc + test ──> build image ──> ghcr.io/<repo>:<tag>
                                                                                                        │
เครื่องเรา (checkout แยกสำหรับ production): migrate deploy / seed ──> Supabase (production)              │
                                                                                                        ▼
VPS: docker compose pull + up ──> web-1, web-2 (Next.js standalone) <── Caddy (HTTPS, round-robin) <── ผู้ใช้
```

- image เป็น Next.js standalone **ไม่มี Prisma CLI** — migration/seed รันจากเครื่องเรา (repo checkout) ชี้ไปที่ DB production เท่านั้น
- ค่า `NEXT_PUBLIC_*` ถูกฝังตอน build → image ผูกกับ environment ของมัน (secret `PRODUCTION_DOTENV` ใน GitHub)

## ⚠️ กับดักที่ต้องรู้ก่อนเริ่ม

1. **`.env` ของ dev ปนกับ production ได้เงียบๆ** — `server/share/libs/prisma.ts` และ `prisma.config.ts` ทำ `import "dotenv/config"` ซึ่งโหลด
   `.env` ในโฟลเดอร์นั้นเสมอ (ไม่ทับตัวแปรที่ตั้งไว้แล้ว) — ถ้ารันคำสั่ง production ใน repo ที่ใช้ dev อยู่แล้วลืมตัวแปรไปตัวเดียว ค่า dev จะเติมให้
  → **ใช้ checkout แยกสำหรับ production เท่านั้น** (ขั้น 2) ที่ `.env` มีแต่ค่า production
2. **`prisma/seed.ts` รันได้ครั้งเดียวกับ DB เปล่า** — ใช้ `createMany` ไม่ใช่ `upsert` รันซ้ำจะ error
3. **ห้ามรัน `prisma/seed-e2e-workspace.ts`, `seed-*-phase*.ts`, `seed-*-management-phase.ts`, `fix-*.ts`, `backfill-*.ts` กับ DB ใหม่** —
   เป็น script สำหรับ DB เก่าที่ seed ไปก่อนมี feature นั้น (ตรวจแล้ว 2026-10-04: permission/menu/feature/plan ทุกตัวที่ script เหล่านี้เพิ่ม
   **มีอยู่ใน `seed.ts` แล้ว** รวมถึง `purchase_plan` แบบ OWNER-only) — `seed-e2e-workspace.ts` เป็นข้อมูลทดสอบ
4. **VPS กับ Supabase ต้องอยู่ region เดียวกัน** — ทุก request ยิง DB หลายรอบ — project dev ปัจจุบันอยู่ Sydney (`ap-southeast-2`) วัดจากไทยได้
   ~190-300 ms ต่อรอบ (สาเหตุที่ E2E ช้า) — production ให้สร้างที่ Singapore พร้อม VPS
5. **ห้าม build บน VPS** (RAM ไม่พอ) — ใช้ image จาก CI เท่านั้น

## ขั้น 0 — ซ้อม (ทำก่อนของจริง 1 รอบ)

**ซ้อม DB = ตั้ง staging** (หัวข้อ "Staging (UAT)" ด้านล่าง) — project staging เปล่า → `migrate deploy` → seed → สมัคร/login ได้ คือการซ้อมขั้น 1-4
ครบแล้ว ไม่ต้องสร้าง project ทดลองแยกอีก

**ซ้อมฝั่ง container บนเครื่องตัวเอง:** `make docker-local` (`scripts/local-docker.sh all`) — build image production แล้วรัน caddy (https://localhost),
web-1, web-2, cron บน Docker Desktop ต่อ Supabase ตาม `.env` (DB/Auth/Storage) — migrate, seed เฉพาะเมื่อ DB ว่าง, สร้าง bucket ที่ขาด, smoke test
(HTTPS, redirect, `/api/cron/*` ปิด, security headers) — ไม่ reset DB ไม่แก้ `.env` — `scripts/local-docker.sh admin <email> <password>` สร้าง
platform admin, `scripts/local-docker.sh jobs` ยิง job ตามเวลาครบ 4 ตัว (มีผลจริงกับ DB), `make docker-local-down` หยุด

## ขั้น 1 — Supabase project (production)

> ค่าที่ต้องตั้งทั้งหมด (bucket, Confirm email, SMTP, template, password policy, Data API) พร้อมตัวอย่าง: **`docs/deploy/supabase-setup.md`**

- สร้าง project ใหม่ region เดียวกับ VPS (`docs/deploy/vps-spec-recommendation.md` แนะนำ Singapore `ap-southeast-1`)
- เก็บค่า: Project URL, publishable key, **service role key** (ฝั่ง server เท่านั้น), connection string 2 แบบ:
  - `DATABASE_URL` = **transaction pooler** (port `6543`) — ใช้ตอนแอปรัน (2 replica × pool `max: 10`)
  - `DIRECT_URL` = **session pooler** (port `5432`) — ใช้กับ Prisma CLI เท่านั้น (transaction pooler ทำให้ migrate พัง `prepared statement
    "s1" already exists`)
- **Storage** → bucket 4 ตัว **แบบ private ทั้งหมด** (แอปเปิดไฟล์ผ่าน signed URL):
  `avatars`, `workspace`, `slips`, `platFormSlip` (ชื่อต้องตรงตัวพิมพ์ — `server/share/constants/storageBuckets.ts`) — สร้างด้วย workflow
  **Seed Production Database** `task=buckets` หลังทำขั้น 5 (หรือสร้างมือใน dashboard)
- **Auth** → URL Configuration: Site URL = `NEXT_PUBLIC_BASE_URL`
- **Auth → การยืนยันอีเมลตอนสมัคร** (ข้อ C1 ของ readiness check — ยังต้องตัดสินใจ): `signUpWithEmail` ใช้ `supabase.auth.signUp` ตาม setting
  "Confirm email" ของ project — ถ้าเปิด Supabase จะส่งอีเมลยืนยันเอง ต้องตั้ง **Custom SMTP** ใน Supabase (mailer ในตัวจำกัดจำนวนมาก)
  — อีเมลลืมรหัสผ่าน/เชิญผู้ใช้/แจ้งเตือน **แอปส่งเอง** ผ่าน `EMAIL_*` (nodemailer) ไม่ผ่าน Supabase
- **Backups (A5):** เลือกแผนที่มี daily backup / point-in-time recovery — **ตรวจในหน้า dashboard ว่า backup ครอบไฟล์ใน Storage ด้วยหรือไม่**
  (ถ้าไม่ครอบ สลิป/โลโก้/รูปโปรไฟล์ต้องมีวิธีสำรองแยก) — ทดลอง restore เข้า project ทดลอง 1 ครั้งหลังมีข้อมูล

## ขั้น 2 — checkout สำหรับ production (บนเครื่องเรา)

```bash
git clone <repo> ~/dorm-prod-ops && cd ~/dorm-prod-ops
git checkout <tag ที่จะ deploy>      # ตรงกับ image ที่จะขึ้น
pnpm install --frozen-lockfile
```

สร้าง `~/dorm-prod-ops/.env` (ค่า production เท่านั้น — ไฟล์นี้ห้ามอยู่ใน repo dev):

| ตัวแปร | ค่า |
|---|---|
| `NEXT_PUBLIC_BASE_URL` | `https://dorm.codenormal.com` (`codenormal.com` เป็น landing page — ดู `docs/deploy/launch-checklist.md`) |
| `DATABASE_URL` | transaction pooler (`:6543`) |
| `DIRECT_URL` | session pooler (`:5432`) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | จากขั้น 1 |
| `EMAIL_SERVER`, `EMAIL_PORT`, `EMAIL_ORG`, `EMAIL_USER`, `EMAIL_PASSWORD` | SMTP สำหรับอีเมลของแอป (Gmail ต้องใช้ App Password และมีเพดานต่อวัน) |
| `PROFILE_PII_ENCRYPTION_KEY` | **สร้างใหม่** ด้วย `openssl rand -base64 32` (ห้ามใช้ key ของ dev) |
| `CRON_SECRET` | **สร้างใหม่** ด้วย `openssl rand -base64 48` (≥32 ตัว) — secret ของ job ตามเวลา `/api/cron/*` ที่ container `cron` เรียก (B5) |

- ไม่ต้องใส่ `E2E_EMAIL`/`E2E_PASSWORD` — `EVENT_BUS_DRIVER` ไม่ต้องตั้ง (default `memory`)
- **`PROFILE_PII_ENCRYPTION_KEY` (A5):** เก็บสำเนาไว้ใน password manager **แยกจาก VPS/.env** ทันที — ใช้เข้ารหัสชื่อ/เบอร์ใน profile,
  ช่องทางชำระเงิน, ที่อยู่/เบอร์หอพัก และเป็นรากของ hash ทุกตัว (log, trial claim, rate limit): **key หาย = อ่านข้อมูลที่เข้ารหัสทั้งหมดไม่ได้อีก** —
  **ห้ามเปลี่ยนหรือลบ** แม้ตอน rotate (rotate = เพิ่ม key ใหม่ใน ring ดู "Rotate key เข้ารหัส PII" ด้านล่าง) — **key ต่างกันทุก environment**
  (dev/staging/prod ห้ามใช้ร่วม)
- ทุกครั้งก่อนรันคำสั่งในขั้น 3-4 ให้ตรวจว่าชี้ project ที่ถูก:
  ```bash
  make migrate-status              # อ่านอย่างเดียว — บรรทัด `Datasource "db": … at "<host>"` ต้องเป็น project production
  ```
  (หมายเหตุ: `make` พิมพ์คำสั่งก่อนรัน ซึ่งมี connection string พร้อมรหัสผ่าน — อย่ารันตอนแชร์หน้าจอ/บันทึก terminal)

## ขั้น 3 — migration

**ทางหลัก — GitHub Actions** (หลังทำขั้น 5 แล้ว): Actions → **Migrate Production Database** → Run workflow
(`.github/workflows/migrate-production.yml`)

1. `ref` = tag ที่จะขึ้น (`vX.Y.Z` เท่านั้น), `mode` = `status` → ดู log ขั้น "Migration status (before)": บรรทัด `Datasource "db": … at "<host>"`
   ต้องเป็น project production และเห็น migration ที่ค้าง
2. รันซ้ำด้วย `mode` = `deploy` + `confirm` = `migrate production` → รัน `prisma migrate deploy` แล้วตรวจ `migrate diff --exit-code` ให้เอง

- อ่าน `DIRECT_URL` จาก secret `PRODUCTION_DOTENV` (ตัวเดียวกับที่ build image) และ mask ใน log — runner ไม่มี `.env` ของ dev จึงไม่มีกับดักข้อ 1
- ตั้ง **Settings → Environments → `production` → Required reviewers** เป็นตัวเอง เพื่อให้ทุกครั้งต้องกดอนุมัติ (GitHub สร้าง environment ให้ตอนรันครั้งแรก)
- รันพร้อมกันไม่ได้ (concurrency) — ตัวที่มาทีหลังรอ

**ทางสำรอง — จากเครื่องเรา** (checkout ขั้น 2 — ใช้ตอนซ้อมขั้น 0 หรือถ้า GitHub ใช้ไม่ได้):

```bash
cd ~/dorm-prod-ops
make migrate                     # = prisma migrate deploy ด้วย DIRECT_URL (Makefile ตัด " จาก .env ให้แล้ว)
pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema --exit-code   # ต้องได้ "No difference detected"
```

## ขั้น 4 — ข้อมูลตั้งต้น

**ทางหลัก — GitHub Actions** (หลังทำขั้น 5 + migrate ขั้น 3 แล้ว): Actions → **Seed Production Database**
(`.github/workflows/seed-production.yml`) — `ref` = tag เดียวกับที่ migrate, `confirm` = `seed production` (ยกเว้น `status`):

1. `task=status` → ดูว่า DB ยังไม่ถูก seed (`no`)
2. `task=buckets` → bucket 4 ตัว private (idempotent — เตือนถ้ามีตัวไหน public)
3. `task=seed` → `prisma/seed.ts`: role, permission, feature, plan (FreeTrial/Basic/Starter/Reference), menu — **ข้ามเองถ้า seed แล้ว**

- อ่านค่าจาก `PRODUCTION_DOTENV` (ไม่ต้องเพิ่ม secret) และ mask ใน log — ใช้ environment `production` (required reviewers เดียวกับ migrate) และ
  queue เดียวกับ migrate (ไม่รันซ้อน)

platform admin (ผู้ยืนยันการซื้อแผนที่ `/admin/plan-purchases`) — ทำหลังขั้น 6 เพราะต้องมีบัญชีก่อน:

1. สมัครผ่านหน้า `/signup` ของระบบจริงด้วยอีเมล admin แล้วยืนยันอีเมล (ได้ trial tenant ติดมาด้วย ไม่เป็นปัญหา)
2. Actions → **Seed Production Database** `task=platform-admin` + `admin_email` (idempotent)

**ทางสำรอง — จากเครื่องเรา** (`~/dorm-prod-ops`): `make seed` (ครั้งเดียว), `pnpm exec tsx scripts/local-docker/create-storage-buckets.ts`,
`pnpm exec tsx prisma/seed-platform-admin.ts <admin-email>`

## ขั้น 5 — GitHub (ครั้งเดียว)

- Settings → **Environments** → `production` (สร้างถ้ายังไม่มี):
  - **Required reviewers** = ตัวเอง
  - **Environment secret `PRODUCTION_DOTENV`** = เนื้อหาทั้งไฟล์ `.env` ของขั้น 2 — **ไม่ใช่ repository secret**: environment secret อ่านได้เฉพาะ job ที่ประกาศ
    `environment: production` และผ่าน approve (build image, Migrate/Seed Production — Backup ใช้ environment `backup-production` + role อ่านอย่างเดียวแทน) — repository secret อ่านได้จากทุก workflow ทุก branch
    (workflow บน branch ไหนพลาดหรือ Action ที่ใช้ถูกเจาะ = `.env` production หลุดทั้งไฟล์) — ถ้าเคยสร้างเป็น repository secret ไว้ ให้ลบทิ้ง
  - (แนะนำ) **Deployment branches and tags** → Selected branches → `develop` (default branch — run ตามเวลา/`workflow_run` ทำงานบน branch นี้) —
    workflow ที่สั่งรันจาก branch อื่นเข้า environment นี้ไม่ได้
- `docker-image.yml` ส่ง `PRODUCTION_DOTENV` เป็น BuildKit secret (ไม่ถูกเก็บใน layer ของ image) — job `build-and-push` **รอ approve ทุก release**
  (ต่อจาก check ที่ผ่านแล้ว) — Actions → run → Review deployments → Approve
- release: merge เข้า `main` → `auto-tag.yml` สร้าง tag `vX.Y.Z` + GitHub Release → `docker-image.yml` รัน audit/lint/tsc/test แล้ว push
  `ghcr.io/<owner>/<repo>:<X.Y.Z>`, `:<X.Y>`, `:sha-…` — **ไม่มี `:latest` แล้ว** (2026-11-19) และ deploy ด้วย `:<X.Y.Z>` เท่านั้น
  (`make check` ปฏิเสธ `:latest`/`:sha-…`/`:<X.Y>` — `deploy/check-image-tag.sh`) ดู `docs/fix/billing/plan-purchase-slip-upload.md` (Q5)

## ขั้น 6 — VPS

1. DNS: A record ของ `dorm.codenormal.com` → IP ของ VPS — เปิด port 80/443 (Caddy ขอ HTTPS อัตโนมัติ)
   - **`DOMAIN` = `dorm.codenormal.com`** (ที่อยู่ของแอป — ไม่ใช่ `codenormal.com` ซึ่งเป็น landing page บน Cloudflare Pages) — Caddy ขอ HTTPS ให้ชื่อนี้
   - **Cloudflare:** record `dorm` ใช้ **DNS only (เมฆเทา)** ตอนขึ้นครั้งแรกเพื่อให้ Caddy ขอ certificate ได้ตรงๆ — ถ้าจะเปิด proxy (เมฆส้ม) ทีหลัง
     ต้องตั้ง **SSL/TLS = Full (strict)** ก่อน **ห้ามใช้ Flexible** (Cloudflare ต่อ VPS ด้วย HTTP → Caddy redirect ไป HTTPS → วนไม่จบ
     = `ERR_TOO_MANY_REDIRECTS` / `NS_ERROR_REDIRECT_LOOP`)
   - ชื่อเดียวกันต้องตรงกัน 4 ที่: `DOMAIN` ใน `.env` บน VPS, DNS, `NEXT_PUBLIC_BASE_URL` ใน `PRODUCTION_DOTENV` (ฝังตอน build image — เปลี่ยนแล้ว
     ต้อง build ใหม่) และ Supabase Site URL
   - แนะนำใส่ `IMAGE=ghcr.io/<owner>/<repo>:<X.Y.Z>` และ `DOMAIN=dorm.codenormal.com` ใน `.env` บน VPS (เฉพาะไฟล์บน VPS) — ลืมใส่ `DOMAIN` ตอนรันคำสั่ง =
     Caddy กลับไปใช้ `localhost` และเว็บไม่มี HTTPS — `export IMAGE=…` ใน shell ตอน release ทับค่าใน `.env` ได้
2. บน VPS วาง `docker-compose.yml`, `deploy/Caddyfile`, `deploy/Makefile`, `deploy/check-image-tag.sh`, โฟลเดอร์ `deploy/cron/` และ `.env` (ไฟล์เดียวกับขั้น 2 + `IMAGE`/`DOMAIN`)
   — login GHCR ถ้า package เป็น private (`docker login ghcr.io`)
   - **`deploy/Makefile`** ห่อคำสั่งข้อ 3 และ "Release ครั้งถัดไป" — สร้าง symlink ครั้งเดียว `ln -s deploy/Makefile Makefile` แล้ว `make help`:
     `make up` (ครั้งแรก: pull + up + รอ healthy), `make release` (ทีละ replica รอ healthy จริง ไม่ใช่ `sleep 30`), `make smoke`, `make ps`,
     `make logs-cron`, `make job JOB=<name>`, `make cron-restart`, `make prune` — ทุกคำสั่งที่เปลี่ยนระบบ `make check` ก่อน (ไม่มี `.env`/`IMAGE`/
     `DOMAIN` หรือ `DOMAIN=localhost` = หยุด) — ไม่มี `down` โดยตั้งใจ
   - **copy `deploy/` ก่อน `up` เสมอ** — ไฟล์ที่ compose mount (`deploy/Caddyfile`, `deploy/cron/*`) ถ้ายังไม่มี Docker จะสร้างเป็นโฟลเดอร์ว่าง
     (เจ้าของ root) แล้ว caddy/cron start ไม่ได้ (`not a directory`) — แก้: `docker compose down` → `sudo rm -r deploy` → copy ใหม่
     (`scp -r deploy deploy@<vps>:~/deployment/`) — `make check` จับกรณีนี้ให้แล้ว
   - **ห้าม `docker compose down -v`** ตอนล้างเพื่อทดสอบใหม่ — ลบ volume ของ Caddy = certificate หาย ต้องขอใหม่ และ Let's Encrypt จำกัดจำนวนครั้ง
     ต่อสัปดาห์
3. ขึ้นระบบ (`make up` — หรือคำสั่งตรงด้านล่าง):
   ```bash
   IMAGE=ghcr.io/<owner>/<repo>:<X.Y.Z> DOMAIN=dorm.codenormal.com docker compose pull
   IMAGE=ghcr.io/<owner>/<repo>:<X.Y.Z> DOMAIN=dorm.codenormal.com docker compose up -d
   docker compose ps                 # web-1/web-2 ต้อง healthy (healthcheck = GET /signin), cron ต้อง running
   docker compose logs cron          # ต้องเห็น "cron: started" — job: เตือนหมดอายุ 09:00, ลบข้อมูลเก่า 03:00/03:15 เวลาไทย
   ```
   - **job ตามเวลา (B5):** ยิงด้วยมือได้ `docker compose exec cron /etc/cron-jobs/run-job.sh tenant-expiry-reminder` (ผล `cron: … ok via …
     {"evaluated":…,"due":…,"claimed":…}`) — `https://dorm.codenormal.com/api/cron/tenant-expiry-reminder` จากภายนอกต้องได้ `404` (Caddy ปิดไว้)
   - **ลบข้อมูลเก่า (B6):** `run-job.sh log-retention` (AuditLog 365 วัน, ErrorLog 90 วัน) และ `run-job.sh auth-retention` (attempt 48 ชม., token
     หมดอายุเกิน 1 วัน) — ผล `"more":true` = ยังมีค้าง รอบถัดไปลบต่อ
4. **Smoke test:** `https://dorm.codenormal.com/signin` เปิดได้ (HTTPS ถูก) → สมัครบัญชีทดสอบ → login → สร้างห้อง 1 ห้อง → อัปโหลดโลโก้หอพัก (Storage) →
   ลืมรหัสผ่าน (อีเมลมาถึง) → ลบข้อมูลทดสอบ/ปล่อยไว้เป็น trial ก็ได้ — แล้วทำขั้น 4 ส่วน platform admin

## Staging (UAT)

> ตัดสินใจ 2026-10-13, แก้ 2026-10-15 — staging = ที่ทดสอบก่อน release (UAT) ไม่ใช่ทุก push ของ `develop` — **Supabase project แยกของตัวเอง**
> (ไม่ใช้ dev) เพื่อให้ staging ซ้อม flow ของ production จริงทุก release

```
feature/* ──rebase──> develop ──> Supabase dev     (งานประจำวัน ไม่ deploy)
                         │
          git push origin develop:staging          (เลือกเองว่าพร้อม UAT)
                         ▼
                      staging ──auto──> Vercel (UAT) ──> Supabase staging (Singapore)
                         │
              merge-commit PR staging → main       (UAT ผ่าน)
                         ▼
                       main ──auto-tag──> image ──> VPS (production) ──> Supabase production
```

### Branch

- **branch `staging` เป็นแค่ตัวชี้** ไปที่ commit ของ `develop` ที่เลือก — ห้าม commit ตรงบน `staging`
- **promote:** `git push origin develop:staging` — ต้องเป็น fast-forward เสมอ ถ้าถูกปฏิเสธ (non-fast-forward) แปลว่ามี commit ตรงบน `staging` → หยุดตรวจ
  ห้าม `--force`
- **UAT เจอ bug:** แก้บน `develop` แล้ว promote ใหม่
- **release:** PR จาก **`staging`** → `main` ด้วย **"Create a merge commit"** (ห้าม squash) ไม่ใช่จาก `develop` — production ได้ตรงกับที่ผ่าน UAT
  แม้ `develop` จะไปต่อแล้ว — หลัง merge `git pull origin main` บน `develop` (fast-forward เสมอ — เหตุผลที่ห้าม squash ดู CLAUDE.md หัวข้อ 5)

### ตั้งครั้งแรก

1. **Supabase project `dorm-staging`** region Singapore (`ap-southeast-1`) เหมือน production — ตั้งตาม `docs/deploy/supabase-setup.md` ทุกหัวข้อ: เก็บค่าลง Bitwarden (item
   "Supabase – dorm staging"), bucket 4 ตัว **private**, Auth → Site URL = URL ของ staging (+ Redirect URLs) — แผน free พอ (pause เมื่อไม่ใช้ ~7 วัน
   → กด Resume ใน dashboard)
2. **checkout แยก** `~/dorm-staging-ops` (แบบเดียวกับขั้น 2 — กันกับดักข้อ 1: `.env` ของ dev เติมค่าที่ขาดให้เงียบๆ):
   ```bash
   git clone <repo> ~/dorm-staging-ops && cd ~/dorm-staging-ops
   git checkout staging
   pnpm install --frozen-lockfile
   ```
   `.env` ในโฟลเดอร์นี้ = ค่าของ staging เท่านั้น (ตารางด้านล่าง)
3. **GitHub:** Settings → Environments → สร้าง `staging` → Environment secrets (ไม่ใช่ repository secret):
   - `DIRECT_URL` = session pooler (`:5432`) ของ project staging — `migrate-staging.yml` + `seed-staging.yml`
   - `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` ของ project staging — `seed-staging.yml` `task=buckets`
4. **DB:** หลังมี branch `staging` แล้ว (ข้อ 5) — Actions → **Migrate Staging Database** → `mode=status` (บรรทัด `Datasource "db": … at "<host>"`
   ต้องเป็น project staging) → `mode=deploy` + `confirm` = `migrate staging` — แล้ว Actions → **Seed Staging Database** (`confirm` = `seed staging`):
   `task=buckets` → `task=seed` (ข้ามเองถ้า seed แล้ว) — ทางสำรองจาก `~/dorm-staging-ops`: `make migrate-status` → `make migrate` → `make seed`
5. **branch + Vercel:** `git push origin develop:staging` แล้ว
   - Settings → Git → Production Branch = `staging`
   - Ignored Build Step: `[ "$VERCEL_GIT_COMMIT_REF" != "staging" ] && exit 0 || exit 1` (exit 0 = ข้าม build) — `main`/`develop`/feature ไม่ deploy
   - Settings → Functions → Region = **Singapore (`sin1`)** (default อยู่ US — ทุก query จะข้ามทวีป)
   - Environment Variables (scope **Production** = branch `staging`) ตามตารางด้านล่าง
6. **platform admin:** สมัครที่ `/signup` ของ staging (ยืนยันอีเมลแล้ว) → Actions → **Seed Staging Database** `task=platform-admin` + `admin_email`
   (หรือ `pnpm exec tsx prisma/seed-platform-admin.ts <email>` จาก `~/dorm-staging-ops`)

### Environment Variables (Vercel) — 13 ตัว ชื่อเดียวกับขั้น 2

| ตัวแปร | ค่าของ staging |
|---|---|
| `NEXT_PUBLIC_BASE_URL` | URL ของ staging (เช่น `https://<project>.vercel.app`) |
| `DATABASE_URL` | transaction pooler (`:6543`) ของ project staging |
| `DIRECT_URL` | session pooler (`:5432`) ของ project staging |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | ของ project staging |
| `EMAIL_SERVER`, `EMAIL_PORT`, `EMAIL_ORG`, `EMAIL_USER`, `EMAIL_PASSWORD` | SMTP ทดสอบ (เช่น Mailtrap) — staging ห้ามส่งอีเมลถึงคนจริง |
| `PROFILE_PII_ENCRYPTION_KEY` | **สร้างใหม่** `openssl rand -base64 32` — ไม่ใช้ของ dev/production — เก็บใน Bitwarden |
| `CRON_SECRET` | **สร้างใหม่** `openssl rand -base64 48` (Vercel ไม่มี job เรียก แต่แอปอ่านค่า) |

- ไม่ใส่ `E2E_EMAIL`/`E2E_PASSWORD`, `EVENT_BUS_DRIVER`, `NODE_ENV`
- `NEXT_PUBLIC_*` ฝังตอน build — แก้แล้วต้อง redeploy

### ทุกครั้งที่ promote

1. `git push origin develop:staging`
2. ถ้ามี migration ใหม่: Actions → **Migrate Staging Database** → `status` แล้ว `deploy` (checkout branch `staging` เอง ไม่ต้องเลือก ref) —
   ทันทีหลัง push (กติกาเพิ่มก่อนลบทีหลังเดียวกับ production — ซ้อมลำดับ release จริง)
3. UAT บน URL ของ staging

### Reset staging

ล้างข้อมูลบน staging ให้กลับเป็นเหมือนเพิ่ง seed — Actions → **Reset Staging Database** เลือก `scope`:

- `scope=customer` (default) — ล้างข้อมูลลูกค้า เก็บข้อมูล seed + platform admin (เช่น ก่อน UAT รอบใหม่) — ตารางด้านล่าง
- `scope=all` — **seed เปลี่ยน** (แผน/ราคา/permission/menu ใหม่ใน `prisma/seed.ts`/`prisma/planCatalog.ts`): ล้างทุกตารางยกเว้น
  `PlatformPaymentSetting`, ลบผู้ใช้**ทุกคน**ใน Supabase Auth (รวม admin) และไฟล์ทั้งหมด แล้วรัน `prisma/seed.ts` ใหม่ในรอบเดียวกัน — จากนั้นสมัครที่
  `/signup` ของ staging ใหม่ แล้ว **Seed Staging Database** `task=platform-admin`

1. `mode=plan` (อ่านอย่างเดียว) — ดูบรรทัด `Supabase project: <ref>` ว่าเป็น project staging แล้วดูจำนวนแถว/ผู้ใช้ที่จะถูกลบ
2. `mode=reset` + `confirm` = `reset staging` — ลบจริง ย้อนไม่ได้ (พังกลางทางรันซ้ำได้)

| `scope=customer` | ผลลัพธ์ |
|---|---|
| **เก็บ** | `Plan`, `Feature`, `PlanFeature`, `FeatureLimit`, `Menu`, `Role`, `Permission`, `RolePermission`, `PlatformPaymentSetting`, platform admin ที่ active (Profile + Membership + บัญชีใน Supabase Auth) และ tenant/workspace ที่ admin เป็นสมาชิก |
| **ลบ** | ข้อมูลห้อง/มิเตอร์/บิลทุก workspace, ใบซื้อแผน, override, log ทุกตาราง (`AuditLog`, `ErrorLog`, auth attempt, `TrialClaim`), `StorageObject`, ผู้ใช้/tenant/workspace อื่นทั้งหมด, ผู้ใช้อื่นใน Supabase Auth, ไฟล์ทุกตัวใน 4 bucket (bucket ยังอยู่) |
| **รีเซ็ต** | avatar/โลโก้ของแถวที่เก็บไว้ (ไฟล์ถูกลบแล้ว), `setupCompletedAt`/`tourCompletedAt` ของ workspace ของ admin → admin เข้าแอปแล้วเจอ setup wizard เหมือนหอใหม่ |
| **เข้ารหัส** | ที่อยู่/มือถือ/โทรของ workspace ที่เก็บไว้ และบัญชี/PromptPay ของ `PlatformPaymentSetting` ที่ยังเป็น plaintext (แถวเก่าก่อน F5) → ciphertext v2 แบบเดียวกับ repository (ทั้ง 2 scope; `scope=all` มีแค่ `PlatformPaymentSetting`) — หลัง reset `make backfill-pii ENV=<env>` ต้องรายงาน 0 |

- reset ต้องมี `PROFILE_PII_ENCRYPTION_KEY` (และ `PII_ENCRYPTION_KEYS`/`PII_ENCRYPTION_KEY_ID` ถ้าใช้) **ค่าเดียวกับ Vercel staging** เป็น secret ของ
  environment `staging` ใน GitHub — ถ้าแถวที่เก็บไว้มี plaintext แต่ไม่มี key หรือ key ถอด ciphertext เดิมของ DB ไม่ได้ script หยุดก่อนลบอะไร (`mode=plan`
  ก็ตรวจ) ดู `docs/fix/security/reset-keeps-plaintext-pii.md`

- script: `scripts/staging/reset-staging-data.ts` — ตารางไหนอยู่กลุ่มไหนกำหนดที่ `scripts/staging/resetStagingPlan.ts`; **เพิ่ม model ใหม่แล้วต้องจัดกลุ่มที่นี่**
  (`resetStagingPlan.spec.ts` ใน `pnpm test` fail ถ้ายังไม่จัด หรือถ้า `seed.ts` เขียนตารางที่ `scope=all` ไม่ล้าง)
- กันชี้ผิด project: script หยุดถ้า `DIRECT_URL` กับ `NEXT_PUBLIC_SUPABASE_URL` เป็นคนละ project — workflow ใช้ secret ของ environment `staging`
  เท่านั้น **ไม่มี workflow reset production และห้ามสร้าง**
- workflow checkout branch `staging` — ใช้ได้หลัง promote commit ที่มี script นี้แล้ว
- ทางสำรองจาก `~/dorm-staging-ops`: `RESET_MODE=plan pnpm exec tsx scripts/staging/reset-staging-data.ts` แล้ว
  `RESET_MODE=reset RESET_CONFIRM="reset staging" pnpm exec tsx scripts/staging/reset-staging-data.ts` (เติม `RESET_SCOPE=all` เมื่อต้อง seed ใหม่)

### ข้อจำกัด

- **Vercel ไม่เหมือน production** (ไม่มี Docker, 2 replica, Caddy, cron) — staging ตรวจ feature/flow/migration ส่วน container ตรวจด้วย
  `make docker-local` ก่อน release ที่แตะ `Dockerfile`/`docker-compose.yml`/`deploy/`
- Vercel Hobby ห้ามใช้เชิงพาณิชย์ — staging ใช้ทดสอบเองเท่านั้น ห้ามให้ลูกค้าใช้

## Release ครั้งถัดไป

0. **Release gate:** บนเครื่อง checkout commit ที่จะ release แล้ว `make e2e-prodlike` ต้องผ่าน (2 replica + Caddy แบบ prod, ดู `docs/ops/e2e-prodlike.md`)
   — และถ้า release นี้แตะอะไรใน `scripts/backup/` (หรือ `table-checksums.sql`, `vitest.backup.config.ts`, target backup/restore-test ใน `Makefile`)
   `pnpm test:backup` ต้องผ่านด้วย (Postgres จริงใน Docker — พิสูจน์ว่า restore-test ยังจับแถวที่ถูกแก้/ลบ, key ผิด, host ของ dev/staging/prod ได้)
   — ไม่ผ่าน = ไม่ release; หลัง deploy (ขั้น 3) smoke test บน prod ด้วยมือ ไม่ผ่าน = rollback เป็น tag เดิม
1. UAT บน staging ผ่าน → merge PR `staging` → `main` ("Create a merge commit") → **approve job `build-and-push`** ของ Build & Push Docker Image (GitHub ส่งอีเมล) → รอ image
   ของ tag ใหม่บน GHCR
2. ถ้ามี migration ใหม่: รัน workflow **Migrate Production Database** ด้วย tag ใหม่ — `status` ก่อน แล้ว `deploy` (ขั้น 3) — **รัน migration ก่อนเปลี่ยน image** ดังนั้น migration ต้องเข้ากันได้กับ version ที่กำลังรันอยู่ (เพิ่มก่อน ลบทีหลัง:
   คอลัมน์ใหม่ต้อง nullable/มี default ก่อน แล้วค่อยบังคับใน release ถัดไป — แบบเดียวกับ migration ที่เขียนมือใน phase 2/4)
3. VPS: เปลี่ยนทีละ replica เพื่อไม่ให้ล่มพร้อมกัน — แก้ `IMAGE` ใน `.env` เป็น tag ใหม่ แล้ว `make release` → `make smoke` → `make prune`
   (หรือ `make release IMAGE=ghcr.io/<owner>/<repo>:<X.Y.Z>`) — คำสั่งตรงที่ Makefile ทำแทน:
   ```bash
   export IMAGE=ghcr.io/<owner>/<repo>:<X.Y.Z> DOMAIN=dorm.codenormal.com
   docker compose pull
   docker compose up -d --no-deps web-1 && sleep 30 && docker compose ps web-1   # รอ healthy
   docker compose up -d --no-deps web-2 && sleep 30 && docker compose ps web-2
   docker compose up -d --no-deps cron   # เฉพาะเมื่อ deploy/cron/ หรือ CRON_SECRET เปลี่ยน
   ```
   `IMAGE` ต้องเป็น `:<X.Y.Z>` — `make check`/`release` หยุดทันทีถ้าเป็น `:latest`, `:sha-…`, `:<X.Y>` หรือไม่มี tag (compose เองก็ไม่มี default ของ `IMAGE` แล้ว)
4. `make version` — ทั้ง `web-1`/`web-2` ต้องแสดง VERSION = `<X.Y.Z>` ที่เพิ่ง release และ REVISION = commit ของ tag นั้น (`git rev-list -n1 v<X.Y.Z>`)
5. smoke test สั้นๆ (login + เปิดหน้าที่ release นี้แตะ)

### ครั้งเดียว: ย้าย prod จาก `:latest` เป็น `:0.6.1` (2026-11-19)

> **ไม่ใช้แล้ว (2026-11-20):** ข้ามขั้นนี้ไป deploy `0.7.0` ตรงๆ ในโหมดปิดปรับปรุง — ดู [`release-v0.7.0.md`](release-v0.7.0.md)
> (copy ทีละไฟล์ ไม่ copy ทั้งโฟลเดอร์ `deploy/` จึงไม่ทับ `deploy/Caddyfile` ที่เป็น config ปิดปรับปรุงอยู่)

ตอนนี้ prod รัน `codenormal-dorm:latest` ซึ่งเป็น image `0.6.1` / revision `0165424` (ยืนยันด้วย label แล้ว) — ขั้นนี้แค่ผูกชื่อให้ตรงกับเวอร์ชันจริง
(image digest เดิม ไม่มีโค้ดเปลี่ยน) ทำหลัง branch ที่เพิ่ม `deploy/check-image-tag.sh` merge แล้ว:

```bash
# เครื่องเรา — ที่ root ของ repo (branch ที่มีไฟล์ใหม่)
ssh deploy@<vps> 'cd ~/deployment && make maintenance-status'        # ต้องเป็น OFF ก่อน copy deploy/ (copy ทับ deploy/Caddyfile)
scp docker-compose.yml deploy@<vps>:~/deployment/
scp -r deploy deploy@<vps>:~/deployment/

# บน VPS
cd ~/deployment
grep '^IMAGE=' .env                                                   # ตอนนี้ = ghcr.io/yondaimae/codenormal-dorm:latest
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.6.1#' .env
grep '^IMAGE=' .env                                                   # ต้องเป็น ...:0.6.1
make check                                                            # ต้องผ่าน (ถ้ายัง :latest จะ error)
make release                                                          # ทีละ replica รอ healthy
make version                                                          # web-1/web-2: VERSION 0.6.1, REVISION 01654244ba0e…
make smoke
```

`make release` ล้มที่ replica ไหน = replica อีกตัวยังรันอยู่ (ทีละตัว) — ดู `make logs S=web-1` (image เดิมทุก byte จึงไม่น่าเกิด) — **ห้ามกลับไปใช้ `:latest`**
(`make check` ปฏิเสธแล้ว และ CI ไม่อัปเดต `:latest` อีก — จะค้างอยู่ที่ image เก่าตลอด)

## Rollback

- **แอป:** ตั้ง `IMAGE` เป็น tag ก่อนหน้าแล้วทำขั้น 3 ของ release (ทีละ replica)
- **DB:** migration ไม่มีการย้อนอัตโนมัติ — เพราะรัน migration ก่อน image เสมอ image เก่าต้องยังทำงานกับ schema ใหม่ได้ (กติกาเพิ่มก่อนลบทีหลังด้านบน)
  ถ้า migration ทำข้อมูลเสีย → restore จาก backup/PITR (ขั้น 1) หรือจากไฟล์ของ workflow **Backup Database** (หัวข้อ "Backup" ด้านล่าง)

## Backup (สำเนานอก Supabase)

workflow **Backup Database** (`.github/workflows/backup-database.yml` → `scripts/backup/backup-db.sh`): `pg_dump` → ทดลอง restore เข้า Postgres
ชั่วคราวแล้วเทียบจำนวนแถวทุกตาราง → เข้ารหัสด้วย [age](https://github.com/FiloSottile/age) → เก็บเป็น artifact ของ run

| | staging | production |
|---|---|---|
| เมื่อไร | Run workflow เอง | **ทุกวันอาทิตย์ 03:00** (เวลาไทย) + Run workflow เอง (เช่น ก่อน migration ที่เสี่ยง) |
| approve | ไม่ต้อง | **ไม่ต้อง** — environment `backup-production` (Deployment branches = `develop`, ไม่มี reviewers) ต่อ DB ด้วย role อ่านอย่างเดียว `backup_reader` |
| DB user | `DIRECT_URL` ของ staging | secret `BACKUP_DB_URL` = `backup_reader.<ref>` เท่านั้น — user อื่น workflow ปฏิเสธ (`scripts/backup/load-backup-db-url.sh`) |
| เก็บไว้ | 7 วัน | 30 วัน |

- ในไฟล์มี: `app.dump` (ทุก schema ใน `prisma/schema/base.prisma`), `auth.dump` (บัญชี login: `auth.users` + `auth.identities` แบบ data-only),
  `manifest.txt`, จำนวนแถวต้นทาง/หลัง restore
- **ไฟล์สลิป** (bucket `slips` + `platFormSlip`): job `slips` ใน run เดียวกัน → artifact แยก `dorm-<target>-slips-<ts>.tar.age` (เข้ารหัสด้วย key เดียวกัน)
  ด้วย token อ่านอย่างเดียว `SLIPS_READ_TOKEN` (role `slip_reader`) — ตรวจไฟล์: `scripts/backup/slips-restore-check.sh <file>`; ตั้งครั้งแรก/ต่ออายุ token
  (issue `token-expiring` ล่วงหน้า 30 วัน): `docs/feature/ops/slip-files-backup.md`
- **ไม่มี:** โลโก้/QR/รูปโปรไฟล์ใน Storage (bucket `workspace`, `avatars`), ค่า config ของ Supabase (Auth/SMTP/template — ตั้งใหม่ตาม `docs/deploy/supabase-setup.md`)
- ข้อมูลส่วนตัวใน profile ยังเข้ารหัสด้วย `PROFILE_PII_ENCRYPTION_KEY` ของ environment นั้น — **restore แล้วต้องใช้ key ตัวเดิม** ไม่งั้นอ่านชื่อไม่ออก
- run ล้ม (dump/restore พัง, ตารางหาย, ตารางที่มีข้อมูลกลายเป็น 0 แถว) → GitHub ส่งอีเมลแจ้ง — จำนวนแถวต่างเล็กน้อยแค่เตือนใน log
  (มีคนใช้งานระหว่าง backup)
- **แจ้งเตือน production:** ล้ม/ยกเลิก → issue label `backup-alert` (job `notify`); ไม่มี backup production บน `develop` ที่สำเร็จใน 8 วัน →
  workflow **Backup Watchdog** (จันทร์ 09:00) เปิด issue เดียวกัน; backup เขียวรอบถัดไปปิด issue เอง — issue มีแค่ชนิด/เวลา/ลิงก์ run
- **ตั้ง role/environment ครั้งแรก (prod):** รัน `scripts/backup/create-backup-reader.sql` ใน SQL Editor (staging ก่อน) → Settings → Environments →
  `backup-production`: Deployment branches = `develop`, ไม่มี reviewers, secret `BACKUP_DB_URL` (session pooler `:5432`) — ดู `docs/feature/ops/weekly-backup-no-approval.md`
- ใช้ `pg_dump` 17 (image `postgres:17`) — ถ้า Supabase อัปเกรดเป็น Postgres 18 ต้องเปลี่ยน `PG_IMAGE` ใน script
- **ทดลอง restore ไฟล์ `.age` จริง** (ถอด → restore เข้า Postgres ทิ้งได้ในเครื่อง → เทียบจำนวนแถว/checksum เนื้อหาต่อตาราง/migration/ตารางหลัก/PII key):
  `make restore-test` (ถามทีละข้อ: เลือก backup → ยืนยันที่มา → วาง age key → PII? → เก็บ DB ไว้ดู?) — ดู `docs/ops/backup-restore.md`

### ตั้งกุญแจ (ครั้งเดียว)

```bash
brew install age
age-keygen -o ~/dorm-backup-key.txt      # พิมพ์ "Public key: age1…" ออกมา
```

1. Bitwarden → item ใหม่ "Dorm backup key (age)" → วาง**เนื้อหาทั้งไฟล์** `~/dorm-backup-key.txt` (บรรทัด `AGE-SECRET-KEY-…` คือ private key)
2. GitHub → Settings → Secrets and variables → Actions → **Variables** → `BACKUP_AGE_RECIPIENT` = public key (`age1…`) — เป็น variable ไม่ใช่ secret
   เพราะ public key เปิดเผยได้ (ใช้เข้ารหัสได้อย่างเดียว ถอดไม่ได้)
3. ลบไฟล์ออกจากเครื่อง: `rm ~/dorm-backup-key.txt` — **private key ห้ามอยู่ใน GitHub/repo/VPS** (ใครได้ไปก็เปิด backup ทุกไฟล์ได้)
4. ทดลอง: Actions → Backup Database → Run workflow `target=staging` → ดาวน์โหลด → ถอดตามหัวข้อถัดไปได้

กุญแจหาย = เปิด backup เก่าไม่ได้ทั้งหมด (ไม่มีทางกู้) — เปลี่ยนกุญแจ: สร้างคู่ใหม่ อัปเดต variable เก็บ private key ตัวเก่าไว้จนกว่า backup เก่าจะหมดอายุ (30 วัน)

### ถอดไฟล์

```bash
# Actions → run ที่ต้องการ → Artifacts → ดาวน์โหลด (ได้ .zip ที่มีไฟล์ .tar.age อยู่ข้างใน)
mkdir -p ~/dorm-restore && cd ~/dorm-restore && unzip ~/Downloads/dorm-production-<ts>.zip
# วาง private key จาก Bitwarden ลงไฟล์ชั่วคราว แล้วถอด
age -d -i ~/dorm-backup-key.txt dorm-production-<ts>.tar.age | tar -xf -
rm ~/dorm-backup-key.txt
cat manifest.txt
```

### Restore เข้า project ใหม่

ใช้เมื่อ project เดิมใช้ไม่ได้/หาย — ถ้าแค่ข้อมูลเสีย ให้ใช้ backup/PITR ของ Supabase ก่อน (เร็วกว่า ครบกว่า) — **ห้าม restore ทับ project ที่ใช้งานอยู่**

1. สร้าง project ใหม่ตาม `docs/deploy/supabase-setup.md` (region, Auth, SMTP, template, Data API, bucket) — **ไม่ต้อง** migrate/seed (ไฟล์มี
   schema + `_prisma_migrations` + ข้อมูลครบแล้ว)
2. restore (`DIRECT_URL` ของ project ใหม่ — แยกส่วนแบบ script เพราะรหัสผ่านอาจมี `@`):

   ```bash
   cd ~/dorm-restore
   export PGHOST=<pooler host> PGPORT=5432 PGUSER=postgres.<project-ref> PGDATABASE=postgres PGSSLMODE=require
   read -rs PGPASSWORD && export PGPASSWORD      # พิมพ์/วางรหัสผ่าน DB (ไม่ขึ้นจอ ไม่ลง history)
   PG="docker run --rm -i -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE -e PGSSLMODE -v $PWD:/r postgres:17"
   # schema public มีอยู่แล้วใน project ใหม่ — ตัดคำสั่งสร้างออก
   $PG sh -c "pg_restore -l /r/app.dump | grep -vE '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public ' > /r/app.list"
   $PG pg_restore --no-owner --no-privileges --exit-on-error -L /r/app.list -d postgres /r/app.dump
   $PG pg_restore --data-only --no-owner --exit-on-error -d postgres /r/auth.dump    # บัญชี login (ใช้รหัสผ่านเดิมได้)
   ```

3. `.env`/`PRODUCTION_DOTENV` ชี้ project ใหม่ (URL, keys, `DATABASE_URL`, `DIRECT_URL`) — **`PROFILE_PII_ENCRYPTION_KEY` ตัวเดิม** → build/deploy ใหม่
4. ตรวจ: login ด้วยบัญชีเดิมได้, ชื่อผู้ใช้อ่านออก, จำนวนห้อง/บิลตรงกับ `restored-counts.txt`
5. ไฟล์ใน Storage ไม่ได้มากับ backup DB — สลิปอยู่ในไฟล์ `…-slips-….tar.age` ของ run เดียวกัน: ถอดแล้วอัปโหลดกลับเข้า bucket `slips`/`platFormSlip`
   ด้วย path เดิม (`files/<bucket>/<path>`) เพื่อให้แถวใน DB ชี้ถูก; โลโก้/รูปโปรไฟล์ไม่มี backup — ให้ผู้ใช้อัปโหลดใหม่
6. ลบ `~/dorm-restore` เมื่อเสร็จ (มีข้อมูลจริงที่ไม่เข้ารหัสแล้ว)

> ขั้น `auth.dump` ยังไม่เคยซ้อมกับ project Supabase จริง — ซ้อมพร้อม checklist หัวข้อ 10 (restore เข้า project ทดลอง)

## Data scripts — รันสคริปต์ข้อมูลจากเครื่องกับ environment ที่เลือก

schema migration รันผ่าน GitHub Actions ส่วนสคริปต์ข้อมูล (backfill/ปรับข้อมูลครั้งเดียว) รันจากเครื่องเราผ่าน Makefile → `scripts/data-ops/cli.ts`
(ดีไซน์ + กติกาเต็ม: `docs/feature/ops/data-script-runner.md`)

```bash
make backup             ENV=staging            # backup → backups/<env>-<UTC ts>/ (prod เข้ารหัสด้วย age; ไม่ใส่ ENV = ถาม)
make backfill-pii       ENV=staging            # dry-run (ค่าเริ่มต้น — ไม่เขียน)
make backfill-pii       ENV=staging APPLY=1    # เขียนจริง แล้ว dry-run ซ้ำอัตโนมัติ (ต้องไม่เหลืองาน)
make update-plan-prices ENV=staging
make update-plan-prices ENV=staging APPLY=1
make seed-paid-plans    ENV=staging            # แผนที่ซื้อได้ (Plan/PlanFeature/FeatureLimit) ให้ตรง planCatalog.ts — สร้างแผนที่ขาดด้วย
make seed-paid-plans    ENV=staging APPLY=1
```

กติกาที่ CLI บังคับ (ไม่ต้องจำ แต่ควรรู้):
- `ENV` ต้องเป็น `dev` / `staging` / `prod` และต้องมีไฟล์ `.env.<env>` — **ไม่ใช้ `.env` เลย** (ตัวแปรที่ Makefile โหลดจาก `.env` ไม่ติดไปถึงสคริปต์)
- `DATA_OPS_PROJECT_REF` ในไฟล์ต้องตรงกับ project ใน `DIRECT_URL` และ `NEXT_PUBLIC_SUPABASE_URL` และ ref ของ prod ต้องไม่ซ้ำกับ dev/staging — กันใช้ไฟล์ผิด env
- ก่อนรันพิมพ์ `target / host / project / script / mode` — **ตรวจบรรทัดนี้ทุกครั้ง** (ไม่มีรหัสผ่าน/key ใน output)
- ไม่ใส่ `APPLY=1` = dry-run เสมอ; output ตัดบรรทัด `prisma:query` ออกให้
- **prod + `APPLY=1`:** ต้องมี backup ของ prod (project เดียวกัน, เข้ารหัสแล้ว, สำเร็จ) ที่**เริ่ม**ไม่เกิน 60 นาที ใน `backups/` แล้วต้องพิมพ์ `prod` ในเทอร์มินัล
  (pipe/CI ใช้ไม่ได้) — ไม่ผ่านข้อใด = ไม่เขียนอะไรเลย

### เตรียม `.env.<env>` (ครั้งเดียวต่อ environment)

1. `cp .env.staging.example .env.staging` (และ `.env.dev` / `.env.prod`) — ไฟล์จริงถูก gitignore แล้ว ส่วน `.example` มีแค่ placeholder
2. ใส่**เฉพาะ**ค่าที่สคริปต์ข้อมูลใช้: `DATA_OPS_PROJECT_REF`, `DIRECT_URL` (session pooler :5432), `NEXT_PUBLIC_SUPABASE_URL`, `PROFILE_PII_ENCRYPTION_KEY`
   (+ `PII_ENCRYPTION_KEYS`/`PII_ENCRYPTION_KEY_ID` ถ้ามี) และของ prod เพิ่ม `BACKUP_AGE_RECIPIENT` (public key `age1…` ตัวเดียวกับ GitHub variable)
   — ไม่ต้อง copy `.env` ทั้งไฟล์ (ไม่ต้องมี service role key ฯลฯ)
3. `PROFILE_PII_ENCRYPTION_KEY` **ต้องเป็นค่าเดียวกับที่แอปของ environment นั้นใช้** และ**คนละค่ากับ environment อื่น** — ทุกตัวมีสำเนาใน password manager แยกจาก server
4. `chmod 600 .env.*` — ไฟล์มีรหัสผ่าน DB ของ prod อยู่บนเครื่อง (เปิด FileVault ไว้)

### Backup ก่อนเขียนข้อมูล

- `make backup ENV=<env>` (ไม่ใส่ = ถาม env แล้วยืนยัน) ใช้ `scripts/backup/backup-db.sh` ตัวเดียวกับ workflow (Docker `postgres:17` — **เปิด Docker Desktop ก่อน**): dump → ทดลอง restore เข้า
  Postgres ชั่วคราว → เทียบจำนวนแถว → ผ่านแล้วถึงเขียน `data-ops.json` (marker ที่ประตู prod อ่าน)
- **prod:** ได้ `backups/prod-<ts>/backup.tar.age` + `manifest.txt` — ไฟล์ที่ยังไม่เข้ารหัสถูกลบทันทีหลังเข้ารหัส; dev/staging ได้ไฟล์ dump ตรงๆ (โฟลเดอร์ `700`)
- **private key ของ age ต้องอยู่ใน password manager** (item "Dorm backup key (age)" ตาม "ตั้งกุญแจ" ด้านบน) — เครื่องมีแค่ public key ใน `.env.prod`;
  ไม่มี private key = backup ทุกไฟล์เปิดไม่ได้
- **ตรวจว่าถอดได้จริง (บังคับสำหรับ prod ก่อน apply)** — ผลตรวจ restore ของ `backup-db.sh` พิสูจน์แค่ dump ก่อนเข้ารหัส ต้องถอดไฟล์ `.age` เองด้วย private key:
  (แนะนำ: `make restore-test` — วาง key แบบซ่อนตัวอักษร ไม่ลง disk, ตรวจจำนวนแถว/checksum/migration ครบกว่าและไม่แตก plaintext ลง disk —
  `docs/ops/backup-restore.md`; วิธีด้านล่างยังใช้ได้ถ้าไม่มี Docker image/เวลา)

  ```bash
  B=backups/prod-<ts>                                     # โฟลเดอร์ที่ make backup พิมพ์ออกมา
  mkdir -p ~/dorm-restore-check && chmod 700 ~/dorm-restore-check
  # วาง private key จาก password manager ลงไฟล์ชั่วคราว (ไม่อยู่ใน repo)
  age -d -i ~/dorm-backup-key.txt "$B/backup.tar.age" | tar -C ~/dorm-restore-check -xf -
  rm ~/dorm-backup-key.txt
  docker run --rm -v ~/dorm-restore-check:/b postgres:17 pg_restore --list /b/app.dump | grep -c 'TABLE DATA'   # ต้องเท่ากับ tables ใน manifest.txt
  rm -rf ~/dorm-restore-check                             # มีข้อมูลจริงที่ไม่เข้ารหัส
  ```

  ถอดไม่ได้ / จำนวนตารางไม่ตรง → **หยุด ห้าม apply** ตรวจว่า `BACKUP_AGE_RECIPIENT` ตรงกับ private key ใน password manager (`age-keygen -y <key file>`)
- backup ในเครื่องเป็นสำเนาชั่วคราวสำหรับงานนี้ — ลบ (`rm -rf backups/<env>-<ts>`) เมื่อตรวจในแอปผ่านแล้ว; backup ประจำยังเป็น workflow **Backup Database**

### ลำดับทุกครั้ง (dev → staging → prod)

1. **deploy** โค้ดที่มีสคริปต์นั้นไปที่ environment ก่อน (migration ผ่าน Actions แล้ว)
2. **backup** — `make backup ENV=<env>` (prod: ตามด้วย `make restore-test` ด้านบน)
3. **dry-run** — `make <script> ENV=<env>` อ่านจำนวน/สรุปว่าจะเปลี่ยนอะไร ตรวจบรรทัด `target=… project=…`
4. **apply** — `make <script> ENV=<env> APPLY=1` (prod: พิมพ์ `prod`) — ต้องทำภายใน 60 นาทีหลังเริ่ม backup ไม่งั้น backup ใหม่
5. **verify** — CLI รัน dry-run ซ้ำให้เอง (`--expect-none`) ต้องจบด้วย `done — verification passed` — ไม่ผ่าน: รันข้อ 4 ซ้ำได้ (ทุกสคริปต์ idempotent)
6. **ตรวจในแอป** — ตาม checklist ของสคริปต์ด้านล่าง

### เพิ่มสคริปต์ข้อมูลใหม่

1. สคริปต์ทำตามสัญญา: ไม่มี flag = เขียนจริง, `--dry-run` = ไม่เขียน (พิมพ์แค่จำนวน/สรุป), `--dry-run --expect-none` = exit 1 ถ้ายังมีงานค้าง, idempotent,
   ไม่พิมพ์ค่า secret/ข้อมูลที่ถอดรหัส, ใช้ `import "dotenv/config"` ได้ (CLI ชี้ไปที่ `.env.<env>` ให้)
2. ลง `scripts/data-ops/registry.ts` (`file` + ตัวแปรที่ต้องใช้ใน `requires`) แล้วเพิ่ม target ใน `Makefile` แบบเดียวกับ `backfill-pii` — `registry.spec.ts` fail ถ้าลืม
3. เพิ่มหัวข้อ checklist ตรวจในแอปของสคริปต์นั้นที่นี่

### เข้ารหัสข้อมูลที่เหลือ (F5 backfill) — `make backfill-pii`, ครั้งเดียวต่อ environment

โค้ดเวอร์ชันนี้เข้ารหัสช่องทางชำระเงิน (`PaymentMethod`, `PlatformPaymentSetting`), ที่อยู่/เบอร์หอพัก (`WorkSpaces`), hash key ของตาราง
`AuthAttempt`/`PasswordResetAttempt` และ redact สำเนาใน `AuditLog`/`ErrorLog` — แถวที่มีอยู่ก่อน deploy ต้องย้ายด้วย script
(ไม่มี schema migration) ดู `docs/fix/security/encrypt-remaining-pii-f5.md`

- ระหว่างยังไม่รัน หน้าเว็บยังใช้ได้ (อ่านแถวเดิมแบบ plaintext + log warn `pii.plaintext_read`)
- key ใน `.env.<env>` ผิด = script หยุดเองก่อนเขียน (ถอด profile ที่เข้ารหัสอยู่แล้วไม่ได้)
- **reset staging/dev ไม่ทำให้ไม่ต้อง backfill** — `scripts/staging/reset-staging-data.ts` เก็บ workspace ของ admin และ `PlatformPaymentSetting` ไว้ ยังเป็น plaintext
- verify: ตาราง verification ต้องเป็น **0 ทุกแถว**
- ตรวจในแอป: เปิดใบแจ้งหนี้ (แชร์/พิมพ์) — QR PromptPay ใส่ยอด + QR ธนาคารสแกนได้, ตั้งค่า → ช่องทางชำระเงิน แสดง/แก้ไขได้, ตั้งค่าหอพัก
  (ที่อยู่/เบอร์), admin → payment settings, หน้าซื้อแผนเห็นบัญชี/QR ของ platform, sign-in ผิดซ้ำยังโดนจำกัด
- ดู log ของแอปสักระยะ ไม่ควรมี `pii.plaintext_read` — ครบทุก environment แล้วทำ backlog AL-20 (อ่านแบบ strict)

### ปรับราคาแผน 6 พ.ย. 2569 — `make update-plan-prices`

แก้เฉพาะ `Plan.price` ของ Basic/Starter/Growth/Pro เป็น 99/199/499/899 ตาม `prisma/planCatalog.ts` (โควตา/FreeTrial/Reference ไม่แตะ) ดู
`docs/feature/tenant/plan-price-charm-2026-11.md`

- dry-run พิมพ์ `ราคาเดิม -> ใหม่` ต่อแผน + จำนวนใบสั่งซื้อที่ค้าง (คงยอดเดิม) + จำนวน tenant ที่ล็อกราคาสูงกว่า (ต่ออายุที่ราคาใหม่เอง)
- แผนไม่มีแถวใน DB → exit 1 ให้ seed ก่อน (ไม่สร้างแถวเอง)
- verify: `ไม่มีอะไรเปลี่ยน`
- ตรวจในแอป: `/settings/plan` การ์ดแผนแสดง 99/199/499/899, กดอัปเกรด Basic → Starter ยอด quote ถูก, `/help` หัวข้อแผนการใช้งานแสดงราคาใหม่,
  ใบสั่งซื้อที่ค้างก่อนปรับยังเป็นยอดเดิม

## Rotate key เข้ารหัส PII

ciphertext ใหม่ = `v2.<keyId>.…` และถอดด้วย key ใดก็ได้ใน ring — hash ทุกตัวผูกกับ `k1` (`PROFILE_PII_ENCRYPTION_KEY`) จึงไม่เปลี่ยนตอน rotate
(job เข้ารหัสใหม่ทั้งหมดด้วย key ใหม่ยังไม่มี — งานอนาคต)

1. `openssl rand -base64 32` → เก็บใน password manager **ก่อน**ใส่ env (key ใหม่ต่อ environment)
2. เพิ่มใน env: `PII_ENCRYPTION_KEYS=k2:<key ใหม่>` (มีอยู่แล้วต่อท้ายด้วย `,k3:<…>`) และ `PII_ENCRYPTION_KEY_ID=k2` → deploy
   (build ตรวจรูปแบบให้: id `[a-z0-9]`, ห้าม `k1`, ไม่ซ้ำ, base64 32 bytes, `PII_ENCRYPTION_KEY_ID` ต้องอยู่ใน ring)
3. ผล: ข้อมูลที่เขียนใหม่ใช้ `k2`, ของเดิม (`v1`, `v2.k1`) ยังอ่านได้, hash ไม่เปลี่ยน
4. **ห้ามลบ key เก่าออกจาก ring** จนกว่าจะมี job เข้ารหัสใหม่ที่นับได้ว่าไม่เหลือแถวที่ใช้ key นั้น — ลบเร็ว = ข้อมูลส่วนนั้นอ่านไม่ได้
5. **`k1` ห้ามลบเสมอ** (ราก hash + ถอด v1) — ถ้า `k1` รั่ว: rotate ตามข้างบน + เปลี่ยนราก hash เป็นงานแยก (trial claim/rate limit เริ่มนับใหม่)

## Checklist ก่อนประกาศเปิดใช้

- [ ] ซ้อมขั้น 0 ผ่าน
- [ ] bucket 4 ตัว private, Site URL ถูก, ตัดสินใจเรื่องยืนยันอีเมล (C1) แล้ว
- [ ] `PROFILE_PII_ENCRYPTION_KEY` อยู่ใน password manager แยกจาก VPS
- [ ] backup/PITR เปิดแล้ว และรู้แล้วว่าครอบ Storage หรือไม่ — ทดลอง restore แล้ว 1 ครั้ง
- [ ] `/privacy` และ `/terms` มีช่องทางติดต่อจริง (A3)
- [ ] smoke test ผ่าน, platform admin ตั้งแล้ว
- [ ] `docker compose logs cron` เห็น job ทั้ง 3 ตัว (เตือนหมดอายุ, `log-retention`, `auth-retention`) รันวันแรกและได้ผล `ok` (B5, B6)
