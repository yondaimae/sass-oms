# รันสคริปต์ข้อมูลจากเครื่อง dev กับ environment ที่เลือก (dev / staging / prod)

> **Status: ✅ Implemented** — branch `feat/data-ops-runner` (แตกจาก `feat/plan-price-charm`) 7 พ.ย. 2569 (commit แล้ว 8 พ.ย. 2569 — ยังไม่ merge; merge หลัง feat/plan-price-charm)
> user approve: D1 โฟลเดอร์จาก `backup-db.sh`, D2 เข้ารหัส backup prod ด้วย age, D3 `.env.<env>` เฉพาะ key ที่ใช้, D4 commit ราคาก่อนแล้วแตก branch นี้ (merge ราคาก่อน)

## บริบท/ปัญหา

Schema migration รันผ่าน GitHub Actions แล้ว (`migrate-staging.yml`, `migrate-production.yml`) แต่สคริปต์ข้อมูลยังต้องรันจากเครื่อง user:
`scripts/backfill-encrypt-remaining-pii.ts` (F5) และ `prisma/update-plan-prices-2026-11.ts` — ตอนนี้ไม่มีทางรันกับ staging/prod อย่างปลอดภัย

จุดเสี่ยงที่ trace จากโค้ดจริง:

1. **`Makefile:3-6` include `.env` แล้ว `export` ทุกตัวแปรให้ทุก target** — target ใหม่ที่เรียกสคริปต์ตรงๆ จะได้ `DATABASE_URL`/key ของ dev ติดไปเสมอ
2. **สคริปต์ทั้งสองและ `server/share/libs/prisma.ts:1` ใช้ `import "dotenv/config"`** — dotenv ไม่ทับตัวแปรที่มีอยู่ แต่**เติมตัวที่ขาด**จาก `.env`
   → ถ้า `.env.prod` ลืม `PROFILE_PII_ENCRYPTION_KEY` สคริปต์จะได้ key ของ dev มาเข้ารหัสข้อมูล prod (F5 มี `assertKeyMatchesDatabase()` กันไว้ชั้นหนึ่ง แต่ไม่ควรพึ่งชั้นเดียว)
3. **`server/share/libs/prisma.ts:27` เปิด `log: ['query', …]` เสมอ** — ทุก query พิมพ์ `prisma:query …` (SQL ไม่มีค่า แต่รก)
4. **`pg_dump` บนเครื่องเป็น 14.17** (Homebrew) — Supabase ใหม่กว่า pg_dump จะไม่ยอม dump ส่วน `scripts/backup/backup-db.sh` (ที่ workflow
   `backup-database.yml` ใช้) รัน pg_dump จาก image `postgres:17` ผ่าน Docker + ทดลอง restore + เทียบจำนวนแถวอยู่แล้ว (เครื่องมี Docker)
5. **`.gitignore:10-11` ignore แค่ `.env*.local` กับ `/.env`** — `.env.staging`/`.env.prod` จะถูก commit ได้; `.dockerignore` มี `.env*` แล้วแต่ยังไม่มี `backups/`
   (dump ของ prod จะเข้า build context)
6. DB URL ของ Supabase รหัสผ่านอาจมี `@` (`backup-db.sh` แยกส่วนเองแล้ว) และมีตัวอ่าน project ref ให้แล้วที่
   `scripts/staging/resetStagingPlan.ts:93` (`supabaseProjectRef` — เทียบ ref จาก `DIRECT_URL` กับ `NEXT_PUBLIC_SUPABASE_URL`)

### ทำไมไม่ใช้ Makefile ล้วน (ตอบคำถาม macOS)

Makefile เป็นจุดเรียกที่ดี (คำสั่งเหมือนที่ขอทุกตัว) แต่**ไม่เหมาะเป็นที่วาง logic ความปลอดภัย** บน macOS: make ที่มากับเครื่องเป็น GNU make 3.81 (2006),
`include .env` + `export` ด้านบนไฟล์ทำให้ทุก recipe ได้ env ของ dev ติดไป, การ parse URL ที่รหัสผ่านมี `@`, ถาม "พิมพ์ prod", เช็คอายุ backup
และกรอง output ด้วย shell เปราะและ test ไม่ได้

**เสนอ:** Makefile เป็น wrapper บรรทัดเดียวต่อ target → **Node CLI `scripts/data-ops/cli.ts`** (รันด้วย `tsx` ที่มีอยู่แล้ว) ทำกติกาทั้งหมด
แยก logic เป็น pure function ที่ test ด้วย Vitest ได้ — คำสั่งและกติกาเหมือนที่ขอทุกข้อ

