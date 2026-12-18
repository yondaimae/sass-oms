# Release v0.10.0 — ขอบเขตและลำดับ

> **สถานะ:** ✅ ครบทั้ง 7 ข้อ (2026-12-01) — runbook การ deploy อยู่หัวข้อ "Runbook" ท้ายไฟล์
> **กติกา:** release นี้มี **7 ข้อนี้เท่านั้น** (ข้อ 6 และ 7 เพิ่ม 2026-12-01 ตามที่ user สั่ง) — งานอื่นที่เจอระหว่างทาง (bug, ไอเดีย, cleanup) ลง
> `docs/backlog/backlog.md` ไม่เข้า v0.10.0
> ข้อ 3 เริ่มเป็น**รายงาน** — แก้โค้ดเฉพาะเมื่อพบว่ายอดเงินหรือสถานะบิลผิดจริง (ผล: (ข) ผิด → แก้)

## ขอบเขต (เรียงตามลำดับที่ทำ) — ทุกอย่างที่อยู่ใน release นี้

| # | งาน | ประเภท | เอกสาร | สถานะ |
|---|---|---|---|---|
| 1 | **Backup DB รายสัปดาห์อัตโนมัติ** ไม่ต้อง approve — environment `backup-production` (ใช้ได้จาก `develop` เท่านั้น), role DB อ่านอย่างเดียว `backup_reader`, แจ้งเตือนเมื่อ run ล้มหรือไม่ได้รัน (watchdog) | ops / CI | `docs/feature/ops/weekly-backup-no-approval.md` | ✅ เสร็จ — ตั้ง role/environment ทำหลัง release ได้ (Runbook ข้อ 5) |
| 2 | **Backup ไฟล์สลิป** — Supabase **ไม่** backup ไฟล์ใน Storage → backup รายสัปดาห์แบบอ่านอย่างเดียวของ bucket `slips` + `platFormSlip` | ops / CI | `docs/feature/ops/slip-files-backup.md` | ✅ เสร็จ — ตรวจบน staging + ตั้ง secret ทำหลัง release ได้ (Runbook ข้อ 5) |
| 3 | **ยืนยันชำระเฉพาะยอดครบ** (ยืนยันสลิป + mark paid ใน transaction เดียว) + **ชำระรายห้องไม่มีสลิป** + **แทนที่สลิปบนบิลที่ไม่มีสลิป** (ข้อความไทยชัดเจน, ลบเฉพาะไฟล์ค้างของหอนี้) — มาจากรายงาน snapshot อัตรา/จ่ายบางส่วน | bug fix (billing) | `docs/fix/billing/rate-snapshot-partial-payment-report.md`, `docs/fix/billing/confirm-payment-full-amount.md` | ✅ เสร็จ — (ก) snapshot อัตราถูกต้อง ไม่แก้ · (ข) แก้ทาง A |
| 4 | **AL-16:** วันตัดรอบ 29–31 ใช้วันสุดท้ายของเดือนเมื่อเดือนสั้นกว่า แล้วกลับเป็นวันที่ตั้งไว้ในเดือนถัดไป — test ครบทุกเดือน รวมปีอธิกสุรทิน | bug fix (billing) | `docs/fix/billing/cutoff-day-month-end-clamp.md` | ✅ เสร็จ — ยอดเงินไม่กระทบ (วันที่ช่วงรอบเท่านั้น); user ตรวจรอบเดิมบน prod ด้วย SQL ในแผน |
| 5 | **E2E plan guard** — global setup คงแผนของ tenant E2E ให้ active **บน dev/local เท่านั้น** — environment อื่น fail ทันทีพร้อมข้อความชัดเจน | test infra | `docs/fix/e2e/keep-e2e-tenant-plan-active.md` | ✅ เสร็จ |
| 6 | **แสดงอัตราค่าน้ำ/ไฟที่ใช้ของเดือน** บนหน้า billing และหน้ารายงาน — อ่านจากเลขมิเตอร์ของเดือน (ไม่ใช่การตั้งค่า), หลายอัตรา = ทุกอัตรา + จำนวนห้อง + คำเตือน, ยังไม่จด = ไม่แสดง | feature (billing UI) | `docs/feature/billing/show-month-rates.md` | ✅ เสร็จ |
| 7 | **AL-33: บิลของห้องที่ว่าง/ถูกลบแล้วขึ้นครบ** — รอบที่มีอยู่แล้ว `/billing` และ `/billing/report` แสดงทุกห้องที่มีบิลในรอบ (ป้าย "ห้องว่างแล้ว (ผู้เช่าย้ายออก)" / "ห้องถูกลบแล้ว") + ห้องที่มีผู้เช่าที่ยังไม่มีบิล; บิลค้างของผู้เช่าที่ย้ายออกรับชำระได้; ยอดรายงาน = ยอดที่เก็บใน DB | bug fix (billing, รายงานเงิน) | `docs/fix/billing/past-month-rooms-with-bills.md` | ✅ เสร็จ — push `fix/billing/past-month-rooms-with-bills` แล้ว (b52251c, 1a28960) รอ merge เข้า `develop` |

