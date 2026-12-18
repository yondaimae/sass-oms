# กฎทางธุรกิจ (Business Rules) — CodeNormal Dorm

> สถานะ ณ 2026-10-27 (branch `develop` @ `3d5189c`) — สรุปจากโค้ดจริง (domain errors, domain services, zod DTO,
> orchestrator guards) ไม่ใช่จากแผน — ทุกข้ออ้างอิงไฟล์ที่บังคับกฎนั้นไว้
> ภาพรวมฟีเจอร์ดู `docs/feature-overview.md`, วิธีใช้งานดู `docs/manual/user-manual.md`
>
> ถ้าแก้กฎข้อไหนในโค้ด ให้อัปเดตไฟล์นี้ด้วย

## 0. โครงสร้างข้อมูลหลัก

- **Tenant** = บัญชีลูกค้า 1 ราย ถือแผน (plan) และโควตา
- **Workspace** = หอพัก 1 แห่งภายใต้ tenant — ข้อมูลทุกอย่าง (ห้อง มิเตอร์ บิล ตั้งค่า) แยกขาดต่อ workspace
- **Membership** = ผู้ใช้ 1 คนใน workspace 1 แห่ง พร้อม role
- ทุก query กรองด้วย `workSpaceId` ที่มาจาก session (`getAuthorizedActionContext`) เสมอ — ไม่รับ workspace จาก client

---

## 1. บัญชีและการเข้าสู่ระบบ (`server/auth`)

| # | กฎ | บังคับที่ |
|---|---|---|
| A1 | สมัครสมาชิก = สร้าง tenant (trial) + workspace + profile ในขั้นเดียว ถ้าขั้นไหนล้ม ลบ auth user ทิ้ง (rollback) | `signupEmail.orchestrator.ts` |
| A2 | อีเมลซ้ำสมัครไม่ได้ | `SignUpEmailAlreadyExistsError` |
| A3 | อีเมลที่เคยใช้สิทธิ์ทดลองใช้ฟรีแล้ว รับ trial ซ้ำไม่ได้ — ต้องเข้าระบบด้วยบัญชีเดิมแล้วซื้อแผน | `TrialAlreadyUsedError` |
| A4 | ต้องยืนยันอีเมลก่อนเข้าสู่ระบบ | `EmailNotConfirmedError` |
| A5 | ขอลิงก์รีเซ็ตรหัสผ่านได้ไม่เกิน 3 ครั้งต่อ 15 นาที | `TooManyResetRequestsError` |
| A6 | ลิงก์รีเซ็ตใช้ได้ครั้งเดียว (claim แบบ atomic) และมีวันหมดอายุ | `InvalidOrExpiredResetTokenError` |
| A7 | รหัสผ่านใหม่ห้ามซ้ำรหัสเดิม; เปลี่ยน/รีเซ็ตรหัสแล้ว revoke session อื่นทั้งหมด | `SamePasswordError`, `SessionRevokeError` |
| A8 | sign-in, signup, ลืมรหัส, ตรวจรหัสปัจจุบัน และอัปโหลดไฟล์ มี rate limit | `TooManyAuthAttemptsError` |
| A9 | ผู้ใช้ทำงานได้เฉพาะ workspace ที่ตนเป็นสมาชิก; ใช้หลายแท็บคนละ workspace พร้อมกันไม่ได้ | `MemberShipNotFound`, `WorkspaceTabGuard` |

## 2. แผน โควตา และการหมดอายุ (`server/tenant`)

### 2.1 แผนและโควตา (`prisma/planCatalog.ts`)

| แผน | ราคา / 30 วัน | ห้อง | หอพัก | ผู้ใช้ (รวมทุกหอ) |
|---|---|---|---|---|
| Free Trial (30 วัน) | 0 | ไม่จำกัด | 1 | 3 |
| Basic | 99 | 10 | 1 | 3 |
| Starter | 199 | 20 | 1 | 3 |
| Growth | 499 | 50 | 2 | 5 |
| Pro | 899 | 100 | 5 | 10 |
| Reference (ซื้อไม่ได้) | 0 | ไม่จำกัด | ไม่จำกัด | 3 |

