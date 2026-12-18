# Backup และทดลอง restore (`make backup`, `make restore-test`, `make remove-restore-test`)

> `make restore-test` ตรวจว่า backup ที่เข้ารหัสแล้ว **ถอดได้ + restore ได้ + ข้อมูลตรงกับตอน backup ทุกแถว** โดยไม่แตะ DB ของ dev/staging/prod — ทำหลัง
> `make backup` ทุกครั้งที่ต้องพึ่ง backup นั้นจริง (ก่อน migration/สคริปต์ข้อมูลที่เสี่ยง) และอย่างน้อยเดือนละครั้งกับ backup ประจำของ workflow **Backup Database**
> แผน/กติกา: `docs/feature/ops/db-restore-test.md` (check), `docs/feature/ops/backup-restore-interactive.md` (คำถาม/flag) — การ restore เข้า
> Supabase project ใหม่จริง: "Restore เข้า project ใหม่" ใน `docs/deploy/production-runbook.md`

## สรุปคำสั่ง

| คำสั่ง | ถามอะไร | flag (ใส่ครบ = ไม่ถาม) |
|---|---|---|
| `make backup` | environment (default prod) → ยืนยัน | `ENV=prod\|staging\|dev` `YES=1` `VERSION=v<x.y.z>` (เฉพาะตอนอ่านเวอร์ชันจาก VPS ไม่ได้) |
| `make restore-test` | เลือก backup → ยืนยันที่มา → วาง age key (ซ่อนตัวอักษร) → ตรวจ PII? → (ถ้าตรวจ PII) แสดงตัวอย่าง 3 แถว? → เก็บ DB ไว้ดู? | `FILE=` `KEY_FILE=` `PII=0\|1` `KEEP=0\|1` `YES=1` `VERSION=v<x.y.z>` (backup เก่า) `SHOW_PII=0\|1` (ไม่ส่ง = 0 เมื่อไม่ใช่ terminal) |
| `make remove-restore-test` | — | — |

- ตัวแปรที่ไม่อยู่ในรายการ (เช่นพิมพ์ `FIEL=`, ชื่อเก่า `AGE_IDENTITY_FILE=`/`MIGRATIONS_REF=`/`PII_ENV=`) = **error** ไม่ถูกเมินเงียบๆ; ค่าผิด (`PII=maybe`) = error
- ไม่ได้รันใน terminal (cron/script) แล้วขาด flag ใด = error บอกชื่อ flag ทันที ไม่ค้างรอ input
- ชื่อเดิม `make db-backup` / `make db-restore-test` ถูกลบแล้ว (2026-11-29)
- แก้อะไรใน `scripts/backup/` ต้องรัน **`pnpm test:backup`** ให้ผ่าน (หัวข้อท้ายไฟล์)

## `make backup`

```text
$ make backup
Environment? [prod] / staging / dev:
[data-ops] target=prod host=… project=… script=backup mode=read-only, age-encrypted — app v0.8.0 @ fb25647 (image-labels)
Continue? [y/N]: y
… (dump → ทดลอง restore → เทียบจำนวนแถว/checksum) …
[data-ops] backup saved: backups/prod-20261129-120000Z (backup.tar.age — decrypt with the age private key from the password manager)
```

- **เวอร์ชันของแอปที่ต้นทางรันอยู่** (บันทึกใน manifest → `make restore-test` เทียบ migration กับเวอร์ชันนี้):
  - prod: `ssh $DEPLOY_SSH 'cd ~/deployment && make -s version'` → label ของ image ที่ `web-1`/`web-2` รันอยู่ (ต้องเท่ากันทั้งสอง — ไม่เท่า = กำลัง release
    อยู่ → ถาม) — ตั้ง `DEPLOY_SSH=deploy@<vps>` ใน `.env.prod` (ต้อง ssh ด้วย key ได้โดยไม่ถามรหัส)
  - ssh ไม่ได้/ไม่ได้ตั้ง → ถาม `App version deployed on prod? [v0.8.0]` — default = tag ใหม่สุดที่ migration ใน git ตรงกับที่ DB apply แล้ว (อ่านอย่างเดียว);
    ไม่ใช่ terminal = ต้องส่ง `VERSION=`
  - staging: commit ปลายของ `origin/staging` (สิ่งที่ Vercel deploy) — dev: ไม่บันทึก
  - workflow **Backup Database** (ตั้งแต่ 2026-12-04): `source_env` + staging = ปลาย `origin/staging`, prod = tag release ใหม่สุดเมื่อ migration ตรงกับ DB
    (`scripts/backup/backup-origin.sh`) — ไม่ตรง/backup ก่อนหน้านั้น = `unknown` → `make restore-test` จะถาม tag
