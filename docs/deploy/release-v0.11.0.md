# Release v0.11.0 — ขอบเขตและลำดับ

> **สถานะ:** ดราฟต์ — ยังไม่ได้ deploy (2026-12-12) — runbook การ deploy อยู่หัวข้อ "Runbook" ท้ายไฟล์
> **ผล deploy จริง (owner กรอก):** deploy เมื่อ ____-__-__ __:__ น. · ผล: ☐ smoke ผ่านทั้งหมด ☐ rollback (เหตุผล: ______________)
> **กติกา:** release นี้มีเฉพาะงานในตารางขอบเขตเท่านั้น — งานอื่นที่เจอระหว่างทางลง `docs/backlog/backlog.md` ไม่เข้า v0.11.0
> **เลขเวอร์ชัน:** `auto-tag.yml` (mathieudutour/github-tag-action, conventional commits: `feat` → minor, `fix` → patch, default patch) —
> `v0.10.0..develop` มี commit `feat` → tag ถัดไป = **`v0.11.0`** (commit ที่ตัดสิน: `7d138c3` `ff8e2e1` K9-1 · `eb1e132` `c123c91` K9-2 ·
> `bccc3cf` `b6235f0` K9-3 · `6717090` K17 — ไม่มี `BREAKING CHANGE`/`!` จึงไม่ขึ้น major) · `origin/main..develop` = 26 commit ชุดเดียวกัน
> (`v0.10.0` อยู่บน `main` แล้ว)

## ขอบเขต (เรียงตามลำดับที่ทำ) — ทุกอย่างที่อยู่ใน release นี้

| # | งาน | ประเภท | เอกสาร | สถานะ |
|---|---|---|---|---|
| 1 | **K9-1: ข้ามขั้นช่องทางชำระเงิน** — ปุ่ม "ข้ามไปก่อน ใส่ทีหลังได้" บน `/settings/payment-methods` ระหว่างตั้งค่าครั้งแรก; ขั้นนี้เสร็จเมื่อ "เคยมีช่องทาง" หรือ "ข้ามไว้" — ตารางใหม่ `billing.PaymentSetupSetting` (migration `20261208090000_payment_setup_setting`) | feature (onboarding / billing) | `docs/keen/K9-1-RESULT.md`, `docs/keen/k9-onboarding-skip-payment-plan.md` | ✅ ใน `develop` (`7d138c3`, `ff8e2e1`, `940f01b`, `404afe4`) |
| 2 | **K9-2: บิลของหอที่ไม่มีช่องทางชำระเงิน** — กล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" + ชื่อหอ + เบอร์ บนใบแจ้งหนี้ผู้เช่า (รูปแชร์ + พิมพ์), placeholder ฝั่งเจ้าของ, ตัดบรรทัดในรูปแชร์ด้วยโค้ด (`imageTextLines.ts`) | feature (billing) | `docs/keen/K9-2-RESULT.md` | ✅ ใน `develop` (`eb1e132`, `c123c91`, `4e82df2`, `8920699`) |
| 3 | **K9-3: แจ้งเตือนเมื่อไม่มีช่องทางรับเงิน** — แบนเนอร์บนแดชบอร์ด, alert บน `/billing`, บรรทัดเตือนใน "เผยแพร่ทั้งหมด" (ไม่บล็อกอะไร) + prod-like Rule R2 (ข้ามแล้ว reload ข้าม 2 replica ไม่กลับหน้าตั้งค่า) | feature (dashboard / billing) | `docs/keen/K9-3-RESULT.md` | ✅ ใน `develop` (`bccc3cf`, `b6235f0`, `af3338a`, `46146fa`) |
| 4 | **K16: แถวในรายการหายบนมือถือ** — ตาราง payment-methods / common-expenses แสดงบนจอมือถือ + architecture guard ตารางที่ซ่อนบนมือถือต้องมีรายการมือถือ | bug fix (UI) | `docs/fix/ui/mobile-list-rows-hidden.md` | ✅ ใน `develop` (`9e485fb`, `86702d4`, `b6ada91`, `9d4336d`) |
| 5 | **K17: หน้าช่องทางชำระเงินบนมือถือ** — การ์ดต่อช่องทาง, empty state, ไอคอนเพิ่ม, ลิงก์ "จัดการพื้นที่ทำงานทั้งหมด" เหลือเฉพาะ onboarding shell | feature (settings UI) | `docs/feature/settings/k17-payment-methods-mobile.md` | ✅ ใน `develop` (`6717090`, `f8cc317`, `ce06926`, `548208a`) |
| 6 | **K13: tenant หมดอายุลดการใช้งานได้** — ลบห้อง/หอ/สมาชิกได้ระหว่างหมดอายุ, การ์ดแผนที่ถูกกว่าแต่เกินโควตาขึ้น `OVER_QUOTA`, ข้อความแจ้งหมดอายุใหม่ — BR-37 (ต่ออายุ) คงเดิม | bug fix (tenant / auth) | `docs/fix/tenant/k13-renew-over-quota.md`, `docs/keen/K13-RESULT.md` | ✅ ใน `develop` (`a0f954c`, `4dc7dd1`, `3868a3b`, `aaa4480`) |
| 7 | **K20: ReplicaTracker ของ prod-like นับ replica ทุก hop ใน redirect chain** — test เท่านั้น ไม่มีโค้ดแอป | test infra | `docs/fix/e2e/prodlike-replica-tracker-redirects.md`, `docs/keen/K20-RESULT.md` | ⚠️ commit แล้วบน `fix/e2e/prodlike-replica-tracker-redirects` (`8ba0d5f`, `7ff0ba3`) **ยังไม่เข้า `develop`** — ต้อง rebase-merge ก่อน gate ข้อ 0 (ไม่งั้น onboarding Rule R2 ล้มที่ warm-up) |
| 8 | **Restore test: ตัวเลือก PII / `SHOW_PII`, role script ที่ใช้ได้กับ Supabase, บันทึกที่มาของ backup ใน manifest** — ⚠️ **ไม่อยู่ในรายการที่สั่ง** แต่อยู่บน `develop` จริงและจะออกไปพร้อม release นี้ (ไม่อยู่ใน image — script/Makefile บนเครื่องเรา) | ops (backup) | `docs/ops/backup-restore.md`, `docs/deploy/backup-setup-checklist.md` | ✅ ใน `develop` (`aa49177`, `3b6adfe`) — owner ยืนยันว่ารวมใน v0.11.0 |