| # | กฎ | บังคับที่ |
|---|---|---|
| P1 | ทุกแผนได้ทุก feature — ต่างกันแค่โควตา ห้อง/หอ/ผู้ใช้ | `TenantLimitEvaluationService` |
| P2 | สร้างเกินโควตาไม่ได้: `จำนวนเดิม + จำนวนที่ขอ > limit` → ปฏิเสธ (limit `null` = ไม่จำกัด; override ราย tenant มาก่อนค่าของแผน) | `RoomLimitExceededError`, `WorkSpaceLimitExceededError`, `UserLimitExceededError` |
| P3 | โควตาผู้ใช้นับเป็น **จำนวนคนไม่ซ้ำรวมทุกหอของ tenant** — owner ที่อยู่ 3 หอ = 1 seat | `userInvite.orchestrator.ts` |

### 2.2 สถานะและการหมดอายุ (`tenantStatusEvaluation.service.ts`)

| # | กฎ |
|---|---|
| E1 | สถานะคำนวณแบบ lazy จากวันที่ ไม่ต้องรอ cron |
| E2 | **Trial** เลย `trialEndsAt` = หมดอายุทันที (ไม่มีช่วงผ่อนผัน) |
| E3 | **แผนที่จ่ายเงิน** เลย `currentPeriodEnd` = `PAST_DUE` (ผ่อนผัน **3 วัน** ยังใช้งานได้ปกติ + แบนเนอร์เตือน) → พ้น 3 วัน = `EXPIRED` |
| E4 | `EXPIRED`/`CANCELED` = โหมดดูอย่างเดียวทั้งแอป — server ปฏิเสธทุก mutation (`TenantExpiredError`) |
| E5 | เตือนล่วงหน้าเมื่อเหลือ ≤ 3 วัน (แบนเนอร์ + อีเมล) — อีเมลส่ง 2 ครั้งต่อรอบ: ใกล้หมด และหมดแล้ว/เข้าช่วงผ่อนผัน โดยใช้กติกาเดียวกับแบนเนอร์เสมอ |
| E6 | แผนที่ไม่มี `currentPeriodEnd` (เช่น Reference) ไม่หมดอายุ |

### 2.3 การซื้อ / ต่ออายุ / อัปเกรดแผน (`planChangePricing.service.ts`, `planPurchaseOrder.service.ts`)

| # | กฎ |
|---|---|
| B1 | ซื้อแผนได้เฉพาะ **OWNER** (permission `purchase_plan`, ไม่ให้ SUPER_ADMIN); แผน Reference/Free Trial ซื้อเองไม่ได้ (`TenantPlanPurchaseNotPurchasableError`) |
| B2 | **ซื้อใหม่ (NEW)** — ไม่มีวันที่จ่ายไว้เหลือ (trial, หมดอายุ, ช่วงผ่อนผัน): จ่ายเต็มราคา |
| B3 | **ต่ออายุ (RENEWAL)** — แผนเดิม ทำได้เมื่อเหลือ **≤ 7 วัน** เท่านั้น (`PlanRenewalTooEarlyError`), จ่ายเต็มราคา |
| B4 | **อัปเกรด (UPGRADE)** — แผนที่ราคาต่อวันสูงกว่า: ส่วนลด = `floor(วันคงเหลือ × ราคาเดิม ÷ วันของรอบเดิม)` (ปัดลงเป็นบาทเต็ม), ยอดโอน = ราคาแผนใหม่ − ส่วนลด; ยอด ≤ 0 → ทำไม่ได้ (`PlanChangeNotPayableError`) |
| B5 | **ลดระดับ** ทำไม่ได้ขณะยังมีวันที่จ่ายไว้เหลือ (`PlanDowngradeNotAllowedError`) — รอรอบหมดแล้วซื้อใหม่ |
| B6 | วันสิ้นสุดรอบใหม่: ต่อก่อนหมด **หรือในช่วงผ่อนผัน** → ต่อท้ายวันสิ้นสุดเดิม (วันผ่อนผันไม่ใช่วันฟรี); พ้นผ่อนผันแล้ว/มาจาก trial → นับจากวันที่อนุมัติ |
| B7 | ใบสั่งซื้อ (`PO…`) ล็อกยอดตอนออกใบ, ค้างได้ **ทีละ 1 ใบ** (`TenantPlanPurchasePendingExistsError`) |
| B8 | ใบที่ยังไม่แนบสลิปหมดอายุใน **3 วัน** (`PlanOrderExpiredError`) — ใบที่แนบสลิปแล้วรอตรวจไม่หมดอายุ |
| B9 | แอดมินปฏิเสธต้องระบุเหตุผล; ปฏิเสธแล้วลูกค้ามีเวลาแนบสลิปใหม่อย่างน้อย 3 วันนับจากตอนปฏิเสธ (ไม่ลดวันที่เหลือเดิม) |
| B10 | ถ้าแผนของ tenant เปลี่ยนระหว่างรอตรวจ แอดมินอนุมัติใบนั้นไม่ได้ ต้องปฏิเสธให้ออกใบใหม่ (`PlanChangedSincePurchaseError`) |
| B11 | สลิปซ้ำ: ระบบเตือนแอดมิน (ไม่บล็อก) |

