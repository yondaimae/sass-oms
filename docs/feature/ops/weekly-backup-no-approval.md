# Backup DB prod รายสัปดาห์ไม่ต้อง approve (release v0.10.0 ข้อ 1)

> **สถานะ:** ✅ Implemented (2026-11-30, ยังไม่ commit) — ผ่าน `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:backup`, `pnpm build`
> **ยังเหลือ (user):** สร้าง role บน staging → prod, ตั้ง environment `backup-production` + secret, ทดลอง run (ข้อ 3-5 ใน Verification)
> **ดีไซน์เปลี่ยนระหว่าง implement (user เลือก 2026-11-30):** environment จำกัด branch เป็น **`develop`** ไม่ใช่ `main` — default branch ของ repo บน GitHub คือ
> `develop` (`git ls-remote --symref origin HEAD`) และ schedule รันจาก default branch เท่านั้น ถ้าจำกัด `main` ทุก run ตามเวลาจะถูกปฏิเสธ
> (ตรงกับ environment `production` เดิมที่ runbook ให้จำกัด `develop` อยู่แล้ว) — watchdog นับเฉพาะ run บน `develop`
> ขอบเขต release: `docs/deploy/release-v0.10.0.md`

## บริบท/ปัญหา

- `.github/workflows/backup-database.yml:40` — job ใช้ `environment: ${{ inputs.target || 'production' }}` → run ตาม schedule (อาทิตย์ 03:00) เข้า
  environment `production` ซึ่งมี required reviewers → **ทุกสัปดาห์ต้องมีคน approve**; ไม่ approve 30 วัน run หมดอายุเงียบๆ (ไม่มี backup และไม่มีใครรู้)
- `backup-database.yml:56-64` — DB URL มาจาก `secrets.PRODUCTION_DOTENV` (ตัด `DIRECT_URL=`) = **role `postgres` ที่เขียนได้ทุกอย่าง** + ทั้งไฟล์ env ของแอป
  (PII key, service role ฯลฯ) ถูกโหลดเข้า job backup — ถ้าเอา approve ออกโดยไม่เปลี่ยนตรงนี้ = workflow ที่รันอัตโนมัติถือสิทธิ์เขียน prod
- `scripts/backup/backup-db.sh` อ่านอย่างเดียวอยู่แล้ว (`default_transaction_read_only`, snapshot `repeatable read read only`, `pg_dump`) — ต้องการแค่
  `SELECT` บน schema ของแอป (`prisma/schema/base.prisma:8`: `public, users, logger, tenant, rooms, billing, meter`), `auth.users`, `auth.identities`,
  `public._prisma_migrations` และ `pg_export_snapshot()` → **สิทธิ์เขียนไม่จำเป็นเลย**
- การแจ้งเตือนวันนี้: GitHub ส่งอีเมลเมื่อ run **ล้ม** ให้คนที่แก้ cron ล่าสุดเท่านั้น — **ไม่มีอะไรแจ้งเมื่อ run ไม่เกิดขึ้น** (รอ approve จนหมดอายุ, schedule ถูก
  GitHub ปิด/ดีเลย์/ข้าม, workflow ถูก disable)

## แนวทางแก้ไข

### 1. Role DB อ่านอย่างเดียว — `backup_reader` (user รันเองใน SQL editor ของ Supabase: staging ก่อน แล้ว prod)

เตรียมไฟล์ `scripts/backup/create-backup-reader.sql` (idempotent, ไม่มีรหัสผ่านในไฟล์ — ใส่ผ่าน `\set` หรือแก้ใน editor แล้วไม่ save):

```sql
create role backup_reader login password :'pw' noinherit;      -- ไม่มี createdb/createrole/replication
alter role backup_reader set default_transaction_read_only = on; -- ชั้นที่สอง ถ้า grant หลุดเกิน
alter role backup_reader set statement_timeout = '30min';
grant pg_read_all_data to backup_reader;                         -- SELECT ทุกตาราง/sequence + USAGE ทุก schema, ไม่มีสิทธิ์เขียน
-- ถ้าตารางใดเปิด RLS: pg_dump ใช้ row_security=off → ต้อง bypassrls (อ่านอย่างเดียวยังคงเดิม)
alter role backup_reader bypassrls;
```

