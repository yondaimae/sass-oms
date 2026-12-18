# E2E ซื้อแผนล้ม: สลิปส่งแล้วสถานะไม่เปลี่ยนเป็น "รอตรวจสอบ"

> **Status:** ✅ Implemented + verified 2026-11-19 (branch `fix/billing/plan-purchase-slip-upload`, ยังไม่ commit) — ผลอยู่ที่ "ผลการ verify" ท้ายไฟล์

## บริบท/ปัญหา

อาการ: บน develop `e2e/plan-purchase/planPurchase.e2e-spec.ts` ล้ม 4/4 บน production build — หลังกด "ส่งสลิป" สถานะไม่เปลี่ยนเป็น
"รอตรวจสอบ" และใน trace มี server action ยิงแค่ 1 ตัวแทนที่จะเป็น 2 ตัว — สงสัย commit `0165424` (email fix, อยู่ใน v0.6.1)

### Root cause (trace จากโค้ด + ErrorLog ของ DB dev)

1. ปุ่ม "ส่งสลิป" เรียก action 2 ตัวเรียงกัน — `storageUploadAction` แล้วค่อย `tenantPlanPurchaseSlipAttachAction`
   (`app/(dashboard)/settings/plan/orders/[id]/components/OrderSlipForm.tsx:42-51`) — ถ้า upload คืน error จะ `return uploadRes` ทันที
   attach ไม่ถูกเรียก → **trace เห็น action แค่ตัวเดียว**
2. `StorageUploadOrchestrator.execute()` นับอัปโหลดของผู้ใช้ต่อ bucket ใน 60 นาที แล้ว throw `StorageUploadRateLimitedError`
   (`server/storage/applications/storage-upload/storageUpload.orchestrator.ts:29-31`)
3. limit ของ bucket `platFormSlip` = **10 ครั้ง/ชั่วโมง** (`server/storage/domain/services/storageUploadLimit.service.ts:8`)
4. spec ซื้อแผนอัปโหลดสลิป **2 ครั้งต่อรอบ** (Rule C + Rule E) ด้วยบัญชี `E2E_EMAIL` เดียวกันทุกรอบ และ `restorePurchaseTenant`
   (`e2e/support/planPurchase.ts:66`) ลบแค่ใบสั่งซื้อ — **ไม่ลบแถว `StorageObject` และไฟล์สลิปที่ spec อัปโหลด** แถวจึงสะสมนับ limit ต่อ
5. หลักฐานจาก DB dev (2026-11-19, UTC):
   - `StorageObject` bucket `platFormSlip` ของผู้ใช้ E2E: 10 แถว 13:33:54 → 13:49:26 (5 รอบ × 2 สลิป)
   - `ErrorLog` `StorageUpload` / `error.storage.uploadRateLimited`: 7 ครั้ง 13:49:52 → 13:59:35 = รอบที่ล้มทั้งหมด
6. **reproduce บน prod-like (image จาก develop @ `ec42eb9`, 2 replica)** หลัง window ว่าง: รัน spec ซื้อแผนติดกัน 6 รอบ — รอบ 1–5 ผ่าน
   5/5 (อัปโหลด 10 ครั้ง) **รอบ 6 ล้มที่ Rule C** ด้วยอาการเดียวกับที่รายงาน (`Expected "รอตรวจสอบ" / Received "รอชำระ"`) และ `ErrorLog`
   มี `error.storage.uploadRateLimited` 16:05:50 UTC ตรงกับรอบนั้น

### `0165424` ไม่เกี่ยว

- แก้แค่ `EmailEntity.validateEmail` (regex → `z.email()`) + i18n — ไม่แตะ storage, ฟอร์มสลิป หรือ action ทั้ง 2 ตัว
- อีเมลแจ้งแอดมินถูกส่งหลัง attach สำเร็จ (event) — แต่ในรอบที่ล้ม attach ไม่เคยถูกเรียก จึงไปไม่ถึงโค้ดอีเมลเลย
- ไม่ต้อง bisect: develop ตัวเดียวกันผ่านเมื่อ window ว่าง และล้มเมื่อครบ 10 (ดูข้อ 6) — ตัวแปรคือจำนวนอัปโหลดใน 1 ชม. ไม่ใช่ commit

