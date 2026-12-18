#!/usr/bin/env bash
# ทดลอง restore backup ที่เข้ารหัส (.age จาก make backup หรือ workflow Backup Database) เข้า Postgres ทิ้งได้ในเครื่อง แล้วตรวจผล
#
#   make restore-test                                     ถามทีละข้อ: เลือกไฟล์ → ยืนยันที่มา → วาง key → PII? → เก็บ DB ไว้ดู?
#   make restore-test FILE=… KEY_FILE=… PII=0 KEEP=0 YES=1 [VERSION=v<x.y.z>] [SHOW_PII=0|1]    ไม่ถามอะไรเลย (automation)
#   SHOW_PII=1 (ต้อง PII=1 + backup บอก env): หลัง check PII พิมพ์ 3 ตัวอย่างที่ถอดแล้วลง terminal เท่านั้น — prod = mask, staging/dev = ค่าเต็ม
#
# - flag มาจาก Makefile เป็น env: FILE KEY_FILE PII KEEP YES VERSION SHOW_PII — stdin ไม่ใช่ terminal + ขาด flag = error ทันที (ไม่ค้างรอ)
# - เป้าหมายมีแค่ container ที่สคริปต์สร้างเอง (ชื่อ/port สุ่ม, bind 127.0.0.1, data อยู่ใน tmpfs = RAM) — guard ใน restoreTest.ts (Rule A)
#   ปฏิเสธถ้าไปชน host:port ใน .env* หรือ Docker ไม่ใช่เครื่องนี้ ไม่มีคำสั่งไหนต่อ DB ของ dev/staging/prod
# - key ที่วาง: อยู่ในตัวแปร shell (ไม่ export) แล้วส่งให้ age ทาง pipe ทุกครั้งที่ถอด (age -i <(printf …)) — ไม่ลง disk
# - ถอดรหัสแบบ stream: age -d | tar -xO <member> | pg_restore (stdin) — dump ที่ไม่เข้ารหัสไม่ถูกเขียนลง disk
#   ไฟล์ชั่วคราวมีแค่ manifest/จำนวนแถว/checksum/ชื่อ migration ในโฟลเดอร์ 0700 ที่ trap ลบทุกกรณี
# - ตรวจ: จำนวนแถวและ checksum เนื้อหาต่อตารางเทียบกับตอน backup, จำนวนตาราง, บัญชี login, ตารางหลักไม่ว่าง,
#   migration = ของเวอร์ชันแอปที่ backup บันทึกไว้ (ไม่ใช่ checkout), (PII=1) ถอด PII ตัวอย่างด้วย key ของ .env.<env ของ backup>
# - exit ≠ 0 เมื่อ check ใด fail — ลบ container ทิ้งเสมอ ยกเว้นตอบ/ส่ง KEEP=1 (ลบทีหลังด้วย make remove-restore-test)
# - seam สำหรับ test เท่านั้น (pnpm test:backup — Makefile ลบทิ้งก่อนเรียก): RESTORE_TEST_AFTER_RESTORE_SQL (รันใน container ทิ้งได้หลัง restore),
#   RESTORE_TEST_PORT (port ที่ยังต้องผ่าน guard), RESTORE_TEST_ENV_DIR (env file เพิ่มให้ guard — เพิ่มได้อย่างเดียว ลดไม่ได้), RESTORE_TEST_BACKUPS_DIR,
#   RESTORE_TEST_PII_ENV_DIR (ที่อ่าน .env.<env> สำหรับ key PII), RESTORE_TEST_WORK_COPY (copy โฟลเดอร์ชั่วคราวไปที่นี่ก่อนลบ — test ว่าไม่มี PII ลง disk)
# ดู docs/ops/backup-restore.md
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TSX="$ROOT/node_modules/.bin/tsx"
CLI="$ROOT/scripts/backup/restore-test-cli.ts"
BACKUPS="${RESTORE_TEST_BACKUPS_DIR:-$ROOT/backups}"
PII_SAMPLE="${PII_SAMPLE:-200}"