- **ต้องตรวจบน staging ก่อน** (Supabase จำกัดสิทธิ์ของ `postgres` บน schema `auth`): ถ้า `grant pg_read_all_data` หรือ `bypassrls` ทำไม่ได้ → **หยุดรายงาน**
  ไม่ถอยไปใช้ `postgres` (fallback ที่ยอมรับได้: `grant usage on schema … / grant select on all tables in schema …` ทีละ schema + `auth.users`/`auth.identities`)
- ตรวจว่าเขียนไม่ได้จริง: `insert`/`update`/`delete`/`create table`/`truncate` ด้วย `backup_reader` ต้อง error ทุกคำสั่ง แม้ `set default_transaction_read_only = off` แล้ว
- เชื่อมผ่าน session pooler `:5432` ด้วย user `backup_reader.<project-ref>` (เหมือน `DIRECT_URL` เดิม แค่เปลี่ยน user/password)

### 2. Environment ใหม่ `backup-production` (user ตั้งใน GitHub)

- **Deployment branches:** `Selected branches` = `develop` เท่านั้น (default branch — schedule รันบน branch นี้; dispatch จาก branch อื่นถูกปฏิเสธ → job ล้ม → มี issue แจ้ง)
- **ไม่มี** required reviewers / wait timer
- secret เดียว: `BACKUP_DB_URL` = URL ของ `backup_reader` — ไม่มี `PRODUCTION_DOTENV` ใน environment นี้
- environment `production` เดิม (ที่มี reviewers) ไม่เปลี่ยน — ยังใช้กับ build image / Migrate / Seed

### 3. `backup-database.yml`

- `target=production` (ทั้ง schedule และ dispatch) → `environment: backup-production`, อ่าน `secrets.BACKUP_DB_URL` — ลบการอ่าน `PRODUCTION_DOTENV` ออกจาก workflow นี้ทั้งหมด
- `target=staging` → คง `environment: staging` + `secrets.DIRECT_URL` (ไม่อยู่ในขอบเขต — staging ไม่ต้อง approve อยู่แล้ว)
- guard: ถ้า user ใน URL ของ production ไม่ขึ้นต้น `backup_reader` → fail พร้อม `::error::` (กันวาง URL ของ `postgres` ลง secret ผิดตัว)
- URL เลือก/ตรวจด้วย `scripts/backup/load-backup-db-url.sh` (ย้ายตรรกะเดิมออกจาก YAML ให้ test ได้) — checkout ย้ายขึ้นมาก่อน step นี้
- `run-name: Backup <target>` — watchdog ใช้แยก run ของ production ออกจาก staging
- แจ้งเตือนอยู่ใน **job แยก `notify`** (`needs: backup`, `if: always()` + production) ที่มี `issues: write` แต่ไม่เห็น secret — job `backup` ที่ถือ DB URL
  มีแค่ `contents: read`: backup ล้ม/ยกเลิก → `backup-alert.sh open failed|cancelled`; สำเร็จ → `backup-alert.sh close`
- คอมเมนต์หัวไฟล์ + runbook "Backup" อัปเดตตามจริง (ไม่ต้อง approve, role, environment)

### 4. แจ้งเตือนเมื่อล้ม/ไม่ได้รัน — issue ใน repo (label `backup-alert`)

ช่องทาง = GitHub issue: owner ได้อีเมล + แจ้งเตือนในแอป GitHub, ไม่ต้องมี secret/บริการเพิ่ม, เปิดค้างจนกว่า backup จะเขียวอีกครั้ง

- **ล้ม/ยกเลิก:** จาก step ใน `backup-database.yml` (ข้อ 3)
- **ไม่ได้รัน (skipped):** workflow ใหม่ `.github/workflows/backup-watchdog.yml` — schedule จันทร์ 09:00 เวลาไทย (หลัง backup ~30 ชม.) + `workflow_dispatch`:
  ถ้า**ไม่มี** run ของ `backup-database.yml` บน `develop` ที่ `conclusion=success` และชื่อ `Backup production` ภายใน 8 วันล่าสุด → เปิด issue + run แดง
  (`gh run list` → `scripts/backup/backup-watchdog.sh`; permissions `actions: read` + `contents: read` + `issues: write`, ไม่มี environment/secret ของ prod)
- dedupe: มี issue `backup-alert` เปิดอยู่แล้ว → comment แทนการเปิดใหม่
- เนื้อหา issue: ชนิด (failed/cancelled/missing), วันที่, ลิงก์ run — **ไม่มี** URL/ชื่อ host/จำนวนแถว/ข้อมูลใดๆ ของ DB
- ความเสี่ยงที่เหลือ: ถ้า GitHub Actions ทั้ง repo หยุด schedule (เช่น ปิด Actions) watchdog ก็หยุดด้วย — ยอมรับใน release นี้; ตัวเฝ้าจากนอก GitHub
  (เช่น cron บน VPS) ลง backlog เป็น AL-29

