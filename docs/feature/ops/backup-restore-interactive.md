# คำสั่ง backup / restore แบบถามตอบ (`make backup`, `make restore-test`, `make remove-restore-test`)

> **สถานะ:** ✅ Implemented บน `chore/ops/db-restore-test` (2026-11-29, ยังไม่ commit) — `pnpm test:backup` (Docker fixture 6 ข้อ) + unit spec ผ่าน,
> ทดลอง `make restore-test` แบบถามตอบ + `make remove-restore-test` กับ fixture แล้ว — **`make backup` prod จริง (ssh `DEPLOY_SSH`) และ restore จาก backup prod ยังไม่ได้รัน (owner รันเอง)**
> ต่อจาก `docs/feature/ops/db-restore-test.md` (ยังไม่ commit — checksum ต่อตาราง + `MIGRATIONS_REF` อยู่ใน working tree แล้ว)

## Summary for owner

- **3 คำสั่งแทน 2 คำสั่งเดิม:** `make backup` (ถาม env → ยืนยัน → รัน), `make restore-test` (ถาม 5 ข้อ → ตรวจ → สรุปภาษาไทย),
  `make remove-restore-test` (ลบ DB ที่เก็บไว้ดู) — ชื่อเดิม `db-backup`/`db-restore-test` และ `MIGRATIONS_REF` ถูกลบ ไม่มี alias
- **manifest ของ backup ใหม่บอกว่ามาจากไหน:** env, เวอร์ชัน + git revision ของแอปที่รันอยู่, migration ล่าสุดที่ apply แล้ว (อ่านใน snapshot เดียวกับ dump)
  + checksum ต่อตาราง (มีแล้ว) → restore-test เทียบ migration กับ**เวอร์ชันนั้น**เสมอ ไม่ใช่ checkout
- **ต้องตัดสินใจ 1 ข้อ — อ่านเวอร์ชันของ prod จากไหน:** แนะนำ `ssh` ไป VPS แล้วอ่าน label ของ image ที่ `web-1`/`web-2` รันอยู่ (`make version` ที่มีอยู่แล้ว)
  → owner เพิ่ม `DEPLOY_SSH=deploy@<vps>` ใน `.env.prod` เอง; ssh ไม่ได้ = ถามเวอร์ชัน (เสนอ tag ที่ migration ตรงกับ DB เป็นค่า default)
- **key ไม่ลง disk:** วาง age secret key แบบไม่แสดงตัวอักษร → ส่งให้ `age` ทาง pipe (`/dev/fd`) ทุกครั้งที่ถอด ไม่เขียนไฟล์ ไม่ export
- **ใช้ใน automation ได้:** ทุกคำถามมี flag (`ENV=`, `FILE=`, `KEY_FILE=`, `PII=`, `KEEP=`, `YES=1`, `VERSION=`) — ครบ = ไม่ถามเลย, ไม่ครบและไม่ใช่ terminal = error
  ทันที (ไม่ค้างรอ), ตัวแปรที่ไม่รู้จัก (เช่นพิมพ์ `FIEL=`) = error
- **พิสูจน์ด้วย test (red ก่อน):** แก้ 1 แถวหลัง restore → FAIL บอกชื่อตาราง, ลบ 1 แถว → FAIL, key ผิด → FAIL, manifest เก่าไม่มี checksum → WARN,
  guard ยังปฏิเสธ host ของ dev/staging/prod — รันด้วย `pnpm test:backup` (ต้องมี Docker จึงไม่อยู่ใน `pnpm test`)
- **ที่ owner ต้องทำหลัง implement:** เพิ่ม `DEPLOY_SSH` ใน `.env.prod`, รัน `make backup` (dev ก่อน แล้ว prod), `make restore-test`
- **หมายเหตุ:** ตอนนี้มี container `dorm-restore-test-6cabd926` (ข้อมูล prod, `127.0.0.1:44344`) ค้างอยู่ — `make remove-restore-test` จะลบตัวนี้ด้วย

## บริบท/ปัญหา

- `make db-backup ENV=<env>` (`Makefile:84` → `scripts/data-ops/cli.ts` `backup()` → `scripts/backup/backup-db.sh`) ไม่บันทึกว่า DB ต้นทางรันแอปเวอร์ชันไหน
  — `manifest.txt` มีแค่ `server_version` ของ Postgres
- `make db-restore-test` (`Makefile:98` → `scripts/backup/restore-test.sh`) เทียบ migration กับ checkout ของเครื่อง (`restore-test-cli.ts` `checkoutMigrations()`) —
  การรันจริงครั้งแรก (2026-11-28) FAIL เพราะ checkout มี `20261121090000_plan_purchase_receipt` ที่ prod v0.8.0 ยังไม่มี; `MIGRATIONS_REF` แก้ได้แต่ต้องจำ tag เอง
