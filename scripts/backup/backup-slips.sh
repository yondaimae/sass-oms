#!/usr/bin/env bash
# backup ไฟล์สลิป (bucket slips + platFormSlip) ด้วย token อ่านอย่างเดียว — ใช้โดย job slips ใน .github/workflows/backup-database.yml
#
#   SLIPS_READ_TOKEN=… SLIPS_ANON_KEY=… SLIPS_S3_REGION=… [SOURCE_ENV=production] scripts/backup/backup-slips.sh <out-dir>
#
# ผลใน <out-dir>: files/<bucket>/<key> (ไฟล์จริง), sha256sums.txt (ต่อไฟล์), manifest.txt (จำนวน/ขนาดต่อ bucket — ไม่มีชื่อไฟล์)
# ล้มเมื่อ: token ไม่ใช่ slip_reader/หมดอายุ, bucket อ่านไม่ได้, จำนวนไฟล์/ขนาดที่ copy ได้ไม่เท่ากับที่ list ได้
# ตรวจหลังเข้ารหัส: scripts/backup/slips-restore-check.sh — docs/feature/ops/slip-files-backup.md
# SLIPS_TEST_AFTER_COPY: คำสั่ง bash ที่รันหลัง copy ($1 = out-dir) — test เท่านั้น (จำลองไฟล์หาย)
set -euo pipefail

OUT_DIR="${1:?usage: $0 <out-dir>}"
# shellcheck source=scripts/backup/slips-lib.sh
source "$(dirname "$0")/slips-lib.sh"
# ข้อความ ::error:: ของ slips-token.sh อยู่ใน stdout ที่ถูก capture — พิมพ์ซ้ำให้ GitHub เห็น
DAYS_LEFT=$("$SLIPS_DIR/slips-token.sh" days-left) || { echo "$DAYS_LEFT"; exit 1; }
slips_init
trap slips_cleanup EXIT

mkdir -p "$OUT_DIR/files"
chmod 700 "$OUT_DIR"
WORK_DIR="$(cd "$OUT_DIR" && pwd)"

for bucket in "${SLIP_BUCKETS[@]}"; do
  echo "==> list $bucket"
  # error ของ aws (bucket ไม่มี/ไม่มีสิทธิ์) = set -e หยุด
  aws_s3 s3api list-objects-v2 --bucket "$bucket" --output json --query 'Contents[].[Key, Size]' > "$WORK_DIR/.list-$bucket.json"
  # key ที่ลงท้าย / คือ "โฟลเดอร์" ว่าง ไม่มีเนื้อหา — sync ไม่สร้างไฟล์ให้
  jq -r '[(. // [])[] | select(.[0] | endswith("/") | not)] | "\(length) \(map(.[1]) | add // 0)"' "$WORK_DIR/.list-$bucket.json" > "$WORK_DIR/.count-$bucket"
  echo "==> copy $bucket"
  aws_s3 s3 sync "s3://$bucket" "/out/files/$bucket" --no-progress --only-show-errors
done

[ -n "${SLIPS_TEST_AFTER_COPY:-}" ] && bash -c "$SLIPS_TEST_AFTER_COPY" _ "$WORK_DIR"

FAILED=0
TOTAL_FILES=0
TOTAL_BYTES=0
MANIFEST="$WORK_DIR/manifest.txt"
{
  echo "kind=slips"
  echo "source_env=${SOURCE_ENV:-unknown}"
  echo "created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "buckets=${SLIP_BUCKETS[*]}"
} > "$MANIFEST"
for bucket in "${SLIP_BUCKETS[@]}"; do
  read -r listed listed_bytes < "$WORK_DIR/.count-$bucket"
  dir="$WORK_DIR/files/$bucket"
  copied=0 copied_bytes=0
  if [ -d "$dir" ]; then
    copied=$(find "$dir" -type f | wc -l | tr -d ' ')
    copied_bytes=$(find "$dir" -type f -print0 | xargs -0 cat 2>/dev/null | wc -c | tr -d ' ')
  fi
  if [ "$copied" -ne "$listed" ] || [ "$copied_bytes" -ne "$listed_bytes" ]; then
    echo "::error::$bucket: $listed objects listed, $copied copied ($listed_bytes bytes listed, $copied_bytes copied)"
    FAILED=1
  fi
  [ "$listed" -eq 0 ] && echo "::warning::$bucket is empty"
  echo "bucket.$bucket.files=$copied" >> "$MANIFEST"
  echo "bucket.$bucket.bytes=$copied_bytes" >> "$MANIFEST"
  TOTAL_FILES=$((TOTAL_FILES + copied))
  TOTAL_BYTES=$((TOTAL_BYTES + copied_bytes))
  rm -f "$WORK_DIR/.list-$bucket.json" "$WORK_DIR/.count-$bucket"
done
{
  echo "total_files=$TOTAL_FILES"
  echo "total_bytes=$TOTAL_BYTES"
  echo "token_days_left=$DAYS_LEFT"
} >> "$MANIFEST"
[ "$FAILED" -eq 0 ] || exit 1

# sha256 ต่อไฟล์ (path เทียบกับ files/) — slips-restore-check.sh ใช้ตรวจหลังถอด
(cd "$WORK_DIR/files" && find . -type f -print | LC_ALL=C sort | while IFS= read -r f; do shasum -a 256 "$f"; done) > "$WORK_DIR/sha256sums.txt"
echo "==> slips backup OK: $TOTAL_FILES files, $TOTAL_BYTES bytes (token expires in $DAYS_LEFT days)"
