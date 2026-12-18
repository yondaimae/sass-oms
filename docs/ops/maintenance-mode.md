# โหมดปิดปรับปรุง (Maintenance mode) บน production

> สถานะ: พร้อมใช้ (2026-11-19) — ทดสอบด้วย compose จำลอง (Caddy `caddy:2-alpine` v2.11 + bind mount ไฟล์เดียวแบบเดียวกับ prod) ครบทุกกรณีด้านล่าง
> ที่มา: incident 2026-11-19 (`docs/fix/cache/onboarding-checklist-stale-across-replicas.md`) — ปิดแอปจนกว่าจะยืนยันการแก้บน 2 replica

## ทำอะไร / ไม่ทำอะไร

- Caddy ตอบ **HTTP 503 + `Retry-After: 3600` + `Cache-Control: no-store`** พร้อมหน้า "ปิดปรับปรุงชั่วคราว" ให้**ทุก route** ของ `dorm.codenormal.com`
- `/api/cron/*` จากภายนอกยังได้ 404 เหมือนเดิม
- **ทำงานต่อตามปกติ:** `web-1`, `web-2` (healthy), `cron` (เรียก web ผ่าน network ภายใน ไม่ผ่าน Caddy), Supabase (DB/Auth/Storage), workflow **Backup Database**
  (GitHub Actions ต่อ Supabase ตรง ไม่ผ่าน VPS)
- **landing page `codenormal.com` ไม่ได้อยู่บน Caddy นี้** — อยู่บน Cloudflare Pages แยก (`docs/deploy/launch-checklist.md`) ไม่ได้รับผลกระทบ
- reload แบบ graceful (`caddy reload`) — ไม่ restart container, connection ที่ค้างอยู่ไม่ถูกตัด, cert/HTTPS ไม่ถูกแตะ

### ผลข้างเคียงที่ต้องรู้

- **cron ยังส่งอีเมลจริง:** `tenant-expiry-reminder` (09:00 เวลาไทย) ส่งอีเมลเตือนหมดอายุพร้อมลิงก์เข้าแอปที่ปิดอยู่ และ `error-digest` (08:00) ยังส่งหาเรา —
  ถ้าไม่ต้องการ ให้ตัดสินใจแยก (ไม่ได้ปิดให้ในขั้นนี้)
- อีเมลของ Supabase Auth (ยืนยันอีเมล/ลืมรหัสผ่าน) ที่ถูกขอไว้ก่อนปิด ลิงก์จะได้ 503 จนกว่าจะเปิด
- uptime monitor ที่เช็ค `/signin` จะแจ้งเตือน (คาดไว้แล้ว)

## ไฟล์

| ไฟล์ | หน้าที่ |
|---|---|
| `deploy/Caddyfile.maintenance` | config ตอนปิด — global options/`/api/cron` เหมือน `deploy/Caddyfile`, มี marker `MAINTENANCE-MODE` |
| `deploy/Makefile` | `make maintenance-on` / `maintenance-off` / `maintenance-status` + guard ใน `make check` |
| `MAINTENANCE` (บน VPS, ข้าง `docker-compose.yml`) | flag ว่าตั้งใจปิดอยู่ — สร้าง/ลบโดย make เท่านั้น |
| `deploy/Caddyfile.live` (บน VPS) | สำเนา config จริงที่ `maintenance-on` เก็บไว้ — `maintenance-off` คืนจากไฟล์นี้ |

`deploy/Caddyfile` ถูก mount เข้า container แบบไฟล์เดียว (bind mount ผูกกับ inode) — make สลับเนื้อหาด้วย `cat > deploy/Caddyfile` (inode เดิม) **ห้าม `mv`/ลบ
หรือแก้ด้วย editor ที่สร้างไฟล์ใหม่** ไม่งั้น container ยังเห็นไฟล์เก่า

## คำสั่ง

ตัวอย่างใช้โฟลเดอร์ `~/deployment` บน VPS (ตาม runbook) — แทน `<vps>` ด้วย host จริง

### 0. ครั้งแรก: copy 2 ไฟล์ขึ้น VPS (จากเครื่องเรา ที่ root ของ repo)

```bash
scp deploy/Caddyfile.maintenance deploy/Makefile deploy@<vps>:~/deployment/deploy/
```

> copy **เฉพาะ 2 ไฟล์นี้** — ไม่ `scp -r deploy` (จะทับ `deploy/Caddyfile` บน VPS) — `Makefile` ใหม่เข้ากันได้กับคำสั่งเดิมทุกตัว

### 1. ปิดปรับปรุง

