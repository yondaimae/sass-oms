# Room Batch Create — เลือกสถานะห้องพัก (ว่าง / มีผู้เช่าแล้ว)

> **สถานะ:** ✅ Implemented

## บริบท/ปัญหา

ผู้ใช้แจ้งว่า `RoomBatchCreateForm.tsx` "ขาดสถานะห้อง" — ตามด้วยข้อเสนอ "ใช้ pattern เดียวกับราคาห้อง"

Trace root cause: `RoomBatchCreateOrchestrator.execute()`
(`server/rooms/applications/room-batch-create/roomBatchCreate.orchestrator.ts:67-73`) สร้าง `RoomEntity` ทุกตัวด้วย
`status: "VACANT"` hardcode ตรงๆ ไม่มีทางส่ง status อื่นเข้ามาได้เลยจาก flow นี้ ทั้งที่:

- `RoomEntity`/`Room` model รองรับ `status: "VACANT" | "OCCUPIED"` อยู่แล้ว (`server/rooms/domain/entities/room.entity.ts:1`)
- หน้าแก้ไขห้องเดี่ยว (`app/(dashboard)/(protected)/rooms/page.tsx:36-59, 197`) ให้ผู้ใช้เลือก status ได้อิสระอยู่แล้ว
  ผ่าน dialog form ปกติ — ไม่มี guard ใดๆ ผูกกับ `RoomSubscription` เลย (ตรวจสอบแล้วว่า
  `RoomSubscriptionCreateOrchestrator` ไม่แตะ `Room.status`) แปลว่า "OCCUPIED โดยที่ยังไม่มี subscription" เป็น
  state ปกติที่ระบบรองรับอยู่แล้ววันนี้ ไม่ใช่ data ที่ผิดปกติ
- `RoomFindOccupiedOrchestrator` (`findOccupiedByIds`) ใช้ `Room.status` เป็น filter หลักใน
  `billingCycle.orchestrator.ts:26` (หน้า preview รอบบิล) — แต่ flow generate invoice จริง
  (`billingCycle.prisma.repository.ts:176-177`) query `room.findMany({where:{workSpaceId, deletedAt:null}})`
  คือ query ห้อง**ทุกห้อง**ไม่กรอง status เลย ดังนั้นห้อง OCCUPIED ที่ยังไม่มี subscription จะโผล่ในหน้า
  preview รอบบิล (พร้อม `baseRent`, `grandTotal: 0`) เหมือนห้องที่ตั้งค่า OCCUPIED เองผ่านหน้า `/rooms` ทุกประการ
  — พฤติกรรมเดิมที่มีอยู่แล้ว ไม่ใช่ regression ใหม่

**สรุปกับ user แล้ว (ผ่าน AskUserQuestion):**

1. UI ใช้ pattern เดียวกับ "ราคาห้องพัก" (chip picker + เลือกทั้งหมด/ล้างที่เลือก) แต่เป็น **2 กลุ่มตายตัว**
   ("ว่าง" / "มีผู้เช่าแล้ว") ไม่มีปุ่ม +/- เพิ่ม/ลบกลุ่มเหมือนเรทราคา (เพราะ status มีแค่ 2 ค่าคงที่)
2. ไม่ต้องสร้าง guard ใหม่ผูกกับ billing/subscription — ให้ห้องที่ตั้ง "มีผู้เช่าแล้ว" จากฟอร์มนี้ทำงานเหมือนห้องที่
   ตั้ง OCCUPIED เองผ่านหน้า `/rooms` ทุกประการ (ไม่ exclude จาก billing cycle preview เป็นพิเศษ)

## แนวทางแก้ไข

### Backend

**`server/rooms/applications/dto/room.dto.ts`** — เพิ่ม field ใหม่ใน `roomBatchCreateSchema`:

```ts
export const roomBatchCreateSchema = z.object({
    workSpaceId: z.string().optional(),
    excludedLocalSeqNumbers: z.array(z.number().int().positive()).default([]),
    includeBuildingName: z.boolean().default(true),
    includeFloorNumber: z.boolean().default(true),
    buildings: z.array(roomBatchCreateBuildingSchema).min(1),
    priceTiers: z.array(roomBatchCreatePriceTierSchema).min(1),
    occupiedRoomNumbers: z.array(z.string()).default([]), // ★ ใหม่ — ห้องที่ต้องแจ้ง status = OCCUPIED
});
```

เลือกเก็บเป็น "รายชื่อห้องที่ OCCUPIED" (ไม่ใช่ full `statusTiers` เหมือน `priceTiers`) เพราะ status มีแค่ 2 ค่า —
ค่าที่ไม่ถูกระบุ = VACANT โดย default อยู่แล้ว ทำให้ **backward compatible 100%** กับ caller เดิมที่ไม่รู้จัก field
นี้ (ค่า default `[]` ให้ผลเหมือนพฤติกรรมปัจจุบันทุกประการ — ทุกห้อง VACANT)

**`server/rooms/applications/room-batch-create/roomBatchCreate.orchestrator.ts`** — validate + map status:

```ts
// เพิ่มก่อนสร้าง entities — reuse RoomBatchUnknownRoomNumberError เดิม (เช็คร่วมกับ priceTiers)
const occupiedSet = new Set(command.occupiedRoomNumbers);
const unknownNames: string[] = [];
for (const tier of command.priceTiers) { /* ...เดิม... */ }
for (const name of command.occupiedRoomNumbers) {
    if (!generatedNameSet.has(name)) unknownNames.push(name);
}
if (unknownNames.length > 0) throw new RoomBatchUnknownRoomNumberError(unknownNames);

// ...

const entities = generated.map((room) => RoomEntity.create({
    name: room.name,
    baseRent: priceByName.get(room.name) as number,
    workSpaceId,
    roomTypeId: 0,
    status: occupiedSet.has(room.name) ? "OCCUPIED" : "VACANT",
}));
```

