# ทดลอง restore backup ที่เข้ารหัส (`make restore-test`, เดิม `make db-restore-test`)

> **อัปเดต 2026-11-29:** คำสั่งเปลี่ยนเป็นแบบถามทีละข้อ — `make backup` / `make restore-test` / `make remove-restore-test`; flag `AGE_IDENTITY_FILE`/`PII_ENV`/
> `PII_ENV_FILE`/`MIGRATIONS_REF` ถูกลบ (แทนด้วย `KEY_FILE`/`PII=1`/เวอร์ชันใน manifest) — ดู `docs/feature/ops/backup-restore-interactive.md`; ตาราง test/ผลรันด้านล่างเป็นบันทึกของรอบ 2026-11-26
> **สถานะ:** ✅ Implemented บน `chore/ops/db-restore-test` (2026-11-26, ยังไม่ commit) — ทดสอบกับ fixture ที่สร้างด้วย `backup-db.sh` จริงแล้ว
> (ผ่าน, key ผิด, Docker remote, backup ขาด migration/ตารางหลักว่าง, PII key ผิด, `KEEP=1`, SIGTERM กลางทาง) — **restore จาก backup prod จริงยังไม่ได้รัน
> (owner รันเอง)** วิธีใช้: `docs/ops/backup-restore.md`

## Summary for owner

- **ทำไม:** launch blocker เรื่องข้อมูลหาย — มี backup prod ที่เข้ารหัสแล้ว แต่ยังไม่เคยพิสูจน์ว่า "ไฟล์ `.age` ที่เก็บไว้" ถอด + restore ได้ครบ
  (ผลตรวจใน `backup-db.sh` พิสูจน์แค่ dump ก่อนเข้ารหัส)
- **คำสั่ง:** `make restore-test` (ถามทีละข้อ; automation: `FILE= KEY_FILE= PII=0|1 KEEP=0|1 YES=1 [VERSION=]`) → PASS/FAIL + สรุปภาษาไทย + เวลา, exit 1 ถ้า check ใด fail
- **ปลอดภัย:** restore เข้า container `postgres:17` ที่สร้างเองเท่านั้น (ชื่อ/port สุ่ม, 127.0.0.1, data ใน RAM) — guard ปฏิเสธถ้าชน host ใน `.env*`
  หรือ Docker ไม่ใช่เครื่องนี้; ถอดแบบ stream ไม่มี dump ไม่เข้ารหัสบน disk; ลบ container/ไฟล์ชั่วคราวทุกกรณี
- **ตรวจ:** จำนวนแถว + **checksum เนื้อหา**ทุกตารางเทียบกับตอน backup, จำนวนตาราง, บัญชี login, ตารางหลักไม่ว่าง, migration = ของเวอร์ชันที่ deploy อยู่ตอน backup (manifest บันทึก; backup เก่า = ถาม `VERSION`), (เลือกได้) ถอด PII ตัวอย่าง — พิมพ์แค่จำนวน
- **checksum (2026-11-29):** `make backup` เก็บ `source-checksums.txt` (md5 ต่อตาราง แถวเรียงตาม PK) ที่คำนวณใน snapshot เดียวกับ `pg_dump`
  → ค่าตรงกับ dump พอดีแม้ prod มีคนเขียนระหว่าง backup; ไม่เท่าหลัง restore = FAIL บอกชื่อตาราง; backup เก่าที่ไม่มี = WARN
  (backup `prod-20261126-091058Z` จะได้ WARN ข้อนี้ — ทำ backup ใหม่เพื่อได้ PASS)
- **แก้ `make backup` เล็กน้อย:** เพิ่ม `source-auth-counts.txt` (จำนวน `auth.users`/`auth.identities`) — counts ของตารางแอปมีอยู่แล้ว
  (`source-counts.txt` + `restored-counts.txt` ใน tar) จึงไม่ต้องเพิ่ม; backup ก่อนหน้านี้ (รวม `prod-20261126-091058Z`) จะได้ WARN ข้อ auth แทน PASS
- **ที่ต้องทำต่อ:** owner รัน `make backup` (prod) แล้ว `make restore-test` กับ backup นั้น แล้วกรอกเวลาใน `docs/ops/backup-restore.md` "เวลาที่วัดได้"
  ถ้า checkout มี migration ใหม่ — เกิดจริงในการรันครั้งแรก 2026-11-28: checkout มี `20261121090000_plan_purchase_receipt` ที่ prod v0.8.0 ยังไม่มี)

## บริบท/ปัญหา

- `scripts/backup/backup-db.sh` dump (`pg_dump -Fc`) → restore ทดลองเข้า Postgres ชั่วคราว → เทียบจำนวนแถว → `scripts/data-ops/cli.ts` (`backup()`)
  เข้ารหัส tar ทั้งโฟลเดอร์ด้วย `age -r` แล้วลบ plaintext — ผลตรวจเกิด**ก่อน**เข้ารหัส