### Production โดนไหม

ไม่ใช่บั๊กของแอป — limit ทำงานตามที่ออกแบบ (A6, `docs/fix/security/slip-upload-abuse.md`) ลูกค้าจริงแนบสลิป 1 ครั้งต่อใบ (+1 ต่อครั้งที่ถูกตีกลับ)
และเห็น toast ภาษาไทย "อัปโหลดไฟล์บ่อยเกินไป…" ถ้าเกิน — **ลูกค้าจ่ายเงินได้ตามปกติไม่ว่า prod จะเป็นเวอร์ชันไหน** ที่มี limit นี้
**ยืนยันแล้ว (2026-11-19):** prod รัน image `0.6.1` revision `01654244` (label `org.opencontainers.image.version`/`revision`) — โค้ด
ฟอร์มสลิป, action ทั้ง 2 ตัว และ limit ไม่เปลี่ยนระหว่าง `0165424` กับ develop และ develop ผ่าน spec ซื้อแผนครบ 5/5 บน prod-like (รอบแรกที่
window ว่าง) → **prod ไม่โดน**

ปัญหาจริงคือ **E2E ไม่ idempotent**: ใช้โควตาจริงของบัญชีแล้วไม่คืน → รันเกิน 5 รอบ/ชม. (เช่น release gate + rerun) ล้มแบบไม่บอกสาเหตุ
(timeout รอ "รอตรวจสอบ") และทิ้งไฟล์สลิปค้างใน bucket ทุกรอบ

## คำถามจากการ review แผนรอบแรก (2026-11-19)

### Q1 — rate limit ของการอัปโหลดทั้งหมด และสลิปค่าเช่าของผู้เช่า

**limit ของการอัปโหลดในแอปมีที่เดียว** — `StorageUploadOrchestrator` (`server/storage/applications/storage-upload/storageUpload.orchestrator.ts:29-31`)
นับแถว `StorageObject` ของ **ผู้ใช้คนเดียว (actorId) ต่อ bucket** ใน **60 นาทีย้อนหลัง (sliding window)** ค่าอยู่ที่
`server/storage/domain/services/storageUploadLimit.service.ts:6-13`:

| bucket | ใช้กับ (UI ที่เรียก `storageUploadAction`) | limit | window | scope |
|---|---|---|---|---|
| `platFormSlip` | สลิปค่าแผนที่หอพักจ่ายให้แพลตฟอร์ม (`OrderSlipForm.tsx:47`) | **10** | 60 นาที | ต่อผู้ใช้ |
| `slips` | สลิปค่าเช่าที่ผู้เช่าจ่ายเจ้าของหอ — ยืนยันการชำระ (`ConfirmPaymentDialog.tsx:53`) + เปลี่ยนสลิป (`ReplaceSlipDialog.tsx:78`) | **300** | 60 นาที | ต่อผู้ใช้ |
| `workspace` | โลโก้หอพัก (`components/workspace/profileForm.tsx:62`) + QR ช่องทางชำระเงิน (folder `payment-method`) | 20 | 60 นาที | ต่อผู้ใช้ |
| `avatars` | รูปโปรไฟล์ (`components/settings/profileInfoForm.tsx:57`) | 20 | 60 นาที | ต่อผู้ใช้ |
| bucket อื่น | — | 0 (ปฏิเสธ) | — | — |

- **ไม่มี** limit ต่อ workspace, ต่อ tenant หรือรวมทั้งระบบ — และไม่มี rate limit ที่ Caddy (`deploy/Caddyfile`) หรือ Next
- ไม่ใช่ rate limit แต่เป็นเพดานที่เกี่ยวกับการอัปโหลด: ขนาดไฟล์ 10MB (สลิปทั้ง 2 แบบ) / 2MB (โลโก้, QR, avatar) (`storageFileGuard.service.ts:9-15`),
  body ของ server action 12MB (`next.config.mjs`), ช่องทางชำระเงินไม่เกิน 2 ต่อ workspace