## หมายเหตุต่อข้อ

- **ข้อ 1 — migration เพิ่มอย่างเดียว:** `prisma/migrations/20261208090000_payment_setup_setting/migration.sql` มีแค่ `CREATE TABLE "billing"."PaymentSetupSetting"`
  (PK `workSpaceId`) — ไม่ drop/alter ตาราง/คอลัมน์เดิม ไม่ backfill (ไม่มีแถว = ไม่ได้ข้าม) · เป็น migration ใหม่ไฟล์เดียวตั้งแต่ `v0.10.0` ·
  0.10.0 ไม่รู้จักตารางนี้ → รัน migration ก่อนเปลี่ยน image ได้ (กติกา "เพิ่มก่อน ลบทีหลัง")
- **cache:** ไม่เพิ่ม — diff `v0.10.0..develop` ไม่มี `unstable_cache`/`revalidateTag`/`updateTag`/`'use cache'` ใหม่ และ `architecture/nextCache.ts` ไม่เปลี่ยน ·
  ใช้ `revalidatePath` เท่านั้น · แบนเนอร์/alert อ่าน checklist และช่องทางชำระเงินจาก DB ทุก request (K9-3) — ทั้ง 2 replica ตอบตรงกัน
- **`docker-compose.yml` / `deploy/` / `Dockerfile`:** ไม่เปลี่ยนตั้งแต่ `v0.10.0` (`git diff --stat v0.10.0 develop` ว่าง) → **ไม่ต้อง scp ไฟล์ใดๆ ขึ้น VPS** ·
  `Makefile` ที่ root เปลี่ยน (ข้อ 8, target `restore-test`) แต่ใช้บนเครื่องเรา ไม่ได้อยู่บน VPS
- **`scripts/backup/**` เปลี่ยน** (ข้อ 8: `restore-test.sh`, `restore-test-cli.ts`, `restoreTest.ts`, `makeVars.spec.ts`, `restore-test.docker-spec.ts`) →
  **`pnpm test:backup` บังคับ** ใน gate ข้อ 0 (production-runbook "Release ครั้งถัดไป" ข้อ 0)
- **ข้อ 7** ไม่แตะโค้ด production — แต่ gate ข้อ 0 พึ่งมัน

