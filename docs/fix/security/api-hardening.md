# API hardening — สิทธิ์/การตรวจ input ของ server action

> **Status: ✅ Implemented** — branch `fix/api-hardening`, 23 ต.ค. 2569
> ขอบเขตที่ review: API route `app/api/cron/*` ทั้ง 4 ตัว + server action ทั้งหมด 111 ตัว (BOLA/IDOR, สิทธิ์, ข้อมูลที่ตอบกลับ, การตรวจ input)
> ต่อจาก `docs/fix/tenant/plan-purchase-security-review.md`

## บริบท/ปัญหา

### #1 (Medium ถ้าถูกเรียกใช้ — ตอนนี้เรียกไม่ได้) — `storageDelete` ลบสลิปที่เป็นหลักฐานการชำระของตัวเองได้
- `StorageDeleteOrchestrator` ตรวจแค่ path อยู่ใน scope ของผู้เรียก (`isPathInScope`) — bucket ที่รับได้คือ `ALLOWED_STORAGE_BUCKETS`
  ซึ่งมี `platFormSlip` (สลิปค่าแผน) และ `slips` (สลิปค่าเช่า) ด้วย เพราะ upload ต้องใช้
- เจ้าของหอลบสลิปของใบสั่งซื้อที่อนุมัติ/ตีกลับไปแล้ว หรือสลิปค่าเช่าที่ยืนยันชำระแล้วได้ — ช่องเดียวกับ #1 ของ security review ครั้งก่อน
  แต่ผ่าน action กลางแทน
- ตอนนี้ไม่มีไฟล์ไหน import `storageDeleteAction` (Next.js สร้าง endpoint ให้เฉพาะ action ที่อยู่ใน module graph) จึงยังเรียกไม่ได้ —
  แต่จะเปิดทันทีที่มีหน้าไหน import

### #2 (Low) — `tenantPlanQuoteAction` ไม่ตรวจ `planId`
- action เดียวใน 111 ตัวที่รับ input โดยไม่มี zod — `planId` ลง `findFirst({where: {id: planId}})` ตรงๆ
- เรียก action ตรงด้วย `{planId: {not: ''}}` = Prisma filter → ได้ราคาของแผนใดก็ได้ (รวมแผนที่ปิดขาย) / type ผิด = 500 ลง error digest
- read-only และการออกใบยังเช็ค `isPurchasable` — ผลกระทบแค่ noise

### #3 (Low) — `workSpaceSetupCompleteAction` ไม่เช็ค permission
- ทุก role (รวม `USER`) ตั้ง "ตั้งค่าครั้งแรกเสร็จ" ของ workspace ที่ active ได้ — workspace มาจาก session (ไม่ข้าม tenant) และ flag นี้คุมแค่
  การเปิดทัวร์อัตโนมัติ (`components/tour/shouldAutoStartTour.ts`) — ตอนนี้ไม่มีผู้เรียก (dead) แต่ตามกติกาต้องมี guard ไว้ล่วงหน้า

### #4 (Informational) — sign-in / verify-email ส่ง input ดิบให้ use case หลังตรวจแล้ว
- `signInEmail.action.ts`, `verifyEmail.action.ts` เรียก `schema.parseAsync(command)` แต่ส่ง `command` (ไม่ใช่ผลที่ parse) — key ที่ไม่รู้จักไหลถึง use case
- ตรวจแล้ว: rate limit ของ login normalize อีเมลเอง (`authRateLimit.service.ts` `trim().toLowerCase()`) จึงไม่ถูก bypass

## แนวทางแก้ไข
- #1 `StorageDeleteOrchestrator` ปฏิเสธ `PLATFORM_SLIP_BUCKET` และ `SLIP_BUCKET` ก่อนตรวจ scope (`StorageAccessDeniedError`) — flow ที่ต้องลบสลิปจริง
  ตรวจเองว่าไม่มีรายการอ้างถึง (เช่น `TenantPlanPurchaseSlipAttachOrchestrator`)