- rate limit อื่นในแอปเป็นของ auth (sign-up/sign-in/ส่งอีเมลยืนยันซ้ำ/เปลี่ยนรหัส — `server/auth/domain/services/authRateLimit.service.ts`) ไม่เกี่ยวกับอัปโหลด

**สลิปค่าเช่า ไม่ได้ใช้ limit 10/ชม. ร่วมกับสลิปค่าแผน** — คนละ bucket (`slips`) นับแยก limit **300/ชม.ต่อผู้ใช้**

**Pro (100 ห้อง) บันทึกครบในรอบเดียวได้ไหม — ได้:** quota ห้องนับรวมทั้ง tenant (`RoomCountByTenant`, `prisma/planCatalog.ts:34` Pro = 100 ห้อง)
ไม่ใช่ต่อ workspace → เจ้าของ 1 คนยืนยันการชำระได้มากสุด 100 ใบต่อรอบบิล = 100 อัปโหลด + เผื่อเปลี่ยนสลิปผิดได้อีก 200 ครั้งในชั่วโมงเดียวกัน
และแต่ละ staff มีโควตาของตัวเอง → **ไม่ใช่ launch blocker**

**ข้อเสนอ (รอ user ตัดสินใจ — ยังไม่แก้ค่า):**

- **คง `slips` = 300/ชม.ต่อผู้ใช้** (= 3 × เพดานห้องของแผนใหญ่สุด) และ **ผูกค่านี้กับแผนด้วย test**: `architecture/uploadLimitFitsPlans.spec.ts` —
  `MAX_UPLOADS_PER_WINDOW_BY_BUCKET[slips] >= 2 × max(rooms ของทุกแผนใน planCatalog รวม Reference)` → ถ้าวันหน้าเพิ่มแผน 200+ ห้อง test ล้ม
  บังคับให้ทบทวน limit แทนที่ลูกค้าจะเจอเอง
- คง `platFormSlip` = 10/ชม. — ลูกค้าใช้ 1 ครั้งต่อใบ (+1 ต่อครั้งที่ถูกตีกลับ) และใบค้างได้ทีละใบ

**E2E ที่เสนอ: อัปโหลดสลิปค่าเช่าติดกันจำนวนมาก (เพิ่มเข้า `make e2e-prodlike`)** — ต้องเลือก 1 ทาง:

| | A. workspace 100 ห้องแยก (แนะนำ) | B. เปลี่ยนสลิปซ้ำใน "E2E Billing" |
|---|---|---|
| ทดสอบอะไร | สถานการณ์จริงของ Pro: ยืนยันการชำระ 100 ห้องติดกันผ่าน UI ทั้ง 2 replica | อัปโหลด 100 ครั้งติดกันผ่าน `ReplaceSlipDialog` ใน 2 ห้องเดิม |
| setup | tenant + บัญชี owner E2E ตัวที่ 2 บนแผน Pro + workspace "E2E Bulk Slips" 100 ห้อง ผ่าน seed idempotent `prisma/seed-e2e-bulk-slips.ts` (**user รันเอง**) — เพราะ tenant E2E เดิมอยู่บนแผนที่จำกัด 20 ห้อง | ไม่มี — ใช้ workspace เดิม |
| เตรียมใบแจ้งหนี้ | ทุกรอบ: helper ใน `e2e/support/` reset แล้วสร้างรอบบิล + publish 100 ใบผ่าน prisma (เร็ว ไม่ใช่สิ่งที่ทดสอบ) | ใช้ใบที่ billing spec จ่ายแล้ว |
| assertion | ยืนยันการชำระครบ 100 ใบ, ไม่มี toast error เลย, ทุกใบเป็น "ชำระแล้ว" หลัง reload, `StorageObject` เพิ่ม 100 แถวพอดี | 100 ครั้งสำเร็จ ไม่มี toast error |
| เวลา | ~6–8 นาที (ประเมิน ~4 วินาที/ห้อง กับ DB dev) | ~5 นาที |

ทั้ง 2 ทางต้องมี **cleanup ตาม Q3** (ไม่งั้นจะเจอปัญหาเดียวกับตอนนี้ — 100 อัปโหลด/รอบ กับ limit 300 = รันได้ 3 รอบ/ชม.) และ **guard งบโควตา**
ก่อนเริ่ม (ต้องเหลือ ≥ 100) ไฟล์สลิปแต่ละใบต้องไม่ซ้ำกัน (สร้าง PNG 1×1 สีต่างกันต่อห้อง) เพื่อให้ตรงกับการใช้งานจริง