## ไม่อยู่ใน release นี้ (ตั้งใจ)

| งาน | ที่อยู่ |
|---|---|
| **K14:** จำหอที่ใช้ล่าสุดตอน login | พักไว้จนกว่าจะมีลูกค้า Growth/Pro |
| **K15:** E2E plan-purchase ล้ม | **ปิดแล้ว** — ล้มเพราะ tenant E2E อยู่บนแผนที่ซื้อไม่ได้ แก้ที่ข้อมูล dev (ย้าย tenant ไป Starter) ไม่มีการแก้โค้ด |
| **K18**, **K19** | backlog |
| K13 follow-up: เตือนก่อน trial หมดเมื่อเกินโควตา | backlog |
| K13 follow-up: ยืนยันก่อนลบห้องที่มีบิลหรือผู้เช่า | backlog |
| K13 follow-up: แผน B (บล็อกการต่ออายุเมื่อเกินโควตา) | พักไว้ — BR-37 คงเดิม |
| K13 follow-up: SQL Q1 (อ่านอย่างเดียว) บน prod นับ tenant ที่เกินโควตา | owner รันหลัง release — query ใน `docs/fix/tenant/k13-renew-over-quota.md` |

ทุกอย่างที่ไม่อยู่ในตารางขอบเขต — จดลง backlog พร้อมที่มา แล้วทำต่อในงานเดิม

---

# Runbook — deploy v0.11.0

> ⛔ **ไม่ deploy หลัง 20:00** — ถ้ายังไม่เริ่มขั้น 4 (VPS) ภายใน 19:30 ให้หยุดที่ staging แล้วทำต่อวันถัดไป
> prod ตอนเริ่ม: `0.10.0` (revision `4991ec0…`)
> **มี migration** — `20261208090000_payment_setup_setting` (CREATE TABLE อย่างเดียว) → รัน Migrate Staging (ขั้น 1) และ Migrate Production (ขั้น 3) **ก่อนเปลี่ยน image**
> `docker-compose.yml` / `deploy/` / `Dockerfile` ไม่เปลี่ยนตั้งแต่ v0.10.0 → **ไม่ต้อง scp ไฟล์ใดๆ ขึ้น VPS**
> 📍 = รันที่ไหน: **[เครื่องเรา]** / **[VPS]** / **[GitHub]** / **[Browser]**

## 1. ขั้นตอน

### 0) ก่อนเริ่ม — 📍 [เครื่องเรา]
```bash
# merge K20 (ข้อ 7) เข้า develop ก่อน แล้ว checkout develop
caffeinate -i make e2e-prodlike                # release gate — ผ่าน 16/16 ล่าสุด 2026-12-12 กับ K20 ใน working tree — รันซ้ำบน develop หลัง merge K20
pnpm test:backup                               # บังคับ — release นี้แตะ scripts/backup/ + target restore-test (ข้อ 8) — ต้องเปิด Docker
```
- ไม่ผ่านอย่างใดอย่างหนึ่ง = ไม่ release

### 1) Staging + merge — 📍 [เครื่องเรา] → [GitHub]
```bash
git checkout develop && git pull
git push origin develop:staging
```
- [GitHub] **มี migration:** Actions → **Migrate Staging Database** → `status` (ต้องเห็น `20261208090000_payment_setup_setting` ค้าง) → `deploy`
- UAT บน staging (แบบย่อของ smoke ข้อ 2):
  - หอทดสอบใหม่: ข้ามขั้นช่องทางชำระเงิน → ออกบิล → มุมมองผู้เช่ามีกล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" + เบอร์ · แบนเนอร์แดชบอร์ด + alert `/billing`
  - หอที่มีช่องทางชำระเงิน: ไม่มีแบนเนอร์เหลือง บิลเหมือนเดิม
  - `/settings/payment-methods` และรายการ K16 บนจอมือถือ
  - tenant ทดสอบที่หมดอายุ: ลบห้องได้ ข้อความแจ้งใหม่ (ข้อ 6) — **ตรวจบน staging** ถ้าทำบน prod อย่างปลอดภัยไม่ได้