- ต้องจำ flag 4-6 ตัว, key ต้องเป็นไฟล์บน disk (`AGE_IDENTITY_FILE`), ตัวแปรที่พิมพ์ผิดถูกเมินเงียบๆ (Make รับ `VAR=` อะไรก็ได้)
- `KEEP=1` ปล่อย container ข้อมูล prod ไว้ ต้องจำคำสั่ง `docker rm -f -v <ชื่อ>` เอง — เกิดจริงแล้ว (`6cabd926` ด้านบน)
- เวอร์ชันของแอปที่รันอยู่: prod = label `org.opencontainers.image.version`/`.revision` ของ image (`deploy/Makefile` `version:`, ใส่โดย
  `.github/workflows/docker-image.yml`) อ่านได้บน VPS เท่านั้น; staging = Vercel deploy branch `staging` อัตโนมัติ (ไม่มี tag); dev = ไม่มี deploy;
  แอปแสดงเวอร์ชันเฉพาะผู้ใช้ที่ login (`server/share/libs/appVersion.ts`) — ไม่มี endpoint สาธารณะ (และไม่ควรเพิ่ม: บอกเวอร์ชันให้คนนอก)

## แนวทางแก้ไข

### 1. `make backup`

```text
$ make backup
Environment? [prod] / staging / dev:
Source: prod — project <ref> (db.<ref>…), app v0.8.0 @ 1a2b3c4 (web-1 = web-2), read-only, age-encrypted
Continue? [y/N]: y
… (backup-db.sh เดิม) …
backup saved: backups/prod-20261129-120000Z
```

- **เวอร์ชันต้นทาง** (`scripts/data-ops/sourceVersion.ts`, pure function + ตัวอ่าน):
  - prod: `ssh -o BatchMode=yes -o ConnectTimeout=10 "$DEPLOY_SSH" 'cd ~/deployment && make -s version'` → parse แถว `web-1`/`web-2`
    → ต้องได้ version + revision เท่ากันทั้งสอง (ไม่เท่า = ระหว่าง rolling release → ถาม/หยุด)
  - staging: `git ls-remote origin refs/heads/staging` → `app_version=staging`, `app_revision=<sha>` (สิ่งที่ Vercel deploy)
  - dev: `app_version=none` (ไม่มี deploy)
  - อ่านไม่ได้ (ไม่มี `DEPLOY_SSH`, ssh ล้ม): ถาม `App version deployed on prod? [v0.8.0]` — default = tag ใหม่สุดที่รายชื่อ migration ใน git ตรงกับ
    `_prisma_migrations` ของ DB; non-interactive ต้องส่ง `VERSION=v<x.y.z>` ไม่งั้น error; tag ที่ตอบต้องมีใน git → `app_revision` = commit ของ tag
- **migration ล่าสุด:** `backup-db.sh` อ่าน `_prisma_migrations` ใน snapshot session เดียวกับ dump/checksum → `latest_migration`, `migrations_applied`
- **manifest.txt** เพิ่ม: `source_env`, `app_version`, `app_revision`, `app_version_source` (`image-labels`/`git-ls-remote`/`answered`/`none`),
  `latest_migration`, `migrations_applied` (ของเดิมครบ: `checksum_tables` ฯลฯ; `source-checksums.txt` อยู่ข้าง `source-counts.txt` ใน tar แล้ว)
- ส่งค่าเข้า `backup-db.sh` ผ่าน env (`SOURCE_ENV`, `APP_VERSION`, `APP_REVISION`, `APP_VERSION_SOURCE`) — workflow **Backup Database** ไม่ส่ง →
  `app_version=unknown` (restore-test จะถามเวอร์ชัน — ไม่เพิ่ม ssh ใน GitHub Actions)
- ถามผ่าน `cli.ts` (`readline` มีอยู่แล้ว `cli.ts:111`) — `ENV=` + `YES=1` ครบ = ไม่ถาม; ส่วน gate ของสคริปต์ข้อมูล (backup ≤ 60 นาที) ไม่เปลี่ยน แค่ข้อความ
  แนะนำคำสั่งเปลี่ยนเป็น `make backup ENV=prod`

### 2. `make restore-test`

```text
$ make restore-test
Backups (newest first):
  1) prod-20261129-120000Z   prod v0.8.0      40 tables   888 rows
  2) prod-20261126-091058Z   prod (unknown)   40 tables   888 rows
  …
Pick [1]:
This backup is from prod v0.8.0 @ 1a2b3c4 (20261031090000_meter_reading_unit_price_4dp). Correct? [Y/n]:
Paste the age secret key (AGE-SECRET-KEY-1…, hidden):
Check PII decryption too? [y/N]:
Keep the restored DB for inspection? [y/N]:
… ตรวจ …
สรุป: ผ่าน 7 / ไม่ผ่าน 0 / เตือน 1 — ใช้เวลา 6 วินาที
  ✓ จำนวนแถวตรงกับตอน backup  ✓ checksum เนื้อหาตรงกันทุกตาราง  ✓ migration ตรงกับ v0.8.0  …
```

