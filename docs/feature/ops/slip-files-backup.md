# Backup ไฟล์สลิป (release v0.10.0 ข้อ 2)

> **สถานะ:** ✅ โค้ดเสร็จบน `chore/ops/slip-files-backup` (2026-11-30, ยังไม่ commit) — ทดสอบในเครื่องแล้ว (Postgres + S3 จำลองใน Docker)
> **ยังไม่ได้ตรวจกับ Supabase จริง** — ต้องผ่าน "ตรวจบน staging" ด้านล่างก่อนใส่ secret ของ prod; ข้อไหนไม่ผ่าน = หยุด แจ้งกลับ
> **ดีไซน์ที่ user ปรับตอน approve (2026-11-30):** (1) รวม `platFormSlip` ด้วย — policy อ่านอย่างเดียวชุดเดียวครอบ 2 bucket ไม่มีอย่างอื่น
> (2) token อายุ 1 ปีต้องไม่หมดเงียบๆ — issue `backup-alert` ล่วงหน้า 30 วัน + วิธีต่ออายุในหัวข้อ "Renew the slip token"
> ขอบเขต release: `docs/deploy/release-v0.10.0.md`

## รายงาน: Supabase backup ไฟล์ใน Storage ให้หรือไม่ — **ไม่**

แผน production = **Pro** (daily backup 7 วัน — `docs/deploy/supabase-setup.md:24,205`) จาก docs ของ Supabase (อ่าน 2026-11-30):

- "Database backups do not include objects you store via the Storage API, as the database only includes metadata about these objects."
  — <https://supabase.com/docs/guides/platform/backups> → backup/PITR มีแค่แถวใน `storage.objects` (ชื่อไฟล์) **ไม่มีตัวไฟล์**
- "Restoring an old backup does not restore objects you deleted after that backup." — ไฟล์ที่ลบไปแล้วกู้ไม่ได้
- "Deleted objects are permanently removed unless the bucket has object versioning turned on" และ S3 protocol ไม่รองรับ versioning
  — <https://supabase.com/docs/guides/storage/s3/compatibility>
- ลบ project = backup ทั้งหมดหายด้วย
- ก่อนงานนี้ workflow Backup Database ก็ไม่รวม Storage — **ไม่มีสำเนาสลิปที่ไหนเลย**

### bucket ที่ backup

| bucket | อะไร | ใครอัปโหลด |
|---|---|---|
| `slips` (`SLIP_BUCKET`, โฟลเดอร์ `payments`) | สลิปค่าเช่าของผู้เช่าห้อง — หลักฐานการรับเงินของลูกค้าเรา | เจ้าของหอตอนยืนยันชำระ (`ConfirmPaymentDialog.tsx:53`, `ReplaceSlipDialog.tsx:78`) |
| `platFormSlip` (`PLATFORM_SLIP_BUCKET`) | สลิปค่าแผนที่ tenant จ่ายให้เรา — หลักฐานรายรับของเรา (คืนเงิน/ภาษี) | เจ้าของหอตอนซื้อแผน |

ไม่ backup: `avatars`, `workspace` (โลโก้/QR — อัปโหลดใหม่ได้)

## สิ่งที่ทำ

### สิทธิ์: อ่านอย่างเดียว เฉพาะ 2 bucket

