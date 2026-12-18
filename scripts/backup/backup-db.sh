#!/usr/bin/env bash
# สำรอง DB (pg_dump) แล้วทดลอง restore เข้า Postgres ชั่วคราวเพื่อยืนยันว่าไฟล์ใช้ได้จริง — อ่านอย่างเดียวกับ DB ต้นทาง
#
#   DB_URL='postgresql://user:pass@host:5432/postgres' scripts/backup/backup-db.sh <out-dir>
#   DB_URL=… scripts/backup/backup-db.sh --list-migrations      migration ที่ apply แล้ว (อ่านอย่างเดียว) — make backup ใช้เสนอ tag
#
# - ที่มาของ backup (ใส่ใน manifest.txt): SOURCE_ENV, APP_VERSION (tag ที่ deploy อยู่), APP_REVISION (commit ของ image), APP_VERSION_SOURCE
#   — make backup (scripts/data-ops/cli.ts) ส่งมาให้; ไม่ส่ง (workflow Backup Database) = unknown → make restore-test จะถามเวอร์ชัน
#   latest_migration/migrations_applied อ่านใน snapshot เดียวกับ dump
#
# - DB_URL = session pooler (:5432) — รหัสผ่านมี @ ได้ (แยกส่วนเองแล้วส่งผ่าน PGPASSWORD ไม่ผ่าน URL)
# - ผลลัพธ์ใน <out-dir>: app.dump (schema ของแอปทั้งหมดตาม prisma/schema/base.prisma), auth.dump (บัญชี login: auth.users +
#   auth.identities แบบ data-only), source-counts.txt, source-auth-counts.txt, source-checksums.txt, restored-counts.txt, manifest.txt
# - source-checksums.txt = md5 เนื้อหาต่อตาราง (แถวเรียงตาม PK — scripts/backup/table-checksums.sql) คำนวณใน snapshot เดียวกับ pg_dump
#   (session read only + repeatable read ค้างไว้ แล้ว pg_dump --snapshot) — ตรงกับสิ่งที่อยู่ใน dump พอดีแม้ DB มีคนเขียนระหว่าง backup
# - ตรวจ backup ที่เข้ารหัสแล้วแบบครบ (ถอด → restore → เทียบ): make restore-test — docs/ops/backup-restore.md
# - ล้มเมื่อ: dump พัง, restore พัง, ตารางหาย, ตารางที่ต้นทางมีข้อมูลแต่ restore ได้ 0 แถว, หรือ checksum หลัง restore ไม่เท่าต้นทาง — จำนวนแถวต่างกันเล็กน้อยแค่เตือน
#   (DB ที่มีคนใช้อยู่เขียนข้อมูลระหว่าง dump กับการนับได้)
# - ใช้ pg_dump/psql จาก image postgres:17 (ต้องมี Docker) — server ต้องไม่ใหม่กว่า 17
# ใช้โดย .github/workflows/backup-database.yml — วิธี restore ดู "Backup" ใน docs/deploy/production-runbook.md
set -euo pipefail

OUT_DIR="${1:?usage: DB_URL=... $0 <out-dir> | --list-migrations}"
: "${DB_URL:?DB_URL is required}"
PG_IMAGE="postgres:17"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

# schema ของแอป = รายการ schemas ใน datasource ของ Prisma (แหล่งเดียว — เพิ่ม schema ใหม่แล้ว backup ตามเอง)
SCHEMAS=$(sed -nE 's/^[[:space:]]*schemas[[:space:]]*=[[:space:]]*\[(.*)\].*/\1/p' "$ROOT/prisma/schema/base.prisma" | tr -d '" ' | tr ',' ' ')
if [ -z "$SCHEMAS" ]; then
  echo "error: cannot read schemas from prisma/schema/base.prisma" >&2
  exit 1
fi

# แยก URL เอง — รหัสผ่านอาจมี @ (ตัดถึง @ ตัวสุดท้าย) ซึ่ง libpq อ่านจาก URL ไม่ได้
REST="${DB_URL#*://}"
CRED="${REST%@*}"
HOSTPART="${REST##*@}"
HOSTPORT="${HOSTPART%%/*}"
DBPART="${HOSTPART#*/}"
export PGUSER="${CRED%%:*}"
export PGPASSWORD="${CRED#*:}"
export PGHOST="${HOSTPORT%%:*}"
export PGPORT="${HOSTPORT##*:}"
export PGDATABASE="${DBPART%%\?*}"
export PGSSLMODE="${PGSSLMODE:-require}"
[ "$PGPORT" = "$HOSTPORT" ] && PGPORT=5432