- ต้องเปิด Docker Desktop (ใช้ `pg_dump`/`psql` จาก image `postgres:17`)

## ในไฟล์ backup มีอะไร / ไม่มีอะไร

`backup.tar.age` = tar ที่เข้ารหัสด้วย age (public key `BACKUP_AGE_RECIPIENT`) สร้างโดย `scripts/backup/backup-db.sh`:

| ไฟล์ใน tar | รูปแบบ | ขอบเขต |
|---|---|---|
| `app.dump` | `pg_dump --format=custom` (บีบอัด), `--no-owner --no-privileges` | ทุก schema ใน `prisma/schema/base.prisma`: `public users logger tenant rooms billing meter` — ตาราง, ข้อมูล, index, constraint, sequence (+ค่าปัจจุบัน), enum, `_prisma_migrations` |
| `auth.dump` | custom, `--data-only` | เฉพาะแถวของ `auth.users` + `auth.identities` (บัญชี login + รหัสผ่านที่ hash แล้ว) |
| `source-counts.txt` | text | จำนวนแถวจริง (`count(*)`) ทุกตารางของแอปที่ DB ต้นทางตอน backup |
| `restored-counts.txt` | text | จำนวนแถวหลัง restore ทดลองตอน backup (dump ไฟล์เดียวกัน) |
| `source-auth-counts.txt` | text | จำนวนแถว `auth.users`/`auth.identities` ตอน backup — **เฉพาะ backup ที่ทำหลัง 2026-11-26** |
| `source-checksums.txt` | text | `<schema>.<table> <md5>` ต่อตารางของแอป — checksum เนื้อหาทุกแถว คำนวณใน **snapshot เดียวกับ `pg_dump`** (ดูด้านล่าง) — **เฉพาะ backup ที่ทำหลัง 2026-11-29** |
| `manifest.txt` | text | `created_at`, `server_version`, `schemas`, `source_env`, `app_version`, `app_revision`, `app_version_source`, `latest_migration`, `migrations_applied`, `tables`, `rows`, `count_diffs`, `checksum_tables`, `restore_seconds` (มีสำเนานอก `.age` ด้วย — `make restore-test` ตรวจว่าตรงกัน) |

**checksum ต่อตาราง** (`scripts/backup/table-checksums.sql` — ไฟล์เดียวที่ทั้ง `backup-db.sh` และ `make restore-test` ใช้):

- ค่า = `md5` ของ `md5(ข้อความแถว)` ทุกแถวต่อกัน เรียงตาม primary key (คอลัมน์ text เรียงด้วย collation `"C"` — ไม่ขึ้นกับ locale ของ server; ตารางที่ไม่มี PK
  เรียงตามข้อความทั้งแถว) — เปลี่ยนค่าเดียวในแถวเดียว checksum ของตารางนั้นก็เปลี่ยน แม้จำนวนแถวเท่าเดิม
- ข้อความแถวขึ้นกับ setting ของ session → สคริปต์ตั้ง `timezone=UTC`, `datestyle=ISO, YMD`, `intervalstyle=postgres`, `extra_float_digits=1`, `bytea_output=hex`
  ทุกครั้ง ค่าจาก Supabase กับจาก container จึงเทียบกันได้ (ทดสอบแล้วกับ server ที่ตั้ง timezone/datestyle ต่างกัน)
- **snapshot เดียวกับ dump:** `backup-db.sh` เปิด session `begin isolation level repeatable read read only` + `pg_export_snapshot()` ค้างไว้ แล้ว
  `pg_dump --snapshot=…` ทั้ง `app.dump`/`auth.dump` และคำนวณ checksum ใน session นั้น → checksum ตรงกับสิ่งที่อยู่ใน dump พอดีแม้ prod มีคนเขียนระหว่าง
  backup (ต่างจาก `source-counts.txt` ที่นับสดจึงต่างได้ — เป็นแค่ WARN) — ต้องต่อผ่าน session pooler/direct (`DIRECT_URL` :5432) ไม่ใช่ transaction pooler (:6543)
- `backup-db.sh` เทียบ checksum กับ restore ทดลองของตัวเองด้วย — ไม่เท่า = backup ล้ม (ไม่เก็บไฟล์)
- ไม่ครอบ `auth.users`/`auth.identities` (ตรวจแค่จำนวน — ตารางรองรับใน restore test เป็นคอลัมน์ `text` ข้อความแถวจึงไม่เหมือนต้นทาง)

**ไม่มีใน backup** (ต้องมีทางอื่น — ไม่ใช่ความผิดของ restore test):