- **ไม่ใช้ S3 access key ของ project** — Supabase: "S3 access keys provide full access to all S3 operations across all buckets and bypass RLS"
  (<https://supabase.com/docs/guides/storage/s3/authentication>)
- ใช้ S3 แบบ **session token**: access key = project ref, secret = anon key, session token = JWT — Storage ต่อ DB เป็น `authenticator`
  แล้ว `set role` ตาม claim `role` ใน JWT จึงบังคับ RLS ของ role นั้น
- `scripts/backup/create-slip-reader.sql` (user รันใน SQL Editor, รันซ้ำได้): role `slip_reader` (nologin, nobypassrls), `grant slip_reader to authenticator`,
  `usage` บน schema `storage`, **`select` อย่างเดียว** บน `storage.objects`/`storage.buckets` + policy permissive (อ่าน 2 bucket) และ **restrictive**
  (ตัด bucket อื่นออก — กัน policy `for select to public` ของ bucket อื่นที่อาจมีอยู่) ทั้งบน `objects` และ `buckets`
- `scripts/backup/mint-slip-token.sh --ref <ref> [--days 365]`: owner วาง JWT secret (ไม่แสดง/ไม่ลง disk/ไม่อยู่ใน argv) → พิมพ์ JWT HS256
  `{iss, ref, role: slip_reader, iat, exp}` — อายุสูงสุด 366 วัน; ใน GitHub มีแค่ token
- `scripts/backup/slips-token.sh`: ตรวจ token ก่อนใช้ทุกครั้ง — ต้องเป็น `role = slip_reader` (วาง service_role/anon ผิดตัว = ล้ม), มี `exp`, ยังไม่หมดอายุ

### Workflow — job `slips` ใน Backup Database

- ขนานกับ job `backup`, environment เดียวกัน (`backup-production` / `staging`), schedule เดียวกัน (อาทิตย์ 03:00)
- secret: `SLIPS_READ_TOKEN`, `SLIPS_ANON_KEY` + variable `SLIPS_S3_REGION` — ไม่มี DB URL/env ของแอป/S3 access key; endpoint สร้างจาก ref ใน token
- `scripts/backup/backup-slips.sh`: aws-cli (Docker `amazon/aws-cli:2.22.0`, path-style) list + sync ทีละ bucket → เทียบจำนวนไฟล์และจำนวน byte
  ที่ copy ได้กับที่ list ได้ (ไม่เท่า/bucket อ่านไม่ได้ = ล้ม) → `sha256sums.txt` ต่อไฟล์ + `manifest.txt` (จำนวน/ขนาดต่อ bucket, วันที่ token เหลือ
  — ไม่มีชื่อไฟล์) → `tar | age` (public key เดียวกับ backup DB) → artifact `dorm-<target>-slips-<ts>.tar.age` 30 วัน (staging 7)
- summary ของ run แสดง manifest + ขนาด archive (ดูแนวโน้มโควตา artifact)

### แจ้งเตือน — job `notify` (`scripts/backup/backup-notify.sh`)

| ผล job backup / slips | token เหลือ | ผล |
|---|---|---|
| มี failure (หรือ skipped/ค่าอื่น) | — | issue `failed` |
| ไม่มี failure แต่มี cancelled | — | issue `cancelled` |
| success ทั้งคู่ | ≤ 30 วัน | issue `token-expiring` (+ บรรทัด `renew:` ชี้หัวข้อด้านล่าง) — **ไม่ปิด** จนกว่าต่ออายุ |
| success ทั้งคู่ | อ่านไม่ได้ | issue `failed` |
| success ทั้งคู่ | > 30 วัน | ปิด issue `backup-alert` ที่ค้าง |

token หมดอายุแล้ว → job `slips` ล้มที่ขั้น "Check slip token" พร้อมวิธีต่ออายุ → issue `failed`; ไม่ได้รันเลย → Backup Watchdog (ข้อ 1) — run ที่นับว่า
สำเร็จต้องเขียวทั้ง job backup และ slips

### ตรวจไฟล์ที่ได้ — `scripts/backup/slips-restore-check.sh <file.tar.age> [key-file]`

ถอดลงโฟลเดอร์ชั่วคราว (ลบทุกกรณี) → sha256 ทุกไฟล์ตรง `sha256sums.txt` + จำนวนตรง manifest → `PASS`/`FAIL` — ไม่ใส่ key file = ถามให้วาง
private key (Bitwarden "Dorm backup key (age)") แบบไม่แสดงตัวอักษร

### ข้อจำกัดที่ยอมรับ (ขั้นต่ำ)

- **RPO 7 วัน:** สลิปที่อัปโหลดหลัง backup ล่าสุดหายได้ถ้า Storage เสียก่อนรอบถัดไป (เปลี่ยน cron เป็นรายวันได้ทีหลัง)
- **กู้ได้ย้อนหลัง 30 วัน:** ไฟล์ที่ถูกลบ/แทนที่ (`ReplaceSlipDialog`) นานกว่านั้นกู้ไม่ได้
- **โควตา artifact ของ GitHub:** สำเนาเต็มทุกสัปดาห์ × ~4-5 ชุดที่ค้าง — ดู `archive_bytes` ใน summary; เกินราว 25% ของโควตา → ย้ายที่เก็บ (ลง backlog ตอนนั้น)
- ทดสอบในเครื่องใช้ moto (S3 จำลองที่ไม่บังคับสิทธิ์) — ฝั่ง "สิทธิ์ถูกปฏิเสธ" ของ Storage จริงพิสูจน์ได้บน staging เท่านั้น

## ตรวจบน staging ก่อน (user รัน — ข้อไหนไม่ผ่าน หยุด แจ้งกลับ)

1. **[Supabase staging → SQL Editor]** รัน `scripts/backup/create-slip-reader.sql` → ต้องไม่มี error (จุดเสี่ยง: `grant slip_reader to authenticator`,
   policy บน `storage.objects`/`storage.buckets`) → รัน 2 คำสั่งตรวจท้ายไฟล์: เห็นแค่ `platFormSlip`/`slips`, insert = permission denied
2. **[Supabase staging → Project Settings → JWT Keys]** ต้องมี **Legacy JWT secret** ที่ยังใช้เซ็น/ตรวจ token ได้ (ถ้า project ใช้แต่ asymmetric signing keys
   แล้ว token ที่ mint จะใช้ไม่ได้ → หยุด)
3. **[เครื่องเรา]** `scripts/backup/mint-slip-token.sh --ref <staging-ref> --days 7` (token ทดลองอายุสั้น) → วาง JWT secret → ได้ token
4. **[เครื่องเรา, เปิด Docker]** ตรวจกับ Storage จริง — S3 protocol ต้องเปิดอยู่ (Storage → Settings → S3 connection), region จากหน้าเดียวกัน:
   ```bash
   read -rs SLIPS_READ_TOKEN; export SLIPS_READ_TOKEN        # วาง token
   read -rs SLIPS_ANON_KEY; export SLIPS_ANON_KEY            # วาง anon key ของ staging
   export SLIPS_S3_REGION=ap-southeast-1
   scripts/backup/slips-probe.sh                             # ต้อง PASS ทุกข้อ: list 2 bucket ได้, avatars/workspace อ่านไม่ได้, อัปโหลดไม่ได้
   scripts/backup/backup-slips.sh ~/dorm-slips-check && rm -rf ~/dorm-slips-check   # จำนวนไฟล์ตรงกับ dashboard
   ```
5. ผ่านครบ → token จริง (365 วัน) → GitHub environment `staging`: secret `SLIPS_READ_TOKEN`, `SLIPS_ANON_KEY`, variable `SLIPS_S3_REGION` → Actions →
   Backup Database `target=staging` เขียว → ดาวน์โหลด artifact `dorm-staging-slips-…` → `scripts/backup/slips-restore-check.sh <file>` = PASS
6. ทำซ้ำข้อ 1-5 กับ prod (environment `backup-production`, dispatch `target=production` จาก `develop`)

## Renew the slip token

issue `backup-alert` ชนิด `token-expiring` เปิดเองเมื่อ token เหลือ ≤ 30 วัน (และ job ล้มถ้าหมดแล้ว) — ต่ออายุ (ทำแยกต่อ environment):

1. `scripts/backup/mint-slip-token.sh --ref <project-ref>` → วาง Legacy JWT secret (Supabase → Project Settings → JWT Keys) → ได้ token ใหม่ 365 วัน
2. ตรวจก่อนใช้: `SLIPS_READ_TOKEN=<ใหม่> SLIPS_ANON_KEY=… SLIPS_S3_REGION=… scripts/backup/slips-probe.sh` = PASS ทุกข้อ
3. GitHub → Settings → Environments → `backup-production` (หรือ `staging`) → อัปเดต secret `SLIPS_READ_TOKEN`
4. Actions → Backup Database → Run workflow `target=production` (จาก `develop`) → เขียว → issue ปิดเอง
5. token เก่าใช้ต่อได้จนหมดอายุ (ยกเลิกก่อนกำหนดไม่ได้นอกจากหมุน JWT secret ทั้ง project) — ถ้า token รั่ว: ลบ `grant slip_reader to authenticator`
   ชั่วคราว (token ทุกตัวของ role นี้ใช้ไม่ได้ทันที) แล้วค่อยออกใหม่

## Tests

### Business rule tests

- **Rule A — อ่านอย่างเดียว เฉพาะ 2 bucket** (`scripts/backup/slipReader.docker-spec.ts`, Postgres 17 + schema `storage` แบบ Supabase ที่มี policy `to public`
  ของ avatars ค้างอยู่): `sees only the two slip buckets`, `bucket listing shows only the two slip buckets despite a "list all buckets" policy`,
  `cannot upload/overwrite/delete/truncate/create a bucket/drop the policy`, `cannot log in directly` — mutation: ลบ policy restrictive → แดง 2 ข้อ
- **Rule A บน Storage จริง** (`slips-probe.sh`): ทดสอบใน `slipsBackup.docker-spec.ts` ว่า probe **จับ** credential ที่อ่าน bucket อื่น/เขียนได้ (moto) และลบไฟล์ทดลองทิ้ง
  — ฝั่งผ่านพิสูจน์บน staging
- **Rule B — backup ไม่ครบต้องล้ม:** `copies every file of slips and platFormSlip (and nothing from other buckets)`, `fails naming the bucket when a listed
  file was not copied`, `fails when a bucket has files but nothing was copied`, `fails when platFormSlip does not exist / is not visible`
- **Rule C — ถอดแล้วไฟล์ตรง:** `passes an untouched backup`, `fails when one file differs from the manifest sha256`, `fails when a file is missing`,
  `fails with the wrong key`
- **Rule E — token ต้องเป็น slip_reader** (`scripts/backup/slipsBackup.spec.ts`): ปฏิเสธ service_role/anon/authenticated, token ไม่ใช่ JWT/ไม่มี exp/ref ผิด;
  mint ได้ HS256 ที่ลายเซ็นถูก claim ครบ, ไม่พิมพ์ secret, ปฏิเสธ ref ผิด/secret สั้น/อายุ > 366 หรือ 0 วัน
- **Rule F — token หมดอายุต้องไม่เงียบ:** `fails loudly once the token has expired` (ชี้วิธีต่ออายุ), `token-expiring body is kind, date, run link and the renew doc`,
  workflow ตรวจ token ก่อน copy และส่ง `token_days_left` ให้ notify
- **Rule G — ผล 2 job ตัดสินแจ้งเตือน:** ตารางด้านบนครบทุกแถว (10 กรณี) + `closes alerts only when both jobs succeeded and the token has more than 30 days left`
- **Rule H — ไม่ถือสิทธิ์เกินจำเป็น** (`architecture/backupWorkflow.spec.ts`): job slips อ่านแค่ secret `SLIPS_ANON_KEY`/`SLIPS_READ_TOKEN`, ไม่มี endpoint override/S3 key
- **Rule I — อัปโหลดแค่ไฟล์เข้ารหัส:** `age` → `rm -rf "$RUNNER_TEMP/slips"` → upload `.tar.age`

### Wiring/plumbing tests

- job backup + slips ใช้ environment expression เดียวกัน; notify `needs: [backup, slips]` ส่งผล/วันที่เหลือเข้า `backup-notify.sh`; job slips เขียน issue ไม่ได้;
  notify ส่ง `GH_TOKEN`/`RUN_URL` ถูก

## Verification

- ✅ `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:backup` (Postgres + moto ใน Docker), `pnpm build`
- ⏳ [user] "ตรวจบน staging ก่อน" ข้อ 1-6
