# Launch checklist

> ติ๊กโดยแก้ `[ ]` เป็น `[x]` แล้ว commit — ลำดับเรียงตามที่ต้องทำก่อนหลัง
>
> ขอบเขต = "Launch cut" ใน `docs/risk/iso27001-asvs-gap-assessment.md` (L1–L5) — รายละเอียดคำสั่งแต่ละขั้นอยู่ใน `docs/deploy/production-runbook.md`
> (อ้างเป็น "runbook ขั้น N") — ห้ามใส่ค่า secret ในไฟล์นี้

## การตัดสินใจ (2026-10-10)

| เรื่อง | ตัดสินใจ |
|---|---|
| VPS | **DigitalOcean droplet ที่มีอยู่แล้ว** — region `SGP1`, RAM 3 GB, disk 25 GB (~600 บาท/เดือน) — รัน 2 replica ตามเดิมได้ (พีค ~2.2 GB) + swap 2 GB — โตแล้วค่อย resize ใน dashboard |
| Supabase production | region **Singapore** (`ap-southeast-1`) — ที่เดียวกับ droplet (ไม่มี region ในไทย; VPS ในไทยจะช้าเพราะทุก query ข้ามประเทศ) |
| โดเมน | `codenormal.com` = landing page, `dorm.codenormal.com` = แอปนี้ (A record → IP ของ droplet) — `NEXT_PUBLIC_BASE_URL` และ Supabase Site URL = `https://dorm.codenormal.com` |
| Landing page | project แยก บน **Cloudflare Pages** (ฟรี ใช้เชิงพาณิชย์ได้ — Vercel Hobby ห้ามเชิงพาณิชย์) — ปุ่มสมัครลิงก์ไป `https://dorm.codenormal.com/signup` |
| Password manager | **Bitwarden** (free) — master password จำเอง, recovery code ของ Bitwarden เขียนกระดาษเก็บที่บ้าน |
| MFA | **Google Authenticator** (เปิด cloud sync กับบัญชี Google) — recovery code ของทุกบริการเก็บใน Bitwarden — code ของ Bitwarden เองไม่เก็บใน Bitwarden |
| Secret บน Mac | เปิด FileVault, `.env` production อยู่ `~/dorm-prod-ops` (ไม่อยู่ใน Desktop/Documents ที่ sync iCloud) + สำเนาใน Bitwarden |
| Staging (UAT) | branch `staging` (promote: `git push origin develop:staging`) → **Vercel** (region `sin1`) ต่อ **Supabase project staging แยก** (Singapore) — release = merge-commit PR `staging` → `main` (ห้าม squash — CLAUDE.md หัวข้อ 5) — `main` ไม่ deploy ไป Vercel แล้ว (2026-10-13, แก้ 2026-10-15: เลิกใช้ Supabase dev — runbook "Staging (UAT)") |

**บริการภายนอกทั้งหมด:** DigitalOcean, Supabase, GitHub, ผู้จดโดเมน + DNS, ผู้ให้บริการส่งอีเมล (SMTP), UptimeRobot, Cloudflare Pages, Bitwarden (+ Google Authenticator)

## 1. บัญชีและความปลอดภัย (L4) — ทำก่อนสร้างอะไร

- [x] Bitwarden พร้อม — master password + เปิด 2FA ด้วย Google Authenticator + recovery code เขียนกระดาษ
- [x] Google Authenticator เปิด cloud sync แล้ว (ไอคอนเมฆมีเครื่องหมายถูก)
- [x] Mac: FileVault เปิดแล้ว
- [ ] ทุกบัญชีด้านล่าง: เปิด MFA ด้วย Google Authenticator + เก็บ recovery code ใน Bitwarden
- [x] MFA: GitHub
- [x] MFA: Supabase
- [x] MFA: ผู้ให้บริการอีเมล/SMTP
- [x] MFA: ผู้จดโดเมน + DNS
- [x] MFA: DigitalOcean
- [x] MFA: Cloudflare (landing page)
- [ ] MFA: UptimeRobot
- [ ] อีเมลที่ใช้กู้คืนบัญชีทั้งหมดข้างบนก็เปิด MFA แล้ว

## 2. โดเมนและอีเมล (L1)

- [ ] โดเมนพร้อม
- [ ] ผู้ให้บริการส่งอีเมลเลือกแล้ว (Gmail มีเพดานต่อวัน — เช่น Resend/Brevo/Amazon SES — ดู runbook ขั้น 2)
- [ ] DNS: SPF
- [ ] DNS: DKIM
- [ ] DNS: DMARC (เริ่มที่ `p=none` ได้)
- [ ] ทดสอบส่งเข้า Gmail แล้วไม่เข้า spam
- [ ] DNS: `dorm.codenormal.com` A record → IP ของ droplet
- [ ] landing page ขึ้น Cloudflare Pages ที่ `codenormal.com` (ทำใน project landing page) — ปุ่มสมัคร → `https://dorm.codenormal.com/signup`