say() { echo "[restore-test] $*"; }
die() { echo "[restore-test] error: $*" >&2; exit 1; }
TTY=0
[ -t 0 ] && TTY=1

for tool in age docker tar openssl nc git; do command -v "$tool" >/dev/null || die "$tool not found"; done
[ -x "$TSX" ] || die "node_modules/.bin/tsx missing — run pnpm install"
cd "$ROOT"

# Makefile include .env + export → ค่าเชื่อมต่อ DB/key ของ dev อยู่ใน env — ล้างทิ้ง ห้ามมีคำสั่งไหนหยิบไปใช้
unset DATABASE_URL DIRECT_URL PGHOST PGHOSTADDR PGPORT PGUSER PGPASSWORD PGDATABASE PGSERVICE PGSERVICEFILE PGPASSFILE PGSSLMODE \
  PROFILE_PII_ENCRYPTION_KEY PII_ENCRYPTION_KEYS PII_ENCRYPTION_KEY_ID
# child ที่เป็น node รับแค่ env ชุดนี้ (ไม่มีค่าจาก .env)
node_env() { env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}" RESTORE_TEST_ENV_DIR="${RESTORE_TEST_ENV_DIR:-}" \
  RESTORE_TEST_PII_ENV_DIR="${RESTORE_TEST_PII_ENV_DIR:-}" "$@"; }

FILE="${FILE:-}"
KEY_FILE="${KEY_FILE:-}"
PII="${PII:-}"
KEEP="${KEEP:-}"
YES="${YES:-}"
VERSION="${VERSION:-}"
SHOW_PII="${SHOW_PII:-}"
# ตรวจค่า flag (PII=maybe = error) + ถ้าไม่ใช่ terminal ต้องมีครบ (Rule G)
node_env FILE="$FILE" KEY_FILE="$KEY_FILE" PII="$PII" KEEP="$KEEP" YES="$YES" VERSION="$VERSION" SHOW_PII="$SHOW_PII" "$TSX" "$CLI" flags --tty "$TTY"

ask() { # ask "<คำถาม>" "<default>" → REPLY
  printf '%s' "$1" >&2
  IFS= read -r REPLY || die "no answer (stdin closed)"
  [ -n "$REPLY" ] || REPLY="${2:-}"
}
ask_yn() { # ask_yn "<คำถาม>" y|n → 0 = yes
  local hint="[y/N]"
  [ "$2" = y ] && hint="[Y/n]"
  while true; do
    ask "$1 $hint: " "$2"
    case "$REPLY" in y|Y|yes) return 0 ;; n|N|no) return 1 ;; *) echo "  answer y or n" >&2 ;; esac
  done
}
need() { [ "$TTY" = 1 ] || die "not running in a terminal — pass $1=… (make restore-test FILE=… KEY_FILE=… PII=0|1 KEEP=0|1 YES=1 [VERSION=v<x.y.z>])"; }

# a) เลือกไฟล์ — 5 โฟลเดอร์ใหม่สุดใน backups/ ที่มี backup.tar.age (Enter = ใหม่สุด)
if [ -z "$FILE" ]; then
  need FILE
  LIST="$(node_env "$TSX" "$CLI" list --dir "$BACKUPS")"
  [ -n "$LIST" ] || die "no encrypted backups (backup.tar.age) in $BACKUPS — run make backup, or pass FILE=<file.tar.age>"
  echo "Backups (newest first):" >&2
  i=0
  DIRS=()
  while IFS=$'\t' read -r dir label tables rows; do
    i=$((i + 1))
    DIRS+=("$dir")
    printf '  %d) %-26s %-18s %5s tables %7s rows\n' "$i" "$dir" "$label" "$tables" "$rows" >&2
  done <<< "$LIST"
  while true; do
    ask "Pick [1]: " 1
    [[ "$REPLY" =~ ^[0-9]+$ ]] && [ "$REPLY" -ge 1 ] && [ "$REPLY" -le "$i" ] && break
    echo "  pick 1-$i" >&2
  done
  FILE="$BACKUPS/${DIRS[$((REPLY - 1))]}"
