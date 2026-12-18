# แก้บิล: ค่าบริการเสริมรายเดือนให้ทำงานแบบเดียวกับหน้า Settings

> **สถานะ:** ✅ Implemented (2026-10-30) — รอ user review/commit
> Branch: `fix/edit-invoice-subscription-mechanic`

## บริบท/ปัญหา

หน้า `/settings/room-subscription` มองค่าบริการเสริมรายเดือนเป็น **กลุ่ม** (ดู
`docs/feature/billing/room-subscription-group-by-name.md`):

- 1 กลุ่ม = 1 **ชื่อ** ที่ใช้ร่วมกันหลายห้อง ราคาเดียวกัน (`app/(dashboard)/settings/room-subscription/page.tsx` จัดกลุ่มด้วย
  `item.name`, ราคากลุ่ม = `members[0].amount`)
- 1 ห้องมีชื่อซ้ำไม่ได้ — create/rename เช็คด้วย `findExistingNamesAcrossRooms()`
  (`roomSubscriptionGroupCreate.orchestrator.ts:24`, `roomSubscriptionGroupUpdate.orchestrator.ts:43`) → `RoomSubscriptionNameExistError`
- กลุ่มที่มีห้องออกบิลแล้วถูกล็อกทั้งกลุ่ม ให้ไปแก้ผ่าน "แก้ไขบิล" แทน

แต่ modal แก้ไขบิล (`app/(dashboard)/(protected)/billing/components/EditInvoiceDialog.tsx`) มองเป็นรายการ free text ต่อห้อง:

1. **เพิ่มรายการ** — พิมพ์ชื่อ/ราคาเอง (`EditInvoiceDialog.tsx` ส่วน `newSubscriptions`) → `RoomSubscriptionInvoiceReviseStrategy.create()`
   → `RoomSubscriptionPrismaRepository.createForInvoice()` (`roomSubscription.prisma.repository.ts:294`) **ไม่มีเช็คชื่อซ้ำเลย**
   (`grep findExistingNames server/billing/applications/invoice-item-revise/` ไม่เจอ) ผลคือ:
    - เพิ่ม "ค่าที่จอดรถ" ให้ห้องที่มีอยู่แล้ว → ห้องโดนเก็บซ้ำ 2 รายการทุกเดือน
    - พิมพ์ชื่อตรงกับกลุ่มเดิมแต่ราคาต่าง → ห้องเข้ากลุ่มนั้นในหน้า Settings แต่ราคาหัวการ์ด (`members[0].amount`) ผิดสำหรับบางห้อง
    - พิมพ์ผิด → เกิดกลุ่มใหม่ 1 ห้องเงียบๆ
    - ไม่มีทางเลือกกลุ่มที่มีอยู่แล้ว
2. **แก้รายการเดิม** — ชื่อแก้ได้อิสระ (`EditInvoiceDialog.tsx:696`) → `reviseCorrection()` (`roomSubscription.prisma.repository.ts:257`)
   สร้างแถวใหม่ด้วย `command.name` ไม่มีเช็คชื่อซ้ำ → rename ชนชื่อเดิมในห้องได้ และหลุดออกจากกลุ่มเงียบๆ
3. **ราคาต่อห้องต่างจากกลุ่ม** — แก้ราคาในบิลทำให้ห้องนั้นราคาต่างจากกลุ่ม แต่การ์ดกลุ่มแสดงราคาเดียว (`members[0].amount`)

## การตัดสินใจ (ตกลงกับ user แล้ว)

- **เพิ่ม:** dropdown เลือกกลุ่มที่มีอยู่ (เติมราคากลุ่มให้ แก้ได้) หรือ "รายการใหม่" พิมพ์ชื่อ/ราคาเอง — ชื่อที่ห้องมีอยู่แล้วถูกปฏิเสธเหมือน Settings
- **แก้รายการเดิม:** ชื่อ read-only (เป็น key ของกลุ่ม), ราคาแก้ได้ **เฉพาะห้องนี้ ตั้งแต่บิลนี้เป็นต้นไป** (พฤติกรรมเดิมของ `reviseCorrection`)
  และหน้า Settings แสดงราคาจริงของแต่ละห้อง

## แนวทางแก้ไข

### Backend — billing

1. **DTO** (`server/billing/applications/dto/invoiceItemRevise.dto.ts`) แยก schema:
    - `RoomSubscriptionCreateInputSchema = {name, amount}` (ใช้กับ `create`)
    - `RoomSubscriptionReviseInputSchema = {amount}` แบบ `.strict()` — ส่ง `name` มา = validation error (ไม่ ignore เงียบๆ)
2. **Strategy** (`roomSubscriptionRevise.strategy.ts`)
    - `create()` — ก่อน `createForInvoice` เรียก `findExistingNamesAcrossRooms(name, [roomId], workSpaceId)` ถ้าเจอ →
      `throw new RoomSubscriptionNameExistError()` (อยู่ใน `$transaction` เดียวกับ batch จึงกันชื่อซ้ำภายใน request เดียวกันด้วย)
    - `revise()` — ส่งแค่ `amount`
3. **Repository** — `reviseCorrection()` ใช้ `existing.name` แทน `command.name` (ตัด `name` ออกจาก command + interface)
   และเพิ่ม `findCurrentActive(workSpaceId, roomIds)` — แถว active ไม่ถูกแทนที่/ลบ ของห้องที่ live เรียง `createdAt desc`
