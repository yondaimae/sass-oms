#!/usr/bin/env bash
# release ต้องระบุเวอร์ชันชัดเจนเสมอ: IMAGE ต้องลงท้าย :X.Y.Z (tag ที่ CI สร้างจาก vX.Y.Z) — ปฏิเสธ :latest, :sha-*, :X.Y และไม่มี tag
# เรียกจาก `make check` (deploy/Makefile) ก่อน pull/up/release ทุกครั้ง — test: architecture/deployImageTag.spec.ts
# ดู docs/fix/billing/plan-purchase-slip-upload.md (Q5)
set -euo pipefail

IMAGE=${1:-}
if [[ $IMAGE =~ ^[^[:space:]]+:[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    exit 0
fi
echo "error: IMAGE=${IMAGE:-<empty>} — a release must use an explicit version tag :X.Y.Z (e.g. ghcr.io/<owner>/<repo>:0.6.1), never :latest, :sha-*, :X.Y or no tag" >&2
exit 1
