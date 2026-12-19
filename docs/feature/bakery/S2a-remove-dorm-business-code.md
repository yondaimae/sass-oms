# S2a · ลบ business ของหอ (โค้ดเท่านั้น) — เก็บ platform ไว้ครบ

> **สถานะ: ✅ Implemented (โค้ด) — รอเจ้าของรีวิว + migrate DB ใหม่เพื่อรัน `pnpm test:int` / `pnpm test:e2e` · 19 ธ.ค. 2569** · ขอบเขตเจ้าของ OK 19 ธ.ค. 2569 12:10 (แชต dev · Crumb) · เจ้าของตัดสิน 6 ข้อ 19 ธ.ค. 2569 (ดู "การตัดสินของเจ้าของ" ท้ายไฟล์) · ยังไม่ commit
> เจ้าของแผน: **Crumb · PO + Senior Dev** · คนลงมือ: **Claude Code** (ตาม workflow ใน `CLAUDE.md` ข้อ 3 และ 6)
> ลำดับงาน: S1 อัปเดต CLAUDE.md ✅ → **S2a (ชิ้นนี้)** → S2b schema + baseline migration ใหม่ → B1 ล็อกอิน → ตั้งค่าร้าน

## เป้าหมาย
1. ลบ business ของหอ (ห้อง · มิเตอร์ · บิลค่าเช่า) ออกจากโค้ด
2. **เก็บ platform ไว้ทั้งหมด:** auth, tenant (แผนราคา/การซื้อแผน), platformAdmin, notification, users, storage, logger, share
3. **เก็บของรุ่น (ข):** ช่องทางชำระของร้าน (`PaymentMethod`, `PaymentSetupSetting`, use-case `payment-method-*`, `payment-setup-skip`), QR พร้อมเพย์
   (`server/share/libs/promptPay.ts`, `server/billing/domain/services/thaiQrPayload.service.ts`, `paymentMethodChannel.service.ts`), storage
4. **บันทึกว่า platform ผูกกับธุรกิจหอตรงไหนบ้าง** → นี่คือผลวัด "ทำ SaaS ใหม่จาก Dorm ยากแค่ไหน" (หัวข้อสุดท้าย)

**ไม่อยู่ในชิ้นนี้:**
- ไม่แก้ `prisma/schema/*` · ไม่มี migration · model ของหอยังค้างใน schema ได้ (ไม่มีโค้ดเรียก = ไม่เป็นไร) → S2b
- ไม่แก้ `prisma/seed.ts`/seed ของหอ (S2b)
- ไม่ซ่อนหน้าสมัคร/แผนราคา (B1)
- **ชื่อ `server/billing` คงไว้** (เจ้าของเลือก 19 ธ.ค.) ถึงจะเหลือแค่เรื่องชำระเงิน

## บริบท/ปัญหา (trace จากโค้ดจริง)
| ส่วน | ขนาด | การพึ่งพา |
|---|---|---|
| `server/rooms` | 72 ไฟล์ | ถูก `tenant` เรียก (`tenant/di/tenant.container.ts` → `rooms/di/roomPublic.container` · `tenantLimitPublic.service.ts` implement `rooms/domain/contracts/tenantLimit.repository`) และ `billing`/`meter` เรียก |
| `server/meter` | 63 ไฟล์ | เรียก `billing` (cutOffDay) + `rooms` · `billing` เรียกกลับ (meterReading/meterRecord contracts) |
| `server/billing` | 437 ไฟล์ | onboarding checklist อยู่ที่นี่ (`applications/onboarding-checklist-read`) — orchestrator อ่าน 6 repo ของหอ · `SetupCompleteGuard` ใช้ใน invoice-batch-create/regenerate · `billingConfigPublic` ใช้โดย meter + `onboarding-setup-complete-read` |
| contract ที่ domain platform implement ให้ billing | — | `tenant/infrastructure/services/workSpacePublic.service.ts` → `billing/domain/contracts/workSpace.repository` · `users/.../profilePublic.service.ts` → `billing/domain/contracts/profileName.repository` · `storage/.../storagePublic.service.ts` → `billing/domain/contracts/{paymentMethodStorage,slipStorage}.repository` |
| layout ที่ใช้ checklist | — | `app/(dashboard)/layout.tsx` · `app/(dashboard)/(protected)/layout.tsx` · `app/(dashboard)/settings/{layout,page}.tsx` · `components/settings/forced-setup-checklist` · `onboarding-shell` |

## แนวทางแก้ไข

### Backend
**ลบทั้ง domain:** `server/rooms/**` · `server/meter/**`

**`server/billing` — ลบส่วนหอ เก็บส่วนชำระเงิน**
- ลบ use-case: `adjustment-*`, `billing-config`, `billing-cycle*`, `common-expense-*`, `dashboard-attention-read`, `invoice-*`, `room-subscription-*`,
  `slip-*` (สลิปที่ผูก invoice), `special-charge-*`, `utility-setting-*`, `utility-rate-change-preview-read`, `setup-complete-guard`
  (ผู้ใช้ทั้งหมดอยู่ใน invoice ที่ลบ) และ `testing` ถ้าใช้เฉพาะส่วนที่ลบ
- ลบ contract ที่ชี้ domain ที่ลบ: `domain/contracts/{room,meterRateChange,meterReading,meterRecord,meterRecordRevise,billingConfig,slipStorage}.repository.ts`
- ลบ container/entity/repo/DTO/action/service ที่ไม่มีผู้ใช้เหลือ (`billingConfigPublic` ด้วย — **trace ผู้เรียก `onboarding-setup-complete-read` ก่อน**:
  ถ้ามีผู้ใช้นอก billing ให้คง read path นั้นไว้และรายงาน)
- **เก็บ:** `payment-method-*`, `payment-setup-skip`, `onboarding-checklist-read` (แก้ด้านล่าง), `thaiQrPayload.service.ts`, `paymentMethodChannel.service.ts`,
  contract `paymentMethodStorage`, `profileName` (ถ้ายังมีผู้ใช้), `workSpace`

