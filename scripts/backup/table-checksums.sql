-- checksum เนื้อหาต่อตาราง (make backup → source-checksums.txt, make restore-test → เทียบหลัง restore) — docs/ops/backup-restore.md
--   psql -v schemas='public,users,...' -f table-checksums.sql   → "<schema>.<table> <md5>" ต่อบรรทัด
-- - แถวเรียงตาม primary key (คอลัมน์ text เรียงด้วย collation "C" — ลำดับไม่ขึ้นกับ locale ของ server); ไม่มี PK → เรียงตามข้อความทั้งแถว
-- - md5 ของ md5(ข้อความแถว) ที่ต่อกันตามลำดับนั้น — ใช้หน่วยความจำ 32 byte/แถว ไม่ใช่ทั้งตาราง
-- - ข้อความแถว (record → text) ขึ้นกับ setting ด้านล่าง — ตั้งให้เหมือนกันทุกครั้ง ต้นทาง (Supabase) กับ container จึงได้ค่าเดียวกัน
-- - อ่านอย่างเดียว: select ล้วน (ใช้ query_to_xml แทน function ชั่วคราว ไม่สร้าง object ใดใน DB ต้นทาง)
set timezone = 'UTC';
set datestyle = 'ISO, YMD';
set intervalstyle = 'postgres';
set extra_float_digits = 1;
set bytea_output = 'hex';
with t as (
    select n.nspname as s, c.relname as r, c.oid
    from pg_class c
             join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r'
      and n.nspname = any (string_to_array(:'schemas', ','))
), k as (
    select t.s, t.r,
           coalesce((select string_agg(format('_dorm_row.%I', a.attname) || case when a.attcollation <> 0 then ' collate "C"' else '' end,
                                       ', ' order by array_position(i.indkey::int2[], a.attnum))
                     from pg_index i
                              join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
                     where i.indrelid = t.oid and i.indisprimary),
                    '_dorm_row::text collate "C"') as ob
    from t
)
select s || '.' || r,
       (xpath('/row/c/text()', query_to_xml(
               format('select md5(coalesce(string_agg(md5(_dorm_row::text), '''' order by %s), '''')) as c from %I.%I _dorm_row', ob, s, r),
               false, true, '')))[1]::text
from k
order by 1;