```bash
ssh deploy@<vps>
cd ~/deployment
make maintenance-status            # ก่อนเริ่ม: flag off / deploy/Caddyfile: live / caddy running: live / HTTP 200
make maintenance-on                # validate → เก็บ config จริงไว้ที่ deploy/Caddyfile.live → สลับ → caddy reload → แสดงสถานะ
# (ทางเลือก) ให้ IP ของเราเข้าแอปได้เพื่อ smoke test ก่อนเปิดจริง — คนอื่นยังได้ 503:
make maintenance-on BYPASS_IP=<ip ของเรา>
make ps                            # web-1/web-2 healthy, cron/caddy running
```

หา IP ที่ Cloudflare เห็น (ใช้เป็น `BYPASS_IP`): เปิด `https://dorm.codenormal.com/cdn-cgi/trace` จากเครื่องเรา → บรรทัด `ip=` (อาจเป็น IPv6)

### 2. ตรวจจากภายนอก (จากเครื่องเรา ไม่ใช่บน VPS)

```bash
curl -sI https://dorm.codenormal.com/signin | grep -iE '^HTTP|^retry-after'     # HTTP/2 503 + retry-after: 3600
curl -s https://dorm.codenormal.com/rooms | grep -o 'ปิดปรับปรุงชั่วคราว' | head -1   # หน้าปิดปรับปรุง (ไม่ใช่หน้า error ของ Cloudflare)
curl -s -o /dev/null -w '%{http_code}\n' https://dorm.codenormal.com/api/cron/tenant-expiry-reminder   # 404
curl -s -o /dev/null -w '%{http_code}\n' https://codenormal.com                   # landing ยัง 200
```

บน VPS: `make smoke` รู้ว่าปิดอยู่ (คาด 503 แทน 200)

### 3. เปิดกลับ

```bash
cd ~/deployment
make maintenance-off               # validate deploy/Caddyfile.live → คืนเป็น deploy/Caddyfile → caddy reload → ลบ flag
make smoke                         # /signin 200, /api/cron/* 404
```

## Deploy ระหว่างปิดปรับปรุง (ทำได้ และไม่เปิดแอปเอง)

- `make release` เปลี่ยนแค่ `web-1`/`web-2` (`--no-deps`) — ไม่แตะ Caddy → ยังได้ 503 ระหว่างและหลัง release (ทดสอบด้วย `BYPASS_IP` ได้)
- Caddy restart/VPS reboot ระหว่างปิด → Caddy อ่าน `deploy/Caddyfile` บนดิสก์ซึ่งเป็น config ปิดปรับปรุงอยู่แล้ว → **ยังปิด** (ทดสอบแล้ว)
- **ช่องทางเดียวที่เปิดแอปเองเงียบๆ ได้:** `deploy/Caddyfile` ถูกทับด้วย config จริง (เช่น `scp -r deploy`) แล้วมี Caddy reload/restart ตามมา — กันด้วย guard:
  `make check` (ทุก `make release`/`up`/`pull`/`cron-restart` เรียกก่อน) **หยุดทันที** ถ้ามี flag `MAINTENANCE` แต่ `deploy/Caddyfile` ไม่ใช่ config ปิดปรับปรุง
  (และกลับกัน: config ปิดแต่ไม่มี flag) — แก้ด้วย `make maintenance-on` อีกครั้ง (ใช้ได้เสมอ guard ไม่บล็อก)
- กติการะหว่างปิด: **copy ไฟล์ทีละไฟล์ ห้ามทับ `deploy/Caddyfile`** และรัน `make maintenance-status` หลังแตะอะไรบน VPS — ต้องเห็น
  `flag ON / deploy/Caddyfile: maintenance / caddy running: maintenance / HTTP 503`

## ทดสอบแล้ว (compose จำลอง, 2026-11-19)

| กรณี | ผล |
|---|---|
| `maintenance-on` | `/signin`, `/`, `/rooms` = 503 + `Retry-After: 3600` + `Cache-Control: no-store` + หน้าไทย; `/api/cron/x` = 404; inode ของ `deploy/Caddyfile` ไม่เปลี่ยน |
| `docker compose restart caddy` ระหว่างปิด | ยัง 503 |
| ทับ `deploy/Caddyfile` ด้วย config จริงแล้ว `make release` | `error: MAINTENANCE is on but deploy/Caddyfile is NOT the maintenance config…` — หยุด, แอปยัง 503 |
| `maintenance-on` ซ้ำหลังถูกทับ (+ `BYPASS_IP`) | กลับเป็นปิด; IP ที่ bypass ได้ 200 |
| `BYPASS_IP='1.2.3.4;x'` | `error: BYPASS_IP must be an IP or CIDR` |
| ไฟล์ maintenance พัง | `error: maintenance config is invalid — nothing changed` (แอปไม่ถูกแตะ) |
| `maintenance-off` | 200, `/api/cron/x` 404, flag ถูกลบ, `deploy/Caddyfile` ตรงกับไฟล์ใน repo ทุกไบต์, `make check` ผ่าน |