**onboarding checklist — เก็บกลไก เปลี่ยนรายการเป็นของร้าน**
- `IResponseOnboardingChecklistStatus` เหลือ: `hasWorkSpaceProfile` (บังคับ) + ข้อมูลประกอบ `hasActivePaymentMethod`, `paymentSetupSkipped`
- `isOnboardingComplete()` = `hasWorkSpaceProfile` อย่างเดียว (ชิ้น B2/B3 ค่อยเพิ่ม hasProduct/hasPackType)
- orchestrator ตัด repo ของหอออก (commonExpense, utilitySetting, billingConfig, room, commonExpenseSetting)
- กลไกเดิมคงไว้: อ่านสดไม่ cache · fail-open ถ้า error (ตามกติกา cache ใน CLAUDE.md)

**tenant / users / storage — ตัดเฉพาะจุดที่ชี้ส่วนที่ลบ (ห้ามรื้อเกินนี้)**
- `tenant`: เลิก inject `roomPublicService` · ลบ `tenant-room-limit-check` และ `tenantLimitPublic.service` ส่วนที่ implement contract ของ rooms ·
  ไล่ดู `plan-quota-fit`/`tenant-plan-quote`/`tenant-summary-read` ว่าใช้นับห้องไหม → ถ้าใช้ ให้ตัด "ห้อง" ออกจากการคำนวณ quota (คง limit ผู้ใช้/workspace ไว้) และ**รายงานใน doc นี้**
- `storage`: `storagePublic.service.ts` เลิก implement `slipStorage` (คง `paymentMethodStorage`)
- `users`: `profilePublic.service.ts` เลิก implement contract ที่ถูกลบ (ถ้า `profileName` ยังมีผู้ใช้ใน billing ให้คงไว้)
- `notification`/`platformAdmin`/`logger`/`auth`: ไม่แตะ ยกเว้น compile ไม่ผ่านเพราะ import ส่วนที่ลบ → แก้ให้น้อยที่สุดแล้วรายงาน

### Frontend
- ลบหน้า: `app/(dashboard)/(protected)/{rooms,meter-record,billing}/**` ·
  `app/(dashboard)/settings/{common-expenses,utility-rates,billing-config,rooms,room-subscription,adjustment,special-charge}/**`
- **คงไว้:** `/settings/payment-methods` (ของรุ่น ข) · `/settings/plan/**` · `/workspaces` · `/users` · `/(admin)/**` · `/signup` · `/help` (B1 ตัดสินเรื่องซ่อน)
  — `/help` มีตารางราคาแบบต่อห้อง: ถ้าพังเพราะ import ส่วนที่ลบ ให้ตัดเฉพาะส่วนนั้นแล้วรายงาน
- `app/(dashboard)/(protected)/page.tsx` (แดชบอร์ดหอ ใช้ dashboard-attention): แทนด้วย `redirect("/settings")` ชั่วคราว (B4 จะแทนด้วยหน้ากรอกออเดอร์)
- `app/(dashboard)/settings/page.tsx`: `REQUIRED_PAGE_PRIORITY` เหลือ `{hasWorkSpaceProfile → /settings/information}` · ครบแล้ว → `/settings/information`
- `components/settings/forced-setup-checklist` + `onboarding-shell`: แสดงรายการตาม checklist ใหม่ (1 ข้อ)
- ลบ components ของส่วนที่ลบ: `components/{adjustment,billing-config,common-expense,room-subscription,rooms,special-charge,utility-setting}` · คง `components/payment-method`
- ลบ/แก้ product tour (`components/tour`) ขั้นที่ชี้หน้าที่ลบ
- `components/dashboard/menuIcons.ts`/sidebar: ไม่ต้องแก้เมนู (มาจาก DB — S2b) แต่ต้อง compile ผ่าน

### Tests / tooling
- ลบ spec/int-spec/e2e ของส่วนที่ลบ (`e2e/billing`, `e2e/meter-record` และส่วนห้องใน `e2e/settings`) — ลบ test ของฟีเจอร์ที่ถูกลบ ไม่ใช่ skip เพื่อให้ผ่าน
- `architecture/*.spec.ts` ที่อ้างส่วนที่ลบ (เช่น `billingWorkspaceSource`, `mobileListVisibility`, `uploadLimitFitsPlans`, `receiptWording`, `readUseCaseLogging` รายการ use-case): แก้รายการ/เป้าให้ตรง **ห้ามปิด rule** — ถ้า rule ไม่มีความหมายแล้วทั้งไฟล์ ให้ถามเจ้าของก่อนลบ
- `prisma/` สคริปต์ seed/fix ของหอที่ import โค้ดที่ลบ: ถ้าทำให้ `tsc` พัง → ย้ายเข้ารายการลบของ S2b แล้วลบในชิ้นนี้เฉพาะตัวที่จำเป็น พร้อมรายงาน

## Tests

### Business rule tests (ออกแบบก่อน)
- **Rule A — ร้านตั้งค่าครบเมื่อมีข้อมูลร้าน (ไม่ต้องมีห้อง/ค่าน้ำไฟ/ค่าส่วนกลาง/รอบบิล)**
  - `onboardingChecklistRead.orchestrator.spec.ts`: `it('ร้านที่กรอกข้อมูลร้านแล้ว ถือว่าตั้งค่าครบ แม้ไม่มีห้อง ค่าน้ำไฟ ค่าส่วนกลาง หรือรอบบิล')`
  - `it('ร้านที่ยังไม่กรอกข้อมูลร้าน ยังไม่ครบ')`
  - `it('ไม่มีช่องทางชำระก็ถือว่าครบ — ช่องทางชำระเป็นข้อมูลประกอบ ไม่บังคับ')`
- **Rule B — ร้านที่ยังไม่ครบถูกพาไปหน้าข้อมูลร้าน ไม่ใช่หน้าหอ**
  - `it('/settings ของร้านที่ยังไม่มีข้อมูลร้าน → /settings/information')` · `it('ร้านครบแล้วเข้า /settings → /settings/information')`
