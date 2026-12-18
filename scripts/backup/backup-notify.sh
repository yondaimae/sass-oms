#!/usr/bin/env bash
# ตัดสินการแจ้งเตือนของ backup production จากผลของ job backup (DB) + slips (ไฟล์สลิป) — job notify ใน backup-database.yml
#
#   BACKUP_RESULT=<result> SLIPS_RESULT=<result> TOKEN_DAYS_LEFT=<n> RUN_URL=<url> scripts/backup/backup-notify.sh
#
# - job ใด failure (หรือผลอื่นที่ไม่ใช่ success/cancelled เช่น skipped) → open failed; ไม่มี failure แต่มี cancelled → open cancelled
# - ทั้งสอง success แต่ token อ่านสลิปเหลือ ≤ 30 วัน (หรืออ่านค่าไม่ได้ = failed) → open token-expiring — **ไม่ปิด** issue จนกว่าจะต่ออายุ
# - ทั้งสอง success และ token เหลือ > 30 วัน → ปิด issue backup-alert ที่ค้าง
# docs/feature/ops/slip-files-backup.md, docs/feature/ops/weekly-backup-no-approval.md
set -euo pipefail

TOKEN_WARN_DAYS=30
ALERT="$(dirname "$0")/backup-alert.sh"
: "${RUN_URL:?RUN_URL is required}"
RESULTS=("${BACKUP_RESULT:-}" "${SLIPS_RESULT:-}")

# ทุก job ได้ผลอยู่ในชุดที่กำหนด?
only() { local r ok; for r in "${RESULTS[@]}"; do ok=0; for a in "$@"; do [ "$r" = "$a" ] && ok=1; done; [ "$ok" = 1 ] || return 1; done; }

if ! only success; then
  # cancelled เฉพาะเมื่อทุก job เป็น success/cancelled — failure, skipped หรือค่าอื่น = failed
  if only success cancelled; then
    exec "$ALERT" open cancelled "$RUN_URL"
  fi
  exec "$ALERT" open failed "$RUN_URL"
fi

DAYS="${TOKEN_DAYS_LEFT:-}"
if ! [[ "$DAYS" =~ ^[0-9]+$ ]]; then
  echo "::error::slip token days-left is missing or not a number ('$DAYS')"
  exec "$ALERT" open failed "$RUN_URL"
fi
if [ "$DAYS" -le "$TOKEN_WARN_DAYS" ]; then
  echo "::warning::slip backup token expires in $DAYS days — renew it (docs/feature/ops/slip-files-backup.md)"
  exec "$ALERT" open token-expiring "$RUN_URL"
fi
exec "$ALERT" close "$RUN_URL"
