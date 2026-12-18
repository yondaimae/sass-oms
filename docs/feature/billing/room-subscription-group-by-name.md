# Room Subscription — จัดกลุ่มตามชื่อรายการ + เพิ่ม/แก้ไขได้หลายห้องพร้อมกัน

> **สถานะ: ✅ Implemented** (`pnpm build`, `pnpm test`, `pnpm lint` ผ่านหมด — 925 tests, 0 lint error)

## ส่วนที่ implement จริงต่างจากดราฟต์เดิม

- **ลบทั้งกลุ่ม**: ดราฟต์เดิมไม่ได้พูดถึงกรณีนี้ ระหว่าง implement พบว่าไม่มี UI ไหนให้ "ลบรายการนี้ออกจากทุกห้อง"
  เลย (ของเดิมมีปุ่มลบต่อแถว) แทนที่จะเพิ่ม backend flow ที่ 3 (`room-subscription-group-delete`) เลือกให้
  `RoomSubscriptionGroupUpdateSchema.roomIds` ยอม array ว่างได้ (ต่างจาก create ที่บังคับ `.min(1)`) — ถอดติ๊กทุกห้องแล้ว
  บันทึกในฟอร์มแก้ไข equivalent กับลบทั้งกลุ่ม เพราะ diff logic เดิม (`toRemove`) รองรับอยู่แล้วโดยไม่ต้องเขียนโค้ดใหม่
  เพิ่ม test "removes every member when roomIds is submitted empty" ยืนยันพฤติกรรมนี้
- **แก้คำที่เข้าใจผิดในดราฟต์เดิม**: ข้อความเดิมบอกว่า action เดี่ยว (`roomSubscriptionCreateAction`/
  `UpdateAction`/`DeleteAction`) "ยังใช้โดย `InvoiceItemReviseOrchestrator`" — ไม่ถูกต้อง, ตัวนั้นเรียก
  `repository.createForInvoice`/`reviseCorrection`/`deactivateSource` คนละ method กัน ของจริงคือ action เดี่ยวพวกนี้
  **ไม่มีใครเรียกจาก UI แล้ว** หลังเปลี่ยนหน้า settings ไปใช้ฟอร์ม/list แบบกลุ่มทั้งหมด — เลือก **ไม่ลบไฟล์เดิมทิ้ง**
  (`roomSubscriptionCreate/Update/Delete` action+orchestrator+usecase+spec) เพราะไม่ได้อยู่ใน scope ที่คุยกันไว้
  และ repository methods (`create`/`update`/`softDelete`) ที่มันเรียกยังถูกใช้จริงโดย orchestrator กลุ่มใหม่ —
  ถ้าต้องการให้ลบไฟล์ที่ orphan เหล่านี้ทิ้งจริงๆ ต้องคุยแยกอีกรอบ
- **หน้า List layout**: ดราฟต์เดิมพูดถึง "card/section ต่อกลุ่ม" กว้างๆ ตอน implement เลือกใช้ grouped-card เดียว
  (responsive grid) แทนที่ตาราง desktop + card mobile แบบเดิม เพราะโครงสร้างข้อมูลเปลี่ยนจาก flat row เป็น
  nested (กลุ่ม → สมาชิกห้อง) ทำให้ตาราง 1 แถวไม่เหมาะแล้ว

---

## ส่วนเสริม: ปุ่ม "ลบทั้งกลุ่ม" แบบ explicit

> **สถานะ: ✅ Implemented** (`pnpm build`, `pnpm test`, `pnpm lint` ผ่านหมด — 925 tests, 0 lint error)

### บริบท/ปัญหา

ตอนนี้ "ลบทั้งกลุ่ม" ทำได้ทางอ้อมเท่านั้น: เปิดฟอร์มแก้ไข → ถอดติ๊กห้องออกให้หมด → กด "บันทึก" (มี hint text
บอกไว้ใน `FormDescription` ของโหมดแก้ไขอยู่แล้ว — ดูหัวข้อ "ส่วนที่ implement จริงต่างจากดราฟต์เดิม" ด้านบน) —
ไม่มีปุ่ม "ลบ" ตรงๆ บนการ์ดกลุ่มเหมือนตอนที่ยังเป็น per-row list ก่อน rewrite (ตอนนั้นมี `DeleteDialog` +
ปุ่มลบต่อแถว ถูกเอาออกไปตอนเปลี่ยนเป็น grouped-card) ผู้ใช้ต้องการปุ่มลบที่ชัดเจนกว่าการ "แก้ไขแล้วถอดติ๊กทุกห้อง"

