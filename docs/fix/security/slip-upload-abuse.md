# สลิปซ้ำ + จำกัดการอัปโหลด + เก็บกวาดไฟล์ค้าง (A5/A6)

> **Status: ✅ Implemented** — branch `fix/slip-upload-abuse`, 24 ต.ค. 2569 — migration 2 ตัว apply บน dev แล้ว
> ที่มา: threat model ของ flow อัปโหลดสลิป/ซื้อแผน (A5, A6) — ต่อจาก `docs/fix/security/api-hardening.md`

## บริบท/ปัญหา

### A5 — สลิปเดียวใช้ได้หลายใบ
- admin ตรวจสลิปด้วยตาที่ `/admin/plan-purchases` ไม่มีอะไรผูกสลิปกับใบ — สลิปจริงใบเดียวแนบกับใบสั่งซื้อหลายใบ (หรือข้าม tenant) ได้
  โดยไม่มีใครเห็น
- `TenantPlanPurchaseSlipAttachOrchestrator` ตรวจแค่ prefix ของ path (`plan-purchases/<workspace>/`) — path ที่ไม่มีไฟล์จริงก็แนบได้

### A6 — อัปโหลดได้ไม่จำกัด และไฟล์ที่ไม่ได้ใช้ไม่ถูกลบ
- `storageUploadAction` ไม่มี rate limit — ผู้ใช้ที่ login แล้วยิงวนได้ครั้งละ ~10 MB
- ไฟล์ที่อัปโหลดแล้วไม่ได้แนบ (ปิดหน้า/แนบไม่สำเร็จแล้ว cleanup ล้มเหลว) ค้างใน bucket ตลอดไป — storage ไม่รู้ว่าไฟล์ไหนถูกใช้

### ทำไมต้องมีตารางใหม่
- storage domain ไม่มีข้อมูลใน DB เลย — rate limit ต้องนับจากที่ไหนสักที่ (in-memory ใช้ไม่ได้: 2 replica + รีเซ็ตตอน deploy)
- ตารางเดียว (`StorageObject` 1 แถวต่อไฟล์) ใช้ได้ทั้ง 3 เรื่อง: นับ rate limit, เก็บ SHA-256 (server มี byte ของไฟล์อยู่แล้วตอนอัปโหลด),
  และบอกว่าไฟล์ไหนยังไม่ถูกใช้

## แนวทางแก้ไข

### Schema (`prisma/schema/storage.prisma` ใหม่ + `tenant.prisma`)
- `StorageObject` (storage domain, Postgres schema `logger` แบบเดียวกับ `auth.prisma` — ชื่อ `storage` ถูก Supabase จอง):
  `bucket`, `path` (unique), `scopeId`, `actorId`, `sha256`, `size`, `mimeType`, `created_at`, `claimed_at`
  - index `(actorId, bucket, created_at)` สำหรับ rate limit, `(bucket, created_at)` สำหรับเก็บกวาด
- `TenantPlanPurchase.slipSha256` + index — hash ถูก copy มาเก็บที่ใบตอนแนบ การเทียบซ้ำจึงอยู่ในตารางของ tenant เอง (ไม่ join ข้าม domain)
- migration: `20261024120000_slip_upload_abuse` (ตาราง + คอลัมน์ — ตรงกับ `prisma migrate diff` ทุกบรรทัด),
  `20261024130000_storage_object_claimed` (`claimed_at` — แยกเพราะอาจรันตัวแรกไปแล้ว)

### Storage domain
- `StorageUploadOrchestrator` (หลังตรวจ folder/scope/ชนิดไฟล์):
  1. ต้องมี `actorId` (action ใส่จาก session เสมอ) — นับอัปโหลดของผู้ใช้ใน bucket นี้ 60 นาทีล่าสุด ถึงเพดาน = `StorageUploadRateLimitedError` (429)
  2. SHA-256 จาก byte จริง → อัปโหลด → บันทึก `StorageObject` — บันทึกไม่สำเร็จ = ลบไฟล์ทิ้ง (ไม่มีไฟล์ที่ไม่มีบันทึก)
- เพดาน (`storageUploadLimit.service.ts`): สลิปค่าแผน 10, สลิปค่าเช่า 300 (ยืนยันการชำระทั้งตึกในรอบเดียว), โลโก้/QR 20, avatar 20 ต่อชั่วโมง —
  bucket ที่ไม่อยู่ในตาราง = ปฏิเสธ (fail closed) และ test บังคับว่าทุก bucket ที่รับต้องมีเพดาน