### Frontend / แอป

ไม่แตะ

## Tests

ไม่มี business logic ของแอป — "กติกา" ของงานนี้คือกติกาความปลอดภัยของ workflow แยก 3 ไฟล์ตามที่ implement จริง:
`architecture/backupWorkflow.spec.ts` (อ่าน YAML: Rule A-E), `scripts/backup/backupAlerts.spec.ts` (พฤติกรรม script: Rule C-F, `gh` ปลอมบน PATH),
`scripts/backup/backupReader.docker-spec.ts` (`pnpm test:backup`: role จริงใน Postgres 17)

### Business rule tests

- **Rule A — backup prod ไม่ถือสิทธิ์เขียน:** `it('production backup reads BACKUP_DB_URL from backup-production and never PRODUCTION_DOTENV')`
- **Rule B — ไม่ต้อง approve แต่ใช้ environment แยก:** `it('scheduled production backup runs in the backup-production environment, not production')`
- **Rule C — กัน URL ผิด role:** `it('rejects a production URL that connects as postgres (write access)')`, `it('rejects a user that only starts with backup_reader')`
  + workflow รัน guard ก่อน dump
- **Rule C' — role อ่านอย่างเดียวจริง (Docker):** `it('backup-db.sh succeeds as backup_reader, including the RLS table and auth accounts')`,
  `it('cannot <insert|update|delete|truncate|create table|drop table|nextval|grant itself more> even after turning session read-only off')`,
  `it('refuses to run with the placeholder or a short password')` — ตรวจ mutation แล้ว: เอา `bypassrls` ออก → test backup แดง
- **Rule D — ล้มต้องมีคนรู้:** `it('a failed or cancelled production backup opens or updates a backup-alert issue')`
- **Rule E — ไม่ได้รันต้องมีคนรู้:** `it('the watchdog alerts when no successful production backup ran on develop in the last 8 days')` — `backup-watchdog.sh`
  กับ fixture: ไม่มี run / มีแต่ failure / success เก่ากว่า 8 วัน / success จาก branch อื่น / success ของ staging / input อ่านไม่ได้ → alert;
  success ภายใน 8 วันบน `develop` → ไม่ alert
- **Rule F — ไม่มีข้อมูล DB ในแจ้งเตือน:** `it('opens a labelled issue whose body is only kind, date and run link')`, `it('refuses an unknown kind / a link that is not an Actions run / a run link with extra text')`
- **Rule D (dedupe):** `it('comments on the open alert instead of opening a second one')`

### Wiring/plumbing tests

- `it('watchdog has only contents: read, actions: read and issues: write')`
- `it('only the notify job can write issues — the job holding the DB URL cannot')`
- `it('staging target still uses the staging environment and DIRECT_URL')`
- `it('backup success closes an open backup-alert issue')`

## Verification

1. `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test` (รวม `architecture/backupWorkflow.spec.ts`)
2. `pnpm test:backup` — บังคับ เพราะแตะ backup path (แม้ `backup-db.sh` ไม่เปลี่ยน)
3. **[user] staging:** รัน `create-backup-reader.sql` → ทดสอบเขียนไม่ได้ (ข้อ 1) → `make backup ENV=staging` ด้วย URL ของ `backup_reader` เขียว → `make restore-test` PASS
4. **[user] prod:** สร้าง role → ตั้ง environment `backup-production` (Deployment branches = `develop`, ไม่มี reviewers) + `BACKUP_DB_URL` → Actions → Backup Database `target=production` จาก `develop`
   **เขียวโดยไม่ถูกถาม approve** → `make restore-test` กับไฟล์นั้น PASS
5. **[user] แจ้งเตือน:** dispatch จาก branch อื่น → ถูกปฏิเสธ; ใส่ `BACKUP_DB_URL` ผิดชั่วคราว (ใน fork/ทดลอง) หรือ dispatch watchdog ตอนยังไม่มี run สำเร็จ → ได้ issue + อีเมล;
   run ถัดไปเขียว → issue ปิด
6. หลังรอบอาทิตย์แรกเขียวเอง: ติ๊ก `docs/deploy/launch-checklist.md` ข้อ 10 (แก้ข้อความ "approve แล้ว" เป็น "เขียวเองไม่ต้อง approve")