## 3. หอพัก (Workspace) และการตั้งค่าครั้งแรก

| # | กฎ | บังคับที่ |
|---|---|---|
| W1 | จำนวนหอจำกัดตามแผน; หมดอายุแล้วสร้างหอใหม่ไม่ได้ | `WorkSpaceLimitExceededError`, `WorkSpacePlanExpiredError` |
| W2 | ลบหอที่กำลังใช้งานอยู่ (active) ไม่ได้ — ต้องสลับไปหออื่นก่อน | `WorkSpaceCannotDeleteActiveError` |
| W3 | ต้องตั้งค่าครบ **6 ขั้น** ก่อนใช้งานแอปเต็มรูปแบบ: ข้อมูลหอพัก, ช่องทางรับชำระ, ค่าส่วนกลาง (หรือเลือก "ไม่เก็บ"), อัตราค่าน้ำ/ไฟ, วันตัดรอบ, ห้องพัก | `onboardingChecklist.dto.ts` |
| W4 | ตั้งค่าครบแล้ว ระบบพาไปหน้า Dashboard อัตโนมัติ | `onboarding-complete-redirect.tsx` |
| W5 | วิซาร์ดสร้างห้องแบบ batch ใช้ได้เฉพาะตอนหอยังไม่มีห้อง — หลังจากนั้นเพิ่มทีละห้อง | `RoomBatchAfterSetupError` |

## 4. ผู้ใช้และสิทธิ์ (`server/users`)

| # | กฎ | บังคับที่ |
|---|---|---|
| U1 | role ที่ตั้งให้สมาชิกได้มีแค่ **OWNER** และ **OPERATOR** (SUPER_ADMIN เป็น role ระดับแพลตฟอร์ม, USER ไม่มีสิทธิ์ใช้งานจริง) | `assignableRoleSchema` |
| U2 | หอต้องมี OWNER อย่างน้อย 1 คนเสมอ — ลด role / นำ OWNER คนสุดท้ายออกไม่ได้ | `LastOwnerError` |
| U3 | นำตัวเองออกจากหอไม่ได้ | `CannotRemoveSelfError` |
| U4 | เพิ่มคนที่เป็นสมาชิกหอนี้อยู่แล้วไม่ได้ | `MemberAlreadyInWorkspaceError` |
| U5 | เชิญคนใหม่ = สร้างบัญชี + ส่งอีเมลให้ตั้งรหัสผ่าน; คนที่มีบัญชีแล้ว (รวมจาก tenant อื่น) = เพิ่มเข้าหอโดยไม่สร้างบัญชีใหม่ + อีเมลแจ้ง | `userInvite.orchestrator.ts` |
| U6 | คนที่ถือ seat ใน tenant อยู่แล้ว (สมาชิกหออื่น) ไม่กิน seat เพิ่ม — tenant ที่ seat เต็มยังเพิ่มเขาเข้าหออื่นได้ | ข้อ P3 |
| U7 | สิทธิ์แบบ `view_/add_/change_/delete_<feature>` ต่อ role; ทุก server action ตรวจสิทธิ์ เมนูแสดงเฉพาะที่มี `view_*` | `getAuthorizedActionContext`, `menuAccess.service.ts` |
| U8 | PII ในโปรไฟล์ (ชื่อ เบอร์) เข้ารหัสใน DB และห้ามลง log | `logging.helper.ts` |

## 5. ห้องพัก (`server/rooms`)