fi
FILE="${FILE/#\~/$HOME}"
[ -d "$FILE" ] && FILE="$FILE/backup.tar.age"
[ -f "$FILE" ] || die "backup file not found: $FILE"
FILE="$(cd "$(dirname "$FILE")" && pwd)/$(basename "$FILE")"
BESIDE_MANIFEST="$(dirname "$FILE")/manifest.txt"
[ -f "$BESIDE_MANIFEST" ] || BESIDE_MANIFEST=""

# b) ยืนยันที่มา — จาก manifest ข้างไฟล์ (ถ้ามี) ตอนนี้ หรือจาก manifest ใน .age หลังถอด (artifact ของ workflow ไม่มีสำเนาข้างนอก)
ORIGIN_ENV=""
MIG_REF=""
confirm_origin() { # confirm_origin <manifest>
  local out describe
  out="$(node_env "$TSX" "$CLI" origin --manifest "$1" --dir-name "$(basename "$(dirname "$FILE")")")"
  describe="$(sed -n 's/^describe: //p' <<< "$out")"
  ORIGIN_ENV="$(sed -n 's/^env: //p' <<< "$out")"
  if [ "$YES" != 1 ]; then
    need YES
    ask_yn "This backup is from $describe. Correct?" y || die "stopped — pick another backup"
  else
    say "backup is from $describe"
  fi
  if grep -qx 'ref: -' <<< "$out" && [ -z "$VERSION" ]; then
    need VERSION
    say "this backup does not record the app version it was taken from (taken before 2026-11-29 or by the workflow)"
    while true; do
      ask "Tag deployed when it was taken (e.g. v0.8.0): " ""
      [[ "$REPLY" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] && break
      echo "  a release tag like v0.8.0" >&2
    done
    VERSION="$REPLY"
  fi
  # commit ต้องมีในเครื่อง (git fetch) — ตรวจก่อนถอด/สร้าง container
  MIG_REF="$(node_env "$TSX" "$CLI" origin --manifest "$1" --dir-name "$(basename "$(dirname "$FILE")")" --version "$VERSION" | sed -n 's/^ref: //p')"
}
# if (ไม่ใช่ &&) — ฟังก์ชันที่ถูกเรียกใน && ไม่โดน set -e: error ข้างในจะไม่หยุดสคริปต์
if [ -n "$BESIDE_MANIFEST" ]; then confirm_origin "$BESIDE_MANIFEST"; fi

# c) key — KEY_FILE หรือวางแบบไม่แสดงตัวอักษร (อยู่ในตัวแปร ไม่ export ไม่ลง disk)
AGE_KEY=""
if [ -n "$KEY_FILE" ]; then
  KEY_FILE="${KEY_FILE/#\~/$HOME}"
  [ -r "$KEY_FILE" ] || die "KEY_FILE not readable: $KEY_FILE"
else
  need KEY_FILE
  printf 'Paste the age secret key (AGE-SECRET-KEY-1…, hidden): ' >&2
  IFS= read -rs AGE_KEY || die "no key entered"
  echo >&2
  AGE_KEY="$(printf '%s' "$AGE_KEY" | tr -d '[:space:]')"
  [[ "$AGE_KEY" =~ ^AGE-SECRET-KEY-1[0-9A-Z]+$ ]] || die "that is not an age secret key (expected AGE-SECRET-KEY-1…)"
fi
decrypt() {
  if [ -n "$KEY_FILE" ]; then age -d -i "$KEY_FILE" "$FILE"; else age -d -i <(printf '%s\n' "$AGE_KEY") "$FILE"; fi
}
member() { decrypt | tar -xOf - "./$1"; }

# d) PII, e) เก็บ DB ไว้ดู
if [ -z "$PII" ]; then need PII; if ask_yn "Check PII decryption too?" n; then PII=1; else PII=0; fi; fi
# ตัวอย่างที่ถอดแล้ว — ถามเฉพาะเมื่อตรวจ PII; ไม่ใช่ terminal + ไม่ส่ง = ไม่แสดง
[ "$SHOW_PII" = 1 ] && [ "$PII" != 1 ] && die "SHOW_PII=1 needs PII=1 (samples are shown only after the PII decrypt check)"
if [ "$PII" = 1 ] && [ -z "$SHOW_PII" ]; then
  SHOW_PII=0
  if [ "$TTY" = 1 ] && ask_yn "Show 3 decrypted samples?" n; then SHOW_PII=1; fi
fi
if [ -z "$KEEP" ]; then need KEEP; if ask_yn "Keep the restored DB for inspection?" n; then KEEP=1; else KEEP=0; fi; fi

START=$(date +%s)
umask 077
WORK="$(mktemp -d "${TMPDIR:-/tmp}/dorm-restore-test.XXXXXX")"
chmod 700 "$WORK"
echo $$ > "$WORK/owner.pid"
CT="dorm-restore-test-$(openssl rand -hex 4)"
CT_STARTED=0
PORT=""
PGPW=""
cleanup() {
  local rc=$?
  if [ -n "${RESTORE_TEST_WORK_COPY:-}" ]; then cp -R "$WORK/." "$RESTORE_TEST_WORK_COPY/" 2>/dev/null || true; fi
  rm -rf "$WORK"
  AGE_KEY=""
  if [ "$CT_STARTED" = 1 ]; then
    if [ "$KEEP" = 1 ]; then
      echo
      say "KEEP=1 — restored DB left running for inspection (real backup data, in RAM):"
      say "  container $CT   host 127.0.0.1   port $PORT   user postgres   database postgres   password $PGPW"
      say "  psql:     docker exec -it $CT psql -U postgres"
      say "  ⚠ holds the backup's real data (names, login accounts, invoices) — remove it as soon as you are done: make remove-restore-test"
    else
      docker rm -f -v "$CT" >/dev/null 2>&1 || true
      say "container removed"
    fi
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

# 1) ถอดครั้งแรก: รายชื่อไฟล์ใน archive (ยืนยัน key ถูก) แล้วดึงเฉพาะไฟล์ที่ไม่มีข้อมูล (manifest/จำนวนแถว/checksum)
say "backup: $FILE"
decrypt | tar -tf - > "$WORK/members.txt" || die "cannot decrypt — this key is not the one the backup was encrypted to"
for m in app.dump auth.dump manifest.txt source-counts.txt; do
  grep -qx "\./$m" "$WORK/members.txt" || die "backup has no $m — not a make backup / Backup Database archive"
done
META=(./manifest.txt ./source-counts.txt)
for m in restored-counts.txt source-auth-counts.txt source-checksums.txt; do
  grep -qx "\./$m" "$WORK/members.txt" && META+=("./$m")
done
decrypt | tar -xf - -C "$WORK" "${META[@]}"
[ -f "$WORK/restored-counts.txt" ] && mv "$WORK/restored-counts.txt" "$WORK/backup-restored-counts.txt"
if [ -n "$BESIDE_MANIFEST" ]; then
  cp "$BESIDE_MANIFEST" "$WORK/beside-manifest.txt"
else
  confirm_origin "$WORK/manifest.txt"
fi
grep -E '^(created_at|server_version|tables|rows)=' "$WORK/manifest.txt" | sed 's/^/  /'

MAJOR="$(node_env "$TSX" "$CLI" major --dir "$WORK")"
# dump ทำด้วย pg_dump 17 (backup-db.sh) — pg_restore ต้องไม่เก่ากว่านั้น
[ "$MAJOR" -ge 17 ] || die "backup server is Postgres $MAJOR — restore test needs >= 17 (pg_dump 17 archive)"
IMAGE="postgres:$MAJOR"
SCHEMAS="$(sed -n 's/^schemas=//p' "$WORK/manifest.txt")"
[ -n "$SCHEMAS" ] || die "manifest.txt has no schemas="
if [ "$PII" = 1 ] && [ -z "$ORIGIN_ENV" ]; then
  [ "$SHOW_PII" = 1 ] && die "SHOW_PII=1 needs the backup's environment, but this backup does not record it — run again without SHOW_PII"
  die "PII=1 needs the key of the backup's environment, but this backup does not record it — run again with PII=0"
fi

# 2) เป้าหมาย: port สุ่มที่ว่าง + guard ก่อนสร้าง container
if [ -n "${RESTORE_TEST_PORT:-}" ]; then
  PORT="$RESTORE_TEST_PORT"
else
  for _ in $(seq 1 30); do
    candidate=$(( 20000 + $(od -An -N2 -tu2 /dev/urandom | tr -d ' ') % 40000 ))
    if ! nc -z 127.0.0.1 "$candidate" >/dev/null 2>&1; then PORT="$candidate"; break; fi
  done
fi
[ -n "$PORT" ] || die "no free port found"
DOCKER_ENDPOINT="${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}' 2>/dev/null || echo unknown)}"
node_env "$TSX" "$CLI" guard --host 127.0.0.1 --port "$PORT" --container "$CT" --docker-endpoint "$DOCKER_ENDPOINT"
docker info >/dev/null 2>&1 || die "Docker is not running (open Docker Desktop)"

PGPW="$(openssl rand -hex 24)"
say "starting $IMAGE as $CT on 127.0.0.1:$PORT (data in tmpfs)"
CT_STARTED=1
POSTGRES_PASSWORD="$PGPW" docker run -d --name "$CT" \
  --label dorm.restore-test=1 --label "dorm.restore-test.keep=$KEEP" --label "dorm.restore-test.pid=$$" \
  --tmpfs /var/lib/postgresql/data:rw,size="${TMPFS_SIZE:-1g}" \
  -e POSTGRES_PASSWORD -p "127.0.0.1:$PORT:5432" "$IMAGE" >/dev/null
# เช็คผ่าน TCP ใน container — socket ผ่านตั้งแต่ server ชั่วคราวของ initdb (เหตุผลเดียวกับ backup-db.sh)
READY=0
for _ in $(seq 1 60); do
  if docker exec -e PGPASSWORD="$PGPW" "$CT" psql -h 127.0.0.1 -U postgres -Atc 'select 1' >/dev/null 2>&1; then READY=1; break; fi
  sleep 1
done
[ "$READY" = 1 ] || die "temporary Postgres did not become ready in 60s"
psql_ct() { docker exec -i "$CT" psql -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }

# 3) restore แบบ stream — ลบ schema public เดิมของ DB ใหม่ก่อน (dump มี CREATE SCHEMA public) แทนการกรอง TOC ด้วย -L
#    (-L ต้องอ่าน archive แบบ seek ได้ — stdin ทำไม่ได้)
psql_ct -q -c 'drop schema public cascade' -c 'create schema auth'
say "restoring app schemas ($SCHEMAS)"
R0=$(date +%s)
member app.dump | docker exec -i "$CT" pg_restore -U postgres -d postgres --no-owner --no-privileges --exit-on-error \
  || die "pg_restore of app.dump failed (see the error above)"
RESTORE_SECONDS=$(( $(date +%s) - R0 ))

# auth.dump = data-only ของ auth.users/auth.identities (ตารางเป็นของ Supabase — Postgres เปล่าไม่มี) → สร้างตารางรองรับเป็น text
# จากหัว COPY เพื่อโหลดและนับแถวได้ (restore จริงเข้า Supabase project ใช้ตารางของ Supabase — runbook "Restore เข้า project ใหม่")
AUTH_AWK='/^COPY auth\.[a-z_]+ \(.*\) FROM stdin;$/ {
  cols = $0; sub(/^COPY [^ ]+ \(/, "", cols); sub(/\) FROM stdin;$/, "", cols)
  n = split(cols, c, ", "); def = ""
  for (i = 1; i <= n; i++) def = def (i > 1 ? ", " : "") c[i] " text"
  print "CREATE TABLE " $2 " (" def ");"
}
{ print }'
say "restoring login accounts (auth.users, auth.identities)"
member auth.dump | docker exec -i -e AUTH_AWK="$AUTH_AWK" "$CT" bash -o pipefail -c \
  'pg_restore -f - | awk "$AUTH_AWK" | psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -o /dev/null' \
  || die "restore of auth.dump failed (see the error above)"

if [ -n "${RESTORE_TEST_AFTER_RESTORE_SQL:-}" ]; then
  say "test hook: running SQL on the throwaway container"
  psql_ct -q -c "$RESTORE_TEST_AFTER_RESTORE_SQL"
fi

# 4) นับ + checksum + migration → report (Rule B-D, F)
COUNTS_SQL="select table_schema||'.'||table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text::bigint
from information_schema.tables
where table_type = 'BASE TABLE' and table_schema = any(string_to_array('${SCHEMAS// /,}', ','))
order by 1"
psql_ct -At -F ' ' -c "$COUNTS_SQL" > "$WORK/now-counts.txt"
psql_ct -At -F ' ' -c "select 'auth.identities', count(*) from auth.identities union all select 'auth.users', count(*) from auth.users order by 1" \
  > "$WORK/now-auth-counts.txt"
# checksum เนื้อหาต่อตาราง — SQL ชุดเดียวกับที่ backup-db.sh ใช้ตอน backup (Rule F)
psql_ct -X -q -At -F ' ' -v schemas="${SCHEMAS// /,}" -f - < "$ROOT/scripts/backup/table-checksums.sql" > "$WORK/now-checksums.txt"
if psql_ct -At -c "select to_regclass('public._prisma_migrations') is not null" | grep -qx t; then
  psql_ct -At -F ' ' -c "select migration_name, finished_at is not null, rolled_back_at is not null from public._prisma_migrations order by 1" \
    > "$WORK/migrations.txt"
fi

FAILED=0
node_env "$TSX" "$CLI" report --dir "$WORK" --version "$VERSION" || FAILED=1

# 5) PII (เลือกได้) — key อ่านใน cli จาก .env.<env ของ backup> เท่านั้น (ไม่ผ่าน env ของ shell)
if [ "$PII" = 1 ]; then
  node_env RESTORE_TEST_PGPASSWORD="$PGPW" "$TSX" "$CLI" pii --env "$ORIGIN_ENV" --dir "$WORK" --sample "$PII_SAMPLE" --show-samples "$SHOW_PII" \
    --host 127.0.0.1 --port "$PORT" --container "$CT" --docker-endpoint "$DOCKER_ENDPOINT" || FAILED=1
fi

ELAPSED=$(( $(date +%s) - START ))
echo
say "restore (app.dump) took ${RESTORE_SECONDS}s, whole test ${ELAPSED}s (migrations compared with ${MIG_REF:-?})"
node_env "$TSX" "$CLI" summary --dir "$WORK" --elapsed "$ELAPSED"
if [ "$FAILED" -ne 0 ]; then
  say "RESULT: FAIL — see FAIL lines above (docs/ops/backup-restore.md → 'ถ้าไม่ผ่าน')"
  exit 1
fi
say "RESULT: PASS"