- role ของ Postgres (`anon`, `authenticated`, `service_role`, `supabase_admin`, …) — ไม่ได้ใช้ `pg_dumpall --globals`; ownership/GRANT ถูกตัดด้วย `--no-owner --no-privileges`
- extension — `pg_dump -n` ไม่ dump `CREATE EXTENSION` และแอปไม่ได้ใช้ extension ใน migration ใด
- โครงสร้าง schema `auth` และตาราง auth อื่น (`sessions`, `refresh_tokens`, `mfa_*`, `one_time_tokens`, `flow_state`, `audit_log_entries`, `sso_*`)
  → หลัง restore จริงทุกคนต้อง login ใหม่ ลิงก์ยืนยัน/รีเซ็ตรหัสผ่านที่ค้างอยู่ใช้ไม่ได้
- schema `storage` (bucket/metadata) และ**ไฟล์จริงใน Storage** (สลิป/โลโก้/รูปโปรไฟล์) — มีแค่ตาราง `logger.StorageObject` ของแอปที่บอกว่าไฟล์ไหนเป็นของใคร
- `realtime`, `vault`, `cron`, `supabase_functions`, `graphql`, `net` ฯลฯ และค่า config ของ Supabase (Auth/SMTP/template — ตั้งใหม่ตาม `docs/deploy/supabase-setup.md`)

**restore เข้า Postgres เปล่า (สิ่งที่คำสั่งนี้ทำ) ได้/ไม่ได้อะไร:**

- ได้: ทุก schema ของแอปครบพร้อมข้อมูลและ constraint, `_prisma_migrations`, แถวของ `auth.users`/`auth.identities` (โหลดเข้าตารางรองรับที่สร้างจากหัว
  `COPY` เป็นคอลัมน์ `text` ทุกตัว — **ใช้นับแถวเท่านั้น** ไม่ใช่โครงสร้างจริงของ Supabase)
- ไม่ได้: login ไม่ได้ (ไม่มี GoTrue/ตาราง auth จริง), ไม่มี RLS/role ของ Supabase, ไม่มีไฟล์ใน Storage — การ restore ให้ระบบใช้งานได้จริงต้องเข้า
  Supabase project ใหม่ตาม runbook

## `make restore-test`

### Prerequisites

- Docker Desktop เปิดอยู่ (ใช้ image `postgres:<major>` ตาม `server_version` ใน manifest — ตอนนี้ prod = 17), `age` (`brew install age`), `pnpm install` แล้ว
- private key ของ age จาก password manager (item "Dorm backup key (age)") — **copy ไว้ใน clipboard แล้ววางตอนถาม** ไม่ต้องสร้างไฟล์
- commit ของเวอร์ชันที่ backup บันทึกไว้ต้องมีในเครื่อง (`git fetch --tags origin` ถ้าคำสั่งบอกว่าไม่มี)
- (เลือกได้) ตรวจถอด PII: ใช้ `PROFILE_PII_ENCRYPTION_KEY`/`PII_ENCRYPTION_KEYS`/`PII_ENCRYPTION_KEY_ID` จาก `.env.<env ของ backup>` เท่านั้น (env มาจาก manifest)
  — ไม่ใช้ค่าจาก `.env` (ที่ Makefile export มาเป็นของ dev)

### คำสั่ง

```text
$ make restore-test
Backups (newest first):
  1) prod-20261129-120000Z      prod v0.8.0           40 tables     888 rows
  2) prod-20261126-091058Z      prod (unknown)        40 tables     888 rows
Pick [1]:
This backup is from prod v0.8.0 @ fb25647 (20261031090000_meter_reading_unit_price_4dp). Correct? [Y/n]:
Paste the age secret key (AGE-SECRET-KEY-1…, hidden):
Check PII decryption too? [y/N]:
Show 3 decrypted samples? [y/N]:          ← เฉพาะตอบ Yes ข้อ d
Keep the restored DB for inspection? [y/N]:
```

- **a.** 5 โฟลเดอร์ใหม่สุดใน `backups/` ที่มี `backup.tar.age`, Enter = ใหม่สุด — ไฟล์อื่น (เช่น artifact ของ workflow) ใช้ `FILE=<file.tar.age>`
- **b.** ที่มาอ่านจาก `manifest.txt` — migration เทียบกับ `prisma/migrations` ของ**เวอร์ชันนั้น**ใน git เสมอ ไม่ใช่ checkout ของเครื่อง;
  backup ที่ไม่ได้บันทึกเวอร์ชัน (ก่อน 2026-11-29 / workflow) → ถาม `Tag deployed when it was taken` (`VERSION=`); ไม่มีสำเนา manifest ข้างไฟล์ → ถามข้อนี้หลังวาง key