### แนวทางแก้ไข

**ไม่ต้องเพิ่ม backend ใหม่เลย** — reuse `roomSubscriptionGroupUpdateAction` /
`RoomSubscriptionGroupUpdateOrchestrator` เดิมทั้งหมด โดยเรียกด้วย `roomIds: []` ซึ่งเท่ากับ "ถอดติ๊กทุกห้อง"
ที่ orchestrator รองรับอยู่แล้ว (ดู test "removes every member when roomIds is submitted empty" ใน
`roomSubscriptionGroupUpdate.orchestrator.spec.ts` — Rule 4/6 เดิมทั้งหมด รวมถึง whole-group lock guard
ใช้ซ้ำได้ทันทีโดยไม่ต้องแก้โค้ด backend แม้แต่บรรทัดเดียว)

Frontend (`app/(dashboard)/settings/room-subscription/page.tsx`, `SubscriptionGroupCard`):

- เพิ่มปุ่มลบ (ไอคอน `Trash2`) บน `SubscriptionGroupCard` ข้างปุ่มแก้ไข (`Pencil`) — `disabled={group.isLocked}`
  (มาตรฐานเดียวกับปุ่มลบต่อแถวแบบเดิมก่อน rewrite: `disabled={item.isLocked}`)
- เปิด `DeleteDialog` (component เดิมที่มีอยู่แล้ว `@/components/common/dialog/deleteDialog`, ยืนยันก่อนลบ) —
  ส่ง `item={{name: group.name, id: group.name}}` (กลุ่มไม่มี id เดี่ยว ใช้ `name` เป็น key เพราะ `DeleteDialog`
  ใช้แค่ `item.name` แสดงผล ไม่เคยอ่าน `item.id`)
- `handleDeleteGroup` เรียก `roomSubscriptionGroupUpdateAction({originalName: group.name, name: group.name, amount: group.amount, isActive: group.isActive, roomIds: [], workSpaceId})`
  ภายใน `try/catch/finally` ตาม **Mutation (Delete) Pattern** มาตรฐานของโปรเจกต์ (`isDeleting` state, toast
  success/error ด้วย `MessageKeyMap.success.delete` / `MessageKeyMap.error.cannotDelete`, `setIsFetch(true)` +
  ปิด dialog ใน `finally`) — `amount`/`isActive` ส่งไปตามค่าปัจจุบันของกลุ่มแต่ไม่มีผลจริง เพราะเมื่อ
  `roomIds` ว่าง สมาชิกทุกแถวกลายเป็น `toRemove` ทั้งหมด (orchestrator ไม่เรียก `create`/`update` เลยในเคสนี้)
  — ใส่ไปแค่เพื่อให้ผ่าน zod schema เท่านั้น
- ถ้า backend throw `RoomSubscriptionBillingCycleLockedError` (race condition: ห้องถูกออกบิลไปแล้วระหว่างที่
  ผู้ใช้เปิดหน้าค้างไว้) toast error ตามปกติผ่าน `mapErrorToResponse`/`handleActionResponse` เดิม ไม่ต้อง handle
  พิเศษเพิ่ม

### Business rule ที่ต้องคุ้มครอง

ไม่มี business rule ใหม่ฝั่ง backend — ทั้งสองข้อนี้มี test คุ้มครองอยู่แล้วใน
`roomSubscriptionGroupUpdate.orchestrator.spec.ts`:

- **Rule (มีอยู่แล้ว)**: ส่ง group-update ด้วย `roomIds: []` → ทุกห้องสมาชิกถูก soft-delete พร้อมกันหมด
- **Rule (มีอยู่แล้ว)**: ถ้ามีสมาชิกแถวใดถูกล็อกอยู่ (ออกบิลไปแล้ว) การลบทั้งกลุ่มต้องถูกบล็อกทั้งหมด ไม่ลบบางส่วน