### Q2 — ลูกค้าเห็นอะไรเมื่อโดน `uploadRateLimited`

**ไม่เงียบ** — ถ่ายจากหน้าใบสั่งซื้อบน prod-like (image จาก develop, 2026-11-19 16:12 UTC) ตอนบัญชี E2E ใช้ครบ 10 ครั้งแล้ว:

![rate-limited slip upload toast](plan-purchase-slip-upload/rate-limited-slip-toast.png)

- toast สีแดง: **"อัปโหลดไฟล์บ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่"** (`messages/locales/th/error/storage.ts:7`) — สถานะใบยังเป็น "รอชำระ" และไฟล์ที่เลือกยังอยู่ในฟอร์ม
- ทางที่ข้อความมาถึง: `StorageUploadRateLimitedError` (429) → `mapErrorToResponse` → `OrderSlipForm` คืน `uploadRes` → `useFormAction` →
  `handleActionResponse` (status ≠ 500 → `ErrorToast`) — สลิปค่าเช่า (`ConfirmPaymentDialog`/`ReplaceSlipDialog`) ใช้ทางเดียวกัน
- จึง **ไม่ต้องแก้ใน branch นี้** — ข้อสังเกตสำหรับตัดสินใจ: "รอสักครู่" อาจหมายถึงสูงสุด 60 นาที ถ้าต้องการบอกเวลาที่ลองใหม่ได้ ทำเป็นงานแยก

### Q3 — cleanup ต้องลบเฉพาะของบัญชี E2E ในรอบนั้น

- `beforeAll` เก็บ **id ของแถว `StorageObject` ที่มีอยู่แล้ว** ของ `(actorId = profile ของ E2E_EMAIL, bucket = platFormSlip)` + เวลาเริ่มรอบ
- `afterAll` เลือกแถวที่จะลบด้วย pure function `selectRunSlipUploads(rows, {actorId, bucket, workSpaceId, preRunIds, runStartedAt})` — ต้องครบทุกข้อ:
  `actorId` ตรง, `bucket` ตรง, path ขึ้นต้น `plan-purchases/<workSpaceId ของ E2E>/`, id **ไม่อยู่ใน** `preRunIds`, `createdAt >= runStartedAt`
- **assertion ก่อนลบ** `assertCleanupScope(selected, {actorId, maxUploads: 2})`: จำนวนแถว ≤ จำนวนอัปโหลดที่ spec ทำจริง และทุกแถวเป็นของ actor นี้ —
  ไม่ผ่าน = throw และ **ไม่ลบอะไรเลย** (เช่น มีคนใช้บัญชี E2E อัปโหลดเองระหว่างรัน)
- ลบไฟล์ด้วย `supabaseAdmin.storage.from(bucket).remove(paths)` แล้วลบแถวด้วย `deleteMany({where: {id: {in: ids}, actorId}})` (scope ซ้ำใน where)
- spec bulk ของ Q1 ใช้ helper เดียวกัน (`bucket = slips`, `maxUploads = 100`)

### Q4 — อัปโหลดที่ล้มนับเข้า limit ไหม (รายงานเท่านั้น)

นับเฉพาะแถว `StorageObject` ซึ่งถูกบันทึก **หลังไฟล์ขึ้น storage สำเร็จแล้วเท่านั้น** (`storageUpload.orchestrator.ts:35-43`):

