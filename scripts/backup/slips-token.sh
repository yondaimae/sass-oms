#!/usr/bin/env bash
# ตรวจ token อ่านสลิป (SLIPS_READ_TOKEN) ก่อนใช้ — docs/feature/ops/slip-files-backup.md
#
#   SLIPS_READ_TOKEN=… scripts/backup/slips-token.sh days-left   จำนวนวันก่อนหมดอายุ (ปัดลง)
#   SLIPS_READ_TOKEN=… scripts/backup/slips-token.sh ref         project ref ที่ token ผูกอยู่ (ใช้สร้าง S3 endpoint)
#
# - ยอมรับเฉพาะ JWT HS256 ที่ role = slip_reader (ห้าม service_role/anon/authenticated — กันวาง key ผิดตัวลง secret), มี exp, ref เป็น
#   project ref ของ Supabase (a-z0-9 20 ตัว) — ไม่ตรวจลายเซ็น (ไม่มี JWT secret ใน GitHub) Storage เป็นคนตรวจ
# - หมดอายุแล้ว = fail พร้อมวิธีต่ออายุ; ใกล้หมด (≤ 30 วัน) แจ้งโดย backup-notify.sh
# - NOW (epoch วินาที) ใช้แทนเวลาปัจจุบันได้ (test)
set -euo pipefail

DOC="docs/feature/ops/slip-files-backup.md (Renew the slip token)"
die() { echo "::error::$1"; exit 1; }

TOKEN="${SLIPS_READ_TOKEN:-}"
[ -n "$TOKEN" ] || die "Missing SLIPS_READ_TOKEN — see $DOC"
IFS=. read -r HEAD BODY SIG EXTRA <<< "$TOKEN"
{ [ -n "${HEAD:-}" ] && [ -n "${BODY:-}" ] && [ -n "${SIG:-}" ] && [ -z "${EXTRA:-}" ]; } || die "SLIPS_READ_TOKEN is not a JWT"

b64url_decode() {
  local s="${1//-/+}"; s="${s//_//}"
  case $(( ${#s} % 4 )) in 2) s="$s==" ;; 3) s="$s=" ;; esac
  printf '%s' "$s" | base64 -d 2>/dev/null
}
HEADER=$(b64url_decode "$HEAD") || die "SLIPS_READ_TOKEN header is not base64url"
PAYLOAD=$(b64url_decode "$BODY") || die "SLIPS_READ_TOKEN payload is not base64url"
[ "$(jq -r '.alg // empty' <<< "$HEADER" 2>/dev/null)" = HS256 ] || die "SLIPS_READ_TOKEN must be an HS256 JWT"

ROLE=$(jq -r '.role // empty' <<< "$PAYLOAD" 2>/dev/null) || die "SLIPS_READ_TOKEN payload is not JSON"
[ "$ROLE" = slip_reader ] || die "SLIPS_READ_TOKEN must be a slip_reader token (got role '${ROLE:-none}') — never a service_role/anon key; see $DOC"
REF=$(jq -r '.ref // empty' <<< "$PAYLOAD")
[[ "$REF" =~ ^[a-z0-9]{20}$ ]] || die "SLIPS_READ_TOKEN has no valid project ref"
EXP=$(jq -r '.exp // empty | if type == "number" then floor else empty end' <<< "$PAYLOAD")
[ -n "$EXP" ] || die "SLIPS_READ_TOKEN has no exp — mint a new one: $DOC"

NOW="${NOW:-$(date -u +%s)}"
if [ "$EXP" -le "$NOW" ]; then
  die "SLIPS_READ_TOKEN expired on $(jq -rn --argjson e "$EXP" '$e | todate') — renew it: $DOC"
fi

case "${1:-}" in
  days-left) echo $(( (EXP - NOW) / 86400 )) ;;
  ref) echo "$REF" ;;
  *) echo "usage: $0 days-left|ref" >&2; exit 2 ;;
esac