Business rule ใหม่มีแค่ระดับ UI (wiring เท่านั้น ไม่ใช่ business logic ใหม่ — ตาม Pragmatic Testing/Selective
Unit Test ของโปรเจกต์จะไม่เพิ่ม component test ใหม่สำหรับ pattern เดียวกับที่หน้าอื่นก็ไม่มี component test):

- ปุ่มลบต้อง disabled เมื่อ `group.isLocked === true` กัน user กดแล้วเจอ error โดยไม่จำเป็น
- กด "ยกเลิก" ใน `DeleteDialog` ต้องไม่มีการเรียก action ใดๆ

### Tests

- ไม่เพิ่ม backend test ใหม่ (reuse ของเดิม 100%, ครอบคลุมแล้ว)
- Manual verification ผ่าน browser ตามข้อบังคับของ CLAUDE.md (ไม่มี component test อัตโนมัติสำหรับ delete
  dialog ตาม pattern เดิมของหน้า settings อื่นๆ ในโปรเจกต์)

### Verification

- `pnpm lint`, `pnpm build`, `pnpm test` (ของเดิมต้องผ่านครบ ไม่มี test ใหม่เพิ่ม)
- Manual: เปิดหน้า room-subscription → กดลบกลุ่มที่ไม่ล็อก → ยืนยัน → กลุ่มหายจาก list; ลองกดลบกลุ่มที่ล็อกอยู่ →
  ปุ่มควร disabled อยู่แล้ว (กดไม่ได้)

---

## บริบท/ปัญหา

Trace จาก `components/room-subscription/form.tsx` และ `app/(dashboard)/settings/room-subscription/page.tsx`

`RoomSubscription` (`prisma/schema/billing.prisma:120`) ถูกออกแบบให้ 1 แถว = 1 ห้อง ซึ่งถูกต้องแล้วและ**ต้องคงไว้แบบนี้**
เพราะ:

- `RoomSubscriptionEditableGuardService` (`server/billing/domain/services/roomSubscriptionEditableGuard.service.ts`)
  ล็อก/ปลดล็อกแต่ละแถวแยกกันตาม `createdAt` ของแถวนั้นเทียบกับเดือนของ billing cycle
- `BillingCyclePrismaRepository` อ่าน/ออกบิลเป็นรายแถว (รายห้อง)
- แต่ละห้องเปิด/ปิดรายการเดียวกันได้อิสระต่อกันไปตามเวลา (ห้องหนึ่งยกเลิกเน็ต อีกห้องยังใช้ต่อ)

ปัญหาจริงอยู่ที่ชั้น UX/orchestration:

1. **หน้าเพิ่มรายการ (Create)** เลือกได้ทีละห้อง (`form.tsx:73-98`) — ถ้าจะใส่รายการเดียวกัน (เช่น "ค่าอินเทอร์เน็ต"
   300 บาท) ให้หลายห้อง ต้องเปิดฟอร์มพิมพ์ซ้ำทีละห้อง
2. **หน้ารายการ (List)** (`page.tsx`) แสดงแบบ flat 1 แถวต่อ `(ห้อง, รายการ)` ไม่มีการจัดกลุ่ม — เมื่อรวมกับข้อ 1
   ผู้ใช้พิมพ์ชื่อรายการไม่ตรงกันในแต่ละห้อง (เช่น "อินเทอร์เน็ต" vs "internet") ทำให้ไม่สามารถดูภาพรวม
   "ทุกห้องที่มีค่าเน็ต" เป็นรายการเดียวกันได้

สิ่งที่เจอเพิ่มระหว่าง trace: `RoomSubscriptionPrismaRepository.update()`
(`infrastructure/prisma/roomSubscription.prisma.repository.ts:108-155`) **ไม่ใช่** raw update ตรงๆ แต่เป็น correction
chain — ปิด (`isActive:false`) แถวเดิม แล้วสร้างแถวใหม่ที่ชี้กลับไปหาแถวเดิมผ่าน `referenceId`
(`reason: REASON_CORRECTION`) โดย `list()`/`findByName()` จะกรองแถวที่ถูกอ้างอิงโดย `referenceId` ของแถวอื่นออก
(แสดงเฉพาะ "หัว" ล่าสุดของแต่ละ chain) — ดังนั้นดีไซน์ group-edit ต้องใช้ pattern chain-replace แบบเดียวกันนี้ต่อห้อง
ห้ามแก้ field ตรงๆ

