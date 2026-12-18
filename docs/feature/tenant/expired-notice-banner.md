# Tenant Notice Banner (แจ้งเตือนแผนหมดอายุ + trial ใกล้หมดในทุก guard layout)

> **สถานะ:** ✅ Implemented (ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` — รอ user review ก่อน commit)

> **Addendum K13 (11 ธ.ค. 2569):** ข้อความ `EXPIRED` เปลี่ยนเป็น "คุณยังดูข้อมูลและลบห้อง หอ หรือผู้ใช้ได้ แต่เพิ่ม/แก้ไขข้อมูลไม่ได้จนกว่าจะต่ออายุแผน"
> และคำเตือนช่วงผ่อนผัน/trial ใกล้หมดเปลี่ยนตาม (gate ยกเว้นการลบ 3 อย่างนี้แล้ว) — ดู `docs/fix/tenant/k13-renew-over-quota.md`

ต่อจาก `docs/feature/tenant/app-wide-expired-gating.md` (open question ข้อ 3: Frontend UX) — backend บล็อก mutation
ของ tenant ที่หมดอายุแล้ว แต่ผู้ใช้ยังไม่รู้ล่วงหน้าว่าทำไมปุ่มบันทึก/ลบ/เพิ่มถึงล้มเหลว จนกว่าจะกดแล้วเจอ toast error

## บริบท/ปัญหา

- ไม่มี UI ไหนในแอปบอกสถานะหมดอายุเลย ยกเว้น badge หน้า `/settings/plan`
  (`app/(dashboard)/settings/plan/page.tsx:16-22`) ซึ่งแสดง `summary.status` ดิบ — tenant ที่ `TRIALING` แต่
  `trialEndsAt` ผ่านไปแล้ว (lazy-expired) จะโชว์ "ทดลองใช้งาน" ทั้งที่ backend บล็อกแล้ว
- "guard layout" ที่ต้องแสดง notice (ตรวจจากโค้ดจริง):
    1. `app/(dashboard)/layout.tsx` — render `DashboardShell` หรือ `OnboardingShell` (ตอน onboarding ไม่ครบ)
    2. `app/(dashboard)/settings/layout.tsx` — **ซ้อนอยู่ใต้ (1) อยู่แล้ว** ทุกหน้า `/settings/*` ผ่าน
       `DashboardShell` ของ (1) เสมอ ดังนั้น notice ใน (1) ครอบคลุม settings ครบแล้ว — ไม่ใส่ซ้ำใน settings layout
       (จะขึ้น 2 banner ซ้อนกัน)
    3. `app/workspaces/page.tsx` — full-takeover route นอก `(dashboard)` ไม่มี layout/shell (ตั้งใจ) ต้องใส่ใน
       `WorkspacesPortal` เอง
- `tenantSummaryReadAction` (`server/tenant/infrastructure/actions/tenantSummaryRead.action.ts`) ไม่ระบุ
  `requiredPermission` → ทุก role เรียกได้ เหมาะกับ banner ที่ทุกคนต้องเห็น
- `tenantPlanPurchaseAction` revalidate แค่ `/settings/plan` (`tenantPlanPurchase.action.ts:26`) — layout ไม่ถูก
  re-run banner จะค้างหลังจ่ายเงินสำเร็จจนกว่าจะ reload

## แนวทางแก้ไข

### Backend (tenant domain)

1. แยก "หมดอายุจริงไหม" เป็น domain function เดียว เพราะตอนนี้ `TenantExpiryCheckOrchestrator` inline
   `EXPIRED || CANCELED` อยู่เอง — เพิ่มใน `tenantStatusEvaluation.service.ts`:
   `isTenantEffectivelyExpired(ctx): boolean` (ใช้ `evaluateTenantEffectiveStatus` ภายใน) แล้วให้
   `TenantExpiryCheckOrchestrator` เรียกอันนี้แทน (refactor ล้วน ไม่เปลี่ยนพฤติกรรม)
2. `TenantSummaryReadOrchestrator` คืนเพิ่ม `effectiveStatus` + `notice` (`TenantNotice` = `{type:'EXPIRED'}` |
   `{type:'TRIAL_ENDING', daysLeft}` | `null`) จาก `evaluateTenantNotice()` ใน `tenantStatusEvaluation.service.ts` —
   `TenantSummary` ที่ repository คืนไม่เปลี่ยน ห่อเป็น `TenantSummaryReadResult = TenantSummary & {...}`
   (ตัดสินใจแล้ว: ไม่ใช้ `isExpired` boolean แยก เพราะ `notice` ครอบคลุมแล้ว)
3. `tenantPlanPurchaseAction`: เพิ่ม `revalidatePath("/", "layout")` เพื่อให้ banner หายทันทีหลังจ่ายสำเร็จ

### Frontend

4. Component ใหม่ `components/tenant/tenant-notice.tsx` (`TenantNotice`, presentational, props
   `{notice, canPurchasePlan, className?}`) ใช้ `Alert` (`components/ui/alert.tsx`) variant destructive:
   "แผนการใช้งานหมดอายุแล้ว — ดูข้อมูลได้ แต่เพิ่ม/แก้ไข/ลบข้อมูลไม่ได้จนกว่าจะต่ออายุแผน"
    - `canPurchasePlan` → ปุ่ม "ต่ออายุแผน" ลิงก์ `/settings/plan` (ซ่อนปุ่มเมื่ออยู่ที่ `/settings/plan` แล้ว)
    - ไม่มีสิทธิ์ → ข้อความ "กรุณาติดต่อเจ้าของหอพักเพื่อต่ออายุแผน"
    - `print:hidden`, ไม่ dismiss ได้ (gate ยังบล็อกอยู่ตลอด)
5. `app/(dashboard)/layout.tsx`: เรียก `tenantSummaryReadAction()` ใน `Promise.all` เดิม — error → fail-open
   (ไม่แสดง banner, layout ทำงานต่อ เหมือน menu/permission/checklist) ส่ง `tenantNotice` ให้ shell ทั้งสอง
6. `DashboardShell`: render notice เหนือ `<main>` ใต้ `TopBar` (`canPurchasePlan` จาก `permissions` prop เดิม)
   `OnboardingShell`: render บนสุดของ container
7. `app/workspaces/page.tsx`: เรียก `tenantSummaryReadAction()` ส่ง `tenantNotice` +
   `canPurchasePlan={permissions.includes("purchase_plan")}` เข้า `WorkspacesPortal` แล้ว render notice บนสุด
8. (เล็ก, เกี่ยวข้อง) หน้า `/settings/plan` ใช้ `effectiveStatus` แทน `status` ดิบสำหรับ badge

## ค้างเป็น open question

1. **settings ไม่ใส่ซ้ำ** ตามเหตุผลข้อ 2 ด้านบน — ✅ user เห็นชอบ
2. **เตือนล่วงหน้าตอน trial ใกล้หมด** — ✅ user เลือก**ทำ** (ตัดสินใจแล้ว): `TRIAL_ENDING_WARNING_DAYS = 3`
   (เหลือ ≤3 วัน รวมวันที่ครบพอดี, ปัดเศษวันขึ้น, ขั้นต่ำ 1 วัน) banner สีเหลืองแยกจาก banner หมดอายุ (สีแดง)
3. **`PAST_DUE`** ไม่แสดง (ไม่ถูกบล็อกตาม non-goal เดิม)

## Tests

### Business rule tests

- **Rule A:** tenant หมดอายุ (`EXPIRED`/`CANCELED`) → แสดง notice ทั้งใน `DashboardShell`, `OnboardingShell`,
  `WorkspacesPortal`
- **Rule B:** tenant ไม่หมดอายุ (`ACTIVE`, `TRIALING` ยังไม่ถึงกำหนด, `PAST_DUE`) → ไม่แสดง notice
- **Rule C:** `TRIALING` ที่ `trialEndsAt` ผ่านแล้ว นับเป็นหมดอายุ (orchestrator คืน `notice: {type:'EXPIRED'}`) — ตรงกับ gate
  ฝั่ง backend เสมอ (ใช้ function เดียวกัน)
- **Rule D:** มี `purchase_plan` → มีลิงก์ไป `/settings/plan`; ไม่มี → เห็นข้อความให้ติดต่อเจ้าของ ไม่มีลิงก์
- **Rule E:** อ่าน tenant summary ไม่ได้ (error) → layout ยัง render ปกติ ไม่มี banner (fail-open)
- **Rule F:** notice `print:hidden`
- **Rule G:** trial ใกล้หมด (≤3 วัน) → แสดง banner เตือนพร้อมจำนวนวันที่เหลือ; เกิน 3 วัน/`ACTIVE`/`PAST_DUE` → ไม่แสดง

### Wiring/plumbing tests

- `TenantSummaryReadOrchestrator`: คืน `effectiveStatus`/`notice` ถูกต้องตามสถานะ
- `TenantExpiryCheckOrchestrator` spec เดิมผ่านเหมือนเดิมหลังใช้ `isTenantEffectivelyExpired`
- `app/(dashboard)/layout.spec.tsx`: mock `tenantSummaryReadAction` แล้วเช็คว่าส่ง `tenantNotice` ถึง shell
- `tenant-notice.spec.tsx`, `DashboardShell`/`OnboardingShell`/`workspaces-portal` เช็ค render ตาม prop

## Verification

`pnpm lint`, `pnpm build`, `pnpm test` ผ่านทั้งหมด + manual: tenant `EXPIRED` ใน dev DB (บัญชี
`yondaimae1429@gmail.com` อยู่ในสถานะนี้อยู่แล้ว) เห็น banner ที่ `/rooms`, `/settings/*`, `/workspaces`, เจอ
onboarding shell; จ่ายแผนสำเร็จแล้ว banner หายโดยไม่ต้อง reload
