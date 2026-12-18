# Release v0.7.0 — runbook (2026-11-20)

> สถานะ: ใช้ครั้งเดียวสำหรับ release คืนนี้ — prod อยู่ในโหมดปิดปรับปรุงตลอดการ deploy
> สถานะเริ่มต้นของ prod: image `0.6.1` ติด tag `:latest`, maintenance ON (มี flag, Caddy เสิร์ฟ config ปิดปรับปรุง, ภายนอกได้ 503)
> ไม่มีขั้น "deploy 0.6.1 ใหม่ด้วยชื่อจริง" — ไป `0.7.0` ตรงๆ

## สิ่งที่ต่างจากที่คิดไว้

- **เวอร์ชันคือ v0.7.0 ไม่ใช่ 0.6.2** — `auto-tag.yml` สร้าง tag เองตอน push เข้า `main` (ไม่ต้อง tag มือ) และอ่าน prefix ของ commit:
  `c75cead feat(ops): add maintenance mode…` เป็น `feat` หลัง v0.6.1 จึง bump minor
- **merge ผ่าน `develop` → `staging` → PR เข้า `main`** ไม่ใช่ `develop` → `main` ตรงๆ (กติกา Git ของ repo) — ใช้ "Create a merge commit" ห้าม squash
- **ไม่มีขั้น DB และไม่ต้องอัปเดต Caddy** — `prisma/` ไม่เปลี่ยนตั้งแต่ v0.6.1 (ไม่ต้อง migrate) และ `deploy/Caddyfile` + `deploy/cron/`
  ไม่เปลี่ยน ดังนั้น `Caddyfile.live` บน VPS ถูกต้องอยู่แล้ว (มีคำสั่งตรวจในขั้น 3)

## 0. ก่อนเริ่ม (เครื่องเรา)

```bash
make e2e-prodlike          # release gate ตาม CLAUDE.md — ข้ามได้ถ้ารันกับ commit นี้ของ develop แล้ว
```

## 1. Merge และ tag (เครื่องเรา)

```bash
git checkout develop && git pull
git push origin develop:staging
gh pr create --base main --head staging --title "Release v0.7.0" --body "Next 16.4.6 security fixes, cache fixes, X.Y.Z-only deploy, maintenance mode"
# บน GitHub: merge ด้วย "Create a merge commit"
```

- workflow "Auto Tag on Push to Main" สร้าง **v0.7.0**
- จากนั้น "Build & Push Docker Image" รอ **approve environment production** — กด approve

```bash
git fetch --tags && git tag --sort=-v:refname | head -1      # ต้องได้ v0.7.0 (ถ้าเป็นเลขอื่น ใช้เลขนั้นแทนทุกที่ด้านล่าง)
git rev-list -n1 v0.7.0                                      # จด revision ไว้ใช้ในขั้น 4
```

## 2. ยืนยันว่า image ทั้งสองตัวมีบน GHCR (VPS)

```bash
ssh deploy@<vps>
cd ~/deployment
docker pull ghcr.io/yondaimae/codenormal-dorm:0.7.0
docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}} {{index .Config.Labels "org.opencontainers.image.revision"}}' ghcr.io/yondaimae/codenormal-dorm:0.7.0
#   ต้องได้: 0.7.0 <revision จากขั้น 1>
docker pull ghcr.io/yondaimae/codenormal-dorm:0.6.1
docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}} {{index .Config.Labels "org.opencontainers.image.revision"}}' ghcr.io/yondaimae/codenormal-dorm:0.6.1
#   ต้องได้: 0.6.1 01654244ba0e…   (image สำหรับ rollback — pull ไว้ก่อนทำให้ rollback เร็ว)
make maintenance-status      # ต้องเป็น flag ON, deploy/Caddyfile: maintenance, caddy running: maintenance, ภายนอก 503
exit
```

## 3. Copy เฉพาะ 4 ไฟล์ (เครื่องเรา, root ของ repo, บน `main`)

```bash
git checkout main && git pull
scp docker-compose.yml            deploy@<vps>:~/deployment/docker-compose.yml
scp deploy/Makefile               deploy@<vps>:~/deployment/deploy/Makefile
scp deploy/check-image-tag.sh     deploy@<vps>:~/deployment/deploy/check-image-tag.sh
scp deploy/Caddyfile.maintenance  deploy@<vps>:~/deployment/deploy/Caddyfile.maintenance   # เป็นแค่ template — ไม่แตะ Caddyfile ที่ใช้อยู่
```

**ห้าม** copy `deploy/Caddyfile`, `deploy/cron/`, `deploy/Caddyfile.live` หรือ `MAINTENANCE`

ตรวจว่า `Caddyfile.live` ตรงกับ Caddyfile ปกติใน repo (ไม่มี output = ตรงกัน):

```bash
ssh deploy@<vps> 'cat ~/deployment/deploy/Caddyfile.live' | diff - deploy/Caddyfile
```

ถ้าไม่ตรง ให้เขียนไฟล์จาก repo ทับแบบ in place:

```bash
ssh deploy@<vps> 'cat > ~/deployment/deploy/Caddyfile.live' < deploy/Caddyfile
```

ใช้ `cat >` และห้ามเขียนลง `deploy/Caddyfile` เอง

## 4. Deploy (VPS, ยังปิดปรับปรุงอยู่)