| กรณี | นับไหม | เหตุผล |
|---|---|---|
| ชนิดไฟล์ไม่ใช่รูป | ไม่นับ | `assertUploadableImage` throw ก่อนนับ/อัปโหลด (บรรทัด 25) |
| ไฟล์ใหญ่เกิน | ไม่นับ | ฟอร์มกันก่อนส่ง (`validateFileSize`); ถ้าหลุดมา server throw ที่จุดเดียวกัน; เกิน 12MB Next ปฏิเสธก่อนถึง action |
| โดน rate limit | ไม่นับ | throw ก่อนอัปโหลด |
| Supabase storage ล้ม | ไม่นับ | `upload` throw ก่อน `record` |
| บันทึกแถวล้ม | ไม่นับ | ลบไฟล์ทิ้ง ไม่มีแถว |
| network หลุดก่อน request ถึง server | ไม่นับ | ไม่มีอะไรเกิดฝั่ง server |
| network หลุดหลัง server อัปโหลดเสร็จ | **นับ** | แถวถูกบันทึกแล้ว (ไฟล์ไม่ถูก claim → job เก็บกวาดลบทีหลัง) |
| สลิปค่าแผน: อัปโหลดสำเร็จแต่แนบเข้าใบไม่สำเร็จ | ไม่นับ | orchestrator ลบไฟล์ที่ไม่มีใบอ้างถึง → `deleteByPath` ลบแถวด้วย (`tenantPlanPurchaseSlipAttach.orchestrator.ts:50-61`) |
| สลิปค่าเช่า: อัปโหลดสำเร็จแต่ `slipCreateAction`/`invoiceMarkPaidAction` ล้ม | **นับ** | ไม่มีการลบไฟล์คืน (แถวค้างจน job เก็บกวาด) — กับ limit 300 ไม่มีผลจริง |

### Q5 — เวอร์ชันของ release

ตอนนี้: CI push tag `X.Y.Z`, `X.Y`, `sha-xxxxxxx` และ **`latest`** (`.github/workflows/docker-image.yml:92-96`); `make check` แค่ **warning** เมื่อ
`IMAGE` เป็น `:latest`/`:sha-*` (`deploy/Makefile:82`); `make version` แสดงชื่อ image ตามที่ compose ระบุ (`deploy/Makefile:111-112`) — prod จึง
แสดง `:latest` ทั้งที่จริงคือ `0.6.1`

แก้ (อยู่ใน branch นี้):

1. **`make version`** แสดงต่อ service: ชื่อ service, image ref, `org.opencontainers.image.version`, `org.opencontainers.image.revision`, สถานะ
   (`docker inspect $(compose ps -q <svc>)`) — label ว่าง (image ที่ไม่ได้ build จาก CI) แสดง `-`
2. **`make check` ปฏิเสธ (error) ทุก `IMAGE` ที่ไม่ได้ลงท้าย `:X.Y.Z`** — `:latest`, `:sha-*`, `:X.Y`, ไม่มี tag ⇒ ไม่ผ่าน (`pull`/`up`/`release`/
   `cron-restart` ผ่าน `check` ทั้งหมด) — แยกเป็น `deploy/check-image-tag.sh` (เพิ่มในรายการไฟล์ที่ `check-base` ตรวจว่ามีบน VPS) เพื่อ test ได้
3. **CI เลิก push `latest`** — ลบ `type=raw,value=latest` **และตั้ง `flavor: latest=false`** (ค่าเริ่มต้น `latest=auto` ของ `docker/metadata-action`
   เติม `:latest` ให้ tag semver เอง — ลบแค่บรรทัด raw ไม่พอ) — tag `latest` เดิมใน GHCR ยังอยู่ (ค้างที่ 0.6.1) ลบเองได้ภายหลัง
4. runbook (`docs/deploy/production-runbook.md:147`) + `deploy/Makefile` header ระบุว่า release ต้องใช้ `X.Y.Z` เท่านั้น

**สิ่งที่พึ่ง `:latest` (ตรวจก่อนลบ) และที่แก้:**

