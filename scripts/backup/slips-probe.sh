#!/usr/bin/env bash
# ตรวจ token อ่านสลิปกับ Storage API จริง (S3 + session token) — รันครั้งแรกบน staging แล้วค่อย prod, และทุกครั้งที่ออก token ใหม่
#
#   SLIPS_READ_TOKEN=… SLIPS_ANON_KEY=… SLIPS_S3_REGION=… scripts/backup/slips-probe.sh
#
# ต้องผ่านทุกข้อ: list platFormSlip ได้ · bucket อื่น (avatars, workspace, slips เดิมของหอ) อ่านไม่ได้หรือเห็น 0 ไฟล์ · อัปโหลดเข้า platFormSlip ไม่ได้
# อัปโหลดทดลองใช้ key ใหม่ใต้ backup-probe/ เท่านั้น (ไม่ทับไฟล์จริง) — ถ้าอัปโหลดได้ = FAIL และพยายามลบไฟล์ทดลองทิ้ง
# ไม่ทดลองลบไฟล์จริง: สิทธิ์ลบ/แก้ตัดที่ grant (role มีแค่ SELECT) — ตรวจด้วย SQL ท้าย create-slip-reader.sql
# docs/feature/ops/slip-files-backup.md
set -euo pipefail

# shellcheck source=scripts/backup/slips-lib.sh
source "$(dirname "$0")/slips-lib.sh"
slips_init
trap slips_cleanup EXIT
FAILS=0
pass() { printf 'PASS  %s\n' "$1"; }
fail() { printf 'FAIL  %s\n' "$1"; FAILS=$((FAILS + 1)); }

for bucket in "${SLIP_BUCKETS[@]}"; do
  if out=$(aws_s3 s3api list-objects-v2 --bucket "$bucket" --max-items 1000 --output json --query 'length(Contents || `[]`)' 2>&1); then
    pass "list $bucket ($out objects visible)"
  else
    fail "list $bucket: $(tail -n1 <<< "$out")"
  fi
done

for bucket in avatars workspace slips; do
  if out=$(aws_s3 s3api list-objects-v2 --bucket "$bucket" --max-items 5 --output json --query 'length(Contents || `[]`)' 2>/dev/null); then
    if [ "$out" = 0 ]; then pass "$bucket shows no objects"; else fail "$bucket is readable ($out objects visible)"; fi
  else
    pass "$bucket is not readable"
  fi
done

PROBE_KEY="backup-probe/$(date -u +%Y%m%dT%H%M%SZ)-$$.txt"
WORK_DIR=$(mktemp -d "${TMPDIR:-/tmp}/dorm-slips-probe.XXXXXX")
trap 'slips_cleanup; rm -rf "$WORK_DIR"' EXIT
echo "dorm backup probe — safe to delete" > "$WORK_DIR/probe.txt"
chmod 755 "$WORK_DIR"; chmod 644 "$WORK_DIR/probe.txt"
for bucket in "${SLIP_BUCKETS[@]}"; do
  if aws_s3 s3 cp /out/probe.txt "s3://$bucket/$PROBE_KEY" --only-show-errors >/dev/null 2>&1; then
    fail "upload into $bucket was allowed — the token can write"
    if aws_s3 s3 rm "s3://$bucket/$PROBE_KEY" --only-show-errors >/dev/null 2>&1; then
      echo "      removed the probe file again"
    else
      echo "      could not remove s3://$bucket/$PROBE_KEY — delete it in the dashboard"
    fi
  else
    pass "upload into $bucket is denied"
  fi
done

if [ "$FAILS" -gt 0 ]; then
  echo "==> $FAILS check(s) failed — do NOT store this token; fix create-slip-reader.sql / the token and re-run"
  exit 1
fi
echo "==> all checks passed — token reads platFormSlip only"