| # | กฎ | บังคับที่ |
|---|---|---|
| R1 | ชื่อห้องห้ามซ้ำในหอเดียวกัน (ทั้งสร้างเดี่ยวและ batch — batch บอกห้องที่ซ้ำ) | `RoomNameExistError`, `RoomBatchNameExistError` |
| R2 | จำนวนห้องจำกัดตามแผน; หมดอายุแล้วสร้างห้องไม่ได้ | `RoomLimitExceededError`, `RoomPlanExpiredError` |
| R3 | batch สร้างได้สูงสุด **300 ห้อง/ครั้ง**; ทุกห้องต้องมีเรทราคาเดียวพอดี และเรทต้องอ้างห้องที่สร้างจริง | `ROOM_BATCH_LIMIT`, `RoomBatchUnassignedError`, `RoomBatchUnknownRoomNumberError` |
| R4 | ลบห้อง = soft delete — บิลเก่ายังอยู่ แต่แก้บิลของห้องที่ถูกลบไม่ได้ | `InvoiceRoomDeletedError` |
| R5 | สถานะห้อง: `VACANT` / `OCCUPIED` | `rooms.prisma` |

## 6. ตั้งค่าค่าใช้จ่าย (`server/billing`)

| # | กฎ | บังคับที่ |
|---|---|---|
| C1 | **วันตัดรอบ** (cutoff day) ตั้งได้ **25–31**, ตั้งได้ครั้งเดียวต่อหอ | `billingConfig.dto.ts`, `BillingConfigExistError` |
| C2 | เปลี่ยนวันตัดรอบไม่ได้หลังออกบิลแล้ว (กันช่วงบิลเก่าคลาดเคลื่อน) | `BillingConfigCutoffDayLockedError` |
| C3 | อัตราค่าน้ำ/ไฟ (บาทต่อหน่วย) ตั้งได้ 1 รายการต่อประเภท | `UtilitySettingExistError` |
| C4 | ค่าส่วนกลาง: ชื่อห้ามซ้ำในหอ; คิดเต็มจำนวน **ต่อห้อง**; รายการ 0 บาทไม่ขึ้นในบิล | `CommonExpenseNameExistError`, `billingCalculation.service.ts` |
| C5 | เลือก "ไม่เก็บค่าส่วนกลาง" ได้เฉพาะตอนไม่มีรายการเหลือ — เพิ่มรายการภายหลังจะยกเลิกสถานะนี้เอง | `CommonExpenseNotCollectedConflictError` |
| C6 | ค่าบริการเสริมรายเดือน (subscription): ชื่อห้ามซ้ำในห้องเดียวกัน | `RoomSubscriptionNameExistError` |
| C7 | ส่วนลด/ส่วนเพิ่ม (adjustment) มีช่วงเดือนเริ่ม–สิ้นสุด; ชื่อเดียวกันในห้องเดียวกันห้ามช่วงซ้อนกัน | `AdjustmentPeriodOverlapError` |
| C8 | ช่องทางรับชำระสูงสุด **2 ช่องทาง/หอ** | `MAX_PAYMENT_METHODS_PER_WORKSPACE` |
| C9 | **พร้อมเพย์**: ต้องมีเลขพร้อมเพย์ (10 หรือ 13 หลัก) — ระบบสร้าง QR พร้อมยอดเงินเอง ไม่ต้องอัปโหลดรูป | `paymentMethod.dto.ts` |
| C10 | **โอนธนาคาร**: ต้องมีชื่อธนาคาร เลขบัญชี และ **QR ที่อ่านได้เป็น Thai QR จริง** (ตรวจ EMVCo + CRC) — เก็บเป็นข้อความ payload ไม่ใช่รูป | `thaiQrPayload.service.ts` |

### 6.1 ล็อกการตั้งค่าหลังออกบิล (กันยอดในบิลกับตั้งค่าไม่ตรงกัน)

| # | กฎ | บังคับที่ |
|---|---|---|
| L1 | **ส่วนลด/ส่วนเพิ่ม**: ช่วงที่ยังไม่มีเดือนไหนออกบิล แก้/ลบได้อิสระ; ถ้ามีเดือนที่ออกบิลแล้ว → สร้าง/ลบไม่ได้ และแก้ได้แค่ "ย่อเดือนสิ้นสุด" (ห้ามต่ำกว่าเดือนที่ออกบิลแล้ว, ห้ามแก้ชื่อ/ยอด/ประเภท/เดือนเริ่ม) | `adjustmentEditableGuard.service.ts` |
| L2 | **ค่าใช้จ่ายพิเศษ**: ถ้าวันที่เกิด (`occurredAt`) อยู่ในรอบที่ออกบิลแล้ว → สร้าง/แก้/ลบไม่ได้ทั้งรายการ | `specialChargeEditableGuard.service.ts` |
| L3 | **ค่าบริการเสริม**: ล็อกเมื่อออกบิลแล้ว (แบบเดียวกัน) | `roomSubscriptionEditableGuard.service.ts` |
| L4 | รายการที่ถูกล็อกต้องแก้ผ่านหน้า **แก้ไขบิล** เท่านั้น | ข้อ I6 |