- **c.** key ไม่แสดงตัวอักษร อยู่ในตัวแปรของ shell เท่านั้น (ไม่ export) แล้วส่งให้ `age` ทาง pipe ทุกครั้งที่ถอด — **ไม่ถูกเขียนลง disk**;
  automation ใช้ `KEY_FILE=<ไฟล์>` (ลบไฟล์เองหลังใช้)
- **d.** default No — **e.** default No (Yes = ดู "ตรวจเองด้วย KEEP" ด้านล่าง)

ไม่ถามเลย (automation): `make restore-test FILE=backups/prod-<ts> KEY_FILE=<key> PII=0 KEEP=0 YES=1 [VERSION=v<x.y.z>]` — `PII_SAMPLE=N` (env) = จำนวนแถว
สูงสุดต่อ field ที่ลองถอด (default 200)

**ดูค่าที่ถอดแล้วด้วยตา (`SHOW_PII=1`, ต้อง `PII=1`):** หลัง check PII ไม่ FAIL พิมพ์ 3 แถว — ชื่อหอ, ห้องแรกที่ยังไม่ลบ, ชื่อ-นามสกุลของสมาชิก
1 คนของหอนั้น (`users.Profile` — ห้องไม่เก็บชื่อผู้เช่า) + เบอร์ถ้าเข้ารหัสอยู่ → เทียบกับหน้า "ผู้ใช้" ในแอป
- backup **prod** = mask: ตัวแรก + ตัวสุดท้าย ที่เหลือ `*` (`ส***ย`), เบอร์เห็นแค่ 3 หลักท้าย — staging/dev = ค่าเต็ม
- พิมพ์ลง terminal เท่านั้น — ไม่ลงไฟล์/manifest/log/สรุปท้าย (test: `scripts/backup/restore-test.docker-spec.ts` สแกนทุกไฟล์ที่ run เขียน)
- ปฏิเสธเมื่อ `PII=0` หรือ backup ไม่บอก environment; ค่าที่ไม่ได้เข้ารหัสแสดง `(not encrypted)` ไม่แสดงค่า

สิ่งที่คำสั่งทำหลังตอบครบ (เวลาเริ่มนับจากตรงนี้):

1. ล้างตัวแปรเชื่อมต่อ DB/key ทั้งหมดที่ Makefile export จาก `.env` (`DATABASE_URL`, `DIRECT_URL`, `PG*`, key PII)
2. ถอดครั้งแรก → รายชื่อไฟล์ใน archive (key ผิด = หยุดตรงนี้ ยังไม่สร้าง container) + ดึงเฉพาะ manifest/ไฟล์จำนวนแถว/checksum ลงโฟลเดอร์ชั่วคราว `0700`
3. **guard (Rule A)** ก่อนสร้าง container: ชื่อ `dorm-restore-test-<hex สุ่ม>`, host `127.0.0.1`, port สุ่ม 20000-59999 (ห้าม 5432/6543/5432x),
   ต้องไม่ตรง host:port ใดใน `.env`/`.env.dev`/`.env.staging`/`.env.prod`, Docker ต้องเป็นเครื่องนี้ (`DOCKER_HOST`/docker context แบบ `unix://`)
4. สร้าง container `postgres:<major>` ที่ data อยู่ใน **tmpfs (RAM)** (label `dorm.restore-test.keep=0|1` ตามข้อ e) — ข้อมูลที่ restore ไม่ลง disk
5. `age -d | tar -xO ./app.dump | pg_restore --exit-on-error` (stream ทาง stdin — ไม่มี dump ที่ไม่เข้ารหัสบน disk) แล้ว `auth.dump` แบบเดียวกัน
6. นับแถว + checksum ทุกตาราง + อ่าน `_prisma_migrations` → report และ check (ด้านล่าง) → (ถ้าเลือก) ถอด PII ตัวอย่าง พิมพ์แค่จำนวน
7. พิมพ์เวลา + **สรุปภาษาไทย** → ลบ container (ยกเว้นเลือกเก็บไว้) และโฟลเดอร์ชั่วคราว**ทุกกรณี** (สำเร็จ, fail, Ctrl-C)

### ผลที่ควรเห็น