| ที่ | เดิม | แก้เป็น |
|---|---|---|
| `.github/workflows/docker-image.yml` | push `:latest` (`type=raw` + `latest=auto`) | ไม่มี `:latest` (`flavor: latest=false`) |
| `docker-compose.yml` | `image: ${IMAGE:-dorm-web:latest}` — ไม่ตั้ง `IMAGE` = ใช้ `:latest` เงียบๆ | `${IMAGE:-dorm-web:local}` — tag ที่มีแค่บนเครื่องที่ build เอง pull จาก registry ไม่ได้ (ลอง `${IMAGE:?}` แล้ว: ทำให้ `docker compose ps/down` ล้มทุกครั้งที่ไม่ได้ตั้ง `IMAGE` — `scripts/e2e-prodlike.sh` ตรวจ stack เดิมไม่ได้ และคำสั่งหยุด stack ในเอกสารใช้ไม่ได้) |
| `deploy/Makefile` `check-base` | warning เมื่อ `:latest`/`:sha-*` | error ผ่าน `deploy/check-image-tag.sh` (+ ตรวจว่าไฟล์นี้มีบน VPS) |
| `deploy/Makefile` `version` | ชื่อ image จาก compose | version + revision label + image + สถานะ |
| `.example.env` | `# IMAGE=...:latest` | `# IMAGE=...:<X.Y.Z>` |
| `docs/deploy/production-runbook.md` | รายการ tag มี `:latest` | ไม่มี `:latest`, release ขั้น 3–4 ใช้ `:X.Y.Z` + `make version`, หัวข้อ "ครั้งเดียว: ย้าย prod จาก `:latest` เป็น `:0.6.1`" |
| `.env` บน VPS | `IMAGE=...:latest` | **user แก้เอง** ตามหัวข้อใหม่ใน runbook |

ไม่มี script/workflow อื่นที่อ้าง `:latest` หรือ `dorm-web:latest` (`grep` ทั้ง repo ยกเว้น `node_modules`/`.next`)
5. **ขั้นตอนของ user บน VPS** (ไม่ใช่โค้ด): copy `deploy/` ใหม่ แล้วแก้ `.env` เป็น `IMAGE=ghcr.io/yondaimae/codenormal-dorm:0.6.1` แล้ว `make release`
   (image digest เดียวกับที่รันอยู่ — แค่ผูกชื่อให้ตรง) แล้ว `make version` ต้องเห็น `0.6.1 01654244…` ทั้ง 2 replica

## แนวทางแก้ไข

ไม่แก้ด้วย retry / timeout / skip และ **ไม่ยกเว้น limit ให้บัญชี E2E** (ต้องทดสอบ limit จริงแบบเดียวกับ prod) — โค้ดแอป (backend/frontend) ไม่เปลี่ยน
เว้นแต่ user ตัดสินใจเปลี่ยน limit ใน Q1

### E2E support (`e2e/support/`)

1. **cleanup เฉพาะของที่ spec สร้าง** — ตาม Q3: กติกา pure (`selectRunSlipUploads`, `assertCleanupScope`, `assertSlipUploadBudget`) อยู่ใน
   `e2e/support/slipUploadCleanup.ts` (unit test ไม่แตะ env/DB) ส่วนที่แตะ DB/storage อยู่ใน `e2e/support/slipUploads.ts`
   (`beginSlipUploadRun` ใน `beforeAll` ก่อนแตะ tenant, `cleanupSlipUploadRun` ใน `afterAll` หลัง `restorePurchaseTenant` — อยู่ใน `finally`
   จึงคืนโควตาแม้ restore ล้ม) — workspace = membership เก่าสุดของ `E2E_EMAIL` (ตรงกับ path ของสลิปที่ spec อัปโหลดจริง)
   - หมายเหตุ: ก่อน fix มีแถว `StorageObject` + ไฟล์สลิปค่าแผนของบัญชี E2E ค้างจากรอบก่อนๆ 54 แถว (ไม่ถูกลบตั้งแต่ spec เริ่มมี) —
     branch นี้ไม่ลบของเก่า (ไม่ได้สร้างในรอบนั้น = นอก scope ของ cleanup ตามกติกา Q3) ไฟล์ที่ claim แล้วจะไม่ถูก job เก็บกวาดลบ
2. **guard งบโควตาก่อนเริ่ม (fail fast พร้อมสาเหตุ)** — `assertSlipUploadBudget({bucket, recentUploads, needed, oldestAt, now})` ใช้
   `MAX_UPLOADS_PER_WINDOW_BY_BUCKET`/`UPLOAD_LIMIT_WINDOW_MINUTES` ตัวเดียวกับ server → ไม่พอ = throw
   `"บัญชี E2E อัปโหลด <bucket> ครบ limit แล้ว (n/max ใน 60 นาที) — รันได้อีกครั้งหลัง HH:MM UTC"` ก่อนแตะ tenant