- `StorageDeleteOrchestrator` ลบบันทึกหลังลบไฟล์สำเร็จ
- Public Service ใหม่ (ทุกตัวผ่าน UseCase): `findUploadedObject` (read), `claimUpload`, `listUnclaimedUploads` (read), `purgeUnclaimedUploads`
  - purge ลบบันทึกที่ยัง **ไม่ถูก claim** ใน statement เดียว (`DELETE … RETURNING`) แล้วลบเฉพาะไฟล์ของบันทึกที่ลบได้จริง — claim ที่แทรกเข้ามา
    หลัง list ทำให้ไฟล์นั้นไม่ถูกลบ
- `storageObjectPruneUseCase` (job): ลบบันทึกเก่ากว่า 7 วัน ยกเว้นบันทึกที่ยังไม่ถูก claim ของ `platFormSlip` (job เก็บกวาดยังต้องเห็น)

### Tenant domain
- แนบสลิป (`TenantPlanPurchaseSlipAttachOrchestrator`):
  - ไม่มีบันทึก หรือบันทึกเป็นของ workspace อื่น = `TenantPlanPurchaseSlipInvalidError` (ไม่ลบอะไร — ไม่ใช่ไฟล์ที่เราอัปโหลด)
  - เก็บ `slipSha256` ลงใบใน update เดียวกับการแนบ
  - แนบสำเร็จ → `claimUpload` (ล้มเหลวไม่ทำให้การแนบล้ม — job ยังเช็คการอ้างถึงก่อนลบ)
- คิวตรวจของแอดมิน (`TenantPlanPurchaseReviewListOrchestrator`): `duplicateSlipOrderNos` = เลขที่ใบอื่น (ทุก tenant ทุกสถานะ รวมยกเลิก/ลบแล้ว)
  ที่มี hash เดียวกัน — 1 query ต่อหน้า, ไม่กลืน error (คำเตือนที่หายเงียบๆ = สลิปซ้ำที่มองไม่เห็น)
- job `TenantPlanSlipCleanupRunOrchestrator`: list ไฟล์ค้างเกิน 24 ชม. ทีละ 100 (สูงสุด 10 ชุดต่อรอบ) → ไฟล์ที่มีใบอ้างถึง (หลักฐาน) claim แทนการลบ →
  ที่เหลือ purge

### Cron
- `app/api/cron/upload-cleanup` (ผ่าน `cronRoute` + `CRON_SECRET`): เก็บกวาดสลิปค่าแผน แล้วค่อย prune บันทึก (ลำดับสำคัญ)
- `deploy/cron/crontab`: `30 20 * * *` (03:30 เวลาไทย ต่อจาก auth-retention)

### Frontend
- `/admin/plan-purchases`: ป้ายเตือนสีเหลือง "สลิปนี้เคยแนบกับ PO… — ตรวจยอดเงินเข้าก่อนอนุมัติ" ทั้งในแถว (table/card) และใน dialog อนุมัติ —
  เตือนแต่ไม่บล็อก
- ข้อความ 429: `error.storage.uploadRateLimited` "อัปโหลดไฟล์บ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่"

## Tests

### Business rule tests
- **Rule F — จำกัดการอัปโหลด**
  - `storageUploadLimit.service.spec.ts` — ทุก bucket มีเพดาน, ค่าเพดาน, ถึงเพดาน = ปฏิเสธ, bucket ไม่รู้จัก = ปฏิเสธ
  - `storageUpload.orchestrator.spec.ts` — `refuses an upload once the actor reached the hourly limit…`, `counts … within the last hour`,
    `an upload without a known actor is refused`, `checks the file type before counting`
  - `storageObject.prisma.repository.int-spec.ts` — นับเฉพาะผู้ใช้/bucket/ช่วงเวลา
- **Rule G — ไฟล์ที่แนบต้องอัปโหลดผ่าน server**
  - `storageUpload.orchestrator.spec.ts` — `records the stored file with the SHA-256 of its actual bytes…`, `removes the stored file again when it cannot be recorded`
  - `tenantPlanPurchaseSlipAttach.orchestrator.spec.ts` — `refuses a slip path that was never uploaded through the server`, `refuses a recorded file that another workspace uploaded`
- **Rule H — สลิปที่แนบแล้วไม่ถูกเก็บกวาด**
  - attach spec — `claims the upload once the slip is attached`, `a failed claim does not fail an attach…`, `does not claim an upload whose attach failed`
  - int-spec — claim ครั้งเดียว, path ที่ไม่มีบันทึกคืน false