## หมายเหตุต่อข้อ

- **ข้อ 1-2** แตะ `.github/workflows/` และ `scripts/backup/` → `pnpm test:backup` บังคับ; role DB, environment, secret ใน GitHub เป็นงานที่ user ตั้งเอง
- **ข้อ 4** มีกำหนดจริง: ต้องอยู่บน prod **ก่อน 25 ม.ค. 2570** (backlog AL-16) — ห้ามเลื่อนออกจาก release นี้
- **ข้อ 5** ไม่แตะโค้ด production — แต่ guard ต้องปฏิเสธ staging/prod ไม่ใช่แค่ข้ามเงียบๆ
- **ข้อ 7** ไม่มี migration/cache — ใช้ method เดิมของ contract ห้อง; มีมาตั้งแต่ก่อน v0.10.0 (ไม่ใช่ regression) ข้อมูลใน DB ไม่ต้องแก้
- **ข้อ 6** frontend เท่านั้น ไม่มี migration/cache ใหม่ — เดือนเดียวมีหลายอัตราได้จริง (เปลี่ยนอัตราหลังบิลบางห้องเผยแพร่/ชำระแล้ว, ข้อมูลก่อน 29 ต.ค. 2569)

## ไม่อยู่ใน release นี้ (ตั้งใจ)

| งาน | ที่อยู่ |
|---|---|
| ผ่อนชำระ / รับชำระบางส่วนหลายงวด | backlog **AL-30** |
| ประวัติอัตราค่าหน่วยย้อนหลัง (หน้ารวม) และอัตราล่วงหน้า (ตั้งอัตราของเดือนในอนาคต) | ยังไม่มีในแผน — ข้อ 6 แสดงทีละเดือนเท่านั้น |
| แก้ test ที่ flaky | backlog **AL-31** — **งานแรกหลังออก v0.10.0** |
| `invoiceRegenerate.orchestrator.ts` อ่านมิเตอร์ผิดเดือน (โค้ดที่ไม่มีใครเรียก) | backlog **AL-32** |

ทุกอย่างที่ไม่อยู่ในตารางขอบเขต — จดลง backlog พร้อมที่มา แล้วทำต่อในงานเดิม

---

# Runbook — deploy v0.10.0

> prod ตอนเริ่ม: `0.9.0` (revision `09a4f00…`)
> **ไม่มี migration** — ไม่มีไฟล์ใหม่ใน `prisma/migrations/` ตั้งแต่ `v0.9.0` → ข้าม Migrate Staging/Production
> `docker-compose.yml` / `deploy/` / `Dockerfile` ไม่เปลี่ยนตั้งแต่ v0.9.0 → **ไม่ต้อง scp ไฟล์ใดๆ ขึ้น VPS**
> ข้อ 1-2 (backup) เป็น workflow บน GitHub ไม่อยู่ใน image — ตั้งค่าของ owner ทำ**หลัง** release ได้ (ข้อ 5)
> 📍 = รันที่ไหน: **[เครื่องเรา]** / **[VPS]** / **[GitHub]** / **[Browser]**

## 1. ขั้นตอน

### 0) ก่อนเริ่ม — 📍 [เครื่องเรา]
```bash
caffeinate -i make e2e-prodlike                # release gate — ผ่าน 15/15 ล่าสุดกับ branch ข้อ 7 (2026-12-01) — รันซ้ำบน develop หลัง merge ข้อ 7
```

