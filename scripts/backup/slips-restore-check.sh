#!/usr/bin/env bash
# ตรวจ backup ไฟล์สลิปที่เข้ารหัสแล้ว: ถอด → แตก tar ลงโฟลเดอร์ชั่วคราว → sha256 ทุกไฟล์ตรง sha256sums.txt และจำนวนตรง manifest
#
#   scripts/backup/slips-restore-check.sh <dorm-…-slips-….tar.age> [age-key-file]
#   (ไม่ใส่ key file = ถามให้วาง private key แบบไม่แสดงตัวอักษร — copy "Dorm backup key (age)" จาก Bitwarden ไว้ก่อน)
#
# ไม่เขียนอะไรนอกโฟลเดอร์ชั่วคราว (ลบทุกกรณี) — ไฟล์ที่ถอดแล้วคือสลิปจริง อย่าเก็บไว้ในเครื่อง
# docs/feature/ops/slip-files-backup.md
set -euo pipefail

FILE="${1:?usage: $0 <slips backup .tar.age> [age-key-file]}"
KEY_FILE="${2:-}"
[ -f "$FILE" ] || { echo "FAIL  no such file: $FILE"; exit 1; }

TMP=$(mktemp -d "${TMPDIR:-/tmp}/dorm-slips-check.XXXXXX")
chmod 700 "$TMP"
trap 'rm -rf "$TMP"' EXIT

if [ -z "$KEY_FILE" ]; then
  printf 'Paste the age secret key (AGE-SECRET-KEY-1…, hidden): ' >&2
  IFS= read -rs AGE_KEY; echo >&2
  [[ "$AGE_KEY" =~ ^AGE-SECRET-KEY-1[0-9A-Z]+$ ]] || { echo "FAIL  that is not an age secret key"; exit 1; }
  KEY_FILE="$TMP/key"
  (umask 077; printf '%s\n' "$AGE_KEY" > "$KEY_FILE")
  unset AGE_KEY
fi

mkdir "$TMP/x"
if ! age -d -i "$KEY_FILE" "$FILE" | tar -C "$TMP/x" -xf -; then
  echo "FAIL  cannot decrypt/extract (wrong key or damaged file)"
  exit 1
fi
for f in manifest.txt sha256sums.txt files; do
  [ -e "$TMP/x/$f" ] || { echo "FAIL  $f missing from the backup"; exit 1; }
done

if ! (cd "$TMP/x/files" && shasum -a 256 -c --quiet "$TMP/x/sha256sums.txt"); then
  echo "FAIL  file content differs from the checksums taken at backup time"
  exit 1
fi
expected=$(sed -n 's/^total_files=//p' "$TMP/x/manifest.txt")
actual=$(find "$TMP/x/files" -type f | wc -l | tr -d ' ')
listed=$(wc -l < "$TMP/x/sha256sums.txt" | tr -d ' ')
if [ "$actual" != "$expected" ] || [ "$listed" != "$expected" ]; then
  echo "FAIL  manifest says $expected files, archive has $actual, checksums list $listed"
  exit 1
fi
grep -E '^(source_env|created_at|bucket\.)' "$TMP/x/manifest.txt" | sed 's/^/      /'
echo "PASS  $actual files match their checksums"