```text
[restore-test] backup: /…/backups/prod-20261129-120000Z/backup.tar.age
  created_at=2026-11-29T12:00:00Z
  server_version=17.11
  tables=40
  rows=888
[restore-test] target guard ok (local throwaway container)
[restore-test] starting postgres:17 as dorm-restore-test-1a2b3c4d on 127.0.0.1:41873 (data in tmpfs)
[restore-test] restoring app schemas (public users logger tenant rooms billing meter)
[restore-test] restoring login accounts (auth.users, auth.identities)

table                          backup  verified  restored  content
billing.BillingConfig               …         …         …  same
…
auth.identities                                         …
auth.users                                              …
  (backup = live count at backup time, verified = backup-time test restore of the same dump,
   content = md5 of every row in primary-key order vs. the same checksum taken in the pg_dump snapshot)

checks:
  PASS  manifest beside the archive matches the one inside
  PASS  row counts match the backup-time counts (40 tables, 888 rows)
  PASS  table count matches manifest (40)
  PASS  table content checksums match backup time (40 tables)       ← backup ก่อน 2026-11-29: WARN backup predates source-checksums.txt
  PASS  auth.identities matches backup-time count (…)               ← backup ก่อน 2026-11-26: WARN backup predates source-auth-counts.txt
  PASS  auth.users matches backup-time count (…)
  PASS  key tables non-empty (14)
  PASS  migration version matches v0.8.0 latest (20261031090000_meter_reading_unit_price_4dp, 43 applied)

PII decrypt sample (up to 200 rows per field, counts only):        ← เฉพาะตอบ Yes ข้อ d
  users.Profile.firstName                      ok=… failed=0 plaintext=0 empty=0
  …
  PASS  PII decrypt: … ok, 0 failed

Decrypted samples (prod — masked; compare with the app, terminal only):   ← เฉพาะ SHOW_PII=1 / ตอบ Yes
  1) workspace หอสุขใจ  room A101  name ส***ย ใ*ดี  phone *******678

[restore-test] restore (app.dump) took 1s, whole test 6s (migrations compared with v0.8.0)

สรุป: ผ่าน — backup นี้ใช้ restore ได้
  ผ่าน 8 / ไม่ผ่าน 0 / เตือน 0 — ใช้เวลา 6 วินาที
  ✓ manifest ตรงกับสำเนาข้างไฟล์
  ✓ จำนวนแถวตรงกับตอน backup
  ✓ จำนวนตารางตรงกับ manifest
  ✓ checksum เนื้อหาต่อตาราง
  ✓ บัญชี login
  ✓ ตารางหลักไม่ว่าง
  ✓ migration ตรงกับ v0.8.0
  ✓ ถอดรหัส PII
[restore-test] RESULT: PASS
[restore-test] container removed
```

check ทั้งหมด (fail = exit 1):

| check | fail เมื่อ | warn เมื่อ |
|---|---|---|
| จำนวนแถว (Rule B) | ตารางหาย, ตารางที่ตอน backup มีแถวแต่ได้ 0, จำนวนต่างจาก restore ทดลองตอน backup (dump เดียวกันต้องได้เท่ากันทุกแถว) | ต่างจาก count สดของต้นทาง (มีคนเขียนระหว่าง backup) |
| จำนวนตาราง | ไม่เท่า `tables=` ใน manifest | — |
| เนื้อหาตาราง (Rule F) | checksum ของตารางใดไม่เท่า `source-checksums.txt` (บอกชื่อตาราง — คอลัมน์ `content` = `DIFF`), ตารางที่มี checksum หายหลัง restore, หรือ restore ได้ตารางที่ไม่มี checksum | backup เก่าไม่มี `source-checksums.txt` (คอลัมน์ `content` = `-`) |
| บัญชี login | `auth.*` หาย หรือได้ 0 ทั้งที่ตอน backup มี | จำนวนต่างเล็กน้อย / backup เก่าไม่มี `source-auth-counts.txt` |
| ตารางหลัก (Rule C) | ว่างหรือไม่มี: `_prisma_migrations`, `Plan`, `Feature`, `PlanFeature`, `Menu`, `Tenant`, `WorkSpaces`, `Role`, `Permission`, `RolePermission`, `Profile`, `Membership`, `auth.users`, `auth.identities` | — |
| migration (Rule D) | มี migration ค้าง (ไม่ finished), backup ขาด migration ของเวอร์ชันที่ deploy อยู่ตอน backup, หรือมี migration ที่เวอร์ชันนั้นไม่มี | — |
| manifest | `manifest.txt` ข้างไฟล์ไม่ตรงกับใน `.age` (โฟลเดอร์ผิด/สำเนาถูกแก้) | — |
| PII (Rule E, เลือกได้) | ถอดไม่ได้แม้ 1 ค่า | ไม่มีค่าเข้ารหัสให้ลองเลย / ยังมี plaintext (ยังไม่ backfill) |

## ข้อความที่เกี่ยวกับ Supabase — ไม่ต้องตกใจ