- **Rule C — ของรุ่น (ข) ยังใช้ได้**
  - spec เดิมของ `payment-method-*` และ `thaiQrPayload.service` ต้องผ่านเหมือนเดิม (ห้ามลบ/ลด)
  - ~~e2e `e2e/settings`: เพิ่มช่องทางพร้อมเพย์ → เห็น QR~~ — **ตัดออก (เจ้าของ 19 ธ.ค. 2569):** ช่องทางชำระ/QR ถูกซ่อนในรุ่นแรก ตามกติกาขอบเขตการเทสต์ใน CLAUDE.md จึงไม่เขียน e2e ใหม่ (spec ที่เขียนไว้ถูกลบแล้ว) — ส่งต่อรุ่น (ข)
- **Rule D — platform ยังทำงานครบ**
  - spec เดิมของ auth · tenant (แผน/ซื้อแผน/limit ผู้ใช้และ workspace) · users · platformAdmin · notification · storage ผ่าน 100% (ยกเว้นส่วน "ห้อง" ที่ตัดตามแผน — ระบุชื่อ test ที่ลบใน doc)
  - `it('limit ผู้ใช้และ workspace ของแผนยังบังคับใช้ หลังตัด limit ห้องออก')`
- **Rule E — หน้าหอไม่เหลือ**
  - e2e: `it('/rooms /meter-record /billing /settings/rooms /settings/utility-rates … ตอบ 404')` · `it('/ หลังล็อกอิน → /settings')`

### Wiring/plumbing tests
- `onboardingChecklist.container.spec.ts`: container ประกอบ orchestrator ด้วย repo ชุดใหม่ (ไม่มี repo ของหอ)
- `app/(dashboard)/layout.spec.tsx` + `(protected)` layout: ใช้ checklist ใหม่ถูก
- `architecture/schemaOwnership.spec.ts`, `eslint-rules/ddd-boundaries` ผ่าน (ไม่มี import ข้าม domain ไปส่วนที่ลบ)

## Verification
1. `pnpm lint` · `pnpm exec tsc --noEmit` · `pnpm test` · `pnpm test:int` · `pnpm build` · `pnpm test:e2e` (ต้องมี `.env` ชี้ Supabase ใหม่ — ถ้ายังไม่มี ให้รายงานว่ารันไม่ได้ อย่าข้ามเงียบๆ)
2. `git checkout -- next-env.d.ts` หลัง dev/build
3. `grep -rn "server/rooms\|server/meter" --include=*.ts --include=*.tsx .` ต้องว่าง (ยกเว้น docs/)
4. Manual (เจ้าของ): ล็อกอิน → ถูกพาไปข้อมูลร้าน → กรอก → เข้าหน้าอื่นได้ · เพิ่มช่องทางพร้อมเพย์ได้ · หน้าแผนราคา/ผู้ใช้/พื้นที่ทำงานยังเปิดได้
5. ไม่ commit — รายงานรายการไฟล์ที่ลบ/แก้ ให้เจ้าของรีวิว

## 📏 บันทึกผล: platform ผูกกับธุรกิจหอตรงไหน (Claude Code เติมระหว่างทำ)
> ใช้ตอบคำถามเจ้าของ "ทำ SaaS ใหม่จาก Dorm ยากแค่ไหน" — จดทุกจุดที่ต้องแก้นอก domain ที่ลบ พร้อม `ไฟล์` + แก้อะไร + ใช้เวลาประมาณเท่าไร

> เวลาเป็นค่าประมาณ (นาฬิกาของ session ไม่แม่น) — นับเวลาอ่าน/แก้/รัน test ของจุดนั้น ไม่รวมการลบไฟล์ใน domain ที่ลบทั้งก้อน

