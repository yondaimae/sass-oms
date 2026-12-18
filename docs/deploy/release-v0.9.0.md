# Release v0.9.0 — runbook

> ขอบเขต: ใบเสร็จค่าแผน (`2a07c3f`) + ข้อกำหนดการใช้งานข้อ 6/7 (`6ebc8f9`) + fix โลโก้/รูปโปรไฟล์ (`docs/fix/storage/client-supplied-logo-avatar-url.md`)
> prod ตอนเริ่ม: `0.8.0` (revision `fb25647…`) — migration ใหม่ 1 ตัว: `20261121090000_plan_purchase_receipt`
> `docker-compose.yml` / `deploy/` / `Dockerfile` ไม่เปลี่ยนตั้งแต่ v0.8.0 → **ไม่ต้อง scp ไฟล์ใดๆ ขึ้น VPS**
> 📍 = รันที่ไหน: **[เครื่องเรา]** / **[VPS]** / **[GitHub]** / **[Browser]**

## 1. Migration เข้ากันได้กับ 0.8.0 (migrate ก่อน deploy ได้)

| สิ่งที่ migration ทำ | ผลกับ 0.8.0 ที่รันอยู่ |
|---|---|
| `PlatformPaymentSetting` + 5 คอลัมน์ `seller*` (nullable, ไม่มี default) | ไม่กระทบ — client ของ 0.8.0 ไม่ select/เขียนคอลัมน์ที่ไม่รู้จัก, แถวเดิมได้ `NULL` (metadata-only ไม่ rewrite ตาราง) |
| `TenantPlanPurchase` + `periodStart`/`periodEnd` (nullable) | ไม่กระทบ — แต่ใบที่ 0.8.0 อนุมัติหลัง migrate จะไม่มีช่วงวันที่/ใบเสร็จ (เหมือนใบเก่าตาม D2) → **อย่าอนุมัติใบสั่งซื้อระหว่าง migrate กับ deploy** |
| ตารางใหม่ `PlanPurchaseReceipt`, `PlanReceiptCounter` (+ seed 1 แถว), index, partial unique index | ตารางใหม่ล้วน 0.8.0 ไม่รู้จัก |
| FK `PlanPurchaseReceipt.purchaseId → TenantPlanPurchase` `ON DELETE RESTRICT` | ข้อจำกัดใหม่ข้อเดียวที่ผูกกับตารางเดิม: ห้าม hard-delete ใบสั่งซื้อ (หรือ tenant ที่ cascade ลงมา) **ที่มีใบเสร็จแล้ว** — ตอน migrate ยังไม่มีใบเสร็จสักใบ และไม่มีโค้ด prod ที่ hard-delete (มีแค่ `reset-staging-data.ts` บน staging ซึ่ง TRUNCATE ตารางใบเสร็จด้วย) |
| trigger `PlanPurchaseReceipt_immutable` + function `tenant.plan_purchase_receipt_immutable()` | ผูก `BEFORE UPDATE OR DELETE ON "tenant"."PlanPurchaseReceipt"` **ตารางเดียว** — ไม่แตะตารางเดิม |

ตรวจบน dev แล้ว: `migrate status` = up to date, `migrate diff --exit-code` = "No difference detected" (partial index/trigger ไม่ทำให้ขั้นตรวจของ workflow fail)

## 2. ขั้นตอน

### 0) ก่อนเริ่ม — 📍 [เครื่องเรา]
```bash
make e2e-prodlike                              # release gate — ผ่านแล้วกับ working tree ของ fix โลโก้ (2026-11-23) ข้ามได้ถ้า commit ตรงกัน
```

### 1) Staging + merge — 📍 [เครื่องเรา] → [GitHub]
```bash
git checkout develop && git pull
git push origin develop:staging
```
- [GitHub] Actions → **Migrate Staging Database** → `mode=status` → `mode=deploy`, confirm `migrate staging` → UAT บน staging (smoke ข้อ 3 แบบย่อ)
```bash
gh pr create --base main --head staging --title "Release v0.9.0" --body "Plan-purchase receipts, terms sections 6-7 (net price, refunds), logo/avatar URL fix"
```
- [GitHub] merge ด้วย **"Create a merge commit"** → Auto Tag สร้าง `v0.9.0` → **approve** job `build-and-push`
```bash
git fetch --tags && git tag --sort=-v:refname | head -1     # ต้องได้ v0.9.0 (ถ้าเป็นเลขอื่น ใช้เลขนั้นแทนทุกที่)
git rev-list -n1 v0.9.0                                     # จด revision ไว้ตรวจขั้น 4
```