`make restore-test` **ไม่ควรมี error** เลย (`pg_restore --exit-on-error` — error แรก = หยุดและ FAIL) เพราะ backup มีแค่ schema ของแอป
ไม่มี role/extension/schema ของ Supabase ข้อความด้านล่างจะเห็นเฉพาะเมื่อ restore ด้วยวิธีอื่น — **คาดไว้แล้ว ไม่ได้แปลว่า backup เสีย**:

| ข้อความ | เกิดเมื่อ | ทำไมไม่เป็นไร |
|---|---|---|
| `schema "public" already exists` | `pg_restore app.dump` เข้า DB ที่มี `public` อยู่แล้ว (ทุก DB ใหม่ รวม Supabase) โดยไม่กรอง TOC | runbook กรองด้วย `-L`, สคริปต์นี้ `drop schema public` ก่อน |
| `relation "auth.users" does not exist` | `pg_restore auth.dump` เข้า Postgres เปล่า | ตาราง auth เป็นของ Supabase — สคริปต์นี้สร้างตารางรองรับเอง |
| `role "supabase_admin"` / `"authenticated"` / `"anon"` / `"service_role"` / `"supabase_auth_admin"` / `"supabase_storage_admin"` does not exist | restore dump **ทั้ง DB** ของ Supabase (dashboard backup, `supabase db dump`, `pg_dumpall`) เข้า Postgres เปล่า | role ของ Supabase — backup ของเราตัด owner/grant ทิ้งแล้ว |
| `extension "pg_graphql"` / `"pg_net"` / `"pgsodium"` / `"supabase_vault"` / `"pg_cron"` / `"pg_stat_statements"` … is not available | เช่นเดียวกัน (dump ทั้ง DB) | extension ของ Supabase ไม่มีใน image `postgres` |
| `event trigger "issue_graphql_placeholder"` / `"pgrst_ddl_watch"`, `publication "supabase_realtime"`, schema `storage`/`realtime`/`vault`/`graphql` | เช่นเดียวกัน | เป็นของแพลตฟอร์ม ไม่ใช่ข้อมูลแอป |
| `WARN backup predates source-auth-counts.txt` | backup ก่อน 2026-11-26 | ยังตรวจว่า `auth.users`/`auth.identities` ไม่ว่าง |
| `WARN row counts differ from the live source count` | มีคนใช้งานระหว่าง backup | dump เดียวกัน restore ได้เท่าเดิม (ถ้าไม่เท่าจะเป็น FAIL) |
| `WARN backup predates source-checksums.txt` | backup ก่อน 2026-11-29 | ยังตรวจจำนวนแถวครบ — backup ครั้งถัดไปจะมี checksum |

## ถ้าไม่ผ่าน

**ห้ามรันสคริปต์ที่เขียนข้อมูล prod / migration ที่เสี่ยง โดยพึ่ง backup นี้** จนกว่าจะหาสาเหตุได้