## Decision ที่คุยกับ user แล้ว

1. **หน้ารายการ (List)** จัดกลุ่มแถวตาม `name` เป็นหน่วยหลัก — เช่น กลุ่ม "ค่าอินเทอร์เน็ต" 1 กลุ่มแสดงทุกห้องที่มีรายการนี้
   แทนที่จะเป็น 1 แถวต่อ `(ห้อง, รายการ)` แบบเดิม
2. **หน้าเพิ่มรายการ (Add)**: `roomId` เปลี่ยนเป็น multi-select — กด submit ครั้งเดียวสร้างแถวใหม่ 1 แถวต่อห้องที่เลือก
   โดยใช้ `name`/`amount`/`isActive` ชุดเดียวกันทุกห้อง (เหมือน create เดิม, `reason: REASON_INITIAL`)
3. **หน้าแก้ไข (Edit)** แก้ทั้งกลุ่มพร้อมกัน: `name`/`amount`/`isActive` ใช้ค่าเดียวกันทั้งกลุ่ม
   ส่วนสมาชิกห้องในกลุ่มปรับได้ด้วยการติ๊ก/ถอดติ๊กห้อง
4. **การล็อก**: ถ้ามีห้องใดห้องหนึ่งในกลุ่มถูกล็อกอยู่ (ออกบิลไปแล้ว ตาม `RoomSubscriptionEditableGuardService`)
   ให้บล็อกการแก้ไข**ทั้งกลุ่ม** — ใช้หลักการ whole-record-lock แบบเดียวกับการแก้ทีละแถวปัจจุบัน (`form.tsx:63-70`)
   เพียงแต่คำนวณจากทุกแถวสมาชิกในกลุ่มแทนที่จะเป็นแถวเดียว — ห้ามแก้บางส่วน (จะเพิ่ม/ลบห้องที่ไม่ได้ล็อกก็ไม่ได้เช่นกัน)
   ตราบใดที่ยังมีสมาชิกที่ถูกล็อกอยู่แม้แต่ห้องเดียว

## แนวทางแก้ไข

### Backend — `server/billing`

- `domain/repositories/roomSubscription.repository.ts`: เพิ่ม
  ```ts
  findByNameAcrossRooms(name: string, workSpaceId: string): Promise<RoomSubscriptionEntity[]>
  ```
  คืนแถวปัจจุบันของชื่อนี้ที่ยังไม่ถูกลบและยังไม่ถูกแทนที่ (reuse logic การกรอง `referencedIds` แบบเดียวกับที่ใช้ใน
  `list()`/`findByName()` อยู่แล้ว)

- `infrastructure/prisma/roomSubscription.prisma.repository.ts`: implement `findByNameAcrossRooms` โดย reuse query
  `referencedIds` เดิม

- `applications/dto/roomSubscription.dto.ts`: เพิ่ม
  ```ts
  export const RoomSubscriptionGroupSchema = z.object({
      originalName: z.string().optional(), // ไม่มี = create ใหม่, มี = กำลังแก้ไขกลุ่มนี้อยู่
      name: z.string().min(1, ...),
      amount: z.union([z.string(), z.number()]).pipe(z.coerce.number()),
      isActive: z.boolean().default(true),
      roomIds: z.array(z.string()).min(1, ...),
      workSpaceId: z.string().optional(),
  });
  export type RoomSubscriptionGroupCommand = z.infer<typeof RoomSubscriptionGroupSchema>;
  ```

- Use-case ใหม่ `applications/room-subscription-group-create/` (orchestrator + usecase):
  - ตรวจว่าไม่มีห้องไหนใน `roomIds` มีแถวปัจจุบันชื่อ `name` อยู่แล้ว (เวอร์ชัน batch ของ `findByName` เดิม) —
    ถ้าชนแม้แต่ห้องเดียว reject ทั้ง batch (Rule 3)
  - สร้างแถวใหม่ 1 แถวต่อห้องใน `roomIds` ด้วย `name`/`amount`/`isActive` ชุดเดียวกัน, `reason: REASON_INITIAL`
    (Rule 2)