## 7. มิเตอร์น้ำ-ไฟ (`server/meter`)

| # | กฎ | บังคับที่ |
|---|---|---|
| M1 | บันทึกมิเตอร์ได้เมื่อ **วันนี้ ≥ วันตัดรอบ** | `MeterRecordCutOffDayError` |
| M2 | ต้องตั้งอัตราค่าน้ำ/ไฟของประเภทนั้นก่อน | `MeterUtilityRateNotConfiguredError` |
| M3 | เลขปัจจุบันต้อง **≥ เลขครั้งก่อน** | `meterRecord.dto.ts` |
| M4 | ค่าน้ำ/ไฟ = `(เลขปัจจุบัน − เลขครั้งก่อน) × ราคาต่อหน่วย` ปัด 2 ตำแหน่ง — ใช้ราคาจากการตั้งค่าของหอ | `meterRecordCreate.orchestrator.ts` |
| M5 | 1 ห้อง 1 ประเภท ต่อ 1 รอบบิล — บันทึกซ้ำไม่ได้ | `MeterRecordAlreadyExistError` |
| M6 | บันทึกได้ครั้งละ 1 รอบบิลเท่านั้น (ห้ามปนรอบ) และต้องเป็นห้องของหอนี้ | `MeterRecordMixedCycleError`, `MeterRecordRoomNotFoundError` |
| M7 | ห้องที่มีบิล live ของเดือนนั้น (รวมบิลร่าง) บันทึกมิเตอร์จากหน้ามิเตอร์ไม่ได้ (ล็อกต่อห้อง) — บิลร่าง: ลบบิลร่างแล้วจดใหม่, บิลที่เผยแพร่แล้ว: แก้ผ่านหน้าแก้ไขบิล | `MeterEditableGuardService` |
| M8 | ไม่มีการแก้/ลบมิเตอร์ตรงๆ — แก้ค่าด้วย **correction** (ปิดแถวเดิม สร้างแถวใหม่ `referenceId` = แถวเดิม) ทางหน้ามิเตอร์ หรือหน้าแก้ไขบิล (ผ่าน `MeterReadingPublicService.reviseCorrection` ใน transaction ของ billing) | `meter-record-create`, `meter-record-revise-correction` |
| M9 | **ห่วงโซ่เป็นของ server:** เลขครั้งก่อน = เลขปัจจุบันของแถว active ล่าสุดก่อนเดือนนั้น (ห้อง/ประเภทเดียวกัน); ไม่มี = เลขแรก ใช้เลขที่เจ้าของกรอก — หน้าเว็บส่งเลขไม่ตรง → ปฏิเสธให้โหลดใหม่ | `MeterChainService`, `MeterPrevReadingMismatchError` |
| M10 | แก้ที่หน้าแก้ไขบิล: เลขครั้งก่อนของเลขที่ไม่ใช่เลขแรกแก้ไม่ได้ (ยกเว้นตั้งกลับเป็นเลขก่อนหน้า) | `MeterPrevReadingLockedError` |
| M11 | เลขปัจจุบันเปลี่ยน → เลขครั้งก่อนของเลขถัดไปเลื่อนตามใน transaction เดียวกัน ถ้าเดือนของเลขถัดไปยังไม่มีบิล live; มีบิล (รวมร่าง) → ปฏิเสธ; เลขถัดไปน้อยกว่าเลขใหม่ → ปฏิเสธ | `planMeterCascades`, `MeterLaterMonthBilledError`, `MeterNextReadingBelowError` |
| M12 | ทุกการแก้ log ค่าเก่า/ใหม่ (เลขและยอด รวมแถวที่เลื่อนตาม) ลง `AuditLog` (`MeterRecordCreate`, `MeterRecordReviseCorrection`); `InvoiceItemRevise` log รายการบิลก่อนแก้ | `meterCorrectionAudit` |

ดู docs/fix/meter/meter-reading-correction.md

## 8. รอบบิลและใบแจ้งหนี้ (`server/billing`)

### 8.1 ช่วงเวลาของรอบบิล (`billingPeriod.service.ts`)

