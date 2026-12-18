# Fix: Room Limit ต้องนับรวมทุก Workspace ของ Tenant เดียวกัน

> **สถานะ:** ✅ **Implemented** — โค้ดทุก layer ตามแผนนี้ถูก implement แล้วด้วย TDD (spec confirm red ก่อนแล้ว
> ค่อยเขียน implementation ให้ผ่าน) `pnpm lint` (0 errors), `pnpm test` ผ่านทั้งหมด (86/86 ใน `server/rooms`),
> `tsc --noEmit` ไม่มี type error ใหม่จากงานนี้เลย ไม่ต้อง migration/prisma-generate เพิ่มเพราะไม่แก้ schema

## บริบท/ปัญหา

ระหว่างทำ `docs/feature/users/user-management.md` (2026-09-13) พบและแก้ gap เดียวกันนี้ให้ `user_management`
ไปแล้ว: limit นับ**รวมทุก workspace ของ tenant เดียวกัน** (global ต่อ tenant) ไม่ใช่แยกนับต่อ workspace —
ตอนนั้นตกลงกันว่า **ไม่แตะ room limit** ในรอบนั้นเพราะไม่กระทบ behavior ปัจจุบัน (1 tenant มีแค่ 1 workspace
เสมอ) และ user ไม่ได้ขอให้แก้ ตอนนี้ user ขอให้แก้ room limit ให้เป็นแบบเดียวกัน

Trace โค้ดจริง — `roomRepository.countByWorkSpaceId(workSpaceId)` (`server/rooms/infrastructure/prisma/
room.prisma.repository.ts:149-153`) นับแค่ `Room` ที่ `workSpaceId` ตรงกับที่ส่งมา:

```ts
async countByWorkSpaceId(workSpaceId: string): Promise<number> {
    return this.client.room.count({where: {workSpaceId, deletedAt: null}});
}
```

เรียกใช้จาก 2 จุดเท่านั้น (grep ยืนยันแล้ว ไม่มี consumer อื่น):

- `RoomCreateOrchestrator.execute()` (`room-create/roomCreate.orchestrator.ts:21`)
- `RoomBatchCreateOrchestrator.execute()` (`room-batch-create/roomBatchCreate.orchestrator.ts:37`)

ทั้งสองจุดใช้ `currentCount` นี้ส่งต่อให้ `tenantLimitRepository.checkCanCreateRoom({workSpaceId,
currentCount, requestedCount})` — ผลคือ "จำนวนห้องที่มีอยู่" ถูกนับแบบ per-workspace แต่ `TenantFeatureOverride`
(override ของ `room_management`) ผูกกับ `tenantId` — inconsistency แบบเดียวกับที่เจอใน user_management ทุก
ประการ (ดูเหตุผนเต็มใน `docs/feature/users/user-management.md` ขอบเขตข้อ 4)

เนื่องจาก `countByWorkSpaceId` มี consumer แค่ 2 จุดข้างบน (ไม่มีใครใช้แสดง "จำนวนห้องในหน้านี้" หรืออะไรอื่น)
จึง**เปลี่ยนความหมายของ method เดิมได้เลย** (rename เป็น `countByTenantOfWorkSpaceId`) ไม่ต้องเพิ่ม method
คู่ขนานเหมือนที่ทำกับ `Membership.listByWorkSpaceId`/`countByTenantOfWorkSpaceId` (ที่นั่นมี 2 consumer จริง
คือ list กับ limit-check จึงต้องแยก 2 method)

## แนวทางแก้ไข

Mirror ของ `MemberShipPrismaRepository.countByTenantOfWorkSpaceId` ที่ implement ไปแล้วในฟีเจอร์
user-management ทุกประการ:

### 1. `server/rooms/domain/repositories/room.repository.ts`

เปลี่ยน:
```ts
countByWorkSpaceId(workSpaceId: string): Promise<number>
```
เป็น:
```ts
// นับห้องรวมทุก workspace ของ tenant เดียวกัน (join Room -> WorkSpaces -> tenantId) — ใช้เฉพาะตอนเช็ค plan
// limit ("global ต่อ tenant" เหมือน user_management — ดู docs/fix/rooms/room-limit-tenant-wide.md)
countByTenantOfWorkSpaceId(workSpaceId: string): Promise<number>
```

### 2. `server/rooms/infrastructure/prisma/room.prisma.repository.ts`

```ts
async countByTenantOfWorkSpaceId(workSpaceId: string): Promise<number> {
    const workSpace = await this.client.workSpaces.findUnique({
        where: {id: workSpaceId},
        select: {tenantId: true},
    });
    if (!workSpace) return 0;
    return this.client.room.count({
        where: {workspace: {tenantId: workSpace.tenantId}, deletedAt: null},
    });
}
```

(ลบ `countByWorkSpaceId` เดิมทิ้ง — ไม่มี consumer อื่นเหลืออยู่)

### 3. `RoomCreateOrchestrator`/`RoomBatchCreateOrchestrator`

เปลี่ยน `this.roomRepository.countByWorkSpaceId(workSpaceId)` →
`this.roomRepository.countByTenantOfWorkSpaceId(workSpaceId)` ทั้ง 2 จุด ไม่มี logic อื่นเปลี่ยน

### Non-goals

- ไม่แตะ `TenantRoomLimitCheckOrchestrator`/`TenantLimitEvaluationService` — logic คำนวณ allow/block เดิม
  ถูกต้องอยู่แล้ว (รับ `currentCount` มาจากภายนอก) จุดที่ผิดคือ "ใครเป็นคนนับ currentCount" เท่านั้น
- ไม่แตะ `existsByWorkSpaceId` (คนละ method คนละวัตถุประสงค์ — เช็คแค่ "มีห้องหรือยัง" ใช้กับ onboarding
  checklist ไม่เกี่ยวกับ limit)

## Tests

### Business rule tests

- **Rule A** — สร้างห้องใหม่ต้องเช็ค limit จากจำนวนห้อง**รวมทุก workspace ของ tenant เดียวกัน** ไม่ใช่แค่
  workspace ที่กำลังสร้างห้องเข้าไป
  → `it('counts rooms across every workspace under the same tenant when checking the create limit')`
- **Rule B** — เช่นเดียวกันสำหรับ batch-create (นับห้องเดิมรวมทุก workspace + ห้องที่ขอสร้างใน batch นี้)
  → `it('counts existing rooms across every workspace under the same tenant when checking the batch-create limit')`

(Rule เดิมทั้งหมดของ `TenantRoomLimitCheckOrchestrator`/`TenantLimitEvaluationService` — expired/override/
unlimited/boundary — ไม่เปลี่ยน ยังต้องผ่านเหมือนเดิมเพราะไม่ได้แก้ logic ส่วนนั้น)

### Wiring/plumbing tests

- `RoomCreateOrchestrator`/`RoomBatchCreateOrchestrator` เรียก `countByTenantOfWorkSpaceId` (ไม่ใช่
  `countByWorkSpaceId` เดิมที่ถูกลบไปแล้ว) — spec เดิมทั้ง 2 ไฟล์ต้อง update mock method name

## Verification

1. `pnpm lint` ต้องผ่านไม่มี error ใหม่
2. `tsc --noEmit` ต้องผ่าน (ไม่ต้อง prisma-generate ใหม่ เพราะไม่แก้ schema)
3. `pnpm test` ต้องผ่านทุก spec ที่แก้/เพิ่ม