- **a. เลือกไฟล์:** 5 โฟลเดอร์ใหม่สุดใน `backups/` ที่มี `backup.tar.age` (prod) หรือไฟล์ `.tar.age` ที่ส่งด้วย `FILE=`; อ่าน `manifest.txt` ที่อยู่นอก `.age`
  มาแสดง (ไม่ต้องถอด); Enter = ใหม่สุด
- **b. ยืนยันที่มา:** จาก `manifest.txt` นอก `.age` (สำเนา) แล้วตรวจซ้ำกับ `manifest.txt` ใน `.age` หลังถอด (ไม่ตรง = FAIL) — migration เทียบกับ
  `git ls-tree <app_revision>:prisma/migrations` เท่านั้น (commit ไม่มีในเครื่อง → `git fetch --tags origin` แล้วรันใหม่);
  backup เก่าไม่มี `app_revision` → ถาม tag (`VERSION=`) — ไม่มีทางเลือก "ใช้ checkout"
- **c. key:** `read -s` เข้าตัวแปร shell (ไม่ export) → ตรวจรูปแบบ `AGE-SECRET-KEY-1…` → ทุกครั้งที่ถอด `age -d -i <(printf '%s\n' "$KEY")` (pipe, ไม่ใช่ไฟล์;
  `printf` เป็น builtin จึงไม่โผล่ใน `ps`) → `unset` เมื่อจบ; `KEY_FILE=` สำหรับ automation (อ่านจากไฟล์ที่ owner ให้มา ไม่คัดลอก)
- **d. PII:** default No; Yes = ใช้ key จาก `.env.<source_env>` ของ backup (env มาจาก manifest ไม่ต้องถาม) — `PII=1`/`PII=0`
- **e. KEEP:** default No; ถามก่อนเริ่ม จึงติด label `dorm.restore-test.keep=1|0` + `dorm.restore-test.pid=<pid>` ตอนสร้าง container; Yes = จบแล้วพิมพ์
  host/port/user/database/รหัสผ่านสุ่ม + คำสั่ง `docker exec -it <ชื่อ> psql -U postgres` + คำเตือนข้อมูล prod + `make remove-restore-test`
- **สรุปภาษาไทยท้ายผล:** ชื่อ check ที่ผ่าน/ไม่ผ่าน/เตือน + เวลา — บรรทัดละเอียดด้านบนยังเป็นอังกฤษ (copy ไปค้นได้)
- check เหมือนเดิม: จำนวนแถว + checksum ต่อตาราง (ไม่ตรง = FAIL บอกชื่อตาราง, backup เก่าไม่มี checksum = WARN), migration (เทียบเวอร์ชันของ backup),
  ตารางหลักไม่ว่าง, PII (เลือกได้), จำนวนตาราง, บัญชี login
- logic ที่ตัดสินใจ (คำถามไหนต้องถาม, ตรวจ flag, parse manifest/รายการ backup, ข้อความสรุป) อยู่ใน `scripts/backup/restoreTest.ts` (pure) — bash ทำแค่ถาม/stream/Docker

### 3. `make remove-restore-test`

- หา container ที่มี label `dorm.restore-test=1` → ลบเฉพาะที่ `keep=1`, ไม่มี label keep (สร้างก่อนแผนนี้ เช่น `6cabd926`), หรือ `keep=0` ที่ pid เจ้าของตายแล้ว
  (รอบที่กำลังรันอยู่ไม่โดนลบ) → `docker rm -f -v` + พิมพ์ชื่อ/port/volume ที่ลบ
- โฟลเดอร์ชั่วคราว `${TMPDIR}/dorm-restore-test.*` ที่ไม่มี process เจ้าของ (เหลือจาก `kill -9`) → ลบ + พิมพ์
- ไม่มีอะไรค้าง → `nothing to remove`, exit 0

### 4. flag / ตัวแปรที่ไม่รู้จัก

| คำสั่ง | ตัวแปรที่รับ |
|---|---|
| `make backup` | `ENV=prod\|staging\|dev`, `YES=1`, `VERSION=v<x.y.z>` (เฉพาะตอนอ่านเวอร์ชันเองไม่ได้) |
| `make restore-test` | `FILE=<dir\|.tar.age>`, `KEY_FILE=<path>`, `PII=0\|1`, `KEEP=0\|1`, `YES=1` (ยืนยันที่มา), `VERSION=v<x.y.z>` (backup เก่า) |
| `make remove-restore-test` | — |

