#!/usr/bin/env bash
# ตรวจว่ามี backup production ที่สำเร็จภายใน 8 วันล่าสุด — ใช้โดย .github/workflows/backup-watchdog.yml
#
#   gh run list --workflow backup-database.yml --branch develop --json conclusion,createdAt,headBranch,displayTitle,url | scripts/backup/backup-watchdog.sh
#
# - นับเฉพาะ run ที่ conclusion=success, headBranch=develop (default branch ของ repo — schedule รันบน branch นี้), displayTitle="Backup production" (run-name ของ backup-database.yml)
# - exit 0 = มี; exit 1 = ไม่มี หรืออ่าน input ไม่ได้ (fail safe — แจ้งเตือนดีกว่าเงียบ)
# - NOW (ISO 8601 UTC) ใช้แทนเวลาปัจจุบันได้ (test)
# docs/feature/ops/weekly-backup-no-approval.md
set -euo pipefail

MAX_AGE_DAYS=8
NOW="${NOW:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"

if ! LATEST=$(jq -er --arg now "$NOW" --argjson days "$MAX_AGE_DAYS" '
  ($now | fromdateiso8601) as $t
  | [ .[]
      | select(.conclusion == "success" and .headBranch == "develop" and .displayTitle == "Backup production")
      | select((.createdAt | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601) >= $t - $days * 86400)
      | .createdAt ]
  | sort | last // empty' 2>/dev/null); then
  echo "No successful production backup on develop in the last $MAX_AGE_DAYS days (as of $NOW)"
  exit 1
fi
echo "Last successful production backup: $LATEST"
