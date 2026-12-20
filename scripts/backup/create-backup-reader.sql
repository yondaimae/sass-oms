-- role อ่านอย่างเดียวสำหรับ workflow Backup Database (production ไม่ต้อง approve) — docs/feature/ops/weekly-backup-no-approval.md
--
-- user รันเอง: Supabase dashboard → SQL Editor (staging ก่อน แล้วค่อย prod) — รันซ้ำได้ (ใช้หมุนรหัสผ่าน)
-- 1. สร้างรหัสผ่านใหม่: openssl rand -hex 24  (48 ตัว — เก็บใน Bitwarden "Dorm backup_reader (<env>)")
-- 2. แทน <PASTE-GENERATED-PASSWORD> ด้านล่างใน editor แล้วรัน — **อย่า save query ที่มีรหัสผ่าน และอย่า commit**
-- 3. URL สำหรับ secret BACKUP_DB_URL (environment backup-production):
--    postgresql://backup_reader.<project-ref>:<password>@<session-pooler-host>:5432/postgres   (session pooler :5432 ไม่ใช่ :6543)
-- 4. ตรวจด้วยคำสั่งท้ายไฟล์ (รันเป็น backup_reader) ว่าเขียนไม่ได้จริง
--
-- สิทธิ์: pg_read_all_data = SELECT ทุกตาราง/view/sequence + USAGE ทุก schema (รวม auth.users/auth.identities, public._prisma_migrations)
--         ไม่มี INSERT/UPDATE/DELETE/TRUNCATE/CREATE/nextval; bypassrls เพราะ pg_dump ใช้ row_security=off (ตารางที่เปิด RLS ไม่งั้น error)
-- ถ้า grant/bypassrls ข้อไหน error บน Supabase → หยุด อย่าถอยไปใช้ role postgres ใน workflow (แจ้งกลับเพื่อ grant ทีละ schema แทน)

do $$
declare
    pw text := '<PASTE-GENERATED-PASSWORD>';
begin
    if pw like '<%' or length(pw) < 32 then
        raise exception 'set a generated password of at least 32 characters first (openssl rand -hex 24)';
    end if;
    if not exists (select from pg_roles where rolname = 'backup_reader') then
        execute format('create role backup_reader login password %L', pw);
    else
        execute format('alter role backup_reader login password %L', pw);
    end if;
end
$$;

alter role backup_reader nosuperuser nocreatedb nocreaterole noreplication bypassrls connection limit 5;
alter role backup_reader set default_transaction_read_only = on;
alter role backup_reader set statement_timeout = '30min';
alter role backup_reader set idle_in_transaction_session_timeout = '15min';
grant pg_read_all_data to backup_reader;

-- ตรวจ (รันเป็น backup_reader เช่น psql "<BACKUP_DB_URL>") — ทุกบรรทัดต้อง error "permission denied"/"must be owner":
--   set default_transaction_read_only = off;
--   insert into users."Profile"(id) values ('x');
--   truncate auth.users;
--   create table public.evil(id int);
-- และต้องอ่านได้: select count(*) from auth.users; select count(*) from billing."PaymentMethod";