| # | จุดผูก | ไฟล์ | แก้อย่างไร | เวลา |
|---|---|---|---|---|
| 1 | tenant นับห้องเพื่อคุม limit แผน (สร้างห้อง + ซื้อ/ต่อแผนเกินโควตา) | `server/tenant/applications/tenant-room-limit-check/` (ลบ), `tenantLimitPublic.{service,container}.ts`, `planQuotaFit.{checker,service}.ts`, `tenant.repository.ts` (`PlanLimits.rooms`), `tenant.prisma.repository.ts` (`QUOTA_FEATURE_KEYS`), `tenantUsage.repository.ts` (`ITenantRoomUsageRepository`), `tenantLimitEvaluation.service.ts` (คอมเมนต์), `tenant.container.ts` | ลบ use case เช็คห้อง · Public Service เหลือแค่ limit ผู้ใช้ · checker รับ 3 dependency (ไม่มี roomUsage) · `QUOTA_FEATURES = [workspaces, users]` · แก้ fixture spec quote/purchase/list/repository ให้ใช้ overage ผู้ใช้/หอแทน | ~60 นาที |
| 2 | onboarding checklist อยู่ใน billing และบังคับรายการของหอ (ห้อง · ค่าน้ำไฟ · ค่าส่วนกลาง · รอบบิล · ช่องทางชำระ) | `server/billing/applications/{dto/onboardingChecklist.dto.ts, onboarding-checklist-read/}`, `server/billing/di/onboardingChecklist.container.ts`, `app/(dashboard)/settings/page.tsx`, `components/settings/forced-setup-checklist.tsx` + fixture ใน layout spec 3 ไฟล์ + `payment-info-banner.spec.tsx` | checklist เหลือ 4 key — บังคับแค่ `hasWorkSpaceProfile` (ช่องทางชำระเป็นข้อมูลประกอบ) · container ไม่ใช้ repo ของหอ · `/settings` พาไป `/settings/information` เสมอ · checklist บังคับเหลือ 1 ขั้น | ~45 นาที |
| 3 | Public Service ของ platform implement contract ของ billing/rooms | `server/storage/infrastructure/services/storagePublic.service.ts` (`ISlipStorageRepository`), `server/users/infrastructure/services/profilePublic.service.ts` (`IProfileNameRepository`), `server/tenant/di/tenant.container.ts` (`roomPublicService`) | ลบ `implements` + import contract ที่ถูกลบ — method เดิมยังอยู่ (platform ใช้เอง) | ~10 นาที |
| 4 | auth รู้จักสิทธิ์ของหอ (ร้านหมดอายุลบห้องได้) | `server/auth/applications/authorize/authorize.orchestrator.ts` + spec | `EXPIRED_ALLOWED_REDUCTIONS = [delete_workspace, delete_user]` · spec ย้าย `delete_room` ไปอยู่ในรายการที่ถูกบล็อก | ~10 นาที |
| 5 | flow ข้าม domain ร้านหมดอายุเกินโควตา (K13) อิงการลบห้อง | `flows/k13ExpiredOverQuota.spec.ts` | เขียนใหม่: เกินทั้งหอ (2>1) และที่นั่ง (5>3) → ลบหอ 1 + ผู้ใช้ 2 ผ่าน authorize จริง → ซื้อ Starter ได้ | ~20 นาที |
| 6 | แคตตาล็อกแผนมีโควตาห้อง | `prisma/planCatalog.ts` + spec | ลบ field `rooms` + แถว limit `room_management` ทุกแผน · คงแถว feature `room_management` ไว้ (seed.ts ห้ามแตะยังอ้าง FK) · spec เปลี่ยนเป็นโควตาหอ/ผู้ใช้ + Rule D "ไม่มีแผนไหนมีโควตาห้อง" | ~25 นาที |
| 7 | หน้าแผนราคา/ช่วยเหลือแสดงโควตาห้อง | `planLimitLines.ts`, `plan-page-client.tsx`, `help/components/PlanPriceTable.tsx`, `PurchasePlanDialog.spec.tsx` + spec | ตัดบรรทัด/คอลัมน์ห้อง คง limit หอ/ผู้ใช้ | ~15 นาที |
| 8 | helper เงิน (`formatCurrency`) อยู่ใน module ของบิล | หน้าแผน 6 ไฟล์ (`plan-page-client`, `PlatformPaymentChannel`, `PlanReceiptSheet`, `PurchasePlanDialog`, `PlanPurchaseHistory`, `orders/[id]/order-page-client`) → `server/share/libs/money.ts` | ย้ายเข้า share + test | ~10 นาที |
| 9 | หน้าแรก `/` เป็นแดชบอร์ดหอ | `app/(dashboard)/(protected)/page.tsx` + spec | `redirect('/settings')` (แดชบอร์ดร้านขนมมาภายหลัง) | ~5 นาที |
| 10 | กล่อง "ข้ามไปก่อน" ในหน้าช่องทางชำระ (ผูกกับขั้น onboarding ของหอ) | `settings/payment-methods/page.tsx` + spec, `paymentSetupSkipNext.spec.ts` | ซ่อนกล่อง · `PaymentSetupSkip.tsx`, `paymentSetupSkipNext.ts`, `payment-info-banner.tsx` ยังอยู่แต่ไม่มีใครใช้ | ~10 นาที |
| 11 | product tour ชี้ element ของหน้าหอ | `components/tour/{tour-steps,tour-reducer}.ts`, `components/dashboard/top-bar.tsx` + spec | ขั้นว่าง · START ไม่ทำอะไรเมื่อไม่มีขั้น · ซ่อนเมนู tour เมื่อไม่มีขั้น | ~15 นาที |
| 12 | architecture guard อ้างไฟล์/schema ของหอ | `readUseCaseLogging.spec.ts` (ลบ 21 รายการ), `zodContract.spec.ts` (ชี้ schema ที่เหลือ + `PATTERN` ลอก field เดิม — 28 case เท่าเดิม), `uploadLimitFitsPlans.spec.ts` (ค่าคงที่ 100 ห้อง), `mobileListVisibility.ts` (`SPLIT_MOBILE_VIEWS = {}`), `storageUploadLimits.spec.ts` (ลบ 2 แถวฟอร์มสลิปค่าเช่า) | ปรับให้ชี้สิ่งที่เหลือโดยไม่ปิด rule · เพิ่ม `architecture/dormBusinessRemoved.{ts,spec.ts}` (Rule E) | ~40 นาที |
| 13 | billing list helper ที่ใช้ร่วมกับ list ของหอ | `listRequest.dto.spec.ts`, `listScope.prisma.repository.spec.ts` | ตัดให้เหลือ payment-method | ~10 นาที |
| 14 | E2E ทั้งชุดพึ่ง workspace "E2E Billing" + หน้า `/meter-record` `/rooms` | `e2e/global-setup.ts`, `auth/sessionCookie`, `settings/mobileListRows`, `prodlike/{onboardingAcrossReplicas,workspaceProfileAcrossReplicas}`, `support/replicasWorkspace.ts` | precondition ใช้ `/users` · ลบ spec/support ของบิล/มิเตอร์/ข้ามขั้น (12 ไฟล์) · reset ของ replicas ไม่แตะตารางหอ · R1 ข้าม replica ตรวจฝั่ง "ครบแล้ว" (R2 ข้ามขั้นถูกลบ) · เพิ่ม `e2e/bakery/dormPagesRemoved.e2e-spec.ts` (Rule E) · L3: precondition ต้องจบที่ `/users` จริง (ไม่ผ่านเงียบเมื่อไป `/access-denied`) | ~35 นาที |
| 15 | คอมเมนต์อ้าง test ของห้อง | `server/tenant/infrastructure/prisma/workSpacesSchema.int-spec.ts:23` | เปลี่ยนคอมเมนต์ | ~2 นาที |
| 16 | ข้อความ หอ/ห้อง ใน UI ที่เหลือ (onboarding shell, checklist "ข้อมูลหอพัก", หน้าช่วยเหลือ, label `QUOTA_LABEL.workspaces = 'หอ'`, คำอธิบายฟอร์มช่องทางชำระ "ผู้เช่า/ใบแจ้งหนี้") | หลายไฟล์ | **ยังไม่แก้ — จดไว้** (เปลี่ยนคำเป็นงาน UX แยก) | — |
| 17 | bucket สลิปค่าเช่า (`SLIP_BUCKET`, scope `change_billing`, upload limit) | `server/share/constants/storageBuckets.ts`, `server/storage/domain/services/storageScope.service.ts`, `storageUploadLimit.service.ts`, backup workflow | **คงไว้ตามการตัดสินข้อ 5** → ส่งต่อ S2b | — |
| 18 | ปลายทางหลังตั้งค่าครบเป็นแดชบอร์ดหอ (`/`) ที่ไม่ต้องใช้ permission — พอเปลี่ยนเป็นหน้าข้อมูลร้าน (ต้องใช้ `view_setting`) role ที่ไม่มีสิทธิ์ติด `/access-denied` วนกลับ `/` (รีวิว M1/L2) | `components/settings/settingsHome.ts` (ใหม่), `app/(dashboard)/settings/page.tsx`, `app/(dashboard)/layout.tsx`, `components/settings/onboarding-complete-redirect.tsx` + spec | กติกาเดียว `settingsHomeFor(permissions)`: มี `view_setting` → `/settings/information` ไม่มี → `/settings/profile` · permission อ่านสดจาก DB ผ่าน `permissionListAction` (ไม่ cache) อ่านพัง = หน้าโปรไฟล์ · หลังตั้งค่าเพิ่งครบไปหน้านั้นตรงๆ ไม่ผ่าน `/` | ~25 นาที |

