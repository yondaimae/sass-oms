#!/bin/sh
# เริ่ม busybox crond ใน container `cron` — crond ไม่ส่ง env ของ container ให้ job จึงเขียน secret ลงไฟล์สิทธิ์ 600 ให้ run-job.sh อ่าน
set -eu
: "${CRON_SECRET:?CRON_SECRET is not set}"
umask 077
mkdir -p /run/cron
printf '%s' "$CRON_SECRET" > /run/cron/secret
unset CRON_SECRET
cp /etc/cron-jobs/crontab /etc/crontabs/root
echo "cron: started ($(date -u '+%Y-%m-%dT%H:%M:%SZ'))"
exec crond -f -d 8