- **Rule I — เก็บกวาดเฉพาะไฟล์ค้างที่ไม่มีใบอ้างถึง**
  - `tenantPlanSlipCleanupRun.orchestrator.spec.ts` — ลบไฟล์เกิน 24 ชม. ที่ไม่มีใบอ้างถึง, ไฟล์ที่มีใบอ้างถึง claim แทนการลบ, ทำทีละชุดจนหมด,
    หยุดที่ 10 ชุด
  - `storageUnclaimedPurge.orchestrator.spec.ts` — ลบเฉพาะไฟล์ของบันทึกที่ลบได้จริง
  - int-spec — `deleteUnclaimed never removes a claimed record`, `lists only unclaimed files older than the cut-off`;
    `tenantPlanOrder.prisma.repository.int-spec.ts` — `finds which of a batch of slip paths an order references, including canceled orders`
- **Rule J — prune ไม่ทิ้งไฟล์ค้างที่ยังรอเก็บกวาด** — `storageObjectPrune.orchestrator.spec.ts`, int-spec `pruning old records keeps unclaimed files…`
- **Rule K — เตือนสลิปซ้ำ**
  - review list spec — ระบุเลขที่ใบอื่นแต่ไม่รวมตัวเอง, 1 lookup ต่อหน้า, 2 ใบในหน้าเดียวกันเตือนกันและกัน, แถวเก่าไม่มี hash ไม่เตือน
  - `tenantPlanOrder.prisma.repository.int-spec.ts` — `stores the slip hash on attach and finds every order with that hash, whatever its status`
  - `plan-purchases-page-client.spec.tsx` — ป้ายเตือนในแถวและใน dialog อนุมัติ, ไม่มีซ้ำไม่แสดง

### Wiring/plumbing tests
- `storagePublic.service.spec.ts` — 4 method ใหม่ส่ง traceId/audit จาก ALS ต่อให้ use case
- `storageDeleteWiring.spec.ts` (mock prisma เพิ่ม), `storageDelete.orchestrator.spec.ts` — ลบบันทึกหลังลบไฟล์, ลบไฟล์ไม่สำเร็จไม่แตะบันทึก
- `architecture/readUseCaseLogging.spec.ts` — `StorageObjectFindUseCase`, `StorageUnclaimedListUseCase`
- `architecture/cronEndpoint.spec.ts` — route `upload-cleanup` อยู่ใน crontab และผ่าน `cronRoute`
- `tenantPlanPurchaseRead.orchestrator.spec.ts` — หน้าใบสั่งซื้อของ owner ไม่เห็น `slipSha256`

## Verification
- user: `make migrate` (2 migration) + `make prisma-generate`
- `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` (2647) · `pnpm test:int` (82) · `pnpm build` — ผ่านทั้งหมด
- `pnpm test:e2e` plan-purchase + billing (อัปโหลดสลิปผ่าน UI ทั้งคู่) — 12/12 ผ่าน
- deploy: cron container ต้องได้ crontab ใหม่ (deploy ตามปกติ)
- manual (staging): อัปโหลดสลิปค่าแผนเกิน 10 ครั้งใน 1 ชม. → ข้อความ "อัปโหลดไฟล์บ่อยเกินไป"; แนบสลิปไฟล์เดียวกันกับ 2 ใบ → แอดมินเห็นป้ายเตือน

## ข้อจำกัดที่ยอมรับ
- สลิปค่าเช่า (`slips`) ยังไม่เทียบซ้ำ (เจ้าของหอตรวจผู้เช่าของตัวเอง) — มีบันทึก+hash แล้ว ต่อยอดได้
- ใบที่ถูกตีกลับแล้วแนบสลิปใหม่ — `slipSha256` ของใบถูกทับด้วยสลิปใหม่ hash ของสลิปที่ถูกตีกลับจึงไม่อยู่ในการเทียบอีก
- hash ตรงกันเฉพาะไฟล์เดียวกันทุก byte — ถ่ายหน้าจอใหม่/ครอปเล็กน้อยไม่ถูกจับ (ต้อง OCR/ตรวจกับธนาคาร — นอกขอบเขต)
- rate limit นับแบบ count-then-upload — คำขอที่ยิงพร้อมกันเกินเพดานได้ไม่เกินจำนวนคำขอที่ซ้อนกัน (body ≤ 12 MB ต่อคำขอ)
- purge ลบบันทึกก่อนลบไฟล์ — ถ้าลบไฟล์ไม่สำเร็จ ไฟล์ค้างโดยไม่มีบันทึก (เสียพื้นที่ ไม่ใช่หลักฐานหาย)
- ไฟล์ที่อัปโหลดก่อน deploy นี้ไม่มีบันทึก — ไม่ถูกเก็บกวาด และแนบไม่ได้ (ฟอร์มอัปโหลด+แนบในการกดครั้งเดียว จึงกระทบแค่คำขอที่ค้างอยู่ตอน deploy)
