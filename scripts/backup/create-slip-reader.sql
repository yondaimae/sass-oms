-- role อ่านอย่างเดียวสำหรับ backup ไฟล์สลิป (bucket platFormSlip) — docs/feature/ops/slip-files-backup.md
-- S2b — bucket สลิปค่าเช่าของหอ (slips) ถูกลบจากรายการ (docs/feature/bakery/S2b-schema-baseline-seed.md)
--
-- user รันเอง: Supabase dashboard → SQL Editor (staging ก่อน แล้วค่อย prod) — รันซ้ำได้, ไม่มีรหัสผ่าน (role login ไม่ได้)
-- Storage API ต่อ DB เป็น authenticator แล้ว `set role` ตาม claim role ใน JWT → token ที่ role = slip_reader
-- (scripts/backup/mint-slip-token.sh) ได้สิทธิ์ตามไฟล์นี้เท่านั้น:
-- - SELECT บน storage.objects / storage.buckets เท่านั้น — ไม่มี INSERT/UPDATE/DELETE → อัปโหลด/แก้/ลบไม่ได้ทุก bucket
--   (แม้มี policy `to public` ที่อนุญาตอัปโหลด bucket อื่นค้างอยู่ — policy ไม่ให้สิทธิ์ที่ไม่ได้ grant)
-- - policy permissive ให้อ่าน bucket สลิป + policy RESTRICTIVE ที่ตัดทุก bucket อื่นออก — policy `for select to public` ของ bucket อื่น
--   (เช่น avatars) จึงไม่ทำให้ slip_reader อ่าน bucket นั้นได้
-- - nobypassrls: RLS บังคับเสมอ
-- ถ้าคำสั่งไหน error บน Supabase → หยุด แจ้งกลับ (อย่าใช้ S3 access key ของ project แทน — สิทธิ์เต็มทุก bucket)

do $$
begin
    if not exists (select from pg_roles where rolname = 'slip_reader') then
        create role slip_reader nologin;
    end if;
end
$$;

alter role slip_reader nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant slip_reader to authenticator;

grant usage on schema storage to slip_reader;
grant select on storage.objects, storage.buckets to slip_reader;

drop policy if exists "backup: slip_reader reads slip buckets" on storage.objects;
create policy "backup: slip_reader reads slip buckets" on storage.objects
    as permissive for select to slip_reader
    using (bucket_id in ('platFormSlip'));

drop policy if exists "backup: slip_reader only slip buckets" on storage.objects;
create policy "backup: slip_reader only slip buckets" on storage.objects
    as restrictive for select to slip_reader
    using (bucket_id in ('platFormSlip'));

drop policy if exists "backup: slip_reader sees slip buckets" on storage.buckets;
create policy "backup: slip_reader sees slip buckets" on storage.buckets
    as permissive for select to slip_reader
    using (id in ('platFormSlip'));

drop policy if exists "backup: slip_reader only slip buckets" on storage.buckets;
create policy "backup: slip_reader only slip buckets" on storage.buckets
    as restrictive for select to slip_reader
    using (id in ('platFormSlip'));

-- ตรวจ (ใน SQL Editor เดียวกัน) — ต้องได้แค่ platFormSlip และคำสั่งเขียนต้อง "permission denied":
--   set role slip_reader; select bucket_id, count(*) from storage.objects group by 1; reset role;
--   set role slip_reader; insert into storage.objects(bucket_id, name) values ('platFormSlip', 'x'); reset role;
-- ผ่าน Storage API จริง: scripts/backup/slips-probe.sh (ดู doc)
