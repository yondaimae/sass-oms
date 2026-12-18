# Paid Plan Expiry + Grace Period (แผนที่จ่ายเงินแล้วหมดอายุตาม currentPeriodEnd)

> **สถานะ:** ✅ Implemented (ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` — รอ user review ก่อน commit)
>
> open question ข้อ 1-3 ใช้ค่าที่แนะนำทั้งหมด (user สั่ง implement โดยไม่ได้เปลี่ยน): grace เฉพาะแผนที่จ่ายเงิน,
> แผน non-purchasable ไม่ตั้ง `currentPeriodEnd` (null = ไม่หมดอายุ) ตอน admin activate, ต่ออายุก่อนหมดต่อท้ายวันเดิม
> (ต่อจาก `currentPeriodEnd` เดิมถ้ายังไม่เลย `currentPeriodEnd + 3 วัน` — รวมช่วงผ่อนผัน เพื่อไม่ให้วันผ่อนผันเป็นวันฟรีทุกรอบ; พ้นช่วงผ่อนผันแล้วนับจากวันจ่าย) — `TenantPlanUpdateOrchestrator` จึงเช็คแผนก่อน (ไม่เจอแผน → `TenantPlanNotFoundError`)
> ตัดสินใจไม่ persist สถานะลง DB (ดู discussion: lazy คือ source of truth, cron เป็น follow-up)

ต่อจาก `docs/feature/tenant/app-wide-expired-gating.md` และ `docs/feature/tenant/expired-notice-banner.md` — สองงานนั้นทำให้
tenant ที่ **trial หมดอายุ** ถูกบล็อก mutation และเห็น banner แต่ tenant ที่ **ซื้อแผนแล้ว** ยังไม่เคยหมดอายุเลย

## บริบท/ปัญหา

- การหมดอายุทั้งระบบคำนวณแบบ lazy ทุกครั้งที่เช็ค (ไม่มี cron, ไม่มีการ update `Tenant.status` ใน DB — non-goal เดิมของ
  `docs/feature/tenant/plan-subscription-trial.md`) โดย `evaluateTenantEffectiveStatus()`
  (`server/tenant/domain/services/tenantStatusEvaluation.service.ts`) เป็นจุดเดียวที่ตัดสิน
- แต่ function นี้ดูเฉพาะ `TRIALING` + `trialEndsAt` เท่านั้น — **`currentPeriodEnd` ไม่ถูกอ่านเพื่อตัดสินอะไรเลยทั้ง
  codebase** (grep แล้ว: มีแค่ตอนเขียนค่า `now + billingPeriodDays` ใน `recordPlanPurchase`
  (`tenant.prisma.repository.ts:114-118`) / `TenantPlanUpdateOrchestrator` (`tenantPlanUpdate.orchestrator.ts:18-22`)
  และตอนอ่านไปโชว์ที่หน้า `/settings/plan`)
- ผลคือ tenant ที่ซื้อ Basic/Starter (30 วัน) เป็น `ACTIVE` ตลอดไป แม้เลย `currentPeriodEnd` มาหลายเดือน — ไม่ถูกบล็อก ไม่มี
  banner จ่ายเงินครั้งเดียวใช้ได้ตลอด
- `PAST_DUE` มีใน enum (`TenantStatusValue`) และมี label "ค้างชำระ" ที่หน้า plan แต่ **ไม่มีโค้ดไหน set ค่านี้เลย** และ
  gate ปัจจุบันไม่บล็อก `PAST_DUE` (`isTenantEffectivelyExpired`) — เหมาะเป็นสถานะของช่วงผ่อนผันพอดี

## กติกาใหม่ (Business rules)

Effective status คำนวณจาก `status` + `trialEndsAt` + `currentPeriodEnd` + เวลาปัจจุบัน (lazy เหมือนเดิม ไม่แก้ DB):

| สถานะใน DB | เงื่อนไข | Effective status | บล็อก mutation? | Notice |
|---|---|---|---|---|
| `TRIALING` | ยังไม่ถึง `trialEndsAt` | `TRIALING` | ไม่ | `TRIAL_ENDING` ถ้าเหลือ ≤3 วัน (เดิม) |
| `TRIALING` | เลย `trialEndsAt` | `EXPIRED` | **ใช่** | `EXPIRED` (เดิม — trial **ไม่มี** grace) |
| `ACTIVE` (หรือ `PAST_DUE` ที่ persist ไว้) | `currentPeriodEnd` เป็น null | `ACTIVE` | ไม่ | ไม่มี (ไม่มีวันหมดอายุ) |
| `ACTIVE` | ก่อน `currentPeriodEnd` เกิน 3 วัน | `ACTIVE` | ไม่ | ไม่มี |
| `ACTIVE` | ก่อน `currentPeriodEnd` ≤3 วัน | `ACTIVE` | ไม่ | **`PLAN_ENDING`** (เหลือ N วัน) |
| `ACTIVE` | เลย `currentPeriodEnd` แต่ยังไม่ครบ 3 วัน | **`PAST_DUE`** | ไม่ (ช่วงผ่อนผัน) | **`PAST_DUE`** (เหลือ N วันก่อนถูกจำกัด) |
| `ACTIVE` | เลย `currentPeriodEnd` + 3 วัน | **`EXPIRED`** | **ใช่** | `EXPIRED` |
| `EXPIRED`/`CANCELED` | — | เดิม | ใช่ | `EXPIRED` |

- `GRACE_PERIOD_DAYS = 3` (constant เดียวใน domain service, ไม่ผูก env)
- ขอบเขตวัน: ครบกำหนดพอดี (`now == currentPeriodEnd`) ยังนับว่าอยู่ในแผน; ผ่อนผันสิ้นสุดที่ `currentPeriodEnd + 3 วัน` เต็ม
  (`now >= end + 3d` → `EXPIRED`); `daysLeft` ปัดขึ้น ขั้นต่ำ 1 (เหมือน `TRIAL_ENDING`)
- **grace ใช้กับแผนที่จ่ายเงินเท่านั้น** trial ไม่มี grace (มีแค่เตือนล่วงหน้า 3 วันเดิม) — ดู open question ข้อ 1
- ทุกจุดที่ใช้ `evaluateTenantEffectiveStatus`/`isTenantEffectivelyExpired`/`evaluateTenantNotice` ได้พฤติกรรมใหม่พร้อมกัน:
  app-wide gate (`AuthorizeOrchestrator`), plan-limit check ของ room/user/workspace, banner, badge หน้า plan — ไม่ต้องแก้แต่ละจุด

## แนวทางแก้ไข

### Backend (tenant domain)

1. `tenantStatusEvaluation.service.ts`
    - `TenantStatusContext` เพิ่ม `currentPeriodEnd: Date | null`
    - `evaluateTenantEffectiveStatus` เพิ่มสาขา `ACTIVE`/`PAST_DUE` + `currentPeriodEnd` ตามตารางด้านบน (คืน `PAST_DUE`/`EXPIRED`)
    - `TenantNotice` เพิ่ม `{type:'PLAN_ENDING'; daysLeft}` และ `{type:'PAST_DUE'; graceDaysLeft}`; `evaluateTenantNotice` ตัดสินตามตาราง
    - `isTenantEffectivelyExpired` ไม่ต้องแก้ตรรกะ (บล็อกเฉพาะ `EXPIRED`/`CANCELED` — `PAST_DUE` ยังไม่บล็อก)
2. `TenantFeatureLimitContext` (`tenant.repository.ts`) + `findFeatureLimitContextByWorkSpaceId`
   (`tenant.prisma.repository.ts:56-91`) เพิ่ม field `currentPeriodEnd` ใน `select` และค่าที่คืน — เพื่อให้ plan-limit check
   ใช้กติกาเดียวกัน (ไม่งั้น `TenantLimitEvaluationService` จะยังมองว่า ACTIVE ที่เลยกำหนดใช้สร้างห้องได้)
3. `TenantSummaryReadOrchestrator`, `TenantExpiryCheckOrchestrator` ส่ง `summary` (มี `currentPeriodEnd` อยู่แล้ว) เข้า function
   เดิม — ไม่ต้องแก้ signature ฝั่ง caller นอกจาก type
4. ไม่มี migration, ไม่มี seed เพิ่ม, ไม่มี cron

### Frontend

5. `components/tenant/tenant-notice.tsx` เพิ่ม 2 แบบ:
    - `PLAN_ENDING` — สีเหลืองอำพันเหมือน `TRIAL_ENDING`: "แผนการใช้งานจะสิ้นสุดในอีก N วัน" + ปุ่ม "ต่ออายุแผน"
    - `PAST_DUE` — สีส้ม (เข้มกว่าเหลือง อ่อนกว่าแดง): "แผนการใช้งานสิ้นสุดแล้ว — ใช้งานได้ต่ออีก N วัน หลังจากนั้นจะดูข้อมูลได้อย่างเดียว"
      + ปุ่ม "ต่ออายุแผน"
6. `app/(dashboard)/settings/plan/page.tsx`: `STATUS_LABEL[effectiveStatus]` แสดง "ค้างชำระ" ให้ช่วงผ่อนผันอัตโนมัติ; แสดงวัน
   "ใช้งานได้ถึง" สำหรับ `ACTIVE` **และ** `PAST_DUE`; ช่วงผ่อนผันแสดงวันสิ้นสุดผ่อนผัน
7. การซื้อแผนสำเร็จ → `revalidatePath("/", "layout")` มีอยู่แล้ว banner หายทันที

## ค้างเป็น open question (ให้ user ตัดสินใจก่อน implement)

1. **grace เฉพาะแผนที่จ่ายเงิน (แนะนำ) หรือ trial ด้วย?** trial ที่เพิ่งหมด = ยังไม่เคยจ่าย ให้ผ่อนผันเพิ่มอีก 3 วันจะยิ่งขยายช่องว่าง
   free ride ที่กำลังปิดอยู่ — แผนนี้จึงไม่ให้ grace กับ trial
2. **แผน `Reference` (internal, unlimited, `isPurchasable: false`) และ tenant ที่ admin เปิดใช้ผ่าน `TenantPlanUpdateOrchestrator`
   จะหมดอายุด้วยไหม?** ตอนนี้ orchestrator ตั้ง `currentPeriodEnd = now + 30 วัน` เสมอ (default) → ภายใต้กติกาใหม่ tenant
   internal/ทดสอบจะถูกบล็อกหลัง 33 วัน. แนะนำ: `currentPeriodEnd = null` = ไม่มีวันหมดอายุ (กติกาข้างบนรองรับแล้ว) แล้วให้ admin
   activate แผน non-purchasable ตั้งเป็น null (ไม่มี UI/caller ของ use-case นี้ในตอนนี้ — grep แล้วเจอแค่ใน container — จึงแก้แค่
   default ใน orchestrator ได้โดยไม่กระทบใคร) หรือให้เลือกเป็นรายกรณีผ่าน `periodDays`
3. **ซื้อต่ออายุตอนแผนยังไม่หมด — วันที่เหลือหายไหม?** `recordPlanPurchase` ตั้ง `currentPeriodEnd = now + billingPeriodDays`
   ทับของเดิมเสมอ (`tenant.prisma.repository.ts:114`) — เดิมไม่เป็นปัญหาเพราะแผนไม่เคยหมดอายุ แต่หลังงานนี้ คนที่ต่ออายุเร็ว (เช่น
   เหลืออีก 2 วัน หรือกำลังอยู่ช่วงผ่อนผัน) จะเสียวันที่เหลือ. แนะนำ: ต่อจาก `max(now, currentPeriodEnd)` (ต่ออายุเร็ว = ต่อท้ายเดิม,
   เลยกำหนดแล้ว = นับจากวันจ่าย) — เพิ่ม 1 business rule + test; ถ้าไม่ทำก็ต้องรู้ว่าจะเสียวันที่เหลือ
4. `PAST_DUE` ที่ persist ใน DB (ปัจจุบันไม่มีโค้ดไหน set) ให้ใช้กติกา `currentPeriodEnd` เดียวกับ `ACTIVE` — ไม่ต้องตัดสินใจอะไรเพิ่ม
   แค่แจ้งไว้ว่าไม่ได้ใช้ค่านี้ใน DB เป็นตัวบอกช่วงผ่อนผัน (ช่วงผ่อนผันคำนวณจากวันที่ล้วนๆ)

## Tests

### Business rule tests

ไฟล์หลัก: `tenantStatusEvaluation.service.spec.ts` (pure function ใช้เวลา relative จาก `Date.now()` เหมือน spec เดิม)

- **Rule A:** `ACTIVE` ที่ยังไม่ถึง `currentPeriodEnd` → `ACTIVE` ไม่บล็อก ไม่มี notice (ถ้าเหลือ >3 วัน)
- **Rule B:** `ACTIVE` เหลือ ≤3 วันก่อนสิ้นสุด → notice `PLAN_ENDING` พร้อมจำนวนวัน (ปัดขึ้น ขั้นต่ำ 1, ขอบ 3 วันพอดีรวมอยู่ในช่วง)
- **Rule C:** `ACTIVE` เลย `currentPeriodEnd` แต่ยังไม่ครบ 3 วัน → effective `PAST_DUE`, **ไม่บล็อก**, notice `PAST_DUE` พร้อม
  `graceDaysLeft`
- **Rule D:** `ACTIVE` เลย `currentPeriodEnd` + 3 วันเต็ม → effective `EXPIRED`, **บล็อก**, notice `EXPIRED`
  (ทดสอบขอบ: เกือบครบ 3 วัน ยังไม่บล็อก / ครบพอดี บล็อก)
- **Rule E:** `ACTIVE` ที่ `currentPeriodEnd` เป็น null → ไม่หมดอายุ ไม่มี notice (แผน internal/Reference)
- **Rule F:** trial ไม่มี grace — `TRIALING` เลย `trialEndsAt` เพียงเล็กน้อยก็ `EXPIRED` ทันที (regression ของกติกาเดิม)
- **Rule G:** `PAST_DUE`/`EXPIRED`/`CANCELED` ที่ persist ใน DB ยังตีความตามกติกาเดิม + `PAST_DUE` ที่ persist พร้อม
  `currentPeriodEnd` เลย grace → `EXPIRED`
- **Rule H (ความสอดคล้อง):** ทุกสถานะที่ notice เป็น `EXPIRED` ต้องทำให้ `isTenantEffectivelyExpired` เป็น true และกลับกัน
  (banner กับ gate ห้ามเห็นไม่ตรงกัน)

### Wiring/plumbing tests

- `TenantLimitEvaluationService` spec: ACTIVE ที่เลย grace → `TENANT_EXPIRED` (ผ่าน context ที่มี `currentPeriodEnd`); ช่วง grace ยัง
  allowed ตาม limit ปกติ
- `tenantPrismaRepository` spec (มีอยู่): `findFeatureLimitContextByWorkSpaceId` คืน `currentPeriodEnd`
- `TenantSummaryReadOrchestrator` / `TenantExpiryCheckOrchestrator` spec: ส่ง `currentPeriodEnd` ต่อถูกต้อง, `expired` ตรงตามกติกา
- `AuthorizeOrchestrator` ไม่ต้องแก้/ไม่ต้องเพิ่ม test (ใช้ผล `checkExpired` เดิม)
- `tenant-notice.spec.tsx`: `PLAN_ENDING`/`PAST_DUE` แสดงข้อความ/จำนวนวัน/ลิงก์ตาม `canPurchasePlan`; `settings/plan` badge
  "ค้างชำระ" ช่วง grace
- (ถ้าเลือกข้อ 2/3) `tenantPlanUpdate.orchestrator.spec.ts` / `recordPlanPurchase` spec สำหรับกติกา null period และต่อท้ายวันเดิม

## Verification

`pnpm lint`, `pnpm build`, `pnpm test` ผ่านทั้งหมด + manual (user รัน DB step เอง): ตั้ง `Tenant.currentPeriodEnd` ของ tenant
ทดสอบ (status `ACTIVE`) เป็น (ก) อีก 2 วัน → banner เหลืองเตือน, ยังแก้ข้อมูลได้ (ข) เมื่อวาน → banner ส้ม "ผ่อนผัน" ยังแก้ข้อมูลได้
(ค) 4 วันที่แล้ว → banner แดง + บล็อก mutation (ง) จ่ายแผนจากหน้า `/settings/plan` → banner หาย แก้ข้อมูลได้ทันที

## Follow-up (นอก scope)

- Cron/scheduled job เพื่อ persist `EXPIRED`/`PAST_DUE` ลง DB (ต้องใช้ก็ต่อเมื่อต้อง query/รายงาน tenant ที่หมดอายุ หรือส่งอีเมลเตือน)
- อีเมลเตือนก่อนหมดอายุ
