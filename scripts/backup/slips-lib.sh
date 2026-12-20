# shellcheck shell=bash
# ส่วนกลางของ backup-slips.sh / slips-probe.sh — เรียก aws-cli (Docker) ด้วย token อ่านสลิป ผ่าน S3 protocol ของ Supabase Storage
# docs/feature/ops/slip-files-backup.md
#
# env: SLIPS_READ_TOKEN (JWT role slip_reader — เป็น session token), SLIPS_ANON_KEY (anon key ของ project — เป็น secret key ตามที่
#      Supabase กำหนดสำหรับ session token), SLIPS_S3_REGION (region ของ project), SLIPS_S3_ENDPOINT (test เท่านั้น — ปกติสร้างจาก ref ใน token)
# access key = project ref (จาก token) — https://supabase.com/docs/guides/storage/s3/authentication (Session token)

# S2b — bucket สลิปค่าเช่าของหอ (slips) ถูกลบ เหลือสลิปค่าแผนของ platform (docs/feature/bakery/S2b-schema-baseline-seed.md)
SLIP_BUCKETS=(platFormSlip)
# 2.22.0: ก่อน aws-cli เปลี่ยนเป็นส่ง checksum ทุก request (2.23) ซึ่ง S3-compatible หลายเจ้าไม่รองรับ — อัปเกรดต้องลองกับ staging ก่อน
AWS_IMAGE="amazon/aws-cli:2.22.0"
SLIPS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

slips_init() {
  local ref
  ref=$("$SLIPS_DIR/slips-token.sh" ref) || { echo "$ref"; exit 1; }
  : "${SLIPS_ANON_KEY:?SLIPS_ANON_KEY is required (anon key of the project)}"
  : "${SLIPS_S3_REGION:?SLIPS_S3_REGION is required (project region, e.g. ap-southeast-1)}"
  SLIPS_ENDPOINT="${SLIPS_S3_ENDPOINT:-https://$ref.storage.supabase.co/storage/v1/s3}"
  export AWS_ACCESS_KEY_ID="$ref" AWS_SECRET_ACCESS_KEY="$SLIPS_ANON_KEY" AWS_SESSION_TOKEN="$SLIPS_READ_TOKEN"
  export AWS_DEFAULT_REGION="$SLIPS_S3_REGION"
  SLIPS_CFG=$(mktemp -d "${TMPDIR:-/tmp}/dorm-slips-aws.XXXXXX")
  # Supabase ใช้ path-style (bucket อยู่ใน path ไม่ใช่ subdomain)
  printf '[default]\ns3 =\n  addressing_style = path\n' > "$SLIPS_CFG/config"
  chmod 755 "$SLIPS_CFG"; chmod 644 "$SLIPS_CFG/config"
}

slips_cleanup() { [ -n "${SLIPS_CFG:-}" ] && rm -rf "$SLIPS_CFG"; return 0; }

# aws <args…> — WORK_DIR (ถ้ามี) mount เป็น /out; รันเป็น uid ของเราเพื่อให้ไฟล์ที่ได้ลบ/อ่านต่อได้
aws_s3() {
  local mount=()
  [ -n "${WORK_DIR:-}" ] && mount=(-v "$WORK_DIR:/out")
  docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_SESSION_TOKEN -e AWS_DEFAULT_REGION \
    -e AWS_EC2_METADATA_DISABLED=true -e AWS_CONFIG_FILE=/cfg/config -v "$SLIPS_CFG:/cfg:ro" \
    ${mount[@]+"${mount[@]}"} "$AWS_IMAGE" --endpoint-url "$SLIPS_ENDPOINT" "$@"
}