## 3. Supabase production (L1, L2, L3) — runbook ขั้น 1

- [ ] project ใหม่ region Singapore (`ap-southeast-1`)
- [ ] เก็บ URL, publishable key, service role key, `DATABASE_URL` (`:6543`), `DIRECT_URL` (`:5432`) ลง password manager
- [ ] bucket 4 ตัว **private**: `avatars`, `workspace`, `slips`, `platFormSlip` — workflow Seed Production Database `task=buckets` (หลังหัวข้อ 4) หรือสร้างมือ
- [ ] ตั้งค่า Auth/Data API ตาม `docs/deploy/supabase-setup.md` (password policy, CAPTCHA ปิด, template)
- [ ] Auth → Site URL = `https://dorm.codenormal.com`
- [ ] Auth → เปิด Confirm email + Custom SMTP + template อีเมลยืนยัน
- [ ] **L3:** Data API → Exposed schemas มีแค่ `public` (หรือปิด Data API)
- [ ] **L2:** แผนที่มี daily backup / PITR — จดว่าครอบไฟล์ใน Storage หรือไม่: **ไม่ครอบ** (Pro — docs Supabase, ตรวจ 2026-11-30) → สลิป backup ด้วย job `slips`
  (`docs/feature/ops/slip-files-backup.md`) — ติ๊กเมื่อ run production แรกเขียวและ `slips-restore-check.sh` PASS

## 4. Secret ของ production — runbook ขั้น 2

- [ ] checkout แยก `~/dorm-prod-ops` (ห้ามใช้ repo dev)
- [ ] `.env` production ครบทุกตัวตามตาราง runbook ขั้น 2 — `NEXT_PUBLIC_BASE_URL=https://dorm.codenormal.com`
- [ ] สำเนา `.env` production ทั้งไฟล์อยู่ใน Bitwarden
- [ ] `PROFILE_PII_ENCRYPTION_KEY` สร้างใหม่ (`openssl rand -base64 32`) — **สำเนาอยู่ใน password manager แล้ว** (L2)
- [ ] `CRON_SECRET` สร้างใหม่ (`openssl rand -base64 48`)
- [ ] GitHub → Environments → `production` → **environment secret** `PRODUCTION_DOTENV` = ทั้งไฟล์ `.env` (มี `CRON_SECRET` แล้ว) — ไม่ใช่ repository
  secret (runbook ขั้น 5)
- [ ] GitHub → Environments → `production` → Required reviewers = ตัวเอง
- [x] กุญแจ backup (age): private key ใน Bitwarden + variable `BACKUP_AGE_RECIPIENT` — runbook "Backup" → "ตั้งกุญแจ"

## 5. ซ้อม — runbook ขั้น 0

- [ ] `make docker-local` ผ่าน (smoke test เขียวทุกข้อ)
- [ ] ซ้อม migrate + seed — ครอบด้วยการตั้ง staging ข้อ 5.1 (DB เปล่า → migrate → seed → สมัครได้) ไม่ต้องสร้าง project ทดลองแยก

## 5.1 Staging (UAT) — runbook "Staging (UAT)"

