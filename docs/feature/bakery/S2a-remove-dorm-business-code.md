# S2a · ลบ business ของหอ (โค้ดเท่านั้น) — เก็บ platform ไว้ครบ

> **สถานะ: ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้** · ขอบเขตเจ้าของ OK 19 ธ.ค. 2569 12:10 (แชต dev · Crumb)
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
  - e2e `e2e/settings`: `it('เพิ่มช่องทางพร้อมเพย์ของร้าน → เห็น QR')` (ถ้ามี spec เดิมให้คงไว้)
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

| # | จุดผูก | ไฟล์ | แก้อย่างไร | เวลา |
|---|---|---|---|---|
| 1 | tenant นับห้องเพื่อคุม limit แผน | `server/tenant/...` | (เติม) | |
| 2 | onboarding checklist อยู่ใน billing + รายการของหอ | `server/billing/applications/onboarding-checklist-read` | (เติม) | |
| 3 | Public Service ของ tenant/users/storage implement contract ของ billing | | (เติม) | |
| 4 | ข้อความ หอ/ห้อง ในหน้าแผนราคา/อีเมล/notification | | (เติม — ยังไม่แก้ในชิ้นนี้ แค่จด) | |
| … | | | | |

**สรุปท้าย (เติมตอนจบ):** จำนวนไฟล์ที่ลบ · จำนวนไฟล์ platform ที่ต้องแก้ · ชั่วโมงรวม · จุดที่ควรแยกให้ดีกว่านี้ใน template รุ่นหน้า