| # | กฎ |
|---|---|
| T1 | วันสิ้นสุดรอบ = วันตัดรอบของเดือนรอบบิล |
| T2 | วันเริ่มรอบ = วันถัดจากวันสิ้นสุดของรอบก่อนหน้า (รอบแรก = วันถัดจากวันตัดรอบของเดือนก่อน) — ช่วงบิลจึงต่อเนื่องไม่มีช่องว่าง/ไม่ซ้อน |
| T3 | วันครบกำหนดชำระ (`dueDate`) = วันสร้างรอบ + 10 วัน (ค่าคงที่ `PAYMENT_DUE_DAYS` ใน `paymentDue.policy.ts`, BR-65) — ครบกำหนดวันนั้นเองยังไม่นับว่าค้าง |

### 8.2 การสร้างรอบบิล (`billingCycleGenerate.orchestrator.ts`)

| # | กฎ |
|---|---|
| G1 | 1 ช่วงเวลา มีได้ 1 รอบบิล (`BillingCycleExistError`) |
| G2 | ต้องมีห้องอย่างน้อย 1 ห้อง และไม่เกิน **100 ห้อง/ครั้ง** (`BillingCycleEmptyError`, `BillingCycleTooManyRoomsError`) |
| G3 | สร้างบิลทุกห้องที่ยังไม่ถูกลบ ในธุรกรรมเดียว (สำเร็จทั้งหมดหรือไม่สร้างเลย) |
| G4 | สร้างบิลเพิ่มรายห้อง / regenerate ทำได้เมื่อวันนี้ ≥ วันตัดรอบ (`BillingWindowNotOpenError`) และห้องนั้นต้องยังไม่มีบิลในรอบ (`InvoiceAlreadyExistError`) |

### 8.3 การคำนวณยอดบิลต่อห้อง (`billingCalculation.service.ts`)

ยอดรวม = ผลรวมรายการต่อไปนี้ แล้ว **ปัดลงเป็นจำนวนเต็มบาทครั้งเดียวที่ยอดรวม** (ยอดชำระไม่เกินผลรวมรายการ เช่น 6,543.82 → 6,543 · รายการย่อยเก็บทศนิยมเดิม — `floorBaht`) ใบแจ้งหนี้แสดงส่วนต่างเป็นแถว "ปัดเศษ" (ติดลบ) และไม่แสดงเมื่อยอดลงตัว — `docs/fix/billing/floor-invoice-total.md`

| ลำดับ | หมวด | ที่มาของยอด |
|---|---|---|
| 1 | `BASE_RENT` ค่าเช่าห้อง | ราคาห้อง |
| 2 | `UTILITY` ค่าไฟ / ค่าน้ำ | มิเตอร์ของรอบ (ข้อ M4) |
| 3 | `SUBSCRIPTION` ค่าบริการเสริม | subscription ของห้อง |
| 4 | `COMMON_EXPENSE` ค่าส่วนกลาง | ทุกรายการของหอ เต็มจำนวนต่อห้อง (ข้าม 0 บาท) |
| 5 | `ADJUSTMENT` ส่วนลด (ติดลบ) / ส่วนเพิ่ม (บวก) | adjustment ที่ช่วงเดือนครอบเดือนเริ่มของรอบ |
| 6 | `SPECIAL_CHARGE` ค่าใช้จ่ายพิเศษ | รายการที่ `occurredAt` อยู่ในช่วงรอบ + รายการที่ถูกเลื่อนมาจากรอบก่อน |

### 8.4 สถานะบิล: `DRAFT` → `PUBLISHED` → `PAID`