- [x] Supabase project `dorm-staging` region Singapore — ค่าทั้งหมดเก็บใน Bitwarden ("Supabase – dorm staging")
- [x] ตั้งค่าตาม `docs/deploy/supabase-setup.md` (Data API, Auth: Confirm email + SMTP + password policy + template, Site URL)
- [x] checkout แยก `~/dorm-staging-ops` (branch `staging`) + `.env` ค่า staging เท่านั้น
- [x] GitHub → Environments → `staging` → environment secrets `DIRECT_URL` (`:5432`), `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
- [x] สร้าง branch `staging` จาก `develop`: `git push origin develop:staging`
- [x] Actions → Migrate Staging Database: `status` (host = staging) → `deploy` (`migrate staging`)
- [x] Actions → Seed Staging Database: `task=buckets` (4 ตัว private) → `task=seed`
- [x] Actions → Backup Database `target=staging` เขียว → ดาวน์โหลดแล้วถอดด้วย key จาก Bitwarden ได้ (runbook "Backup")
- [x] Vercel → Production Branch = `staging` + Ignored Build Step ข้าม branch อื่น
- [x] Vercel → Functions → Region = Singapore (`sin1`)
- [x] Vercel env 13 ตัวตามตาราง runbook — `PROFILE_PII_ENCRYPTION_KEY`/`CRON_SECRET` สร้างใหม่ (เก็บใน Bitwarden), SMTP ทดสอบ
- [x] Supabase staging → Auth → Site URL + Redirect URLs = URL ของ staging
- [x] platform admin บน staging (Seed Staging Database `task=platform-admin`)
- [ ] UAT รอบแรกบน staging ผ่าน (สมัคร, login, สร้างห้อง, จดมิเตอร์, ออกบิล)

## 6. ฐานข้อมูล production — runbook ขั้น 3–4

- [ ] merge PR `staging` → `main` ("Create a merge commit") → มี tag `vX.Y.Z` และ image บน GHCR
- [ ] Migrate workflow `mode=status` → host เป็น production
- [ ] Migrate workflow `mode=deploy`
- [ ] Seed Production Database (tag เดียวกัน): `task=buckets` → `task=seed`

## 7. VPS — runbook ขั้น 6

- [x] VPS Singapore — DigitalOcean droplet ที่มีอยู่ (`SGP1`, 3 GB, 25 GB)
- [x] swap 2 GB บน droplet
- [x] SSH ด้วย key เท่านั้น (ปิด password login, ปิด root login)
- [x] firewall เปิดแค่ 22, 80, 443
- [ ] (แนะนำ) จำกัด 80/443 ให้เฉพาะช่วง IP ของ Cloudflare (https://www.cloudflare.com/ips/) หรือเปิด Authenticated Origin Pulls — กันยิงตรงเข้า
  origin ข้าม WAF/rate limit ของ Cloudflare ดู `docs/fix/security/real-client-ip-behind-cloudflare.md`
- [ ] หลังวาง `deploy/Caddyfile` ใหม่ (trusted_proxies Cloudflare): `docker compose exec caddy caddy validate --config /etc/caddy/Caddyfile`
  แล้ว sign-in 1 ครั้ง — `AuditLog.ip` ล่าสุดต้องเป็น IP จริงของเครื่อง ไม่ใช่ช่วงของ Cloudflare
- [ ] วาง `docker-compose.yml`, `deploy/Caddyfile`, `deploy/Makefile`, `deploy/cron/`, `.env` (+ `IMAGE`, `DOMAIN=dorm.codenormal.com`) →
  `ln -s deploy/Makefile Makefile`
- [ ] `make up` → `web-1`/`web-2` healthy, `cron` running
- [ ] `https://dorm.codenormal.com/api/cron/tenant-expiry-reminder` จากภายนอกได้ `404`
- [ ] จำไว้: หลังทุก release รัน `docker image prune -a` (disk 25 GB — image เก่าค้างสะสม)

## 8. Smoke test + admin — runbook ขั้น 6 ข้อ 4, ขั้น 4

- [ ] `https://dorm.codenormal.com/signin` เปิดได้ HTTPS ถูก
- [ ] สมัครบัญชีทดสอบ → **อีเมลยืนยันมาถึง** → login
- [ ] สร้างห้อง 1 ห้อง + อัปโหลดโลโก้หอพัก
- [ ] ลืมรหัสผ่าน → อีเมลมาถึง
- [ ] สมัครบัญชี admin (ยืนยันอีเมล) → Seed Production Database `task=platform-admin` → เปิด `/admin` ได้

## 9. เฝ้าระวัง (L5)

- [ ] uptime monitor (UptimeRobot/Better Stack) เช็ค `https://dorm.codenormal.com/signin` แจ้งเตือนเข้ามือถือ
- [ ] ทดลองให้มันแจ้งเตือนจริง 1 ครั้ง (หยุด container ชั่วคราว)
- [ ] วันถัดไป: `docker compose logs cron` เห็น job ทุกตัวได้ `ok`
- [ ] วันถัดไป: ได้อีเมล error digest (หรือรู้ว่าไม่มี error)

## 10. Backup จริง (L2) — หลังมีข้อมูลแล้ว

- [ ] Backup Database production รอบอาทิตย์แรกเขียวเอง**ไม่ต้อง approve** (environment `backup-production` + role `backup_reader` —
  `docs/feature/ops/weekly-backup-no-approval.md`) และไม่มี issue `backup-alert` ค้าง
- [ ] restore backup เข้า project ทดลอง 1 ครั้ง → login ได้, ชื่อผู้ใช้อ่านออก (key ถูก) — Supabase backup/PITR และไฟล์ Backup Database
  (runbook "Backup" → "Restore เข้า project ใหม่" รวม `auth.dump`)
- [ ] จดผล: กู้ได้ภายในกี่นาที ______ / ข้อมูลหายย้อนหลังได้มากสุดกี่ชั่วโมง ______

## 11. ถ้ามีเวลา (ไม่ขวาง launch)

- [x] G6 merge แล้ว (`docs/fix/security/g6-unexpected-error-message.md`)
- [ ] โน้ต PDPA 1 ย่อหน้า: ข้อมูลรั่ว → แจ้ง สคส. ภายใน 72 ชม. + secret ไหน rotate ที่ไหน
