# เช็กลิสต์ตั้ง backup (v0.10.0) — ฉบับเจ้าของ

> ✅ **เสร็จ 4 ธ.ค. 2569 14:50** — staging + prod ครบ · restore-test PASS ทั้ง DB และสลิป · เหลือเช็กรอบอัตโนมัติแรก จ. 7 · สรุป/บทเรียน: project doc D03
> ⚠️ ระหว่างตั้งเจอ: `nosuperuser…` ใช้ไม่ได้บน Supabase (ตัดออกใน editor) · `backup-production` ต้องมี variable `BACKUP_AGE_RECIPIENT` · ไฟล์จาก GitHub ใช้ `make restore-test FILE=… VERSION=v0.10.0 PII=0` (backup ที่ run หลังแก้ 4 ธ.ค. บันทึก env/เวอร์ชันแล้ว → `FILE=` อย่างเดียว)
> Keel · 3 ธ.ค. 2569 · สรุปจาก `release-v0.10.0.md` ข้อ 5 + `docs/feature/ops/weekly-backup-no-approval.md` + `docs/feature/ops/slip-files-backup.md`
> **ต้องเสร็จก่อนอาทิตย์ 6 ธ.ค. 03:00** — ไม่งั้น run ตามเวลาจะแดง + เปิด issue `backup-alert` (ไม่อันตราย แต่ไม่มี backup สัปดาห์นั้น → ใช้ `make backup ENV=prod` แทน)
> เวลาประมาณ: staging ~1 ชม. · prod ~45 นาที · **ข้อไหนไม่ผ่าน = หยุด แล้วส่งข้อความ error ให้ Keel/Claude Code (ไม่ต้องแก้เอง)**

## ก่อนเริ่ม
- [x] เปิด Docker Desktop · เปิด Bitwarden
- [x] สร้างรหัสผ่านยาวๆ 2 ชุด (staging / prod) สำหรับ `backup_reader` → เก็บใน Bitwarden
- [x] กติกา: ไม่วางรหัส / token / JWT secret / anon key ลงแชตใดๆ · ใช้ `read -rs` · เสร็จแล้วล้าง clipboard

---

## ส่วน A — staging (ทำก่อน)

**A1. DB: role อ่านอย่างเดียว**
- [x] Supabase **staging** → SQL Editor → วาง `scripts/backup/create-backup-reader.sql` → ใส่รหัสผ่าน → รัน (**ไม่ save** query ที่มีรหัส)
- [x] ถ้า `grant pg_read_all_data` หรือ `bypassrls` error → **หยุด**
- [x] ทดสอบว่าเขียนไม่ได้: insert / update / delete ด้วย `backup_reader` ต้อง error ทุกคำสั่ง