- วิธีตรวจไฟล์ `.age` ที่มีอยู่ (runbook "ตรวจว่าถอดได้จริง") แตก tar ลง `~/dorm-restore-check` (plaintext บน disk) และนับแค่จำนวน `TABLE DATA` ใน TOC
  — ไม่ได้ restore ไม่ได้นับแถว ไม่ได้ตรวจ migration/บัญชี login/PII key
- `Makefile` `include .env` + `export` → ทุก target ได้ `DATABASE_URL`/`DIRECT_URL`/`PROFILE_PII_ENCRYPTION_KEY` ของ dev มาใน env — เครื่องมือ restore ต้องไม่หยิบไปใช้

## แนวทางแก้ไข

- `scripts/backup/restore-test.sh` — orchestrator (bash): ถอด/stream/Docker/psql, ล้าง env ที่ Makefile export, temp dir `0700` + `trap` (EXIT/INT/TERM/HUP)
  - restore `app.dump` จาก stdin: `drop schema public` ก่อนแทนการกรอง TOC ด้วย `-L` (custom format จาก stdin seek ไม่ได้)
  - `auth.dump` (data-only ของตาราง Supabase): `pg_restore -f -` → awk สร้าง `CREATE TABLE auth.<t> (<cols> text)` จากหัว `COPY` → psql
  - container: `--tmpfs` สำหรับ PGDATA, `-p 127.0.0.1:<สุ่ม>:5432`, label `dorm.restore-test=1`, รหัสผ่านสุ่มส่งทาง env
- `scripts/backup/restoreTest.ts` — กติกาเป็น pure function (guard, เทียบ counts, migration, ตารางหลัก, tally PII)
- `scripts/backup/restore-test-cli.ts` — `guard` / `major` / `report` / `pii` (อ่าน key จาก `.env.<env>` หรือ `PII_ENV_FILE` เท่านั้น, ใช้ `pg` ต่อ container)
- `scripts/backup/backup-db.sh` — เพิ่ม `source-auth-counts.txt` (read-only); session `repeatable read read only` + `pg_export_snapshot()` ค้างไว้ผ่าน FIFO
  (bash 3.2 ไม่มี coproc) → `pg_dump --snapshot` ทั้ง 2 ไฟล์ + checksum ใน session เดียวกัน → `source-checksums.txt`; เทียบกับ restore ทดลองของตัวเอง (ไม่เท่า = ล้ม)
- `scripts/backup/table-checksums.sql` — SQL checksum ชุดเดียวของทั้งสองฝั่ง (`-v schemas=…`): ตั้ง timezone/datestyle/intervalstyle/extra_float_digits/bytea_output
  ให้คงที่, เรียงตาม PK (text ใช้ collation `"C"`), `md5(string_agg(md5(row::text)))` ผ่าน `query_to_xml` (select ล้วน ไม่สร้าง object ในต้นทาง)
- `Makefile` — target `restore-test` / `remove-restore-test` (เดิม `db-restore-test`)

## Tests

### Business rule tests (`scripts/backup/restoreTest.spec.ts`)

- **Rule A — เป้าหมายต้องเป็น container ทิ้งได้ในเครื่อง**
  - `accepts a random high port on loopback in a dorm-restore-test-* container on local Docker`
  - `refuses any dev/staging/prod database host`
  - `refuses loopback when it is the host:port an env file points at (local Supabase / port-forwarded DB)`
  - `refuses standard Postgres/Supabase ports even on loopback`
  - `refuses a container name that is not a generated throwaway name`
  - `refuses a remote Docker endpoint (the container would run on that machine, e.g. the prod VPS)`
  - `error messages never contain the password from an env URL`
- **Rule B — จำนวนแถวเทียบกับตอน backup**: ผ่านเมื่อเท่ากับ restore ตอน backup; fail เมื่อตารางหาย / มีแถวแต่ได้ 0 / dump เดียวกันได้ไม่เท่าเดิม /
  จำนวนตารางไม่เท่า manifest; warn เมื่อต่างจาก count สด; บัญชี login เทียบเมื่อมี `source-auth-counts.txt`; ไฟล์ counts เสีย = error ไม่ใช่ 0
- **Rule F — เนื้อหาตารางตรงกับตอน backup (checksum)**
  - `passes when every table restores to the same content checksum`
  - `fails naming each table whose content differs, even when its row count is the same`
  - `fails when a checksummed table is missing after restore, or the restore has a table the backup did not checksum`
  - `warns, not fails, for an old backup that has no checksums`
  - `rejects a malformed checksums file instead of treating it as matching`