**สรุปท้าย:**
- **ลบ 694 ไฟล์** (`server/billing` 388 — เหลือ 49 ไฟล์ของช่องทางชำระ/ข้ามขั้น/checklist · `server/rooms` 72 · `server/meter` 63 · frontend 152 · e2e 12 · `prisma` 3 · อื่นๆ) — รวม ~56,800 บรรทัด
- **แก้ 80 ไฟล์ + เพิ่ม 5 ไฟล์** (ไม่นับ doc นี้ · หลังแก้ตามรีวิว) — ในจำนวนนี้ไฟล์ platform นอก domain ที่ลบ (tenant · auth · users · storage · share · หน้าแผน · tour · architecture · e2e · prisma/planCatalog) ~55 ไฟล์
- **ชั่วโมงรวมโดยประมาณ:** ~6 ชั่วโมงของ session (ตรวจแผน ~1 ชม. · TDD spec ~1 ชม. · ลบ/แก้ ~3 ชม. · quality gates + doc ~1 ชม.) — ส่วนที่กินเวลามากสุดคือโควตาห้องใน tenant (#1) และ guard ของ architecture/e2e (#12, #14) ไม่ใช่การลบ domain
- **จุดที่ควรแยกให้ดีกว่านี้ใน template รุ่นหน้า:**
  1. onboarding checklist ควรเป็นของ platform (tenant) ที่แต่ละ product ลงทะเบียนขั้นของตัวเอง — ไม่ใช่อยู่ใน billing ที่ import repo ของหอตรงๆ
  2. โควตาแผนควรเป็นรายการ feature แบบ data-driven (`QUOTA_FEATURES` จาก catalog) — ไม่ใช่ method `checkCanCreateRoom`/field `rooms` ฝังใน type
  3. helper ทั่วไป (`formatCurrency`) อย่าวางใน module ธุรกิจ
  4. สิทธิ์ที่ร้านหมดอายุยังทำได้ (`EXPIRED_ALLOWED_REDUCTIONS`) ควรมาจาก config ของ product ไม่ใช่ hardcode ใน auth
  5. fixture ของ E2E/architecture guard ควรชี้หน้าของ platform (เช่น `/users`) ไม่ใช่หน้าธุรกิจ — ไม่งั้นลบธุรกิจแล้ว guard พังทั้งชุด

### test ที่ลบภายใต้ Rule D (ส่วน "ห้อง" ที่ตัดตามแผน)
- `tenantRoomLimitCheck.orchestrator.spec.ts` ทั้งไฟล์ (11 case: TenantNotFound · trial หมดอายุ · EXPIRED/CANCELED บล็อกสร้างห้อง · ห้องที่ 11 บนแผน 10 ห้อง · boundary · override value/allowed · แผนไม่มี FeatureLimit · single round trip) + `tenantRoomLimitCheck.usecase.spec.ts` (2 case)
- `tenantLimitPublic.service.spec.ts`: 2 case ของ `checkCanCreateRoom` (forward traceId/audit จาก ALS) — แทนด้วย case ของ limit ผู้ใช้
- `planCatalog.spec.ts`: `BR-13: no self-serve plan goes above 100 rooms` (ลบ) · ส่วนห้องของ BR-12 (ตัด) · `Rule B` 35→50 ห้อง → เปลี่ยนเป็นผู้ใช้บน Growth · `BR-80` → 5 หอ / 10 ผู้ใช้ · quota per plan → หอ/ผู้ใช้
- spec quote/purchase/list ของ tenant: ไม่ลบ case — เปลี่ยน overage จากห้องเป็นผู้ใช้/หอ
- เพิ่ม Rule D: `limit ผู้ใช้และ workspace ของแผนยังบังคับใช้ หลังตัด limit ห้องออก` (checker · service · repository) + `no plan carries a room quota` (catalog)

### ผล Verification (19 ธ.ค. 2569)
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ ผ่าน (0 error / 0 warning) |
| `pnpm exec tsc --noEmit` | ✅ ผ่าน |
| `pnpm test` | ✅ 406 ไฟล์ · 2378 test ผ่านทั้งหมด (รอบหลังแก้ตามรีวิว) |
| `pnpm build` | ✅ ผ่าน — route ของหอไม่อยู่ใน build แล้ว · คืน `next-env.d.ts` แล้ว |
| `pnpm test:int` | ⚠️ หลังเจ้าของ migrate (19 ธ.ค. 2569): **71 ผ่าน / 18 fail** — ทั้ง 18 เป็น FK ของข้อมูลอ้างอิงที่ยังไม่ seed (`Membership_roleId_fkey` 10 · `Tenant_planId_fkey` 8 — ไม่มีแถว `Role`/`Plan`) ในไฟล์ tenant/users ที่ชิ้นนี้ไม่ได้แก้ logic · ต้อง `pnpm seed` แล้วรันใหม่ |
| `pnpm test:e2e` | ⛔ guard หยุดก่อนแตะ DB/เปิด browser: `E2E refuses to run: cannot confirm .env is dev — set DATA_OPS_PROJECT_REF in .env.dev` (ไม่มีไฟล์ `.env.dev` — มีแค่ `.env.dev.example`) · ต้องมี `.env.dev` + seed + บัญชี `E2E_EMAIL` + `prisma/seed-e2e-workspace.ts` ก่อน · spec ใหม่ `e2e/bakery/dormPagesRemoved` ยังไม่เคยรันจริง |
| grep `server/rooms\|server/meter` | ✅ เหลือเฉพาะ fixture ที่ยกเว้นไว้ 4 ไฟล์ (`architecture/schemaOwnership.spec.ts`, `eslint-rules/ddd-boundaries.spec.ts`, `architecture/dormBusinessRemoved.{ts,spec.ts}`) — คุมด้วย test `dormBusinessRemoved.spec.ts` |

**ค้าง (เจ้าของทำ):** migrate + `pnpm seed` + `prisma/seed-e2e-workspace.ts` (ยังสร้างข้อมูลหอ — ดู S2b) บน Supabase ใหม่ → รัน `pnpm test:int` และ `pnpm test:e2e` · manual ข้อ 4 · รีวิวแล้ว commit

---

## ภาคผนวก: ผลตรวจแผนกับโค้ดจริง (architect · 19 ธ.ค. 2569)
> baseline ก่อนแก้: `pnpm exec tsc --noEmit` ผ่าน · `pnpm test` 625 ไฟล์ / 3913 test ผ่านทั้งหมด · ยังไม่มีโค้ดถูกแก้

### ⛔ ต้องให้เจ้าของตัดสินก่อนลงมือ (แตะ platform เกินแผน)
| # | เรื่อง | ไฟล์:บรรทัด | ทางเลือก |
|---|---|---|---|
| S1 | quota "ห้อง" กระจายอยู่ใน tenant ทั้ง type + UI | `server/tenant/domain/repositories/tenant.repository.ts:16` (`PlanLimits.rooms`) · `tenant.prisma.repository.ts:22,151,470` · `domain/services/planQuotaFit.service.ts:11` (`QUOTA_FEATURES`) · `planQuotaFit.checker.ts:12-27` (`roomUsage`) · `app/(dashboard)/settings/plan/components/planLimitLines.ts:10` · `plan-page-client.tsx:53` · `help/components/PlanPriceTable.tsx:30` | (ก) ตัดเฉพาะการนับห้องใน checker/QUOTA_FEATURES คง `PlanLimits.rooms` ไว้แสดงผล · (ข) ลบ `rooms` ออกจาก type ทั้งหมด (แก้หน้าแผน/help/repo/spec หลายไฟล์) — `tenant-summary-read` ไม่ได้นับห้อง |
| S2 | ตัด `hasPaymentMethod` แล้วฟีเจอร์ "ข้ามขั้นช่องทางชำระ" (K9) พัง | `app/(dashboard)/settings/payment-methods/page.tsx:41,123,157` · `payment-methods/components/paymentSetupSkipNext.ts:10` · `e2e/settings/skipPaymentSetup.e2e-spec.ts` · `e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts` (R2) | (ก) คง `hasPaymentMethod` เป็นข้อมูลประกอบ ซ่อนกล่อง "ข้ามไปก่อน" · (ข) ลบ UI ข้ามขั้น (use-case `payment-setup-skip` ยังคงไว้ตามแผน) |
| S3 | product tour ทุกขั้นชี้ `/`, `/rooms`, `/billing`, `/meter-record` | `components/tour/tour-steps.ts:10-75` · `tour-provider.tsx:75-79` (`router.push(step.page)` → ถ้าเหลือขั้นที่ `/` ซึ่ง redirect ไป `/settings` จะวนไม่จบ) | (ก) ปิด tour ชั่วคราว (ซ่อนปุ่มใน top bar, steps ว่าง) · (ข) เขียนขั้นใหม่บนหน้าที่ยังอยู่ |
| S4 | `architecture/zodContract.spec.ts:5-10` สร้างบน schema ห้อง/สลิป/invoice/adjustment/utility ทั้งไฟล์ | — | เลือก schema ที่เหลือมาเป็นเป้าแทน (เช่น `RequestListPaymentMethodSchema`, paymentMethod dto, dto ของ tenant) ให้ rule เดิมครบทุกข้อ หรือเจ้าของกำหนดเอง |
| S5 | bucket สลิปค่าเช่ายังอยู่ใน storage/share | `server/share/constants/storageBuckets.ts:18-29` · `server/storage/domain/services/storageScope.service.ts:60` (`change_billing`) · `storageUploadLimit.service.ts:10` · `architecture/uploadLimitFitsPlans.spec.ts` · `architecture/backupWorkflow.spec.ts` (job slips) | (ก) คงไว้ทั้งหมดในชิ้นนี้ (compile ผ่าน) แล้วจดลงตารางผล · (ข) ลบ (แก้กติกา storage ของ platform) |
| S6 | flow ผู้เช่าหมดอายุลบห้อง + permission `delete_room` ใน auth | `flows/k13ExpiredOverQuota.spec.ts:10-12` (import `server/rooms`) · `server/auth/applications/authorize/authorize.orchestrator.ts:17` (`EXPIRED_ALLOWED_REDUCTIONS`) | ลบ/เขียน flow test ใหม่ให้ใช้ workspace/user แทน · คงสตริง `delete_room` หรือลบ |

### ช่องโหว่ย่อยที่แก้ได้ภายในเจตนาแผน (ทำได้เลยหลังตัดสินข้างบน)
- เก็บเพิ่มใน billing: `domain/services/paymentMethodQrImage.service.ts` (ใช้โดย `payment-method-list`/`update`) — ตกหล่นจากรายการเก็บ
- `formatCurrency` ที่หน้าแผนราคา 6 ไฟล์ import จาก `app/(dashboard)/(protected)/billing/components/billing.types.ts:133` → ย้ายไปที่กลาง (เช่น `lib/`) ก่อนลบ `/billing`
- ลบเพิ่ม: `(protected)/loadDefaultCycle*` · `components/common/draftBillWarning*` · `components/dashboard/{stats-cards,room-status-table,needs-attention}*` · `server/billing/applications/testing/**` · `infrastructure/prisma/plainScope.testing.ts` · `prisma/specialChargeCycleDate*` + `prisma/fix-special-charge-cycle-date.ts` (tsc include `**/*.ts`) · `server/tenant/applications/tenant-room-limit-check/**` + แก้ `tenantLimitPublic.container.ts`
- `onboarding-setup-complete-read` + `billingConfigPublic` มีผู้ใช้แค่ meter → ลบได้
- `profileName` contract ใช้แค่ `billingCycleEvent` (ลบ) → ลบ contract + เอา `implements` ออกจาก `profilePublic.service.ts` (method ค้างเป็น dead code)
- spec ที่ผสม payment กับหอ: `listRequest.dto.spec.ts`, `listScope.prisma.repository.spec.ts` → ตัดเหลือส่วน PaymentMethod (ห้ามลด)
- architecture: แก้รายการใน `readUseCaseLogging`, `storageUploadLimits`, `mobileListVisibility`
- e2e: **`e2e/global-setup.ts:88-90,138`** ผูกกับ workspace "E2E Billing" + `/meter-record` → แก้ ไม่งั้น e2e ทั้งชุดพัง · แก้ `sessionCookie` (ใช้ `/rooms`), `mobileListRows` · เขียน `onboardingAcrossReplicas` ใหม่ (release gate ของ incident 2026-11-19 ห้ามลบ)
- Verification ข้อ 3 (grep ต้องว่าง) จะติด fixture string ใน `schemaOwnership.spec.ts`/`ddd-boundaries.spec.ts` และคอมเมนต์ `workSpacesSchema.int-spec.ts:23` → ต้องยกเว้นหรือเปลี่ยน fixture
- `server/share/libs/billingMonth.ts`, `components/dashboard/payment-info-banner.tsx` จะไม่มีผู้ใช้ → ลบหรือคงไว้แล้วจด
- ลบ `.next/` ก่อน `tsc --noEmit` (types ของ route ที่ลบค้าง)

## ✅ การตัดสินของเจ้าของ (19 ธ.ค. 2569 — ทับแผนเดิมตรงที่ขัดกัน)
1. **quota ห้อง → (ข) ลบออกจาก platform ทั้งหมดในชิ้นนี้** — ไม่เหลือการนับ/แสดง "ห้อง" ที่ไหนเลย
   - tenant: ลบ `tenant-room-limit-check` · ตัดส่วนห้องใน `tenantLimitPublic` (container + service), `tenantLimitEvaluation.service` (คอมเมนต์/ผู้ใช้), `planQuotaFit` (checker + `QUOTA_FEATURES`), method/field ห้องใน tenant repository (`PlanLimits.rooms`, `QUOTA_FEATURE_KEYS.rooms`)
   - users: ตัด `room_management` ออกจาก `permission.repository` (คอมเมนต์ตัวอย่าง)
   - UI: ตัดบรรทัดห้องใน `plan-page-client`, `planLimitLines`, `help/PlanPriceTable` — คง limit ผู้ใช้และ workspace
   - `prisma/planCatalog.ts`: แก้ได้ (ไฟล์ค่าคงที่ ไม่ใช่ DB) — ลบ field `rooms` และแถว limit `room_management`
   - `prisma/seed.ts`: **ห้ามแตะ** → ส่งต่อ S2b
   - ลบ `'delete_room'` จาก `authorize.orchestrator.ts` ด้วย
   - Rule D ต้องผ่าน: limit ผู้ใช้และ workspace ของแผนยังบังคับใช้
2. **กล่อง "ข้ามไปก่อน" → (ก)** คง `hasPaymentMethod` เป็นข้อมูลประกอบ (ไม่บังคับ) · ซ่อนกล่องข้ามขั้น
3. **product tour → (ก)** ปิดไว้ก่อน (ขั้นใหม่มาหลังมีแท็บออเดอร์ B4–B6)
4. **`architecture/zodContract.spec.ts`** → ชี้แต่ละ rule ไปที่ schema ที่เหลือ (payment-method, tenant) ห้ามตัด test case
5. **bucket สลิปค่าเช่า** → คงไว้ก่อน จดในตารางผล + ส่งต่อ S2b
6. **flow ร้านหมดอายุ (`flows/k13`)** → เขียนใหม่บนการลบ workspace/ผู้ใช้
- ช่องโหว่ย่อย ~15 ข้อในภาคผนวก: แก้ได้เลยภายในเจตนาแผน

**การตัดสินย่อยของ Claude Code ภายในกรอบข้างบน (บันทึกไว้ให้เจ้าของรีวิว):**
- `planCatalog.FEATURES` ยังคงแถว feature `room_management` ไว้ — เพราะ `seed.ts` (ห้ามแตะ) ยังสร้าง permission `view_room`… ที่อ้าง feature นี้ด้วย FK · ลบ field `rooms` และแถว limit ทั้งหมดแล้ว → ลบ feature จริงใน S2b
- `architecture/uploadLimitFitsPlans.spec.ts` คง rule เดิม แต่แทน `plan.rooms` ด้วยค่าคงที่ (เพดานห้องใหญ่สุดเดิม = 100) จนกว่า S2b จะลบ bucket สลิป — ไม่ปิด rule

## 🔍 ผลรีวิวโค้ด (code-reviewer · 19 ธ.ค. 2569) และการตัดสิน
ไม่มี critical/high · การตัดสินของเจ้าของครบ · ไม่ลบ platform เกินแผน · schema/seed/.env ไม่ถูกแตะ

| # | สิ่งที่พบ | การตัดสิน / ผล |
|---|---|---|
| M1 | ร้านครบแล้วทุกคนไป `/settings/information` (ต้อง `view_setting`) — role ไม่มีสิทธิ์ติด `/access-denied` วนกลับ `/` | ✅ แก้ (ข): มี `view_setting` → ข้อมูลร้าน ไม่มี → `/settings/profile` · permission อ่านสดจาก DB ไม่ cache · unit test ทั้ง 2 ทาง + อ่านพัง (`settingsHome.spec.ts`, `settings/page.spec.tsx`) |
| M2, M3 | e2e พร้อมเพย์ผ่านได้โดยไม่มี QR จริง / skip เงียบ | ❎ ไม่ต้องแก้ — เจ้าของซ่อนช่องทางชำระในรุ่นแรก ลบ `e2e/settings/promptPayQr.e2e-spec.ts` แล้ว · unit spec เดิมของช่องทางชำระคงไว้ |
| M4 | release gate R1 ข้าม replica ไม่ตรวจเหตุการณ์ 2026-11-19 แล้ว (ตรวจแค่ฝั่ง "ครบแล้ว") | ⚠️ เจ้าของยอมรับช่องว่างจนถึง B2 → ส่งต่อ B2 (บังคับก่อนขึ้นเว็บ) |
| M5 | 7 case `PATTERN` ใน `zodContract.spec.ts` ทดสอบ zod ไม่ใช่ schema ของแอป | ✅ ติด `// B2:` ทั้ง 7 case → ส่งต่อ B2 |
| L1 | คอมเมนต์ `(protected)/layout.tsx` ยังพูดถึงขั้นของหอ | ✅ แก้ |
| L2 | หลังตั้งค่าครบ `router.replace("/")` เด้งกลับหน้าเดิม | ✅ แก้ — ไปหน้าตั้งค่าที่ role เปิดได้ตรงๆ (กติกาเดียวกับ M1) |
| L3 | global-setup ผ่านเงียบเมื่อ `/users` ไป `/access-denied` | ✅ แก้ — ต้องจบที่ `/users` จริง |
| L4 | หน้าช่วยเหลือยังอธิบายหน้าของหอ | จดไว้ (ตารางผล #16) |
| L5 | seed ใหม่ยังสร้างเมนูห้อง/มิเตอร์/บิลที่ตอบ 404 | อยู่ใน S2b · **ตอน manual ข้อ 4 จะเห็นเมนูเหล่านี้ — ไม่ใช่ bug ของชิ้นนี้** |
| L6 | `uploadLimitFitsPlans.spec.ts` กลายเป็นเทียบค่าคงที่ | ✅ ระบุชื่อใน S2b ให้ลบทิ้ง |

## 📦 ส่งต่อ S2b
- **seed:** seed ใหม่ต้องไม่มีแถว `Feature`/`PlanFeature`/`FeatureLimit`/`Permission`/`RolePermission`/`Menu` ของ `room_management` (รวม `meter_management`, `billing_management` ที่เป็นของหอ) · ลบแถว feature `room_management` ออกจาก `prisma/planCatalog.ts` `FEATURES` พร้อมกัน
- **bucket สลิปค่าเช่า:** `server/share/constants/storageBuckets.ts` (`SLIP_BUCKET`), `server/storage/domain/services/storageScope.service.ts` (`change_billing`), `storageUploadLimit.service.ts`, `architecture/uploadLimitFitsPlans.spec.ts` (ค่าคงที่ 100 ห้อง — **ลบ test นี้ทิ้งพร้อม bucket** ไม่ใช่ปล่อยค้าง · รีวิว L6), `architecture/backupWorkflow.spec.ts` + workflow backup (job slips)
- **schema/model ของหอ** ใน `prisma/schema/{rooms,meter,billing}.prisma` (ยกเว้น `PaymentMethod`, `PaymentSetupSetting`) + migration baseline ใหม่
- **สคริปต์ prisma ของหอที่ยัง compile ได้:** `prisma/seed-e2e-workspace.ts` (seed ข้อมูลหอให้ e2e)
- **e2e/seed หลังลบ:** `prisma/seed-e2e-workspace.ts` ยังสร้างห้อง/ค่าน้ำไฟ/workspace "E2E Billing" (ไม่มี spec ใช้ "E2E Billing" แล้ว) · `prisma/e2eWorkspace.constants.ts` (`E2E_BILLING_WORKSPACE_NAME`) · `e2e/support/replicaTracking.spec.ts` ใช้ `/meter-record` เป็นแค่สตริงตัวอย่าง
- **โค้ดที่ไม่มีใครใช้แล้ว:** `payment-info-banner.tsx`, `PaymentSetupSkip.tsx`, `paymentSetupSkipNext.ts`, use case ข้ามขั้นช่องทางชำระ, `billingMonth.ts` — ตัดสินใจว่าเก็บหรือลบ
- **ช่องทางชำระ/พร้อมเพย์ (รุ่น ข):** รุ่น (ข) ต้องเขียน e2e พร้อมเพย์ QR ของจริงเมื่อเปิดช่องทางชำระกลับมา (ตรวจ QR element จริง · คอลัมน์ประเภท · เลขพร้อมเพย์ · ล้างแถวค้างก่อนรัน · fail ไม่ใช่ skip — ดูรีวิว M2/M3)

## 📦 ส่งต่อ B2
- **⛔ บังคับก่อนขึ้นเว็บทุกครั้ง (incident 2026-11-19):** release gate R1 ข้าม replica (`e2e/prodlike/onboardingAcrossReplicas.e2e-spec.ts`) ตอนนี้ตรวจแค่ร้านที่ "ครบแล้ว" ยังครบ — ค่า cache เก่าต่อ replica ก็ผ่านได้ · B2 ต้องคืนการตรวจ "ไม่ครบ → ครบ" ข้าม 2 replica (ใช้ขั้นบังคับที่สลับได้ เช่น สินค้า หรือเปลี่ยน guard ให้ระบุ workspace ด้วย marker คงที่แทนชื่อ แล้วสลับชื่อเป็น "Default") ก่อน deploy เว็บ
- **`zodContract.spec.ts` `PATTERN`:** 7 case ที่ติด `// B2:` — ย้ายไปชี้ schema สินค้า/ราคาจริง แล้วลบ `PATTERN`
- **ขั้นบังคับใหม่ (สินค้า/แพ็ก):** เพิ่มใน `REQUIRED_PAGE_PRIORITY` (`app/(dashboard)/settings/page.tsx`) + `isOnboardingComplete` — ปลายทางหลังครบยังใช้ `settingsHomeFor` (permission อ่านสด ไม่ cache)
