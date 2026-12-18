# Feature: Billing — Dynamic Menu + Role-Permission Enforcement (Phase 4)

> สถานะ: ✅ Implemented (2026-09-11) — ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` ครบ (1066 tests) — ยังไม่ได้รัน
> `prisma/seed-billing-phase4.ts` จริงกับ DB (user รันเอง)

## บริบท/ปัญหา

Phase 4 ของ roadmap `docs/feature/tenant/dynamic-menu-by-feature.md` — ทำ domain ถัดไปหลัง Dashboard/Rooms/Meter

### สิ่งที่ trace แล้ว — ต่างจาก Rooms/Meter อย่างมีนัยสำคัญ

1. **`server/billing` (DDD folder) ไม่ได้ผูกกับเมนู "ใบแจ้งหนี้" อย่างเดียว** — grep การเรียกใช้ actions ทั้งหมด
   (54 actions) พบว่า action กลุ่ม `billingConfig*`/`commonExpense*`/`utilitySetting*`/`roomSubscription*`/
   `paymentMethod*`/`adjustment*`/`specialCharge*` ถูกเรียกจากหน้า **`/settings/*`** (Settings menu group) ไม่ใช่
   หน้า Billing เลย — แผนนี้ **ทำเฉพาะ action ที่หน้ากลุ่ม "ใบแจ้งหนี้" เรียกจริง** (`/billing`, `/billing/report`,
   `/billing/audit-log`) ส่วนที่เหลือ (ผูกกับ Settings menu) ยกไปทำตอน Settings phase แม้จะอยู่ folder เดียวกัน
   ก็ตาม (Feature/Menu เป็น UI grouping concern ไม่ใช่ DDD domain boundary — ตามที่ตกลงกันไว้ตั้งแต่ Dashboard
   phase สำหรับเมนู "ตั้งค่าระบบ")
2. **3 action ถูกเรียกข้าม menu group โดยหน้าอื่นที่มี permission requirement หลวมกว่า** — คุยกับ user แล้ว
   ตัดสินใจ **ไม่ gate ทั้ง 3 ตัวนี้** (`requiredPermission` ไม่ใส่):
    - `billingCycleAction` — เรียกจากหน้า **Dashboard home (`/`)** สำหรับ summary widget ด้วย ถ้า gate ด้วย
      `view_billing` จะพังสำหรับ role ที่มี `view_dashboard` (ให้ทุก role) แต่ไม่มี `view_billing`
      (จำกัดเฉพาะ SUPER_ADMIN/OWNER/OPERATOR)
    - `billingConfigReadAction`, `billingCycleFindByPeriodAction` — เรียกจากหน้า **Meter Record** ด้วย (เช็ค
      cutoff day / สถานะ lock ของรอบบิล) เหตุผลเดียวกัน
    - เป็น read เบาๆ (ค่า config, สรุปตัวเลข) ไม่ใช่ mutation ที่มีความเสี่ยงจริง จึงยอมรับได้ที่จะไม่ gate
3. **เมนู "ใบแจ้งหนี้" เป็นเมนูแรกที่ใช้ `parentId` nesting จริง** (`components/dashboard/sidebar.tsx`
   `billingChildren`) — พิสูจน์ path ที่ `MenuAccessService`/`toNavItem` เตรียมรองรับไว้ตั้งแต่ Phase 1 แต่ยังไม่
   เคยถูกใช้จริง — โครงสร้างเดิม (เก็บ behavior ไว้ตามเดิม ไม่ "แก้ให้ดีขึ้น" เพราะนอกขอบเขต): parent "ใบแจ้งหนี้"
   (`/billing`) มี children 3 อัน โดย child แรกชื่อ "ใบแจ้งหนี้" ชี้ไป `/billing` **ซ้ำกับ parent เป๊ะ** (ของเดิม
   เป็นแบบนี้อยู่แล้ว ไม่ใช่ bug ที่ต้องแก้ในแผนนี้)
4. **20 actions ที่หน้า Billing เรียกจริง ใช้ `getAuthorizedActionContext()` ตาม convention อยู่แล้วทั้งหมด**
   (เหมือน Meter ไม่มี pattern เก่าต้อง migrate เหมือน Rooms)
5. Verb ของ billing มีมากกว่า CRUD ธรรมดา (generate/publish/markPaid/cancel/regenerate/revise/preview) — map
   ลงชุด permission 4 ตัวเดิม (`view`/`add`/`change`/`delete_billing`) ตาม convention เดิมแม้จะไม่ตรงคำต่อคำ
   100% เพราะ role matrix วันนี้ให้ `SUPER_ADMIN`/`OWNER`/`OPERATOR` ทั้ง 4 ตัวเท่ากันหมดอยู่แล้ว (ไม่มี role ไหน
   ต้องการสิทธิ์แยกย่อยกว่านี้ตอนนี้) — แยกละเอียดกว่านี้ทีหลังได้ถ้าจำเป็นจริง (data-only change)

### Role matrix — ใช้ default เดิมจาก Rooms/Meter โดยไม่ถาม user ใหม่

`SUPER_ADMIN`/`OWNER`/`OPERATOR` ได้ทั้ง 4 permission, `USER` ไม่ได้เลย — เหมือน Rooms/Meter ทุกประการ

### Permission mapping (21 actions → 4 permissions)

| Permission | Actions |
|---|---|
| `view_billing` | `billingCycleAuditReport`, `billingCyclePeriodPreview`, `billingStaticDataRead`, `invoicePreview`, `slipList`, `billingCycleList`, `billingCycleDetail`, `invoiceList` |
| `add_billing` | `invoiceBatchCreate`, `billingCycleGenerate`, `slipCreate` |
| `change_billing` | `invoiceItemRevise`, `invoiceRegenerate`, `invoicePublish`, `billingCyclePublish`, `invoiceMarkPaid`, `billingCycleMarkPaid`, `slipUpdate` |
| `delete_billing` | `invoiceCancel`, `billingCycleDelete`, `slipDelete` |
| *(ไม่ gate)* | `billingCycleAction`, `billingConfigReadAction`, `billingCycleFindByPeriodAction` — เหตุผลข้อ 2 ด้านบน |

(action บางตัวในตารางไม่มี UI caller วันนี้ เช่น `billingCycleDelete`/`billingCycleGenerate`/`invoiceCancel`/
`invoiceList`/`invoiceRegenerate`/`slipDelete`/`billingCycleList`/`billingCycleDetail` — gate ไว้ล่วงหน้าเหมือนที่
ทำกับ `roomCreateAction` ใน Rooms phase กันเป็นช่องโหว่ถ้าถูกเอากลับมาใช้ในอนาคตโดยไม่มี guard ติดมาด้วย)

## แนวทางแก้ไข

### 1. Seed data

- `Feature` ใหม่ `billing_management`, เพิ่มเข้า `PlanFeature` ทั้ง 4 แผน (core operation เหมือน room/meter)
- Permission ใหม่ 4 ตัว (`view_billing`/`add_billing`/`change_billing`/`delete_billing`,
  `featureKey: 'billing_management'`), `RolePermission` ให้ `SUPER_ADMIN`/`OWNER`/`OPERATOR`
- `Menu`: **insert แบบ 2 ขั้นตอน** (ต่างจาก phase ก่อนที่เป็น flat item เดียว) — สร้าง parent row
  "ใบแจ้งหนี้" ก่อนแยก (`tx.menu.create`, ได้ `id` กลับมา) แล้วค่อย `createMany` 3 children ด้วย
  `parentId` = id ของ parent (`number: 4` ต่อจาก Meter, children เรียง `number: 1,2,3` ในตัวเอง)
- `prisma/seed-billing-phase4.ts` (ใหม่ — idempotent, pattern เดิม) — หา parent ด้วย
  `findFirst({featureKey: 'billing_management', parentId: null})`, หา children ด้วย
  `findFirst({featureKey: 'billing_management', url: ...})` ทีละอัน (ไม่มี natural unique key อื่นให้ upsert
  ตรงๆ)

### 2. `components/dashboard/menuIcons.ts`

- เพิ่ม `'receipt': Receipt`, `'file-bar-chart': FileBarChart2`, `'clipboard-list': ClipboardList`

### 3. `components/dashboard/sidebar.tsx`

- ตัด `billingChildren` และรายการ "ใบแจ้งหนี้" ออกจาก `staticNavigation` ทั้งก้อน — มาจาก `Menu` table แทน
  (parent + children ผ่าน `toNavItem()` ที่รองรับ nesting อยู่แล้วตั้งแต่ Phase 1)

### 4. `server/billing/infrastructure/actions/` — wire `requiredPermission`

ตามตาราง mapping ข้างบน (21 actions, 4 permission keys) — ไม่แตะ `billingCycleAction`/
`billingConfigReadAction`/`billingCycleFindByPeriodAction`

### 5. Route guard — `app/(dashboard)/(protected)/billing/layout.tsx` (ใหม่)

ต่างจาก Rooms/Meter (มีแค่หน้าเดียว เรียก `useRequirePermission` ในตัว page.tsx ตรงๆ) — Billing menu group มี
**3 หน้า** (`/billing`, `/billing/report`, `/billing/audit-log`) ที่ต้องการ permission เดียวกันหมด
(`view_billing`) จึงสร้าง client layout ใหม่ครอบทั้ง 3 หน้าแทนการเรียก `useRequirePermission('view_billing')`
ซ้ำ 3 ที่:

```tsx
'use client'
import {useRequirePermission} from "@/hooks/useRequirePermission"

export default function BillingLayout({children}: { children: React.ReactNode }) {
    useRequirePermission('view_billing')
    return <>{children}</>
}
```

**นอกขอบเขตแผนนี้โดยตั้งใจ**: button-level permission-aware UI (ซ่อน/disable ปุ่ม Generate/Publish/Mark Paid/
Upload Slip ฯลฯ ใน `BillingPageClient`) — component นี้ใหญ่และมีปุ่ม/dialog หลายตัว ควรเป็น follow-up แยก
(เหมือนที่ Rooms/Meter ทำ menu+action phase ก่อน แล้วค่อยตามด้วย permission-aware UI เป็น request แยกทีหลัง)

## Tests

Mechanism เดิมมี test คลุมอยู่แล้ว (generic) — เหมือน Rooms/Meter ไม่มี business logic ใหม่ให้ unit test เพิ่ม
ยกเว้นจุดที่เป็นของใหม่จริง:

- **`components/dashboard/sidebar.spec.tsx`** — เพิ่มเคส (ถ้ายังไม่มี) ยืนยันว่า `toNavItem` ของ parent+children
  จริง render nested ถูกต้องผ่าน `Sidebar` (ใช้ `MenuTreeNode.children` ที่ไม่ว่างเปล่าเป็นครั้งแรกจาก DB จริง)
- **`app/(dashboard)/(protected)/billing/layout.spec.tsx` (ใหม่)** — component test ตาม pattern
  `useRequirePermission.spec.tsx`:
    - `it('redirects to /access-denied when the actor lacks view_billing')`
    - `it('does not redirect when the actor has view_billing')`

## Verification

1. `pnpm lint`
2. `pnpm build`
3. `pnpm test`
4. รัน `pnpm exec tsx prisma/seed-billing-phase4.ts`
5. Manual: เมนู "ใบแจ้งหนี้" โผล่พร้อม 3 children เรียงถูกลำดับสำหรับ `OWNER`/`OPERATOR` — role `USER` พิมพ์ URL
   `/billing`, `/billing/report`, `/billing/audit-log` ตรงๆ ต้องเด้งไป `/access-denied` ทั้ง 3 หน้า — เช็คว่า
   หน้า Dashboard (`/`) และ Meter Record ยังทำงานปกติสำหรับทุก role ที่เกี่ยวข้อง (ยืนยันว่า 3 action ที่ไม่ gate
   ไม่พังอะไร)