## แนวทางแก้ไข

### คำสั่ง (เหมือนที่ขอ)

```
make backup             ENV=staging
make backfill-pii       ENV=staging            # dry-run (default)
make backfill-pii       ENV=staging APPLY=1    # เขียนจริง แล้ว dry-run ซ้ำอัตโนมัติ
make update-plan-prices ENV=staging
make update-plan-prices ENV=staging APPLY=1
```

```make
# Makefile — ส่ง ENV/APPLY เป็น argument (CLI ไม่อ่าน env ที่ make export มาจาก .env)
DATA_OPS = pnpm exec tsx scripts/data-ops/cli.ts
backup:   # (2026-11-29: ถาม env/ยืนยันได้ + บันทึกเวอร์ชันต้นทาง — docs/feature/ops/backup-restore-interactive.md)
	@$(DATA_OPS) backup --env "$(ENV)" --yes "$(YES)" --version "$(VERSION)"
backfill-pii:
	@$(DATA_OPS) run backfill-pii --env "$(ENV)" $(if $(filter 1,$(APPLY)),--apply)
update-plan-prices:
	@$(DATA_OPS) run update-plan-prices --env "$(ENV)" $(if $(filter 1,$(APPLY)),--apply)
```

### โครงไฟล์

```
scripts/data-ops/
├── cli.ts              # entry: parse argv → ทำตามแผนจาก plan.ts (spawn, prompt, เขียน marker) — บางที่สุด
├── registry.ts         # ★ รายการสคริปต์ข้อมูล — เพิ่มสคริปต์ใหม่ = เพิ่ม 1 entry + 1 target ใน Makefile
├── targetEnv.ts        # Rule A/B: ตรวจ ENV, อ่าน .env.<env>, project ref, สร้าง env ของ child process
├── backupGate.ts       # Rule D: หา backup ล่าสุดของ env นั้น อายุ ≤ 60 นาที project ref ตรง
├── plan.ts             # Rule C/E: ลำดับขั้น (dry-run | apply → dry-run --expect-none)
├── outputFilter.ts     # Rule F: ตัดบรรทัด prisma:query
└── *.spec.ts
```

`registry.ts`:
```ts
export const DATA_SCRIPTS = {
    'backfill-pii': {file: 'scripts/backfill-encrypt-remaining-pii.ts', requires: ['PROFILE_PII_ENCRYPTION_KEY']},
    'update-plan-prices': {file: 'prisma/update-plan-prices-2026-11.ts', requires: []},
} satisfies Record<string, DataScript>;
```

**สัญญาของสคริปต์ข้อมูล (ทุกตัวที่ลง registry ต้องทำตาม):** ไม่มี flag = เขียนจริง, `--dry-run` = ไม่เขียน พิมพ์แค่จำนวน/สรุป,
`--dry-run --expect-none` = exit 1 ถ้ายังมีงานค้าง (ใช้ตรวจหลัง apply), ไม่พิมพ์ค่า secret/ข้อมูลที่ถอดรหัส, idempotent

### Rule A — ENV ต้องระบุและถูกต้อง
- `--env` ต้องเป็น `dev|staging|prod` เท่านั้น ว่าง/ค่าอื่น → abort ก่อนอ่านไฟล์ใดๆ
- ต้องมีไฟล์ `.env.<env>` — ไม่มี → abort (**ไม่ fallback ไป `.env`** แม้ ENV=dev)

### Rule B — โหลดแค่ `.env.<env>` เท่านั้น
- อ่านด้วย `dotenv.parse()` (ไม่แตะ `process.env` ของ CLI) แล้ว spawn สคริปต์ด้วย env ที่**สร้างใหม่ทั้งหมด**:
  allowlist จากเครื่อง (`PATH`, `HOME`, `TMPDIR`, `LANG`, `TERM`) + ค่าจาก `.env.<env>` + `DATABASE_URL = DIRECT_URL` (session pooler แบบเดียวกับ
  `make migrate`/`seed`) + `DOTENV_CONFIG_PATH=.env.<env>` (ให้ `import "dotenv/config"` ในสคริปต์/`prisma.ts` โหลดไฟล์เดียวกัน ไม่ใช่ `.env`)
  + `DOTENV_CONFIG_QUIET=true` → ตัวแปรที่ make export มาจาก `.env` หายหมด