| อาการ | ทำอะไร |
|---|---|
| `cannot decrypt` | key ไม่ตรง (หรือวางไม่ครบ): public key ของ key นั้น (`age-keygen -y <ไฟล์ key>` หรือดูใน password manager) ต้องเท่ากับ `BACKUP_AGE_RECIPIENT` ใน `.env.prod`/GitHub variable — ถ้าไม่เท่า backup ที่ผ่านมาเปิดไม่ได้ ต้องแก้ทันที (runbook "ตั้งกุญแจ") |
| `that is not an age secret key` | ที่วางไม่ใช่ `AGE-SECRET-KEY-1…` (เช่นวาง public key `age1…`) → วางใหม่ |
| `unknown variable(s) for make …` | พิมพ์ชื่อ flag ผิด หรือใช้ชื่อเก่า (`AGE_IDENTITY_FILE`→`KEY_FILE`, `PII_ENV`→`PII=1`, `MIGRATIONS_REF`→ไม่ต้องใช้ / `VERSION=` สำหรับ backup เก่า) |
| `backup has no app.dump` | ไม่ใช่ไฟล์จาก `make backup`/workflow หรือไฟล์ไม่ครบ → ทำ backup ใหม่ |
| guard ปฏิเสธ | ตามข้อความ: unset `DOCKER_HOST` / `docker context use desktop-linux`; ถ้าชน host:port ใน `.env*` ให้รันใหม่ (port สุ่มใหม่) |
| `pg_restore of app.dump failed` | ดู error บรรทัดก่อนหน้า — dump เสีย/ไม่ครบ หรือ Postgres major ไม่ตรง → ทำ backup ใหม่แล้วทดสอบซ้ำ; ถ้ายังพัง เก็บ log (ไม่มีข้อมูล) แล้วตรวจ `backup-db.sh` |
| FAIL จำนวนแถว/ตารางหาย/ตารางหลักว่าง | backup ไม่ครบ → ทำ backup ใหม่; ถ้าซ้ำ เทียบกับข้อมูลจริงใน prod (นับผ่าน Supabase SQL editor) |
| FAIL `content differs from backup time: <ตาราง>` | ข้อมูลไม่ตรงกับตอน backup (จำนวนแถวอาจเท่าเดิม) → ไฟล์เสีย/ถูกแก้ หรือ restore เพี้ยน: ดูแถวที่ต่างด้วยการเก็บ DB ไว้ (หัวข้อถัดไป) แล้วทำ backup ใหม่ทดสอบซ้ำ — ถ้าซ้ำทุกครั้งที่ตารางเดิม อาจเป็นชนิดข้อมูลที่ข้อความแถวไม่คงที่ข้าม server → แจ้งพร้อมชื่อตาราง/ชนิดคอลัมน์ (ไม่ต้องส่งข้อมูล) |
| FAIL migration: `v<x.y.z> migrations not in backup` | DB ตอน backup ยังไม่มี migration ที่เวอร์ชันนั้นต้องมี → migration ของ prod ค้าง/ล้ม ตรวจ workflow Migrate Production; backup เก่าที่ตอบ `VERSION` เอง → ตรวจว่าตอบ tag ที่ deploy อยู่**ตอน backup** |
| `<tag/commit> is not in this repo — git fetch --tags origin` | เครื่องยังไม่มี tag/commit ของเวอร์ชันที่ backup บันทึกไว้ → `git fetch --tags origin` แล้วรันใหม่ |
| FAIL migration: `unfinished (failed)` | prod มี migration ที่ล้มค้างอยู่ → แก้ตาม runbook หัวข้อ migration ก่อนทำอย่างอื่น |
| FAIL PII decrypt | key ใน `.env.prod` ไม่ใช่ key ที่ prod ใช้ (หรือหมุน key แล้วไม่ใส่ `PII_ENCRYPTION_KEYS` ครบ) → **อย่ารัน backfill/สคริปต์ PII** จนกว่า key ตรง; restore จริงด้วย key นี้จะอ่านชื่อ/บัญชีไม่ออก |

## ตรวจเองด้วยการเก็บ DB ไว้ (ข้อ e = Yes / `KEEP=1`)

ท้ายผลจะพิมพ์รายละเอียดการเชื่อมต่อแทน `container removed`:

```text
[restore-test] KEEP=1 — restored DB left running for inspection (real backup data, in RAM):
[restore-test]   container dorm-restore-test-1a2b3c4d   host 127.0.0.1   port 41873   user postgres   database postgres   password <สุ่มต่อรอบ>
[restore-test]   psql:     docker exec -it dorm-restore-test-1a2b3c4d psql -U postgres
[restore-test]   ⚠ holds the backup's real data (names, login accounts, invoices) — remove it as soon as you are done: make remove-restore-test
```

> ⚠️ **container นี้ถือข้อมูล prod จริง (ไม่เข้ารหัส: ชื่อ/เบอร์ที่ยังไม่ backfill, บัญชี login + hash รหัสผ่าน, ใบแจ้งหนี้)** — อยู่ใน RAM ของ Docker VM
> และเปิดที่ `127.0.0.1` เท่านั้น แต่ยังอยู่จนกว่าจะลบหรือปิด Docker — **ดูเสร็จแล้ว `make remove-restore-test` ทันที**, ห้าม `docker commit`/`docker export`/
> `pg_dump` ออกมาเป็นไฟล์, ห้ามเปิดค้างข้ามวัน

```bash
docker exec -it dorm-restore-test-1a2b3c4d psql -U postgres            # แนะนำ — ไม่ผ่าน network
```

```sql
-- ตารางของแอปอยู่ใน schema public/users/logger/tenant/rooms/billing/meter, บัญชี login อยู่ใน auth (คอลัมน์ text ทั้งหมด)
\dt users.*
select count(*) from billing."Invoice";
select migration_name from public._prisma_migrations order by 1 desc limit 3;
```

checksum ด้วย SQL เดียวกับสคริปต์ (รันจาก repo บนเครื่อง — `schemas` = schema ที่อยากดู คั่นด้วย `,`):

```bash
docker exec -i dorm-restore-test-1a2b3c4d psql -U postgres -X -q -At -F ' ' -v schemas=users,billing -f - < scripts/backup/table-checksums.sql
# เทียบกับ source-checksums.txt ใน .age (ไม่แตก dump): age -d -i <(pbpaste) <backup.tar.age> | tar -xOf - ./source-checksums.txt
```

