#!/bin/sh
# เรียก job ของแอปผ่าน network ภายในของ compose — web-1 ไม่ตอบ/ผิดพลาด → ลอง web-2 (job กันส่งซ้ำด้วยข้อมูล รันซ้ำได้ปลอดภัย)
# ใช้: run-job.sh <job>  (เช่น tenant-expiry-reminder) — ไม่พิมพ์ secret
set -u
JOB="${1:?usage: run-job.sh <job>}"
SECRET="$(cat /run/cron/secret)"
log() { echo "cron: $(date -u '+%Y-%m-%dT%H:%M:%SZ') $JOB $*"; }

for HOST in http://web-1:3000/api/cron/ http://web-2:3000/api/cron/; do
    if BODY="$(wget -q -T 300 -O - --header "Authorization: Bearer $SECRET" "$HOST$JOB" 2>&1)"; then
        log "ok via $HOST $BODY"
        exit 0
    fi
    log "failed via $HOST"
done
exit 1