### 1) Staging + merge — 📍 [เครื่องเรา] → [GitHub]
```bash
git checkout develop && git pull
git push origin develop:staging                # ไม่มี migration — ไม่ต้องรัน Migrate Staging Database
```
- UAT บน staging: smoke ข้อ 2 แบบย่อ
```bash
gh pr create --base main --head staging --title "Release v0.10.0" --body "Full-amount payment confirm + per-room mark-paid, replace-slip message, cutoff 29-31 clamp, month unit rates on billing/report, vacated/deleted rooms' bills on billing/report, weekly backup without approval, slip-file backup, E2E env guard"
```
- [GitHub] merge ด้วย **"Create a merge commit"** → Auto Tag สร้าง `v0.10.0` → **approve** job `build-and-push`
```bash
git fetch --tags && git tag --sort=-v:refname | head -1     # ต้องได้ v0.10.0 (ถ้าเป็นเลขอื่น ใช้เลขนั้นแทนทุกที่)
git rev-list -n1 v0.10.0                                    # จด revision ไว้ตรวจขั้น 3
```

### 2) Backup prod — 📍 [เครื่องเรา] (เปิด Docker Desktop ก่อน)
ไม่มี migration แต่ release นี้เปลี่ยนทางเขียนการชำระเงิน — เก็บจุดย้อนกลับไว้ก่อน (workflow ใหม่ยังใช้ไม่ได้จนกว่าจะตั้งข้อ 5):
```bash
make backup ENV=prod                           # ยืนยัน y → บรรทัด [data-ops] ต้องบอก app v0.9.0 @ 09a4f00
```
- ล้ม = หยุด ห้าม deploy · ไม่ต้อง `make restore-test` รอบนี้ (ไม่มี migration ให้เทียบ)

### 3) Deploy 0.10.0 — 📍 [VPS] (ทีละ replica)
```bash
ssh deploy@<vps>
cd ~/deployment
docker pull ghcr.io/yondaimae/codenormal-dorm:0.10.0
docker pull ghcr.io/yondaimae/codenormal-dorm:0.9.0      # image สำหรับ rollback ให้อยู่บนเครื่อง
cp .env .env.bak-0.9.0
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.10.0#' .env
grep '^IMAGE=' .env                                        # ...:0.10.0
make check
make release                                               # web-1 healthy → web-2
make version                                               # web-1/web-2: VERSION 0.10.0 + revision จากขั้น 1
make smoke                                                 # /signin 200, /api/cron/* 404
```

## 2. Smoke — 📍 [Browser] บัญชีทดสอบบน prod (ไม่ผ่าน = rollback ข้อ 3)

- [ ] **สลิปยอดไม่ครบถูกปฏิเสธ:** บิลห้องหนึ่ง → ยืนยันการชำระ + แนบสลิป → แก้ช่องยอดให้**น้อยกว่า**ยอดบิล → ใต้ช่องขึ้น "ยอดที่กรอกน้อยกว่ายอดบิล … ยืนยันได้เมื่อได้รับเงินครบเท่านั้น"
  ส่งไม่ได้ และบิลยังไม่เป็น "ชำระแล้ว" · ใส่ยอด**ครบ** → ยืนยันได้ → "ชำระแล้ว" (server ตรวจซ้ำด้วย — ทดสอบแล้วใน unit/E2E)
- [ ] **ชำระรายห้องไม่มีสลิป:** เมนูห้อง → "ทำเครื่องหมายว่าชำระแล้ว (ไม่มีสลิป)" → dialog บอกยอดของห้องนั้น → ยืนยัน → **เฉพาะห้องนั้น**เป็น "ชำระแล้ว"
  ห้องอื่นในรอบเดียวกันไม่เปลี่ยน · reload 5 ครั้ง (2 replica) สถานะตรงกันทุกครั้ง
- [ ] **ข้อความแทนที่สลิป:** ห้องจากข้อก่อน (ชำระแล้วไม่มีสลิป) → "แทนที่สลิป" → ขึ้น "บิลนี้บันทึกว่าชำระแล้วโดยไม่มีสลิป" ไม่มีช่องอัปโหลด/ปุ่มยืนยัน ·
  ห้องที่**มี**สลิป → แทนที่สลิปได้ตามเดิม
- [ ] **วันตัดรอบ 31:** workspace ทดสอบ ตั้งวันตัดรอบ = 31 → สร้างบิลเดือน พ.ย. 2569 → ช่วงรอบจบ **30 พ.ย.** (ไม่ใช่ 1 ธ.ค.) และเริ่มต่อจากวันจบของรอบก่อน ·
  คืนค่าวันตัดรอบเดิมหลังตรวจ