### 2) Backup prod — 📍 [เครื่องเรา] (เปิด Docker Desktop ก่อน, ต้องทำ**ก่อน**ขั้น 3)
```bash
make backup ENV=prod                           # ยืนยัน y → backups/prod-<ts>/backup.tar.age + manifest.txt
```
- บรรทัด `[data-ops]` ต้องบอก `app v0.8.0 @ fb25647` (อ่านจาก VPS ผ่าน `DEPLOY_SSH` ใน `.env.prod`) — ssh ไม่ได้แล้วถูกถามเวอร์ชัน ตอบ `v0.8.0`
- ล้ม (count/checksum ไม่ตรง) = ไม่มีไฟล์ถูกเก็บ → **หยุด ห้าม migrate**

ตรวจว่าถอด + restore ได้จริง (บังคับก่อนเขียน prod — ดู `docs/ops/backup-restore.md`):
```bash
git fetch --tags origin                        # ต้องมี tag v0.8.0 ในเครื่อง (restore-test เทียบ migration กับเวอร์ชันนั้น)
make restore-test                              # copy private key จาก password manager ("Dorm backup key (age)") ไว้ใน clipboard ก่อน
```
| คำถาม | ตอบ |
|---|---|
| `Pick [1]` | Enter (backup ที่เพิ่งทำ = ใหม่สุด) |
| `This backup is from prod v0.8.0 @ fb25647 (20261031090000_…). Correct?` | `Y` — ถ้าไม่ใช่ v0.8.0 / migration ล่าสุดไม่ใช่ตัวก่อน `20261121090000_plan_purchase_receipt` = backup ผิดตัวหรือ migrate ไปแล้ว → หยุด |
| `Paste the age secret key` | วาง (ไม่แสดงตัวอักษร, ไม่ลง disk) |
| `Check PII decryption too?` | `y` (ใช้ key จาก `.env.prod`) |
| `Keep the restored DB for inspection?` | `N` |

ต้องจบด้วยผลผ่าน (จำนวนแถว + checksum ทุกตาราง + migration ตรง) — FAIL ใดๆ / key ถอดไม่ได้ → **หยุด ห้าม migrate** ตรวจว่า `BACKUP_AGE_RECIPIENT` ตรงกับ
private key (`age-keygen -y`) ตาม "Backup ก่อนเขียนข้อมูล" ใน `production-runbook.md`

### 3) Migrate prod — 📍 [GitHub] (ยังรัน 0.8.0 อยู่)
Prisma ไม่มี dry-run ของ `migrate deploy` — preview = `status` + อ่าน SQL:
```bash
# [เครื่องเรา] SQL ที่จะรัน (ทั้งไฟล์)
git show v0.9.0:prisma/migrations/20261121090000_plan_purchase_receipt/migration.sql
```
- Actions → **Migrate Production Database** → `ref=v0.9.0`, `mode=status` → log "Migration status (before)": host = project production และค้าง **1** migration (`20261121090000_plan_purchase_receipt`)
- รันซ้ำ: `ref=v0.9.0`, `mode=deploy`, confirm `migrate production` → ต้องจบด้วย "No difference detected"
- ⚠️ ตั้งแต่ตอนนี้จนจบขั้น 5: **ไม่อนุมัติใบสั่งซื้อ** (0.8.0 อนุมัติ = ไม่มีใบเสร็จ; 0.9.0 ก่อนกรอกผู้ขาย = อนุมัติไม่ผ่าน `SellerProfileIncompleteError`) — ลูกค้ายังสั่งซื้อ/แนบสลิปได้ตามปกติ

### 4) Deploy 0.9.0 — 📍 [VPS] (ทีละ replica, แบบเดียวกับ v0.8.0)
```bash
ssh deploy@<vps>
cd ~/deployment
docker pull ghcr.io/yondaimae/codenormal-dorm:0.9.0
docker pull ghcr.io/yondaimae/codenormal-dorm:0.8.0      # image สำหรับ rollback ให้อยู่บนเครื่อง
cp .env .env.bak-0.8.0
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.9.0#' .env
grep '^IMAGE=' .env                                        # ...:0.9.0
make check
make release                                               # web-1 healthy → web-2
make version                                               # web-1/web-2: VERSION 0.9.0 + revision จากขั้น 1
make smoke                                                 # /signin 200, /api/cron/* 404
```