### E2E spec

3. `attachSlip` — หลังกดส่ง รอ "สถานะเป็นรอตรวจสอบ" **หรือ** toast error อย่างใดอย่างหนึ่ง ถ้าเป็น toast ให้ fail ด้วยข้อความ toast (เห็นสาเหตุทันที)
   แทน timeout เงียบ (ไม่เพิ่ม timeout, ไม่ retry)
4. ~~spec bulk สลิปค่าเช่า~~ → follow-up (ดูท้ายไฟล์)

### Release gate

5. `playwright.prodlike.config.ts` เพิ่ม project `plan-purchase/**` ก่อน `signout` — ไม่มี `E2E_ADMIN_*` = skip ตามเดิม;
   อัปเดต `docs/ops/e2e-prodlike.md`

### Deploy (Q5)

6. `deploy/Makefile` (`version`, `check-base`), `deploy/check-image-tag.sh`, `.github/workflows/docker-image.yml`, runbook

## Tests

### Business rule tests

- **Rule A — spec ไม่กินโควตาของบัญชีถาวร และลบเฉพาะของตัวเอง** (`e2e/support/slipUploadCleanup.spec.ts`)
  - `it('selects only uploads this run created for the E2E account')` — แถวของ actor อื่น / bucket อื่น / workspace อื่น / id ที่มีก่อนรอบ / ก่อนเวลาเริ่ม ไม่ถูกเลือก
  - `it('refuses to delete anything when more rows match than the spec uploaded')`
  - `it('refuses to delete anything when a selected row belongs to another account')`
- **Rule B — โควตาไม่พอ = หยุดก่อนแตะข้อมูล พร้อมบอกเวลาที่รันได้**
  - `it('refuses to start when fewer uploads remain than the spec needs')` (plan slip: 8/10 ผ่าน, 9/10 ล้ม)
  - `it('tells when the oldest counted upload leaves the window')`
  - `it('reads the limit and window from the server rule, not a copy')`
- **Rule C — limit ของสลิปค่าเช่ารองรับแผนใหญ่สุด** (`architecture/uploadLimitFitsPlans.spec.ts`) — เทียบกับแผนที่มีเพดานห้อง (paid + Reference)
  FreeTrial ไม่จำกัดห้องจึงไม่อยู่ในการเทียบ — test นี้ผ่านตั้งแต่แรก (300 ≥ 2 × 100) โดยตั้งใจ: เป็น guard สำหรับแผนในอนาคต ไม่มี red
  - `it('lets one user upload slips for every room of the largest plan at least twice within one window')`
- **Rule D — release ใช้เวอร์ชันชัดเจนเท่านั้น** (`architecture/deployImageTag.spec.ts` รัน `deploy/check-image-tag.sh` จริงด้วย bash — `deploy/` ไม่อยู่ใน include ของ vitest)
  - `it('accepts ghcr.io/<owner>/<repo>:X.Y.Z')`
  - `it('rejects :latest, :sha-*, :X.Y and an image without a tag')`
- **Rule E — limit ของ server ไม่เปลี่ยน**: test เดิมของ `isUploadLimitReached`/orchestrator ผ่านโดยไม่แก้

### Wiring/plumbing tests