- [ ] **ห้องที่ผู้เช่าย้ายออก (ข้อ 7):** workspace ทดสอบ ห้องที่มีบิลส่งแล้วยังไม่ชำระ → เปลี่ยนห้องเป็น "ว่าง" → `/billing` เดือนนั้นยังเห็นห้องพร้อมป้าย
  "ห้องว่างแล้ว (ผู้เช่าย้ายออก)" → ทำเครื่องหมายชำระแล้วได้ · `/billing/report` เดือนนั้น ยอดรวมทั้งหมด = ยอดรอบ (ตรงกับก่อนเปลี่ยนห้อง) และ CSV มีห้องนั้น ·
  คืนสถานะห้องเดิมหลังตรวจ
- [ ] **อัตราของเดือน:** `/billing` และ `/billing/report` เดือนที่จดมิเตอร์แล้ว → กล่อง "อัตราค่าหน่วยที่ใช้เดือนนี้ (จากเลขมิเตอร์)" ตรงกับราคา/หน่วยในบิลของห้อง ·
  เดือนที่ยังไม่จด → ไม่มีกล่อง
- [ ] **เวอร์ชัน:** หน้าที่แสดงเวอร์ชัน (login แล้ว) = `v0.10.0`

ผ่านทั้งหมด → 📍 [VPS] `make prune` · 📍 [เครื่องเรา] `rm -rf backups/prod-<ts>`

## 3. Rollback ไป 0.9.0 — 📍 [VPS]

```bash
cd ~/deployment
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.9.0#' .env
grep '^IMAGE=' .env                                        # ...:0.9.0
make check
make release
make version                                               # web-1/web-2: 0.9.0 / 09a4f00…
```

- **ไม่มี migration → ไม่มีอะไรต้องย้อนใน DB** — 0.9.0 อ่านข้อมูลที่ 0.10.0 เขียนได้ทั้งหมด (สถานะ "ชำระแล้ว" รายห้องใช้ค่า enum เดิม, รอบบิลที่ clamp แล้วเป็นวันที่ธรรมดา)
- ระหว่างอยู่ 0.9.0 ข้อบกพร่องเดิมกลับมา: ยืนยันสลิปยอดไม่ครบได้, วันตัดรอบ 29–31 ล้นเดือน — **อย่าสร้างบิลของ workspace ที่ตั้งวันตัดรอบ 29–31** จน roll forward
- backup workflow (ข้อ 1-2) อยู่บน GitHub ไม่ผูกกับ image — rollback image ไม่กระทบ

## 4. ข้อมูลเดิม (หลัง smoke ผ่าน — read-only)

รันใน SQL Editor ของ Supabase **prod** (query ใน `docs/fix/billing/cutoff-day-month-end-clamp.md`) — หารอบที่สร้างก่อน release ด้วยวันตัดรอบที่ล้นเดือน ·
ไม่พบแถว = จบ · พบ = แจ้งก่อน (เตรียมสคริปต์แก้ตามสัญญา data script) — ยอดเงินไม่กระทบไม่ว่ากรณีใด

## 5. ตั้งค่า backup ของ owner (หลัง release ได้)

ไม่ผูกกับ deploy — แต่ **ทำก่อนอาทิตย์ถัดไป 03:00**: ตั้งแต่ merge เข้า `develop` run ตาม schedule ของ **Backup Database** ใช้ environment `backup-production`
ซึ่งยังไม่มี `BACKUP_DB_URL` → run แดง + issue `backup-alert` (และ watchdog วันจันทร์) = **ไม่มี backup ประจำสัปดาห์จนกว่าจะตั้งเสร็จ** ระหว่างนี้ใช้ `make backup ENV=prod`

1. **DB backup (ข้อ 1)** — ตาม `docs/feature/ops/weekly-backup-no-approval.md` (Verification ข้อ 3-5):
   role `backup_reader` (`scripts/backup/create-backup-reader.sql`) staging ก่อน แล้ว prod → GitHub environment `backup-production`
   (Deployment branches = `develop`, ไม่มี reviewers — ถ้า GitHub สร้าง environment ให้เองจาก run แรก ต้องเข้าไปจำกัด branch) + secret `BACKUP_DB_URL` → ทดลอง run
2. **สลิป (ข้อ 2)** — ตาม "ตรวจบน staging ก่อน" ใน `docs/feature/ops/slip-files-backup.md` ข้อ 1-6 ให้ผ่านบน staging ก่อน แล้วจึงตั้ง `SLIPS_READ_TOKEN`/`SLIPS_ANON_KEY` +
   variable `SLIPS_S3_REGION` ใน `backup-production` → run **Backup Database** แบบ manual → job `backup` และ `slips` เขียว, ปิด issue `backup-alert` ที่เปิดค้าง

## 6. หลัง release

งานแรก: backlog **AL-31** (test ที่ flaky)