```bash
gh pr create --base main --head staging --title "Release v0.11.0" --body "Skip the payment setup step with pay-the-owner invoices and payment alerts, mobile payment-methods and list rows, expired tenants can delete to get within quota, prod-like replica tracker fix, restore-test PII options"
```
- [GitHub] merge ด้วย **"Create a merge commit"** (**ห้าม squash**) → Auto Tag สร้าง `v0.11.0` → **approve** job `build-and-push`
```bash
git fetch --tags && git tag --sort=-v:refname | head -1     # ต้องได้ v0.11.0 (ถ้าเป็นเลขอื่น ใช้เลขนั้นแทนทุกที่)
git rev-list -n1 v0.11.0                                    # จด revision ไว้ตรวจขั้น 4: ____________
```

### 2) Backup prod — 📍 [เครื่องเรา] (เปิด Docker Desktop ก่อน)
มี migration — เก็บจุดย้อนกลับก่อนรัน migration:
```bash
make backup ENV=prod                           # ยืนยัน y → บรรทัด [data-ops] ต้องบอก app v0.10.0 @ 4991ec0
```
- ล้ม = หยุด ห้าม migrate/deploy
- **`make restore-test` ไม่บังคับรอบนี้** — `production-runbook.md` บังคับถอดไฟล์ `.age` ตรวจ (`make restore-test`) เฉพาะ**ก่อน `APPLY=1` ของสคริปต์ข้อมูลบน prod**
  ("Data scripts") ส่วน release ที่มี schema migration ต้องการแค่ backup (ขั้น 1 ของ runbook) · migration นี้เพิ่มตารางอย่างเดียว — ถ้ามีเวลา รันได้ (แนะนำ เพราะข้อ 8
  เพิ่งเปลี่ยน restore-test)

### 3) Migrate prod — 📍 [GitHub] (**ก่อนเปลี่ยน image**)
- Actions → **Migrate Production Database** → `ref` = `v0.11.0`, `mode` = `status` → บรรทัด `Datasource "db": … at "<host>"` ต้องเป็น project production
  และเห็น `20261208090000_payment_setup_setting` ค้าง (ตัวเดียว)
- รันซ้ำ `mode` = `deploy` + `confirm` = `migrate production` → approve environment `production` → เขียว (`migrate diff --exit-code` ผ่าน)
- 0.10.0 ยังรันอยู่ระหว่างนี้ — ไม่รู้จักตารางใหม่ จึงไม่กระทบ

### 4) Deploy 0.11.0 — 📍 [VPS] (ทีละ replica)
```bash
ssh deploy@<vps>
cd ~/deployment
docker pull ghcr.io/yondaimae/codenormal-dorm:0.11.0
docker pull ghcr.io/yondaimae/codenormal-dorm:0.10.0     # image สำหรับ rollback ให้อยู่บนเครื่อง
cp .env .env.bak-0.10.0
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.11.0#' .env
grep '^IMAGE=' .env                                        # ...:0.11.0
make check
make release                                               # web-1 healthy → web-2
make version                                               # web-1/web-2: VERSION 0.11.0 + revision จากขั้น 1
make smoke                                                 # /signin 200, /api/cron/* 404
```

## 2. Smoke — 📍 [Browser] บัญชีทดสอบบน prod (ไม่ผ่าน = rollback ข้อ 3)

- [ ] **หอเดิมที่มีช่องทางชำระเงิน:** แดชบอร์ดและ `/billing` **ไม่มี**แบนเนอร์/alert เหลือง · บิลที่มีอยู่ (ยอด, QR/บัญชีบนใบแจ้งหนี้ผู้เช่า) เหมือนก่อน release
- [ ] **หอใหม่ (สมัครใหม่บน prod):** สมัครด้วยอีเมลใหม่ที่ไม่เคยใช้ → ยืนยันอีเมล → ได้ FreeTrial → onboarding จนถึงขั้นช่องทางชำระเงิน →
  "ข้ามไปก่อน ใส่ทีหลังได้" → เข้าแดชบอร์ด → จดมิเตอร์/ออกบิล → มุมมองผู้เช่า
  (**ห้าม**ใช้วิธีเพิ่มหอในบัญชีเดิม — โควตาหออาจบล็อก และไม่ใช่ flow ของลูกค้าใหม่จริง) จดอีเมลที่ใช้: ____________
  มีกล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" + ชื่อหอ + "โทร …" · รูปแชร์: ข้อความในกล่องไม่ล้นขอบ (ชื่อหอขึ้นบรรทัดใหม่อยู่ในกล่อง)
