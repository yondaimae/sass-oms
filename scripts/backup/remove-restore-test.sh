#!/usr/bin/env bash
# make remove-restore-test — ลบ DB ที่ make restore-test เก็บไว้ดู (KEEP=1) + ของที่ค้างจากรอบที่ถูก kill — รันซ้ำ/ไม่มีอะไรค้างก็ได้
#
# - container: label dorm.restore-test=1 ที่ keep=1, ไม่มี label keep (สร้างก่อน 2026-11-29), หรือ keep=0 ที่ process เจ้าของตายแล้ว
#   — รอบที่กำลังรันอยู่ไม่โดนลบ (Rule I ใน scripts/backup/restoreTest.ts)
# - โฟลเดอร์ชั่วคราว ${TMPDIR}/dorm-restore-test.* ที่ process เจ้าของ (owner.pid) ตายแล้ว
# ดู docs/ops/backup-restore.md
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TSX="$ROOT/node_modules/.bin/tsx"
CLI="$ROOT/scripts/backup/restore-test-cli.ts"
say() { echo "[remove-restore-test] $*"; }
REMOVED=0

if docker info >/dev/null 2>&1; then
  LIST="$(docker ps -a --filter label=dorm.restore-test=1 \
    --format '{{.Names}}|{{.Label "dorm.restore-test.keep"}}|{{.Label "dorm.restore-test.pid"}}')"
  if [ -n "$LIST" ]; then
    while read -r name; do
      [ -n "$name" ] || continue
      info="$(docker inspect -f '{{.State.Status}}, created {{.Created}}{{range $p, $b := .NetworkSettings.Ports}}{{range $b}}, {{.HostIp}}:{{.HostPort}}{{end}}{{end}}' "$name" 2>/dev/null || true)"
      volumes="$(docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}} {{end}}{{end}}' "$name" 2>/dev/null || true)"
      docker rm -f -v "$name" >/dev/null
      say "removed container $name ($info)${volumes:+ + volume(s) $volumes}"
      REMOVED=$((REMOVED + 1))
    done <<< "$(printf '%s\n' "$LIST" | env -i PATH="$PATH" HOME="$HOME" "$TSX" "$CLI" removable)"
    skipped="$(( $(printf '%s\n' "$LIST" | grep -c .) - REMOVED ))"
    [ "$skipped" -gt 0 ] && say "left $skipped restore test(s) that are still running"
  fi
else
  say "Docker is not running — no containers checked"
fi

for dir in "${TMPDIR:-/tmp}"/dorm-restore-test.*; do
  [ -d "$dir" ] || continue
  pid="$(cat "$dir/owner.pid" 2>/dev/null || true)"
  if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then continue; fi
  rm -rf "$dir"
  say "removed temp dir $dir"
  REMOVED=$((REMOVED + 1))
done

[ "$REMOVED" -eq 0 ] && say "nothing to remove"
exit 0