- **Rule C — ตารางหลักไม่ว่าง**: `fails naming each empty or missing key table`
- **Rule D — migration ตรงกับ repo**: ผ่านเมื่อครบ; fail เมื่อ backup ตามหลัง repo / มี migration ที่ checkout ไม่รู้จัก / มี migration ค้าง /
  `_prisma_migrations` หาย; migration ที่ rolled back ไม่นับ;
  `compares against a deployed git tag (MIGRATIONS_REF) and names it, so an undeployed checkout migration does not fail`;
  `refuses a MIGRATIONS_REF that is not a plain git ref name`
- **Rule E — PII นับอย่างเดียว**: tally ok/failed/plaintext/empty ไม่คืนค่าที่ถอด; fail เมื่อถอดไม่ได้แม้ 1 ค่า, warn เมื่อไม่มีค่าให้ลอง/ยังมี plaintext

### Wiring/plumbing (manual กับ fixture — ไม่มี DB จริง)

fixture = Postgres 17 ที่สร้างตารางตามชื่อจริง (`users.Profile` ฯลฯ) + `auth.users` ที่มี generated column + migration 44 แถวของ repo + PII ที่เข้ารหัสด้วย
`encryptPII` ของแอปด้วย key ทดสอบ → `backup-db.sh` จริง → `tar | age -r` แบบเดียวกับ `cli.ts`

| กรณี | ผล |
|---|---|
| backup ปกติ + `PII_ENV_FILE` key ถูก | PASS ทุก check, PII 12 ok / 1 plaintext (WARN ตามที่ตั้งใจ), exit 0, container ถูกลบ |
| age key ผิด | `cannot decrypt …`, exit 1, ยังไม่สร้าง container |
| `DOCKER_HOST=tcp://192.0.2.10:2376` | guard ปฏิเสธก่อนเรียก Docker, exit 1 |
| PII key ผิด | `FAIL PII decrypt: 12 failed`, exit 1, container ถูกลบ |
| backup ขาด migration ล่าสุด + `Membership` ว่าง | FAIL 2 ข้อ (ระบุชื่อ), exit 1 |
| `KEEP=1` | container ค้าง (ไม่มี volume — tmpfs) + พิมพ์คำสั่งลบ |
| SIGTERM ระหว่างรัน | exit 130, container + temp dir ถูกลบ |
| `report --migrations-ref v0.8.0` กับ migration ของ tag นั้น | `PASS migration version matches v0.8.0 latest (…unit_price_4dp, 43 applied)`; ไม่ใส่ ref = FAIL ชี้ `plan_purchase_receipt` + แนะนำ `MIGRATIONS_REF` |
| checksum ข้าม server: ต้นทาง `timezone=Asia/Bangkok` + `datestyle=SQL, DMY` → restore เข้า `postgres:17` ค่าเริ่มต้น (timestamptz, numeric, jsonb, float8, bytea, text[], enum, interval, ตารางไม่มี PK, PK หลายคอลัมน์, ตารางว่าง) | checksum เท่ากันทุกตาราง; แก้ `numeric` 1 ค่า → ต่างเฉพาะตารางนั้น |
| เขียนต้นทางต่อเนื่องระหว่าง `backup-db.sh` (insert `AuditLog` + update `Profile`) | count สดต่าง (43 vs 30 → WARN) แต่ checksum ใน snapshot = restore ทุกตาราง → `backup verified`; restore test PASS + `content same` |
| dump ที่แก้ `Profile.firstName` 1 แถว (จำนวนแถวเท่าเดิม) | `FAIL content differs from backup time: users.Profile`, คอลัมน์ `content` = `DIFF`, exit 1 |
| backup ที่ไม่มี `source-checksums.txt` | `WARN backup predates source-checksums.txt`, RESULT PASS |
| `KEEP=1` + คำสั่ง checksum ใน doc | checksum ที่รันเองตรงกับ `source-checksums.txt` ใน `.age` |
| `MIGRATIONS_REF=v9.9.9` / `--x` | error `not found — git fetch --tags` / `not a plain git tag/branch name` (shell ตรวจก่อนถอดรหัส) |

## Verification

- `pnpm lint` ✅, `pnpm exec tsc --noEmit` ✅, `pnpm test` ✅ (597 files)
- owner: `make restore-test` → เลือก backup prod ใหม่สุด → คาด PASS ทุกข้อ (backup ก่อน 2026-11-29 → ถาม `VERSION`, WARN checksum/auth)
  (backup นี้ทำก่อนมี `source-auth-counts.txt`) แล้วกรอกเวลาใน `docs/ops/backup-restore.md`
- backup ครั้งถัดไป (`make backup ENV=prod`) → รันซ้ำ คาดข้อ auth เป็น PASS