- [ ] **แจ้งเตือน (หอเดียวกัน):** แดชบอร์ดมีแบนเนอร์ "ยังไม่ได้ใส่ข้อมูลรับเงิน" · `/billing` มี alert และ dialog "เผยแพร่ทั้งหมด" มีบรรทัดเตือน (ยังเผยแพร่ได้)
- [ ] **2 replica:** reload `/meter-record` 5 ครั้ง → **ไม่**กลับไปหน้าตั้งค่าเลยสักครั้ง
- [ ] **ช่องทางชำระเงินบนมือถือ (K17):** DevTools ความกว้าง 375px → `/settings/payment-methods` แสดงเป็นการ์ด (หอที่ไม่มีช่องทาง = empty state + ปุ่มเพิ่มปุ่มเดียว) ไม่เลื่อนข้าง
- [ ] **รายการบนมือถือ (K16):** 375px → `/settings/common-expenses` (และ payment-methods) เห็นแถวครบ
- [ ] **แผน / หมดอายุ (K13):** `/settings/plan` เปิดได้ การ์ดแผนแสดงปกติ · ข้อความแจ้งหมดอายุ "คุณยังดูข้อมูลและลบห้อง หอ หรือผู้ใช้ได้…" — ตรวจบน prod
  **เฉพาะ**เมื่อทำ tenant ทดสอบให้หมดอายุได้อย่างปลอดภัย ไม่งั้นบันทึกว่า "ตรวจบน staging แล้ว (ขั้น 1)" ☐ prod ☐ staging
- [ ] **เวอร์ชัน:** หน้าที่แสดงเวอร์ชัน (login แล้ว) = `v0.11.0`
- [ ] **เก็บกวาด:** ลบหอของบัญชีทดสอบที่สมัครในข้อ 2 จากในแอป (ลบห้อง/บิลตามที่แอปอนุญาต แล้วลบหอ) · **บัญชีทดสอบและ tenant ของมันยังค้างอยู่บน prod**
  (FreeTrial ที่หมดเอง ไม่มีค่าใช้จ่าย) — จดอีเมลไว้ข้างบนเพื่อแยกออกจากลูกค้าจริงในรายงาน/SQL Q1

ผ่านทั้งหมด → 📍 [VPS] `make prune` · 📍 [เครื่องเรา] `rm -rf backups/prod-<ts>`

## 3. Rollback ไป 0.10.0 — 📍 [VPS]

```bash
cd ~/deployment
sed -i 's#^IMAGE=.*#IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.10.0#' .env
grep '^IMAGE=' .env                                        # ...:0.10.0
make check
make release
make version                                               # web-1/web-2: 0.10.0 / 4991ec0…
```

- **ไม่ต้องย้อน DB** — migration แค่เพิ่มตาราง `billing.PaymentSetupSetting`; 0.10.0 ไม่อ่านไม่เขียนตารางนี้ จึงทำงานกับ schema ใหม่ได้ตามเดิม
  (ห้ามลบตาราง — roll forward จะใช้แถวที่บันทึกไว้ต่อ)
- ระหว่างอยู่ 0.10.0:
  - หอที่**ข้าม**ขั้นช่องทางชำระเงินไว้จะถูกพากลับหน้าตั้งค่าอีกครั้งจนกว่าจะใส่ช่องทาง (0.10.0 ไม่รู้จักการข้าม)
  - tenant ที่หมดอายุ**ลบห้อง/หอ/สมาชิกไม่ได้**อีก
  - ไม่มีกล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง"/แบนเนอร์ และหน้ามือถือกลับเป็นแบบเดิม
- `make restore-test`/script backup (ข้อ 8) อยู่บนเครื่องเรา ไม่ผูกกับ image — rollback image ไม่กระทบ

## 4. หลัง release

```bash
git checkout develop && git pull origin main   # fast-forward เสมอ (main = staging + merge commit)
```
- แจ้ง **Keel** ว่า v0.11.0 ขึ้น prod แล้ว (ข้ามขั้นช่องทางชำระเงินได้ / บิลชำระกับผู้ดูแลหอ / หน้ามือถือ / tenant หมดอายุลบข้อมูลได้)
- owner: SQL Q1 (อ่านอย่างเดียว) บน prod นับ tenant ที่เกินโควตา — `docs/fix/tenant/k13-renew-over-quota.md`
- งานถัดไป: **K12** — ตรวจ tour ก่อนเริ่มลงโฆษณา