| # | กฎ | บังคับที่ |
|---|---|---|
| I1 | เผยแพร่ได้เฉพาะฉบับร่าง (ทั้งรอบหรือรายห้อง) | `BillingCycleNotDraftError`, `InvoiceNotDraftError` |
| I2 | ลบรอบบิลได้เฉพาะรอบที่ยังเป็นฉบับร่าง | `billingCycleDelete.orchestrator.ts` |
| I3 | mark paid ได้เฉพาะบิล/รอบที่เผยแพร่แล้ว — ชำระรายห้องแยกจากห้องอื่นในรอบได้ (มีสลิป หรือไม่มีสลิปสำหรับเงินสด/ผ่อนชำระที่ได้รับครบ); ห้องสุดท้ายที่ชำระปิดรอบเป็น `PAID` ใน transaction เดียวกัน | `InvoiceNotPublishedError`, `BillingCycleNotPublishedError`, `invoice.prisma.repository.ts#markPaid` |
| I3a | **ไม่รับชำระบางส่วน (Phase 1):** ยืนยันชำระ/แทนที่สลิปได้เมื่อยอด ≥ ยอดบิล (โอนเกินรับได้); บันทึกสลิปกับเปลี่ยนเป็น `PAID` ใน transaction เดียว | `PaymentAmountBelowTotalError`, `invoiceConfirmPayment.orchestrator.ts` |
| I4 | ยกเลิกบิลที่ชำระแล้วไม่ได้ | `InvoiceNotCancellableError` |
| I5 | แนบสลิปได้เฉพาะบิลที่เผยแพร่แล้วหรือชำระแล้ว; ไฟล์สลิปต้องอยู่ใน path ของหอนี้ | `SlipInvoiceNotPayableError`, `SlipPathInvalidError` |
| I6 | **แก้รายการในบิล** ได้ทั้งฉบับร่างและเผยแพร่แล้ว แต่ **ห้ามแก้บิลที่ชำระแล้ว**; การแก้ไม่เขียนทับ — ปิดรายการเดิม (`isActive=false`) แล้วสร้างใหม่พร้อมเหตุผล (lineage) | `InvoiceRevisionLockedError` |
| I7 | แก้ได้เฉพาะหมวด มิเตอร์ / ค่าบริการเสริม / ค่าพิเศษ / ส่วนลด-ส่วนเพิ่ม | `InvoiceItemReviseUnsupportedCategoryError` |
| I8 | **ค้างชำระ** = บิลสถานะ `PUBLISHED` ที่ `dueDate` ของรอบผ่านไปแล้ว | `invoice.prisma.repository.ts#aggregateOverdue` |
| I9 | ทุกการกระทำกับรอบบิล (สร้าง เผยแพร่ ชำระ ลบ ยกเลิก regenerate) บันทึกลงประวัติการดำเนินการของรอบ | `BillingCycleEventAction` |

### 8.5 แดชบอร์ด "ต้องดำเนินการ" (`dashboardAttention.service.ts`)

| ประเภท | เงื่อนไข |
|---|---|
| บิลค้างชำระ | ข้อ I8 — แสดงจำนวนและยอดรวม |
| จดมิเตอร์ไม่ครบ | ถึงวันตัดรอบแล้ว + ยังไม่มีรอบของเดือนนี้ + มีห้อง `OCCUPIED` ที่ยังไม่มีเลขครบทุกประเภทที่ตั้งอัตราไว้ |
| ยังไม่สร้างรอบบิล | ถึงวันตัดรอบแล้ว + ยังไม่มีรอบของเดือนนี้ + มีห้องที่มีผู้เช่า |
| บิลฉบับร่างค้าง | มีบิล `DRAFT` |

## 9. ไฟล์และ Storage (`server/storage`)

| # | กฎ |
|---|---|
| S1 | รับเฉพาะรูป JPG, PNG, WebP, GIF, HEIC (ตรวจจากเนื้อไฟล์จริง ไม่ใช่นามสกุล) |
| S2 | ขนาดสูงสุด: รูปโปรไฟล์ / โลโก้ / QR **2 MB**; สลิปผู้เช่า / สลิปซื้อแผน **10 MB** |
| S3 | อัปโหลดผ่าน server เท่านั้น, path ผูกกับ workspace, มี rate limit ต่อชั่วโมง |
| S4 | เปิดดูสลิปผ่าน signed URL และบันทึก audit log ทุกครั้ง (รู้ว่าใครเปิดไฟล์อะไรเมื่อไร) |
| S5 | ไฟล์ที่อัปโหลดแล้วไม่ถูกใช้งาน ถูกลบอัตโนมัติ (cron `upload-cleanup`); bucket หลักฐานลบไม่ได้ |

## 10. Audit และข้อมูลส่วนบุคคล

| # | กฎ |
|---|---|
| X1 | ทุก mutation และทุกความล้มเหลวบันทึกลง `AuditLog`; การอ่านบันทึกแค่ debug log |
| X2 | ห้ามมีชื่อ อีเมล เบอร์ รหัสผ่าน หรือ signed URL ใน log — ระบบ redact ให้อีกชั้น |
| X3 | log และข้อมูล auth เก่าถูกลบตามรอบ (cron `log-retention`, `auth-retention`) |