- Use-case ใหม่ `applications/room-subscription-group-update/` (orchestrator + usecase):
  - โหลดสมาชิกปัจจุบันด้วย `findByNameAcrossRooms(originalName, workSpaceId)`
  - ถ้ามีสมาชิกแถวใดถูกล็อก (`roomSubscriptionEditableGuard.isLocked(...)`) ให้ throw
    `RoomSubscriptionBillingCycleLockedError` — reject ทั้งหมด ไม่แก้อะไรเลย (Rule 4)
  - Diff `roomIds` สมาชิกเดิม กับ `roomIds` ที่ส่งมาใหม่:
    - **ห้องที่เพิ่มเข้ามาใหม่** → `repository.create(...)` แถวใหม่ (Rule 5)
    - **ห้องที่ถูกเอาออก** → `repository.softDelete(...)` แถวของห้องนั้น (Rule 6)
    - **ห้องที่ยังอยู่ในกลุ่มเหมือนเดิม** → ถ้า `name`/`amount`/`isActive` เปลี่ยนไปจากแถวปัจจุบันของห้องนั้น
      ให้ chain-replace ผ่าน `repository.update(...)` (Rule 7); ถ้าไม่มีอะไรเปลี่ยนเลย ข้ามไป (กันสร้าง correction
      row โดยไม่จำเป็น)
  - ถ้าเปลี่ยนชื่อ (`name !== originalName`) แล้วชนกับชื่อรายการอื่นที่มีอยู่แล้วในห้องเป้าหมายห้องใดห้องหนึ่ง ให้ throw
    `RoomSubscriptionNameExistError` — ห้าม rename บางส่วน (Rule 8)

- `infrastructure/actions/`: เพิ่ม `roomSubscriptionGroupCreate.action.ts`, `roomSubscriptionGroupUpdate.action.ts`
  ตาม pattern มาตรฐาน (`withTrace` + `getAuthorizedActionContext` + zod parse + usecase) — action/usecase เดิม
  (`roomSubscriptionCreateAction`/`roomSubscriptionUpdateAction`/`roomSubscriptionDeleteAction`) ไม่แตะ
  ยังใช้โดย `InvoiceItemReviseOrchestrator` เหมือนเดิม (อาจเก็บไว้เป็น internal detail ต่อไป — ดูคำถามเปิดด้านล่าง)

- `di/roomSubscription.container.ts`: ประกอบ orchestrator/usecase ใหม่ทั้งสองตัว

### Frontend

- `components/room-subscription/form.tsx`: `roomId` single-select → multi-select แบบ checkbox list ส่ง
  `RoomSubscriptionGroupCommand` — โหมดแก้ไขต้องติ๊กห้องสมาชิกปัจจุบันไว้ล่วงหน้า และแสดงไอคอนล็อก + disable
  ทั้งฟอร์มถ้ากลุ่มนี้ถูกล็อก (UI แบบเดียวกับปัจจุบัน เปลี่ยนแค่เงื่อนไขจาก `isLocked` ของแถวเดียว เป็น
  "มีสมาชิกแถวใดถูกล็อกหรือไม่")
- `app/(dashboard)/settings/room-subscription/page.tsx`: ยังคง fetch แบบเดิม (`roomSubscriptionListAction`,
  ดึงสูงสุด 1000 แถว — pattern "Frontend: State & Data Fetching" เดิมของหน้านี้) แต่จัดกลุ่ม `data` ตาม `name`
  ฝั่ง client ด้วย `useMemo` (idiom เดียวกับ `roomNameMap`/`filteredData` ที่มีอยู่แล้ว) แล้ว render เป็น
  card/section ต่อกลุ่มพร้อมรายชื่อห้องสมาชิก แทนตารางแบบ 1 แถวต่อ record — ช่อง search/filter ห้อง ยังทำงานกับมุมมองที่จัดกลุ่มแล้ว
  (match ถ้าห้องสมาชิกห้องใดห้องหนึ่งตรงเงื่อนไข)
- การจัดกลุ่มทำที่ **client-side เท่านั้น** — ไม่แก้ orchestrator/usecase/action ของ `room-subscription-list` เลย
  (เป็นคำถามเปิดข้อเดียวด้านล่าง)