GUI (TablePlus/DataGrip): host/port/user/database/password ตามที่พิมพ์ — **อย่าบันทึก connection นี้ไว้ใน GUI** และอย่าใช้ GUI ที่ sync connection/
ประวัติ query ขึ้น cloud

## `make remove-restore-test`

```text
$ make remove-restore-test
[remove-restore-test] removed container dorm-restore-test-1a2b3c4d (running, created 2026-11-29T04:44:34Z, 127.0.0.1:41873)
$ make remove-restore-test
[remove-restore-test] nothing to remove
```

- ลบ container ที่ label `dorm.restore-test=1` ซึ่งเลือกเก็บไว้, สร้างก่อนมี label keep (ก่อน 2026-11-29), หรือเป็นของรอบที่ process ตายไปแล้ว — **รอบที่กำลังรันอยู่
  ไม่โดนลบ** (บอกจำนวนที่เหลือไว้) — `docker rm -f -v` จึงลบ volume ที่ผูกอยู่ด้วย (ปกติไม่มี: data อยู่ใน tmpfs)
- ลบโฟลเดอร์ชั่วคราว `${TMPDIR}/dorm-restore-test.*` ที่ process เจ้าของตายแล้ว (เหลือจาก `kill -9`)
- ไม่มีอะไรค้าง / Docker ปิดอยู่ = ไม่ error (exit 0)

## `pnpm test:backup` — บังคับเมื่อแก้ `scripts/backup/`

`scripts/backup/restore-test.docker-spec.ts` — `backup-db.sh` จริงกับ Postgres fixture ใน Docker → `tar | age` → `restore-test.sh` จริงแบบไม่ถาม:

| กรณี | ต้องได้ |
|---|---|
| backup ปกติ | PASS ทุกข้อ, ไม่ถามอะไร (stdin ไม่ใช่ terminal) |
| แก้ 1 แถวหลัง restore | `FAIL content differs from backup time: users.Profile` (จำนวนแถวเท่าเดิม — จับได้ด้วย checksum เท่านั้น) |
| ลบ 1 แถวหลัง restore | FAIL ทั้งจำนวนแถวและ checksum ของ `billing.Invoice` |
| key ผิด | `cannot decrypt`, ไม่มี container ถูกสร้าง |
| manifest เก่า (ไม่มี checksum/เวอร์ชัน) | ไม่ส่ง `VERSION` = error บอกให้ส่ง; ส่ง = `WARN backup predates source-checksums.txt` + migration PASS |
| port ชน host ใน `.env.prod` / `DOCKER_HOST` ระยะไกล | guard ปฏิเสธ, ไม่มี container ถูกสร้าง |

ต้องเปิด Docker (~30 วินาที) — ไม่อยู่ใน `pnpm test` จึงเป็นกติกาใน `CLAUDE.md` (Quality Gates) และ release gate ใน `docs/deploy/production-runbook.md`;
seam ของ test (`RESTORE_TEST_*`) ถูก Makefile ลบทิ้งก่อนเรียกสคริปต์ จึงใช้ผ่าน `make` ไม่ได้

## เวลาที่วัดได้

| วันที่ | backup | ตาราง/แถว | restore `app.dump` | ทั้งคำสั่ง | หมายเหตุ |
|---|---|---|---|---|---|
| 2026-11-26 | fixture จาก `backup-db.sh` (Postgres 17, ไม่ใช่ข้อมูลจริง) | 17 / 310 | 0s | 3s | MacBook + Docker Desktop, image ถูก pull แล้ว |
| 2026-11-29 | fixture + checksum (มีการเขียนระหว่าง backup) | 13 / 163 | 0s | 4s | checksum ไม่เพิ่มเวลาที่วัดได้กับข้อมูลขนาดนี้ |
| 2026-11-29 | fixture ผ่าน `make restore-test` แบบถามตอบ | 12 / 76 | 0s | 4s | เวลาไม่รวมช่วงตอบคำถาม |
| _รอวัด_ | backup prod ใหม่จาก `make backup` | 40 / 888 | _?_ | _?_ | **owner รันเองแล้วกรอกแถวนี้** — `restore_seconds=0` ใน manifest คือ restore ทดลองตอน backup |

ครั้งแรกบนเครื่องใหม่อาจช้ากว่านี้เพราะต้อง pull `postgres:17` (~150MB) — ข้อมูล prod ตอนนี้เล็กมาก เวลาส่วนใหญ่คือ start container + `tsx`
