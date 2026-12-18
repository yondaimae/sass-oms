#!/usr/bin/env bash
# ออก token อ่านสลิป (JWT role = slip_reader) สำหรับ secret SLIPS_READ_TOKEN — owner รันบนเครื่องตัวเอง
#
#   scripts/backup/mint-slip-token.sh --ref <project-ref> [--days 365]
#   → ถาม JWT secret ของ project (Supabase → Project Settings → JWT Keys → Legacy JWT secret) แบบไม่แสดงตัวอักษร แล้วพิมพ์ token
#
# - JWT secret ไม่ถูกเก็บที่ไหน (ไม่ลง disk/ไม่ลง GitHub) — ใน GitHub มีแค่ token ที่ได้ ซึ่งทำได้แค่อ่าน slips + platFormSlip
#   (สิทธิ์มาจาก role slip_reader ใน scripts/backup/create-slip-reader.sql)
# - อายุสูงสุด 366 วัน — workflow แจ้ง (issue backup-alert) เมื่อเหลือ ≤ 30 วัน: ออกใหม่ด้วยคำสั่งเดิม แล้วอัปเดต secret
# - NOW (epoch วินาที) ใช้แทนเวลาปัจจุบันได้ (test)
# docs/feature/ops/slip-files-backup.md
set -euo pipefail

REF="" DAYS=365
while [ $# -gt 0 ]; do
  case "$1" in
    --ref) REF="${2:-}"; shift 2 ;;
    --days) DAYS="${2:-}"; shift 2 ;;
    *) echo "usage: $0 --ref <project-ref> [--days 1-366]" >&2; exit 2 ;;
  esac
done
[[ "$REF" =~ ^[a-z0-9]{20}$ ]] || { echo "error: --ref must be the 20-character Supabase project ref" >&2; exit 2; }
{ [[ "$DAYS" =~ ^[0-9]+$ ]] && [ "$DAYS" -ge 1 ] && [ "$DAYS" -le 366 ]; } || { echo "error: --days must be 1-366" >&2; exit 2; }

[ -t 0 ] && printf 'Paste the project JWT secret (hidden): ' >&2
IFS= read -rs SECRET || true
[ -t 0 ] && echo >&2
[ "${#SECRET}" -ge 32 ] || { echo "error: that does not look like a JWT secret (at least 32 characters)" >&2; exit 1; }

b64url() { base64 | tr -d '\n=' | tr '+/' '-_'; }
NOW="${NOW:-$(date -u +%s)}"
EXP=$(( NOW + DAYS * 86400 ))
HEAD=$(printf '%s' '{"alg":"HS256","typ":"JWT"}' | b64url)
BODY=$(jq -cn --arg ref "$REF" --argjson iat "$NOW" --argjson exp "$EXP" \
  '{iss: "supabase", ref: $ref, role: "slip_reader", iat: $iat, exp: $exp}' | tr -d '\n' | b64url)
# secret ส่งให้ node ทาง env ของ process นั้นเท่านั้น — ไม่อยู่ใน argv (ps เห็น argv ได้ทุก user)
SIG=$(JWT_SECRET="$SECRET" node -e 'process.stdout.write(require("crypto").createHmac("sha256", process.env.JWT_SECRET).update(process.argv[1]).digest("base64url"))' "$HEAD.$BODY")
unset SECRET

echo "expires: $(jq -rn --argjson e "$EXP" '$e | todate') — put the line below into secret SLIPS_READ_TOKEN" >&2
echo "$HEAD.$BODY.$SIG"
