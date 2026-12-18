#!/usr/bin/env bash
# เลือก DB URL ให้ workflow Backup Database แล้วเขียน DB_URL ลง $GITHUB_ENV (ซ่อนรหัสผ่าน/user ใน log ด้วย ::add-mask::)
#
#   TARGET=production BACKUP_DB_URL=… GITHUB_ENV=… scripts/backup/load-backup-db-url.sh
#   TARGET=staging STAGING_DIRECT_URL=… GITHUB_ENV=… scripts/backup/load-backup-db-url.sh
#
# - production: secret BACKUP_DB_URL ของ environment backup-production — user ต้องเป็น backup_reader (role อ่านอย่างเดียว จาก
#   scripts/backup/create-backup-reader.sql) ไม่งั้น fail: workflow นี้รันเองทุกสัปดาห์โดยไม่มีคน approve จึงห้ามถือสิทธิ์เขียน
#   docs/feature/ops/weekly-backup-no-approval.md
# - staging: DIRECT_URL ของ environment staging (ไม่เปลี่ยน)
# - ค่าที่มีเครื่องหมายคำพูดครอบ ("…" หรือ '…') ถูกตัดออก
set -euo pipefail

: "${GITHUB_ENV:?GITHUB_ENV is required}"
case "${TARGET:-}" in
  production) RAW="${BACKUP_DB_URL:-}"; SOURCE="secret BACKUP_DB_URL in environment 'backup-production'" ;;
  staging)    RAW="${STAGING_DIRECT_URL:-}"; SOURCE="secret DIRECT_URL in environment 'staging'" ;;
  *) echo "::error::Unknown backup target '${TARGET:-}' (expected production or staging)"; exit 1 ;;
esac

DB_URL=$(printf '%s' "$RAW" | sed -E 's/^"(.*)"$/\1/; s/^'"'"'(.*)'"'"'$/\1/')
if [ -z "$DB_URL" ]; then
  echo "::error::Missing $SOURCE (session pooler, port 5432)"
  exit 1
fi

REST="${DB_URL#*://}"
CRED="${REST%@*}"   # รหัสผ่านอาจมี @ — ตัดถึง @ ตัวสุดท้าย
DB_USER="${CRED%%:*}"
echo "::add-mask::$DB_URL"
echo "::add-mask::${CRED#*:}"
echo "::add-mask::$DB_USER"

# backup_reader (ต่อตรง) หรือ backup_reader.<project-ref> (Supabase session pooler)
if [ "$TARGET" = production ] && ! [[ "$DB_USER" =~ ^backup_reader(\.[a-z0-9]+)?$ ]]; then
  echo "::error::Production backup must connect as the read-only role backup_reader (see scripts/backup/create-backup-reader.sql) — refusing to run with another database user"
  exit 1
fi

echo "DB_URL=$DB_URL" >> "$GITHUB_ENV"