- ตรวจ key ที่จำเป็น (`DIRECT_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `DATA_OPS_PROJECT_REF` + `requires` ของสคริปต์) ขาดตัวไหน → abort บอกแค่ชื่อตัวแปร
- **กันไฟล์ env ผิดตัว:** `DATA_OPS_PROJECT_REF` ในไฟล์ต้องตรงกับ ref ที่อ่านจาก `DIRECT_URL` และ `NEXT_PUBLIC_SUPABASE_URL` (ใช้
  `supabaseProjectRef` เดิม — ย้ายไป `scripts/data-ops/` แล้วให้ staging reset import จากที่ใหม่) และถ้า ENV=prod ref ต้องไม่ซ้ำกับ ref ใน
  `.env.dev`/`.env.staging` ที่มีอยู่ (กัน copy ไฟล์แล้วลืมแก้)
- ก่อนรันพิมพ์: `target=staging  host=aws-0-….pooler.supabase.com  project=<ref>  script=backfill-pii  mode=dry-run` — ไม่พิมพ์ URL/user/password/key

### Rule C — default คือ dry-run
- ไม่มี `APPLY=1` → รันสคริปต์ด้วย `--dry-run` ครั้งเดียว; `APPLY=1` → เขียนจริง (Make: `APPLY` ค่าอื่นที่ไม่ใช่ `1` = dry-run)

### Rule D — prod + APPLY=1 ต้องยืนยันและมี backup สด
- ต้องเป็น TTY แล้วพิมพ์ `prod` ตรงตัว — ไม่ใช่ TTY / พิมพ์อย่างอื่น → abort
- ต้องมี backup ใน `backups/` ที่: env = prod, project ref ตรงกับเป้าหมาย, สำเร็จ (มี marker ที่ CLI เขียนหลัง `backup-db.sh` exit 0), อายุ ≤ 60 นาที
  (อ่านเวลาจาก marker ไม่ใช่ mtime ของไฟล์) — ไม่มี → abort บอกให้รัน `make backup ENV=prod`
- ลำดับ: ตรวจ backup ก่อน แล้วค่อยถาม (ไม่ให้พิมพ์ยืนยันแล้วค่อยมาเจอว่าไม่มี backup)

### Rule E — หลัง APPLY=1 รัน dry-run ซ้ำอัตโนมัติ
- apply สำเร็จ → รัน `--dry-run --expect-none` ทันที; apply fail → ไม่รันต่อ exit ตาม apply; dry-run ซ้ำเจองานค้าง → exit 1
- แก้ 2 สคริปต์ให้รองรับ `--expect-none`: backfill — ส่วน `verify()` ที่มีอยู่แล้ว (เหลือ > 0 → exit 1); ราคาแผน — `changes`/`missing` ไม่ว่าง → exit 1

### Rule F — ไม่มี secret และไม่มี noise ใน output
- stdout/stderr ของ child ผ่านตัวกรองทีละบรรทัด ตัดบรรทัดที่ขึ้นต้น `prisma:query` (แยก process ยังเห็น error/warn ของ Prisma ปกติ)
- ข้อความ error ของ CLI ระบุแค่ชื่อตัวแปร/ไฟล์ ไม่ใส่ค่า

### `make backup [ENV=<env>]` (เดิม `make db-backup` — เปลี่ยนชื่อ 2026-11-29)
- ใช้ `scripts/backup/backup-db.sh` เดิม (pg_dump 17 ผ่าน Docker + ทดลอง restore + เทียบจำนวนแถว) ส่ง `DB_URL` = `DIRECT_URL` ผ่าน env ของ child เท่านั้น
- ผลลัพธ์: **`backups/<env>-<UTC timestamp>/`** (`app.dump`, `auth.dump`, `manifest.txt`, + `data-ops.json` = `{env, projectRef, createdAt}` ที่ CLI เขียนเมื่อ
  script สำเร็จ) — เป็นโฟลเดอร์ไม่ใช่ไฟล์ `.dump` เดียวตามที่ขอ เพราะ backup เดิมแยกบัญชี login (`auth.dump`) ออกมาและมีผลตรวจ restore (ดู D1)
- ตั้ง permission โฟลเดอร์ `700`
- (D2) prod: เข้ารหัสด้วย `age` + public key เดียวกับ workflow แล้วลบไฟล์ที่ไม่เข้ารหัส

### ไฟล์ config
- `.env.dev.example`, `.env.staging.example`, `.env.prod.example` — placeholder ล้วน: `DATA_OPS_PROJECT_REF=`, `DIRECT_URL=postgresql://postgres.<ref>:<password>@<host>:5432/postgres`,
  `NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co`, `PROFILE_PII_ENCRYPTION_KEY=`, `PII_ENCRYPTION_KEYS=` (optional), `PII_ENCRYPTION_KEY_ID=` (optional)
  — ใส่เฉพาะที่สคริปต์ข้อมูลต้องใช้ (ไม่มี service role key ฯลฯ ลดของลับบนเครื่อง)
- `.gitignore`: `/.env.*` + `!/.env.*.example`, `/backups/` — `.dockerignore`: `backups/` (`.env*` มีแล้ว)

### Docs
- `docs/deploy/production-runbook.md` — หัวข้อใหม่ "รันสคริปต์ข้อมูลจากเครื่อง (data-ops)": เตรียม `.env.<env>` (ref ต้องตรง, key คนละตัวต่อ env), ลำดับ
  **backup → dry-run → apply → verify (dry-run ซ้ำอัตโนมัติ ต้องได้ 0/ไม่มีอะไรเปลี่ยน) → ตรวจในแอป** พร้อม checklist ตรวจในแอปของแต่ละสคริปต์
  (F5: ใบแจ้งหนี้ share/QR, ตั้งค่าช่องทางรับเงิน, ข้อมูลหอ, ตั้งค่ารับเงินของแอดมิน, หน้าซื้อแผน; ราคา: `/settings/plan`, `/help`, quote อัปเกรด)
  — หัวข้อ F5 backfill เดิมเปลี่ยนไปใช้คำสั่ง make, วิธีเพิ่มสคริปต์ใหม่ (สัญญา + registry + target)
- `CLAUDE.md` § 1 — เพิ่ม target ใหม่ในรายการ Makefile

### ประเด็นให้ user ตัดสิน
- **D1** backup เป็นโฟลเดอร์ `backups/<env>-<ts>/` (ใช้ `backup-db.sh` เดิม: Docker pg_dump 17 + ทดลอง restore) แทนไฟล์ `.dump` เดียวจาก pg_dump 14 ของเครื่อง
- **D2** backup ของ prod เข้ารหัสด้วย `age` (public key เดียวกับ workflow, ถอดด้วย private key ใน Bitwarden) — staging/dev ไม่เข้ารหัส
- **D3** `.env.<env>` ใส่เฉพาะ key ที่สคริปต์ข้อมูลใช้ + `DATA_OPS_PROJECT_REF` (ไม่ copy `.env` ทั้งก้อน)
- **D4** ทำบน branch ไหน — `prisma/update-plan-prices-2026-11.ts` ยังไม่ commit อยู่บน `feat/plan-price-charm`

## Tests

### Business rule tests
- **Rule A** (`targetEnv.spec.ts`)
  - `it('Rule A: refuses a missing or unknown ENV before reading any file')` (ว่าง, `production`, `../x`)
  - `it('Rule A: refuses when .env.<env> does not exist instead of falling back to .env')`
- **Rule B** (`targetEnv.spec.ts`)
  - `it('Rule B: builds the child env only from .env.<env> plus a small allowlist — values inherited from .env are dropped')`
  - `it('Rule B: points dotenv/config at .env.<env> and uses DIRECT_URL as DATABASE_URL')`
  - `it('Rule B: names the missing variables (never their values) when a required key is absent')`
  - `it('Rule B: refuses when DATA_OPS_PROJECT_REF does not match the project in DIRECT_URL / NEXT_PUBLIC_SUPABASE_URL')`
  - `it('Rule B: refuses prod when its project ref equals the dev or staging ref')`
  - `it('Rule B: describes the target as env + host + project ref with no password or user in the text')`
- **Rule C/E** (`plan.spec.ts`)
  - `it('Rule C: runs only --dry-run when APPLY is not given')`
  - `it('Rule E: after an apply, runs --dry-run --expect-none and fails the run if work is left')`
  - `it('Rule E: does not run the verification dry-run when the apply step failed')`
- **Rule D** (`backupGate.spec.ts` + `plan.spec.ts`)
  - `it('Rule D: accepts a successful prod backup of the same project made within 60 minutes')`
  - `it('Rule D: rejects a backup older than 60 minutes, of another env/project, or without the success marker')`
  - `it('Rule D: checks the backup before asking to type prod, and refuses anything but the exact word or a non-TTY')`
  - `it('Rule D: never asks for confirmation or a backup on dev/staging or on a prod dry-run')`
- **Rule F** (`outputFilter.spec.ts`)
  - `it('Rule F: drops prisma:query lines and keeps every other line, including ones split across chunks')`
- **สัญญา `--expect-none`** — backfill: แยกตัดสิน exit code เป็นฟังก์ชันใน `scripts/pii-backfill/planRowUpdate.ts`
  `it('exits non-zero on --expect-none when any plaintext remains')`; ราคา: `prisma/planPriceUpdate.ts`
  `it('exits non-zero on --expect-none when a plan price still differs or is missing')`

### Wiring/plumbing tests
- `registry.spec.ts`: `it('every registered script file exists and has a Makefile target calling it')` (อ่าน Makefile — กันลืม target ตอนเพิ่มสคริปต์)
- `resetStagingPlan.spec.ts` เดิมยังผ่านหลังย้าย `supabaseProjectRef`
- `scripts/data-ops/*.spec.ts` อยู่ใน `scripts/**/*.spec.ts` ของ `vitest.config.ts` แล้ว

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build` (ไม่แตะแอป — ไม่ต้อง `test:int`/`test:e2e`)
- ทดสอบมือ (ไม่เขียน DB): `make backfill-pii` (ไม่ใส่ ENV → abort), `make backfill-pii ENV=production` (abort), `make backfill-pii ENV=dev` ตอนยังไม่มี
  `.env.dev` (abort), dry-run ของทั้งสองสคริปต์กับ dev, `make update-plan-prices ENV=prod APPLY=1` ตอนไม่มี backup (abort ก่อนถาม)
- user: `make backup ENV=dev` แล้ว apply บน dev ก่อน staging/prod

## สิ่งที่เปลี่ยนระหว่าง implement
- `supabaseProjectRef` **ไม่ย้าย** — `targetEnv.ts` import จาก `scripts/staging/resetStagingPlan.ts` (ไฟล์นั้นไม่มี import อื่น) เลี่ยงแก้ไฟล์ของ staging reset
- `createdAt` ใน marker = เวลา**เริ่ม** backup (ตรงกับชื่อโฟลเดอร์) — นับ 60 นาทีจากตอนเริ่ม เข้มกว่านับจากตอนเสร็จ (backup dev ใช้ ~7 นาที)
- prod: dump ลง `backups/<name>.partial/` ก่อน เข้ารหัสเป็น `backups/<name>/backup.tar.age` + copy `manifest.txt` (มีแค่จำนวน) แล้วลบ `.partial`; ล้มกลางทาง = ลบทั้งสองโฟลเดอร์ ไม่มี marker
- ประตู prod ต้องการ marker `encrypted: true` ด้วย (backup prod ที่ไม่เข้ารหัสใช้ไม่ได้)
- env ของ `backup-db.sh` = allowlist + `DB_URL` เท่านั้น (ไม่ส่ง key เข้ารหัสไปด้วย); allowlist มี `USER`, `SHELL`, `LC_ALL`, `DOCKER_HOST`/`DOCKER_CONTEXT`/`DOCKER_CONFIG` เพิ่ม
- error ที่ไม่ใช่ของ CLI พิมพ์แค่ชนิด (`TypeError` ฯลฯ) — ข้อความ error ของ `new URL` อาจมี URL ทั้งเส้น
- `.env.dev` / `.env.staging` / `.env.prod` ไม่ชนกับไฟล์ที่ Next.js โหลดเอง (`.env.development` / `.env.production` / `.env.test`)
- ตรวจแล้วบนเครื่อง (ไม่เขียน DB): ENV ว่าง/ผิด/ไม่มีไฟล์ → abort; dry-run ทั้งสองสคริปต์บน dev ผ่าน make (ไม่มี `prisma:query`); `--expect-none`
  ตอนยังมีงาน → exit 1; prod + APPLY=1 ไม่มี backup → abort ก่อนถาม, มี backup แต่ stdin ไม่ใช่ TTY → abort; ref ซ้ำ dev / ref ไม่ตรง → abort;
  ต่อ DB ไม่ได้ → ข้อความไม่มีรหัสผ่าน; backup แบบ prod (ชี้ dev + age key ทิ้งได้) → ถอดได้ + `pg_restore --list` ครบ 40 ตาราง แล้วลบทิ้ง