- Makefile: macro ตรวจตัวแปรที่มาจาก command line (`$(origin v) = command line`) ต่อ target — ไม่อยู่ในรายการ = `$(error unknown variable(s): … — allowed: …)`
  (ค่าใน `.env` ที่ `include` มี origin `file` จึงไม่โดน); script ตรวจค่าอีกชั้น (`PII=maybe` = error)
- ไม่ใช่ terminal (`[ -t 0 ]` เป็นเท็จ) และขาดคำตอบใด = error บอกชื่อ flag ที่ต้องใส่ — ไม่ค้างรอ input
- ลบ `MIGRATIONS_REF`, `AGE_IDENTITY_FILE`, `PII_ENV`, `PII_ENV_FILE` ทิ้ง (ใช้ `KEY_FILE`/`PII` แทน)

## Tests

### Business rule tests

`scripts/backup/restoreTest.spec.ts` (unit, `pnpm test`):

- **Rule A — guard** (มีอยู่แล้ว, คงไว้): `refuses any dev/staging/prod database host`, `refuses a remote Docker endpoint …`
- **Rule D' — migration เทียบเวอร์ชันของ backup**
  - `compares applied migrations with the deployed revision recorded in the manifest, not the checkout`
  - `asks for a tag when an old backup has no recorded revision, and never falls back to the checkout`
  - `fails when the manifest inside the archive disagrees with the copy outside it`
- **Rule G — คำถาม/flag**
  - `asks nothing when every answer is given by a flag`
  - `errors naming the missing flag instead of waiting when stdin is not a terminal`
  - `rejects an unknown variable and an invalid value (PII=maybe)`
  - `lists the 5 newest backups, newest first, and Enter picks the newest`
- **Rule H — เวอร์ชันต้นทาง** (`scripts/data-ops/sourceVersion.spec.ts`)
  - `reads version and revision from web-1 and web-2 image labels and refuses when they differ (mid-release)`
  - `suggests the newest tag whose migrations match the database when the version cannot be read`
- **Rule I — remove-restore-test เลือกถูกตัว**
  - `removes kept and pre-label containers, and orphaned ones whose owner process is gone, but not a run in progress`

`scripts/backup/restore-test.docker-spec.ts` (Docker + fixture จริง, `pnpm test:backup` — เขียนก่อน, ต้อง red จนกว่าจะมี `make restore-test` + seam ด้านล่าง):

- `fails naming the table when one row is changed after restore` — seam ทดสอบ `RESTORE_TEST_AFTER_RESTORE_SQL` (env ที่ script อ่าน เฉพาะเมื่อเรียกตรงจาก test,
  ไม่อยู่ในรายการตัวแปรของ `make`; รันใน container ทิ้งได้หลังผ่าน guard เท่านั้น) `update users."Profile" set "firstName" = 'x' where id = …`
- `fails when one row is deleted after restore` (FAIL ทั้งจำนวนแถวและ checksum ของตารางนั้น)
- `fails with "cannot decrypt" for the wrong key, before any container is created`
- `warns, not fails, for an old manifest without checksums (and asks for the version)`
- `refuses a restore target that points at a dev/staging/prod host` (เขียน `.env.*` ปลอมใน repo ชั่วคราวของ test — ไม่แตะ `.env*` จริง)

### Wiring/plumbing tests

- fixture (เหมือนรอบก่อน): Postgres 17 ที่มี schema/ตารางชื่อจริง + `_prisma_migrations` ของ tag จริง → `backup-db.sh` จริง (พร้อม `APP_VERSION`/`APP_REVISION`) →
  `tar | age` → `make restore-test FILE=… KEY_FILE=… PII=0 KEEP=0 YES=1` (ไม่ถาม)
- manual: `make backup` / `make restore-test` แบบตอบเองทุกข้อ, Ctrl-C ระหว่างวาง key, `KEEP=1` แล้ว `make remove-restore-test`, รัน `remove-restore-test` ซ้ำ
  (ต้อง `nothing to remove`)
- `make backup FIEL=x` / `make restore-test PII=maybe` → error

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:backup` (ต้องเปิด Docker)
- owner: เพิ่ม `DEPLOY_SSH=deploy@<vps>` ใน `.env.prod` → `make backup` เลือก dev แล้ว prod → `make restore-test` (ตอบเอง) → คาด PASS ทุกข้อ + migration เทียบ v0.8.0
  → กรอกเวลาใน `docs/ops/backup-restore.md` → `make remove-restore-test`
- อัปเดต `docs/ops/backup-restore.md`, `docs/deploy/production-runbook.md`, `docs/feature/ops/data-script-runner.md`, `CLAUDE.md` ให้ใช้ชื่อคำสั่งใหม่