[//]: # (- [ ] `make backup ENV=staging` ด้วย URL ของ `backup_reader` &#40;session pooler `:5432`, user `backup_reader.<staging-ref>`&#41; → เขียว)
[//]: # (- [ ] `make restore-test` = PASS → `make remove-restore-test`)

**A2. สลิป: role อ่าน 2 bucket**
- [x] SQL Editor staging → รัน `scripts/backup/create-slip-reader.sql` → รัน 2 คำสั่งตรวจท้ายไฟล์: เห็นแค่ `platFormSlip` / `slips` · insert = permission denied
- [x] Project Settings → JWT Keys → **ต้องมี Legacy JWT secret** (ไม่มี → หยุด)
- [x] Storage → Settings → S3 connection **เปิดอยู่** · จด region
- [ ] [เครื่องเรา] `scripts/backup/mint-slip-token.sh --ref <staging-ref> --days 7` → วาง JWT secret → ได้ token ทดลอง
- [ ] ทดสอบกับ Storage จริง:
  ```bash
  read -rs SLIPS_READ_TOKEN; export SLIPS_READ_TOKEN
  read -rs SLIPS_ANON_KEY; export SLIPS_ANON_KEY
  export SLIPS_S3_REGION=ap-southeast-1
  scripts/backup/slips-probe.sh                      # PASS ทุกข้อ
  scripts/backup/backup-slips.sh ~/dorm-slips-check && rm -rf ~/dorm-slips-check   # จำนวนไฟล์ตรง dashboard
  ```
- [ ] mint token จริง `--days 365` → GitHub → Settings → Environments → **`staging`**: secret `SLIPS_READ_TOKEN`, `SLIPS_ANON_KEY` + variable `SLIPS_S3_REGION`
- [ ] Actions → **Backup Database** → Run workflow `target=staging` → เขียว
- [ ] ดาวน์โหลด artifact `dorm-staging-slips-…` → `scripts/backup/slips-restore-check.sh <file>` = PASS → ลบไฟล์ที่ดาวน์โหลด

---

## ส่วน B — prod (หลัง A ผ่านครบ)

**B1. DB**
- [ ] Supabase **prod** → SQL Editor → `create-backup-reader.sql` (รหัสผ่านชุด prod) → ทดสอบเขียนไม่ได้
- [ ] GitHub → Settings → Environments → **New `backup-production`**
  - Deployment branches = **Selected branches → `develop`** เท่านั้น
  - **ไม่มี** required reviewers / wait timer
  - (ถ้ามี environment นี้อยู่แล้วเพราะ GitHub สร้างให้จาก run ก่อน → เข้าไปจำกัด branch ให้ถูก)
- [ ] secret `BACKUP_DB_URL` = URL ของ `backup_reader.<prod-ref>` (pooler `:5432`) — **ห้ามใช้ URL ของ postgres** (workflow จะปฏิเสธอยู่แล้ว)
- [ ] variable `BACKUP_AGE_RECIPIENT` = public key `age1…` ตัวเดียวกับ staging (ถ้าไม่มีเป็น repository variable) — ขาด = run ล้มที่ step แรก

**B2. สลิป**
- [ ] SQL Editor prod → `create-slip-reader.sql` + 2 คำสั่งตรวจ
- [ ] เช็ก Legacy JWT secret + S3 connection ของ prod
- [ ] mint token prod `--days 365` → `slips-probe.sh` ด้วยค่าของ prod = PASS
- [ ] ใน `backup-production`: secret `SLIPS_READ_TOKEN`, `SLIPS_ANON_KEY` + variable `SLIPS_S3_REGION`

**B3. ทดลอง run**
- [ ] Actions → Backup Database → Run workflow **จาก `develop`**, `target=production` → **ไม่ถูกถาม approve** · job `backup` + `slips` เขียว
- [ ] ดาวน์โหลด artifact DB → `make restore-test` = PASS → `make remove-restore-test`
- [ ] ดาวน์โหลด artifact สลิป → `slips-restore-check.sh` = PASS → ลบไฟล์ที่ดาวน์โหลด
- [ ] issue `backup-alert` ที่ค้าง (ถ้ามี) ปิดเองเมื่อ run เขียว — ถ้ายังเปิด ปิดเอง

---

## หลังรอบอาทิตย์แรกเขียวเอง (จ. 7 ธ.ค.)
- [ ] เช็ก Actions: run อาทิตย์ 03:00 เขียวทั้ง 2 job · watchdog วันจันทร์ไม่เปิด issue
- [ ] ติ๊ก `docs/deploy/launch-checklist.md` ข้อ 10 (แก้เป็น "เขียวเองไม่ต้อง approve")
- [ ] บอก Dorm-Marketing: **ปลดล็อกคำว่า "สำรองข้อมูลอัตโนมัติทุกสัปดาห์"** แล้ว
- [ ] ปฏิทิน: token สลิปหมดอายุ ~ธ.ค. 2570 (ระบบเปิด issue เตือนล่วงหน้า 30 วัน · วิธีต่ออายุ = หัวข้อ "Renew the slip token" ใน `slip-files-backup.md`)
