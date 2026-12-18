#!/usr/bin/env bash
# แจ้งเตือน backup production ผ่าน GitHub issue (label backup-alert) — owner ได้อีเมล/แจ้งเตือนจาก GitHub, issue เปิดค้างจนกว่า backup จะเขียว
#
#   scripts/backup/backup-alert.sh open <failed|cancelled|missing|token-expiring> <run-url>   เปิด issue (มีเปิดอยู่แล้ว = comment ต่อ ไม่เปิดซ้ำ)
#   scripts/backup/backup-alert.sh close <run-url>                             ปิดทุก issue backup-alert ที่เปิดอยู่ (หลัง backup สำเร็จ)
#
# - ต้องมี GH_TOKEN (+ GH_REPO นอก checkout) — ใช้ใน job ที่มี permission issues: write เท่านั้น
# - เนื้อหามีแค่ ชนิด/เวลา/ลิงก์ run (+ ที่อยู่วิธีต่ออายุ token สำหรับ token-expiring) — ห้ามมี URL/host/จำนวนแถว/ข้อมูลใดๆ ของ DB (repo อาจถูกเปิด public ได้)
# - ALERT_DATE ใช้แทนเวลาปัจจุบันได้ (test)
# docs/feature/ops/weekly-backup-no-approval.md
set -euo pipefail

LABEL=backup-alert
usage() { echo "usage: $0 open <failed|cancelled|missing|token-expiring> <run-url> | close <run-url>" >&2; exit 2; }
check_url() {
  [[ "$1" =~ ^https://github\.com/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/actions/runs/[0-9]+$ ]] \
    || { echo "error: not a GitHub Actions run URL" >&2; exit 2; }
}
open_issues() { gh issue list --label "$LABEL" --state open --json number --jq '.[].number'; }

case "${1:-}" in
  open)
    [ $# -eq 3 ] || usage
    KIND="$2"; URL="$3"
    case "$KIND" in failed|cancelled|missing|token-expiring) ;; *) echo "error: unknown alert kind" >&2; exit 2 ;; esac
    check_url "$URL"
    DATE="${ALERT_DATE:-$(date -u +%Y-%m-%dT%H:%MZ)}"
    BODY=$(printf 'kind: %s\ndate: %s\nrun: %s' "$KIND" "$DATE" "$URL")
    if [ "$KIND" = token-expiring ]; then
      BODY=$(printf '%s\nrenew: docs/feature/ops/slip-files-backup.md (section "Renew the slip token")' "$BODY")
    fi
    gh label create "$LABEL" --color B60205 --description "Production backup (database or slip files) failed, missing, or its token is expiring" --force >/dev/null 2>&1 || true
    EXISTING=$(open_issues | head -n1)
    if [ -n "$EXISTING" ]; then
      gh issue comment "$EXISTING" --body "$BODY"
    else
      gh issue create --title "Production backup $KIND" --label "$LABEL" --body "$BODY"
    fi
    ;;
  close)
    [ $# -eq 2 ] || usage
    check_url "$2"
    for n in $(open_issues); do
      gh issue close "$n" --comment "Backup succeeded: $2"
    done
    ;;
  *) usage ;;
esac