## คำถามเปิดก่อนเริ่ม implement (ปิดแล้ว)

การจัดกลุ่มในหน้า list ทำฝั่ง client ตามดีฟอลต์ที่เสนอไว้ — ไม่ได้แก้ `room-subscription-list`
orchestrator/usecase/action เลย, ใช้ `useMemo` กลุ่ม `RoomSubscriptionGroup[]` ต่อจาก `filteredData` เดิม

## Tests

**Business rule tests** (1 ข้อ = 1 `it(...)`):

- Rule 1 — หน้า list จัดกลุ่มแถวตาม `name` ตรงตัว scope ตาม workSpaceId, แต่ละกลุ่มแสดงห้องสมาชิกพร้อมราคา/สถานะ
  ต่อห้อง *(component test บนหน้า list)*
- Rule 2 — เลือก N ห้องที่ยังไม่มีแถวชื่อ X มาก่อน, group-create ต้องสร้างแถวใหม่ครบ N แถว ห้องละ 1 แถว
  ค่า `name`/`amount`/`isActive` เหมือนกันทุกแถว
- Rule 3 — ถ้ามีห้องใดห้องหนึ่งในที่เลือกมีแถวชื่อ X อยู่แล้ว group-create ต้อง reject ทั้ง batch (ไม่สร้างบางส่วน)
  และระบุห้องที่ชนกันได้
- Rule 4 — ถ้ามีสมาชิกแถวใดในกลุ่มถูกล็อกอยู่ group-update ต้อง throw `RoomSubscriptionBillingCycleLockedError`
  และไม่แก้อะไรเลยแม้แต่ส่วนเดียว
- Rule 5 — ห้องที่เพิ่งถูกติ๊กเข้ามาใหม่ใน group-update ต้องได้แถวใหม่ด้วยค่า `name`/`amount`/`isActive` ปัจจุบันของกลุ่ม
- Rule 6 — ห้องที่ถูกถอดติ๊กออก (เคยเป็นสมาชิก) ใน group-update ต้องถูก soft-delete
- Rule 7 — ห้องที่ยังเป็นสมาชิกอยู่ และ `name`/`amount`/`isActive` เปลี่ยนไปจริง ต้องผ่าน chain-replace (`update()`)
  เท่านั้น ห้ามแก้ field ตรงๆ ส่วนห้องที่ค่าไม่เปลี่ยนเลยต้องไม่ถูกแตะ (ไม่สร้าง correction row เกินจำเป็น)
- Rule 8 — เปลี่ยนชื่อกลุ่มไปชนกับชื่อรายการอื่นที่มีอยู่แล้วในห้องเป้าหมายห้องใดห้องหนึ่ง ต้อง reject ทั้งหมดด้วย
  `RoomSubscriptionNameExistError`
- Rule 9 — หลังทำ flow ไหนด้านบนก็ตาม ต้องไม่มีห้องไหนเหลือแถวปัจจุบัน (ไม่ถูกลบ/ไม่ถูกแทนที่) ชื่อซ้ำกัน 2 แถว

**Wiring/plumbing tests:**

- `RoomSubscriptionGroupSchema` parse `roomIds` เป็น array ได้ถูกต้อง, reject array ว่าง
- action group-create/update ส่ง `{ip, userAgent, workSpaceId, actorId}` และ command ที่ parse แล้วต่อไปยัง usecase
  ถูกต้อง
- `findByNameAcrossRooms` กรองแถวที่ถูกแทนที่/ถูกลบออกถูกต้อง ทดสอบกับ test DB จริง (integration test)

## Verification

- `pnpm lint`
- `pnpm build` (strict `tsc`)
- `pnpm test`
- Manual: สร้างกลุ่มครอบคลุม 3 ห้อง, แก้ไข (เพิ่ม 1 ห้อง, เอาออก 1 ห้อง, เปลี่ยนราคา), เช็คว่าหน้า list จัดกลุ่มถูกต้อง,
  เช็คว่าแก้กลุ่มที่มีสมาชิกถูกออกบิลไปแล้วถูกบล็อกทั้งกลุ่มพร้อม banner ล็อก