### 5) กรอกข้อมูลผู้ขาย — 📍 [Browser] `https://dorm.codenormal.com/admin/payment-settings`
- กรอก ชื่อแบรนด์, ชื่อตามกฎหมาย, ที่อยู่, และ อีเมล **หรือ** LINE ID อย่างน้อยหนึ่งอย่าง → บันทึก → reload 5 ครั้ง ค่าต้องอยู่ครบ (2 replica)
- ตอนนี้อนุมัติใบสั่งซื้อได้แล้ว

## 3. Smoke — 📍 [Browser] (ไม่ผ่าน = rollback ข้อ 4)

- [ ] **ซื้อแผน:** บัญชีทดสอบ → สั่งซื้อ + แนบสลิป → ขึ้นใน `/admin/plan-purchases`
- [ ] **อนุมัติ:** อนุมัติได้ → หน้า PO แสดงช่วงวันที่ (พ.ศ.) และส่วนผู้ขาย/ผู้ซื้อ
- [ ] **เปิดใบเสร็จ:** `/settings/plan/orders/<id>/receipt` — เลขที่ใบเสร็จ, ผู้ขาย (ตามขั้น 5), ยอด, ช่วงวันที่ถูกต้อง
- [ ] **พิมพ์เป็น PDF:** Print → Save as PDF — 1 หน้า ข้อความไทยครบ ไม่มีเมนู/ปุ่มติดมา
- [ ] **Void + reissue 1 ครั้ง:** `/admin/plan-purchases/<id>/receipts` → void (ใส่เหตุผล) → ออกใบใหม่ → เลขถัดไปต่อเนื่อง, ใบใหม่อ้างถึงใบเดิม, ฝั่งลูกค้าเห็นใบใหม่
- [ ] **ข้อกำหนด:** `/terms` มีข้อ 6 (ราคาสุทธิ) และข้อ 7 (การยกเลิกและการคืนเงิน)
- [ ] **โลโก้/รูปโปรไฟล์:** top bar, `/settings/information`, `/settings/profile`, ใบแจ้งหนี้ — รูปขึ้น; เปลี่ยนโลโก้ 1 ครั้งแล้ว reload 5 ครั้ง ขึ้นรูปใหม่ทุกครั้ง
- [ ] **เวอร์ชัน:** หน้าที่แสดงเวอร์ชัน (login แล้ว) = `v0.9.0`

ผ่านทั้งหมด → 📍 [VPS] `make prune` · 📍 [เครื่องเรา] `rm -rf backups/prod-<ts>` (backup ประจำยังเป็น workflow **Backup Database**)

## 4. Rollback ไป 0.8.0 — 📍 [VPS]

```bash
cd ~/deployment
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.8.0#' .env
grep '^IMAGE=' .env                                        # ...:0.8.0
make check
make release
make version                                               # web-1/web-2: 0.8.0 / fb25647…
```

- **ไม่ต้องมี down step — ห้าม drop อะไร** 0.8.0 ทำงานกับ schema ใหม่ได้ (คอลัมน์ใหม่ nullable, ตารางใหม่ไม่ถูกอ้างถึง) ตามกติกา "เพิ่มก่อน ลบทีหลัง"
- ใบเสร็จที่ออกไปแล้วเป็นเอกสารที่ลูกค้าถือ — ต้องอยู่ต่อ (trigger กันลบอยู่แล้ว) และกลับมาใช้ได้เมื่อ deploy 0.9.0 ใหม่
- ระหว่างอยู่ 0.8.0: **อย่าอนุมัติใบสั่งซื้อ** (จะไม่มีใบเสร็จ/ช่วงวันที่ และออกย้อนหลังไม่ได้) — ให้ใบค้าง PENDING จน roll forward
- migration ทำข้อมูลเสีย (ไม่น่าเกิด — มีแต่การเพิ่ม) → restore จาก backup ขั้น 2 ตาม `production-runbook.md`