### Frontend (`RoomBatchCreateForm.tsx`)

- เพิ่ม field `occupiedRoomNumbers: z.array(z.string())` ใน `roomBatchFormSchema` (default `[]`)
- เพิ่ม Card ใหม่ "สถานะห้องพัก" ระหว่าง Card อาคาร/ชั้น กับ Card ราคา — ข้างในมี **2 กล่องคงที่** (ไม่มีปุ่ม
  +/- เพิ่ม/ลบ): "มีผู้เช่าแล้ว" และ "ว่าง"
- คำนวณ 2 กลุ่มจาก `occupiedRoomNumbers` (source of truth เดียว): "มีผู้เช่าแล้ว" = ห้องที่อยู่ใน
  `occupiedRoomNumbers`, "ว่าง" = ห้องที่เหลือทั้งหมด (`allGeneratedRooms` ลบ `occupiedRoomNumbers`) —
  ไม่เก็บ 2 array แยกกัน เพื่อไม่ให้เกิด state ขัดแย้งกันเอง (ห้องเดียวอยู่ทั้ง 2 กลุ่มพร้อมกัน)
- **ต่างจากแผนเดิมเล็กน้อย (ตัดสินใจระหว่าง implement):** แต่ละกลุ่มแสดง**เฉพาะห้องของตัวเอง**เท่านั้น (ไม่ mirror
  ห้องทั้งหมดพร้อม "taken elsewhere" แบบ price tier) เพราะ status เป็น complement 2 ทางล้วนๆ — ห้องหนึ่งเห็นอยู่ที่
  เดียวพอ ไม่ต้องเห็นซ้ำสีจางในอีกกลุ่ม และปุ่ม `เลือกทั้งหมด`/`ล้างที่เลือก` มีเฉพาะฝั่ง "มีผู้เช่าแล้ว" เท่านั้น
  (ฝั่ง "ว่าง" ไม่มีปุ่มเป็นของตัวเอง เพราะเป็นแค่ complement — ถ้ามีปุ่มเองจะพูดขัดกัน เช่น "ล้างที่เลือกฝั่งว่าง"
  จะแปลว่า "ย้ายทุกห้องไปมีผู้เช่า" ซึ่งงงกว่าเดิม) คลิก chip ได้ทั้ง 2 ฝั่งเหมือนกัน (toggle สลับกลุ่มทันที)
- `handleToggleRoomStatus(roomName)` — toggle ห้องเข้า/ออกจาก `occupiedRoomNumbers` ตัวเดียว (ง่ายกว่า
  price tier เพราะมีแค่ 2 กลุ่ม ไม่ต้องหา "ย้ายจากเรทไหน")
- `handleSelectAllOccupied()` / `handleClearOccupied()` — set `occupiedRoomNumbers` เป็น
  `allGeneratedRooms.map(r => r.name)` / `[]` ตามลำดับ (ใช้ `form.setValue` ทับทั้งก้อนเหมือน buildings/priceTiers
  เดิม — เรียนรู้จาก bug ที่เจอรอบก่อน: ต้องสร้าง array ใหม่ทั้งก้อนเสมอ ห้าม setValue path ย่อย)
- `handleSubmit`: ส่ง `occupiedRoomNumbers: values.occupiedRoomNumbers` เข้า `RoomBatchCreateCommand` ตรงๆ

## Tests

### Business rule tests

- **Rule A — default VACANT เมื่อไม่ได้ส่ง `occupiedRoomNumbers` มา** (backward compat):
  `it('assigns VACANT to every room when occupiedRoomNumbers is omitted')`
- **Rule B — ห้องที่อยู่ใน `occupiedRoomNumbers` ได้ status OCCUPIED, ห้องอื่นได้ VACANT**:
  `it('assigns OCCUPIED only to rooms listed in occupiedRoomNumbers, VACANT to the rest')`
- **Rule C — guard เลขห้องที่ไม่มีจริงใน `occupiedRoomNumbers`**:
  `it('throws RoomBatchUnknownRoomNumberError when occupiedRoomNumbers references a room that was not generated')`
- **Rule D (frontend/component) — คลิก chip ในกลุ่ม "มีผู้เช่าแล้ว" ย้ายห้องออกจาก "ว่าง" โดยอัตโนมัติ (และกลับกัน)**:
  `it('moves a room between the vacant and occupied groups when its chip is clicked')`
- **Rule E (frontend/component) — "เลือกทั้งหมด" ในกลุ่ม "มีผู้เช่าแล้ว" ย้ายห้องทุกห้องมาที่นี่**:
  `it('selecting all in the occupied group moves every generated room there')`

### Wiring/plumbing tests

- orchestrator: `occupiedRoomNumbers` ส่งต่อเข้า `RoomEntity.create({status})` ถูกต้อง (ไม่ปน priceTiers)
- component: `handleSubmit` ส่ง `command.occupiedRoomNumbers` ตรงกับ state ปัจจุบัน (submit-payload-shape test
  เดิมต้องอัปเดตให้ครอบคลุม field ใหม่)

## Verification

- `pnpm lint`
- `rm -f tsconfig.tsbuildinfo && npx tsc --noEmit` (ต้องคง error baseline เดิม 27 ตัว ไม่เพิ่ม)
- `npx vitest run` (ต้องผ่านทั้งหมด รวม spec ใหม่)
- `npx next build`
- Manual: เปิดหน้า `/settings/rooms` ลองสร้างห้อง, ลากบางห้องไปกลุ่ม "มีผู้เช่าแล้ว", submit, เช็คใน DB/หน้า `/rooms`
  ว่า status ตรงกับที่เลือกจริง