- `architecture/prodlikeParity.spec.ts` — prod-like config มี project ที่ match `plan-purchase/**` (+ spec bulk) และ `signout` รันหลังสุด
- `deploy/Makefile` — `version` อ่าน label `image.version` + `image.revision`; `check-base` เรียก `check-image-tag.sh` (spec อ่านไฟล์)
- workflow ไม่มี `type=raw,value=latest`
- E2E (red/green ของ fix): `planPurchase.e2e-spec.ts` รันติดกัน 6 รอบใน 1 ชม. บน prod-like → ผ่านทุกรอบ (ก่อนแก้: รอบ 6 ล้ม — ข้อ 6 ด้านบน)

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`
- `make e2e-prodlike` เขียวรวม spec ซื้อแผน (+ spec bulk)
- spec ซื้อแผนบน prod-like ซ้ำ 6 รอบติดกัน → ผ่านทุกรอบ, `StorageObject` `platFormSlip` ของบัญชี E2E กลับเป็นจำนวนเดิมหลังแต่ละรอบ, ไม่มีไฟล์ค้างใน bucket
- Production: ยืนยันแล้วว่าเป็น `0.6.1` / `01654244` — fix ฝั่ง E2E ไม่ต้อง deploy; ส่วน Q5 user ทำตามขั้นตอนข้อ 5 บน VPS แล้ว `make version`
  ต้องแสดง version + revision

## การตัดสินใจของ user (2026-11-19) — แผน approve แล้ว

1. **limit สลิปค่าเช่า: คง 300/ชม.ต่อผู้ใช้** + `architecture/uploadLimitFitsPlans.spec.ts` (ล้มเมื่อ 300 < 2 × ห้องของแผนใหญ่สุด) — อยู่ใน branch นี้
2. **spec bulk สลิปค่าเช่า: ทาง A แต่ไม่ทำใน branch นี้** → follow-up ด้านล่าง
3. **versioning: ทั้ง 2 อย่าง** — CI เลิก push `latest` และ `make check` ปฏิเสธ `IMAGE` ที่ไม่ใช่ `X.Y.Z` (ตรวจสิ่งที่พึ่ง `latest` ก่อนลบ) + ขั้นตอน VPS ใน runbook (user รันเอง)

## Follow-up (branch แยก — ต้องเสร็จก่อนเปิดขายสาธารณะ)

- **E2E bulk สลิปค่าเช่า (Q1 ทาง A)**: seed idempotent `prisma/seed-e2e-bulk-slips.ts` (บัญชี owner E2E ตัวที่ 2 บนแผน Pro + workspace "E2E Bulk Slips"
  100 ห้อง — user รันเอง), helper เตรียมรอบบิล + publish 100 ใบ, spec ยืนยันการชำระ 100 ห้องติดกันผ่าน UI บน prod-like (สลิปไม่ซ้ำกันต่อห้อง),
  guard งบโควตา (`assertSlipUploadBudget`, ต้องเหลือ ≥ 100) และ cleanup แบบ scoped เดียวกับ branch นี้ (`e2e/support/slipUploadCleanup.ts`,
  `bucket = slips`, `maxUploads = 100`) แล้วเพิ่มเข้า `make e2e-prodlike`

## ผลการ verify (2026-11-19, UTC)

- `pnpm lint` ✓, `pnpm exec tsc --noEmit` ✓, `pnpm test` 3434/3434 ✓, `pnpm test:int` 140/140 ✓, `pnpm build` ✓ (Next 16.4.3 หยุดครั้งแรกด้วย
  `SecurityFatalError` แนะนำให้อัปเกรด — รันซ้ำผ่าน; อัปเกรด Next เป็นงานแยกถัดไป)
- **ก่อนแก้** (image จาก develop @ `ec42eb9`): spec ซื้อแผนติดกัน 6 รอบ — รอบ 1–5 ผ่าน, **รอบ 6 ล้ม** Rule C (`uploadRateLimited` 16:05:50)
- **หลังแก้** (image จาก working tree): `make e2e-prodlike` เขียว 9/9 (R1–R3 + ซื้อแผน 5 ข้อ + sign-out) = รอบ 1 แล้ว
  `--project plan-purchase` อีก 5 รอบติดกัน 17:01–17:12 → **6/6 รอบผ่าน 5/5** — แถว `StorageObject` `platFormSlip` ของบัญชี E2E = 54 ก่อนและหลังทุกรอบ
  (ทุกรอบลบ 2 สลิปของตัวเองคืน; 54 แถวเดิมไม่ถูกแตะตามกติกา Q3)
- ระหว่างทาง: ลอง `${IMAGE:?}` ใน `docker-compose.yml` แล้ว `make e2e-prodlike` ล้มตั้งแต่ setup (compose ps ตรวจ stack เดิมไม่ได้) → เปลี่ยนเป็น
  default `dorm-web:local` (ตาราง Q5)
- `make version` ลองกับ stack prod-like: แสดง VERSION/REVISION (image local ไม่มี label = `-`); `make check-base` กับ `:latest` = error, `:0.6.1` = ผ่าน