4. **Read ตัวเลือกกลุ่ม** — action ใหม่ `roomSubscriptionGroupOptionsAction` (gate `change_billing` เพราะใช้เฉพาะ modal แก้บิล —
   `roomSubscriptionListAction` gate `view_setting` ซึ่ง role ที่แก้บิลได้อาจไม่มี) → UseCase/Orchestrator `RoomSubscriptionGroupOptions`
   (สร้างด้วย `pnpm gen:usecase --kind read`, ลงทะเบียนใน `architecture/readUseCaseLogging.spec.ts`) — orchestrator อ่านห้องที่ live ผ่าน
   `IRoomRepository.findLiveIdsByWorkSpaceId` → `findCurrentActive` → จัดกลุ่มตามชื่อ (แถวแรก = ราคาล่าสุด) เรียงชื่อ คืน
   `RoomSubscriptionGroupOption[]` (`{name, amount}`)

### Frontend

1. `EditInvoiceDialog.tsx` — ส่วนค่าบริการเสริม:
    - รายการเดิม: แสดงชื่อเป็นข้อความ (ไม่ใช่ input), มี input ราคาพร้อม label, payload ส่งแค่ `{amount}`
    - รายการใหม่: field `source` (`''` = ยังไม่เลือก, ชื่อกลุ่ม, หรือ `'__new__'`) + `Select` ตัวเลือกกลุ่ม (ซ่อนชื่อที่ห้องนี้มีอยู่แล้ว
      และที่แถวใหม่แถวอื่นเลือกไปแล้ว) + "รายการใหม่" → เลือกกลุ่มเติม `name`/`amount` ให้ (ราคาแก้ได้), "รายการใหม่" แสดง input ชื่อ;
      `superRefine` เช็คชื่อซ้ำกับรายการเดิม/รายการใหม่อื่นในฟอร์มก่อน submit ("ห้องนี้มีรายการนี้อยู่แล้ว")
    - dialog โหลดตัวเลือกเองตอน mount (`roomSubscriptionGroupOptionsAction`) — ไม่ต้องแก้ `BillingPageClient.tsx`
2. Settings `page.tsx` — หัวการ์ดกลุ่มแสดงช่วงราคา `฿min–max/เดือน` เมื่อสมาชิกราคาต่างกัน (helper `groupPrice.ts`) (แถวสมาชิกแสดงราคารายห้องอยู่แล้ว)
   — กลุ่มที่ราคาต่างกันมาจากการแก้บิลเท่านั้น จึงถูกล็อกอยู่แล้ว ฟอร์ม Settings ไม่มีทางเขียนทับราคารายห้อง

## Tests

### Business rule tests

- **Rule A — ห้องหนึ่งมีชื่อค่าบริการซ้ำไม่ได้ ไม่ว่าจะเพิ่มจากที่ไหน** (`roomSubscriptionRevise.strategy.spec.ts`)
    - `it('rejects adding a subscription from the bill when the room already has that name')`
    - `it('adds a subscription from the bill when the room does not have that name')`
- **Rule B — ชื่อเป็น key ของกลุ่ม แก้จากบิลไม่ได้** (strategy spec + `roomSubscription.prisma.repository.spec.ts`)
    - `it('rejects a subscription revise input that carries a name')`
    - `reviseCorrection` — แถวใหม่ใช้ชื่อเดิม (`deactivates the previous source and creates a new row referencing it`)
- **Rule C — แก้ราคาจากบิลมีผลเฉพาะห้องนั้น** (`roomSubscription.prisma.repository.spec.ts`)
    - `it("revising one room's amount leaves other rooms in the same group unchanged")`
- **Rule D — ตัวเลือกกลุ่มสะท้อนกลุ่มจริงในหน้า Settings** (orchestrator spec + repository spec)
    - `it('lists each active group name once with its latest amount')`
    - `it('reads only subscriptions of live rooms in the workspace')`
    - `it('reads active rows of live rooms, excluding superseded ones, newest first')`
- **Rule E — การ์ดกลุ่มไม่แสดงราคาเดียวที่ผิด** (`groupPrice.spec.ts`)
    - `it('shows a price range when members of a group have different amounts')`

### Wiring/plumbing tests

- `roomSubscriptionGroupOptions.usecase.spec.ts` — read success → `logReadSuccess`, fail → `logAuditFail` + rethrow
- `EditInvoiceDialog.spec.tsx`
    - เลือกกลุ่มจาก dropdown → payload `create` มี `{name, amount}` ของกลุ่ม
    - ตัวเลือกไม่แสดงชื่อที่ห้องมีอยู่แล้ว
    - แก้ราคารายการเดิม → payload `update` มีแค่ `{amount}`
    - ชื่อรายการเดิมไม่ใช่ input ที่แก้ได้

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`
- `pnpm test:e2e` — ไม่ได้รัน: `e2e/billing/billing.e2e-spec.ts` ไม่เปิด dialog แก้ไขบิล (เช็คแค่ว่าเมนูซ่อนเมื่อชำระแล้ว)

ผลรัน 2026-10-30: `pnpm lint` ✅, `tsc --noEmit` ✅, `pnpm test` ✅ 3060/3060, `pnpm build` ✅,
`pnpm test:int` — 6 fail ใน spec ที่ไม่เกี่ยวข้อง (rate-change/storage/tenant/users) ชุดที่ fail เปลี่ยนทุกรอบ และผ่านเมื่อรันเดี่ยว
(transaction timeout ของ DB dev ระยะไกลตอนรันขนาน) — ไม่มี int-spec ของ RoomSubscription
- Manual: บิลที่ออกแล้ว → แก้ไขบิล → เพิ่มค่าบริการโดยเลือกกลุ่มเดิม → หน้า Settings ห้องนั้นอยู่ในกลุ่มเดิม;
  ลองเพิ่มชื่อที่ห้องมีอยู่แล้ว → error; แก้ราคาห้องเดียว → การ์ดกลุ่มแสดงช่วงราคา