```bash
ssh deploy@<vps>
cd ~/deployment
cp .env .env.bak-0.6.1
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.7.0#' .env
grep '^IMAGE=' .env          # ต้องเป็น ...:0.7.0
make check                   # ต้องผ่านและแสดง "MAINTENANCE: ON"
make release                 # ทีละ replica: web-1 healthy แล้วค่อย web-2 — ไม่แตะ Caddy ภายนอกยังได้ 503
make version                 # web-1 และ web-2: VERSION 0.7.0 + revision จากขั้น 1 (cron = alpine, caddy = caddy ไม่เปลี่ยน)
```

## 5. เปิดให้ IP ของเราเข้าได้

หา IP ที่ `https://dorm.codenormal.com/cdn-cgi/trace` (บรรทัด `ip=` — อาจเป็น IPv6) แล้ว:

```bash
make maintenance-on BYPASS_IP=<ip ของเรา>     # เขียนแค่ bypass IP ใหม่ — Caddyfile.live คงเดิม (save .live เฉพาะตอน deploy/Caddyfile ยังเป็น config ปกติ)
make maintenance-status
```

ตรวจ bypass ผ่าน Cloudflare (Caddy เทียบ `client_ip` = `CF-Connecting-IP` เฉพาะเมื่อ peer อยู่ในช่วง IP ของ Cloudflare):

```bash
# เครื่องเรา — ต้องได้ 200 (ถ้า cdn-cgi/trace แสดง IPv6 ใช้ curl -6, ถ้า IPv4 ใช้ curl -4 ให้ตรงกับ BYPASS_IP)
curl -s -o /dev/null -w '%{http_code}\n' https://dorm.codenormal.com/signin
# ที่อื่น (VPS ออกผ่าน Cloudflare ด้วย IP ของ VPS) — ต้องได้ 503
ssh deploy@<vps> "curl -s -o /dev/null -w '%{http_code}\n' https://dorm.codenormal.com/signin"
# ปลอม header ตรงเข้า origin (ไม่ผ่าน Cloudflare) — ต้องได้ 503 (peer ไม่ใช่ Cloudflare = header ถูกเมิน)
ssh deploy@<vps> "curl -sk -o /dev/null -w '%{http_code}\n' --resolve dorm.codenormal.com:443:127.0.0.1 -H 'CF-Connecting-IP: <ip ของเรา>' https://dorm.codenormal.com/signin"
```

ถ้าเครื่องเราได้ 503: browser/curl อาจออกด้วย IP อีก family (IPv4 vs IPv6) — เปิด `cdn-cgi/trace` ใหม่แล้ว `make maintenance-on BYPASS_IP=<ip นั้น>`
(รับ IP หรือ CIDR ได้ 1 ค่า เช่น `/64` ของ IPv6)

## 6. Smoke checklist (จาก IP ของเรา)

reload ด้านล่างใช้ตรวจว่าทั้งสอง replica ให้ค่าตรงกัน

- [ ] **Onboarding:** เปลี่ยน checklist 1 ข้อ แล้ว reload 10 ครั้ง — ต้องเห็นสถานะใหม่ทุกครั้ง
- [ ] **ข้อมูลหอพัก:** แก้ field หนึ่งแล้วบันทึก reload 10 ครั้ง — ต้องเห็นค่าใหม่ทุกครั้ง แล้วแก้คืน
- [ ] **cutoffDay บน `/meter-record`:** reload 10 ครั้ง — ต้องตรงกับ settings ทุกครั้ง (ถ้าทำได้: เปลี่ยนค่า, reload 10 ครั้ง, แล้วเปลี่ยนคืน)
- [ ] **ออกจากระบบแล้วกด Back ทั้ง Chrome และ Safari:** ต้องไม่เห็นเนื้อหา dashboard หรือถูก redirect ไป `/signin`
- [ ] **Cache-Control:** DevTools → Network เปิด `/settings/profile` — header ต้องเป็น `private, no-cache, no-store, max-age=0, must-revalidate`
- [ ] **Clear-Site-Data:**
  ```bash
  curl -sI 'https://dorm.codenormal.com/signin?signedOut=1' | grep -i clear-site-data   # ต้องได้ "cache", "storage"
  ```
- [ ] **ซื้อแผนจริง 1 ครั้งพร้อมอัปโหลดสลิป:** ส่งได้, ขึ้นในหน้า admin, และยืนยันหรือยกเลิกได้

ถ้าผ่านทั้งหมด:

```bash
make maintenance-off         # คืน Caddyfile.live และลบ flag
make smoke                   # /signin 200, /api/cron/* 404
make prune                   # ทำเมื่อพอใจแล้วเท่านั้น — ลบ image 0.6.1 บนเครื่อง (ยัง pull จาก GHCR ได้)
```

## 7. Rollback ไป 0.6.1 (ทำได้ทุกเมื่อ, prod ยังปิดปรับปรุง)

```bash
cd ~/deployment
make maintenance-status                                   # ถ้าเป็น OFF แล้ว: make maintenance-on BYPASS_IP=<ip ของเรา>
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.6.1#' .env
grep '^IMAGE=' .env                                       # ต้องเป็น ...:0.6.1
make check
make release
make version                                              # web-1/web-2: 0.6.1 / 01654244ba0e…
```

- **rollback ได้ปลอดภัย:** release นี้ไม่มีการเปลี่ยน DB และ Makefile/compose ใหม่ใช้กับ image 0.6.1 ได้
- **ห้ามกลับไปใช้ `:latest`** — `make check` ปฏิเสธ และ CI ไม่อัปเดต tag นี้อีกแล้ว
- **ดูสาเหตุ:** `make logs S=web-1` แสดงว่าทำไม replica ไม่ healthy