- #2 `TenantPlanQuoteSchema` (`planId: z.string().min(1)`) ใน `tenantPlanPurchase.dto.ts` แล้ว action `parseAsync` ก่อนเรียก use case
- #3 `getAuthorizedActionContext(traceId, 'change_setting')` — สิทธิ์เดียวกับหน้าตั้งค่า (SUPER_ADMIN/OWNER/OPERATOR)
- #4 ส่งผลที่ `parseAsync` คืนให้ use case

## Tests

### Business rule tests
- `storageDelete.orchestrator.spec.ts` — `refuses to delete payment evidence even inside the caller's own scope` (สลิปค่าแผน, สลิปค่าเช่า);
  test เดิม "propagates an error thrown by repository.delete" ย้ายไปใช้ bucket `workspace` (bucket `slips` ลบไม่ได้แล้ว)
- `tenantPlanQuote.action.spec.ts` — `rejects a planId that is … before reaching the use case` (object/number/ว่าง)
- `workSpaceSetupComplete.action.spec.ts` (ใหม่) — ต้องมี `change_setting`, ไม่มีสิทธิ์ = ไม่แตะอะไร

### Wiring/plumbing tests
- `signInEmail.action.spec.ts` (ใหม่) — use case ได้แค่ field ที่ผ่าน schema (key แปลกถูกตัด), ตรวจไม่ผ่านไม่ถึง use case; verify-email เหมือนกัน

## Verification
- `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm build`

## ตรวจแล้วไม่พบปัญหา
- cron route: `Authorization: Bearer <CRON_SECRET>` เทียบแบบ constant-time, ไม่ตั้ง secret = ปฏิเสธทุกคำขอ, error ตอบแค่ code + traceId
- 105/111 action เรียก `getAuthorizedActionContext`/`getPlatformAdminContext`; 6 ตัวที่เหลือคือ flow auth สาธารณะ (มี rate limit) + `platformAdminStatus` (ตอบแค่ว่าตัวเองเป็นแอดมินไหม)
- การเขียนด้วย id ใน repository ทุกจุดตามหลังการอ่านที่ scope ด้วย workspace/tenant แล้ว หรืออยู่หลัง action ของแอดมินเท่านั้น;
  `workspaceSwitch` ตรวจ membership ก่อนตั้ง cookie; แก้ workspace ตรวจว่าอยู่ tenant เดียวกัน (มีแค่ OWNER ที่มี `change_workspace`)
- id ของมิเตอร์ที่ถูกแทนที่มาจากข้อมูลของ workspace ฝั่ง server ไม่ใช่จาก client

## แก้ตามหลัง — #1 กันเกินขอบเขต (branch `fix/slip-upload-abuse`)
- #1 ใส่การปฏิเสธไว้ใน `StorageDeleteOrchestrator` ซึ่ง **Public Service ใช้ร่วมกัน** — การลบสลิปของ domain อื่นเลยถูกปฏิเสธไปด้วย และทุกจุด
  `.catch()` กลืน error ไว้ จึงไม่มีอาการให้เห็น: tenant ลบสลิปค่าแผนที่แนบไม่สำเร็จไม่ได้ (การ cleanup จาก security review #1 ใช้ไม่ได้),
  billing แทนที่/ลบสลิปค่าเช่าแล้วไฟล์เก่าค้าง, บันทึกสลิปค่าเช่าไม่สำเร็จแล้วไฟล์ค้าง
- แก้: orchestrator รับ list bucket ที่กันไว้ทาง constructor — `storageContainer()` (ของ `storageDeleteAction`) ส่ง `EVIDENCE_BUCKETS`,
  `storagePublicService()` ไม่ส่ง (domain ผู้เรียกตัดสินเองว่าลบได้ไหม และยังโดนเช็ค scope เหมือนเดิม)
- test: `server/storage/di/storageDeleteWiring.spec.ts` — action ยังปฏิเสธสลิปทั้ง 2 bucket, Public Service ลบสลิปใน workspace ตัวเองได้
  (red ก่อนแก้ 2 ข้อ), ลบสลิปของ workspace อื่นยังไม่ได้