APPLIED_SQL="select migration_name from public._prisma_migrations where finished_at is not null and rolled_back_at is null order by 1"
if [ "$OUT_DIR" = "--list-migrations" ]; then
  docker run --rm -e PGUSER -e PGPASSWORD -e PGHOST -e PGPORT -e PGDATABASE -e PGSSLMODE "$PG_IMAGE" \
    psql -X -q -At -v ON_ERROR_STOP=1 -c "set default_transaction_read_only = on" -c "$APPLIED_SQL"
  exit $?
fi

# ที่มา — ค่าเดียวบรรทัดเดียว (ห้ามมีช่องว่าง/ขึ้นบรรทัดใหม่ — manifest เป็น key=value)
origin_value() {
  local value="${1:-}" fallback="$2"
  [ -z "$value" ] && { echo "$fallback"; return; }
  [[ "$value" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "error: invalid source metadata value" >&2; exit 1; }
  echo "$value"
}
SOURCE_ENV="$(origin_value "${SOURCE_ENV:-}" unknown)"
APP_VERSION="$(origin_value "${APP_VERSION:-}" unknown)"
APP_REVISION="$(origin_value "${APP_REVISION:-}" unknown)"
APP_VERSION_SOURCE="$(origin_value "${APP_VERSION_SOURCE:-}" none)"

mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"

# psql/pg_dump ต่อ DB ต้นทาง (ค่าเชื่อมต่อผ่าน env ไม่อยู่ใน command line)
src() {
  docker run --rm -e PGUSER -e PGPASSWORD -e PGHOST -e PGPORT -e PGDATABASE -e PGSSLMODE \
    -v "$OUT_DIR:/out" "$PG_IMAGE" "$@"
}

# จำนวนแถวจริงของทุกตารางใน schema ของแอป (count(*) ไม่ใช่ค่าประมาณจาก pg_class)
COUNTS_SQL="select table_schema||'.'||table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text::bigint
from information_schema.tables
where table_type = 'BASE TABLE' and table_schema = any(string_to_array('${SCHEMAS// /,}', ','))
order by 1"

echo "==> source: $(src psql -Atc 'show server_version')"
SCHEMA_ARGS=()
for s in $SCHEMAS; do SCHEMA_ARGS+=(-n "$s"); done

RESTORE_CT="dorm-backup-verify-$$"
SNAP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/dorm-backup-snapshot.XXXXXX")"
SNAP_PID=""
cleanup() {
  [ -n "$SNAP_PID" ] && kill "$SNAP_PID" 2>/dev/null || true
  rm -rf "$SNAP_DIR"
  docker rm -f "$RESTORE_CT" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# session ค้างไว้ถือ snapshot (read only, repeatable read) — pg_dump ทั้ง 2 ไฟล์ + checksum ใช้ snapshot นี้ → เห็นข้อมูลชุดเดียวกันพอดี
# คุยผ่าน FIFO (bash 3.2 ของ macOS ไม่มี coproc); ใช้ได้กับ session pooler (:5432) ไม่ได้กับ transaction pooler (:6543)
mkfifo "$SNAP_DIR/in" "$SNAP_DIR/out"
docker run -i --rm -e PGUSER -e PGPASSWORD -e PGHOST -e PGPORT -e PGDATABASE -e PGSSLMODE "$PG_IMAGE" \
  psql -X -q -A -t -F ' ' -v ON_ERROR_STOP=1 < "$SNAP_DIR/in" > "$SNAP_DIR/out" &
SNAP_PID=$!
exec 3>"$SNAP_DIR/in"
exec 4<"$SNAP_DIR/out"
echo "begin isolation level repeatable read read only; select pg_export_snapshot();" >&3
SNAPSHOT=""
read -r -t 60 SNAPSHOT <&4 || true
if ! [[ "$SNAPSHOT" =~ ^[0-9A-F]+-[0-9A-F]+(-[0-9]+)?$ ]]; then
  echo "error: could not open a snapshot on the source (DB_URL must be a session/direct connection, not the :6543 transaction pooler)" >&2
  exit 1
fi

echo "==> dump app schemas: $SCHEMAS"
src pg_dump --snapshot="$SNAPSHOT" --format=custom --no-owner --no-privileges "${SCHEMA_ARGS[@]}" -f /out/app.dump

# บัญชี login — data-only เพราะ project Supabase ใหม่มีตาราง auth อยู่แล้ว (สร้างโดย Supabase เอง)
echo "==> dump auth accounts (data only)"
src pg_dump --snapshot="$SNAPSHOT" --format=custom --no-owner --no-privileges --data-only -t auth.users -t auth.identities -f /out/auth.dump

echo "==> checksum table content in the dump's snapshot (read-only)"
{ echo "\\set schemas '${SCHEMAS// /,}'"; cat "$ROOT/scripts/backup/table-checksums.sql"; echo '\echo __dorm_checksums_end__'; } >&3
: > "$OUT_DIR/source-checksums.txt"
GOT_END=0
while read -r -t 600 line <&4; do
  if [ "$line" = __dorm_checksums_end__ ]; then GOT_END=1; break; fi
  echo "$line" >> "$OUT_DIR/source-checksums.txt"
done
if [ "$GOT_END" -ne 1 ]; then
  echo "error: checksum query on the source failed (see the error above)" >&2
  exit 1
fi
# migration ที่ apply แล้วใน snapshot เดียวกับ dump → latest_migration/migrations_applied ใน manifest
echo "$APPLIED_SQL;" >&3
echo '\echo __dorm_migrations_end__' >&3
: > "$SNAP_DIR/applied.txt"
GOT_END=0
while read -r -t 120 line <&4; do
  if [ "$line" = __dorm_migrations_end__ ]; then GOT_END=1; break; fi
  echo "$line" >> "$SNAP_DIR/applied.txt"
done
[ "$GOT_END" -eq 1 ] || { echo "error: could not read public._prisma_migrations on the source" >&2; exit 1; }
LATEST_MIGRATION="$(tail -n1 "$SNAP_DIR/applied.txt")"
MIGRATIONS_APPLIED="$(grep -c . "$SNAP_DIR/applied.txt" || true)"
echo "commit;" >&3
exec 3>&-
wait "$SNAP_PID" || { echo "error: snapshot session ended with an error" >&2; exit 1; }
SNAP_PID=""
exec 4<&-

echo "==> count source rows (read-only)"
src psql -At -F ' ' -c "set default_transaction_read_only = on" -c "$COUNTS_SQL" | grep -v '^SET$' > "$OUT_DIR/source-counts.txt"
# บัญชี login ตอน backup — make restore-test เทียบกับจำนวนหลัง restore (docs/ops/backup-restore.md)
src psql -At -F ' ' -c "set default_transaction_read_only = on" \
  -c "select 'auth.identities', count(*) from auth.identities union all select 'auth.users', count(*) from auth.users order by 1" \
  | grep -v '^SET$' > "$OUT_DIR/source-auth-counts.txt"

# restore เข้า Postgres ชั่วคราว (ไม่เปิด port — ใช้ docker exec)
docker run -d --name "$RESTORE_CT" -e POSTGRES_PASSWORD=verify "$PG_IMAGE" >/dev/null
# entrypoint ของ image postgres เปิด server ชั่วคราวตอน initdb (ฟังเฉพาะ unix socket, listen_addresses='') แล้วปิดก่อนเปิดตัวจริง —
# เช็คผ่าน socket จะผ่านตั้งแต่ตัวชั่วคราว แล้ว pg_restore ไปเจอช่วงที่ socket หาย ("No such file or directory") จึงเช็คผ่าน TCP ซึ่ง
# มีแค่ server จริงที่ฟัง
READY=0
for _ in $(seq 1 60); do
  if docker exec -e PGPASSWORD=verify "$RESTORE_CT" psql -h 127.0.0.1 -U postgres -Atc 'select 1' >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 1
done
if [ "$READY" -ne 1 ]; then
  echo "error: temporary Postgres did not become ready in 60s" >&2
  docker logs "$RESTORE_CT" >&2 || true
  exit 1
fi
docker cp "$OUT_DIR/app.dump" "$RESTORE_CT:/tmp/app.dump" >/dev/null

echo "==> test restore into a temporary Postgres"
# schema public มีอยู่แล้วใน DB ใหม่ทุกตัว (รวม Supabase) — ตัดคำสั่งสร้างออก ไม่งั้น --exit-on-error หยุดที่ CREATE SCHEMA public
docker exec "$RESTORE_CT" sh -c "pg_restore -l /tmp/app.dump | grep -vE '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public ' > /tmp/app.list"
START=$(date +%s)
docker exec "$RESTORE_CT" pg_restore -U postgres -d postgres --no-owner --no-privileges --exit-on-error -L /tmp/app.list /tmp/app.dump
RESTORE_SECONDS=$(( $(date +%s) - START ))
docker exec "$RESTORE_CT" psql -U postgres -At -F ' ' -c "$COUNTS_SQL" > "$OUT_DIR/restored-counts.txt"
docker exec -i "$RESTORE_CT" psql -U postgres -X -q -At -F ' ' -v ON_ERROR_STOP=1 -v schemas="${SCHEMAS// /,}" -f - \
  < "$ROOT/scripts/backup/table-checksums.sql" > "$SNAP_DIR/restored-checksums.txt"

echo "==> compare row counts"
FAIL=0
DIFFS=0
while read -r table count; do
  restored=$(awk -v t="$table" '$1 == t {print $2}' "$OUT_DIR/restored-counts.txt")
  if [ -z "$restored" ]; then
    echo "error: $table missing after restore" >&2
    FAIL=1
  elif [ "$count" -gt 0 ] && [ "$restored" -eq 0 ]; then
    echo "error: $table has $count rows in source but 0 after restore" >&2
    FAIL=1
  elif [ "$count" != "$restored" ]; then
    echo "warning: $table source=$count restored=$restored (written during backup?)"
    DIFFS=$((DIFFS + 1))
  fi
done < "$OUT_DIR/source-counts.txt"

# dump กับ checksum มาจาก snapshot เดียวกัน → ต้องเท่ากันทุกตาราง (ต่างจากจำนวนแถว "สด" ที่เปลี่ยนได้ระหว่าง backup)
echo "==> compare table content checksums"
if ! diff -q "$OUT_DIR/source-checksums.txt" "$SNAP_DIR/restored-checksums.txt" >/dev/null; then
  join -a1 -a2 -e missing -o 0,1.2,2.2 <(sort "$OUT_DIR/source-checksums.txt") <(sort "$SNAP_DIR/restored-checksums.txt") \
    | awk '$3 == "missing" {print "error: " $1 " missing after restore"; next}
         $2 == "missing" {print "error: " $1 " restored but has no source checksum"; next}
         $2 != $3 {print "error: " $1 " content differs after restore (checksum)"}' >&2
  FAIL=1
fi

TABLES=$(wc -l < "$OUT_DIR/restored-counts.txt" | tr -d ' ')
ROWS=$(awk '{s += $2} END {print s + 0}' "$OUT_DIR/restored-counts.txt")
{
  echo "created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "server_version=$(src psql -Atc 'show server_version')"
  echo "schemas=$SCHEMAS"
  echo "source_env=$SOURCE_ENV"
  echo "app_version=$APP_VERSION"
  echo "app_revision=$APP_REVISION"
  echo "app_version_source=$APP_VERSION_SOURCE"
  echo "latest_migration=${LATEST_MIGRATION:-none}"
  echo "migrations_applied=$MIGRATIONS_APPLIED"
  echo "tables=$TABLES"
  echo "rows=$ROWS"
  echo "count_diffs=$DIFFS"
  echo "checksum_tables=$(wc -l < "$OUT_DIR/source-checksums.txt" | tr -d ' ')"
  echo "restore_seconds=$RESTORE_SECONDS"
} > "$OUT_DIR/manifest.txt"
cat "$OUT_DIR/manifest.txt"

if [ "$FAIL" -ne 0 ]; then
  echo "error: backup verification failed" >&2
  exit 1
fi
echo "==> backup verified"
