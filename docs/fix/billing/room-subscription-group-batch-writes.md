# Fix: Batch writes ใน Room Subscription Group Create/Update

> **สถานะ:** ✅ Implemented — pnpm test (958 tests), pnpm lint, pnpm tsc --noEmit ผ่านทั้งหมด (ไม่มี error ใหม่ที่เกี่ยวกับไฟล์ที่แก้)

## บริบท/ปัญหา

`RoomSubscriptionGroupCreateOrchestrator.execute()` และ `RoomSubscriptionGroupUpdateOrchestrator.execute()`
(`server/billing/applications/room-subscription-group-{create,update}/*.orchestrator.ts`) เป็น orchestrator
2 ตัวสุดท้ายที่ยังมี anti-pattern เดียวกับที่แก้ไปแล้วใน `appendInvoicesToCycle`
(`docs/fix/billing/batch-invoice-persist-writes.md`) และ `reviseItems`
(`docs/fix/billing/invoice-item-revise-batch-writes.md`) — วน loop เรียก repository ทีละแถวข้าม
`command.roomIds` ที่ผู้ใช้เลือกเองผ่าน checkbox UI **โดยไม่มี cap** (`RoomSubscriptionGroupSchema`/
`RoomSubscriptionGroupUpdateSchema` ใน `server/billing/applications/dto/roomSubscription.dto.ts` มีแค่
`.min(1)` ไม่มี `.max()`) ต่างจาก billing generation ที่ถูก cap ไว้ที่ 100 ห้อง — จุดนี้จึงเสี่ยงกว่าเดิม
ไม่ใช่แค่เท่าเดิม

**`roomSubscriptionGroupCreate.orchestrator.ts:17-22`**

```ts
for (const roomId of command.roomIds) {
    const nameExist = await this.roomSubscriptionRepository.findByName(command.name, roomId, workSpaceId);
    if (nameExist) throw new RoomSubscriptionNameExistError();
}
```

`findByName()` (`roomSubscription.prisma.repository.ts:77-93`) เองก็มี query ซ้ำซ้อนอยู่แล้วต่อการเรียก 1
ครั้ง — เปิดด้วย `findMany` scan `referenceId` ที่ไม่ใช่ null **ทั้ง workspace** (ไม่ scope ตาม name/room เลย)
แล้วค่อย `findFirst` — วนเรียกซ้ำ N รอบ (N = จำนวนห้องที่เลือก) เท่ากับ scan ข้อมูลเดิมซ้ำ N ครั้งโดยไม่จำเป็น
รวมเป็น 2N query สำหรับแค่ validate ชื่อซ้ำ

**`roomSubscriptionGroupUpdate.orchestrator.ts`** หนักกว่า มี 5 loop แยกกัน:

- บรรทัด 21-26: `for (currentMember of currentMembers) { await isLocked(...) }` — เช็ค lock ทีละแถว
- บรรทัด 31-36: `for (roomId of command.roomIds) { await findByName(...) }` — เช็คชื่อชนทีละห้อง (เฉพาะตอน rename)
- บรรทัด 49-64: `for (roomId of toAdd) { await create(...) }` — สร้างทีละแถว **ทั้งที่ `createMany()` ที่ทำแบบ
  atomic อยู่แล้วมีให้ใช้ในคลาสเดียวกัน** (ใช้อยู่แล้วใน group-create) แต่ group-update ไม่ได้เรียกมันเลย
- บรรทัด 67-72: `for (currentMember of toRemove) { await softDelete(...) }` — ลบทีละแถว
- บรรทัด 75-94: `for (currentMember of toKeep) { await update(...) }` — chain-replace ทีละแถว, และ `update()`
  เองก็หนัก (4 query ต่อแถว: `findFirst` existing + `findFirst` supersededBy + `findFirst` targetRoom +
  `$transaction{update+create}`)

**สรุปต้นทุนก่อนแก้ (M = currentMembers.length, R = command.roomIds.length, U = จำนวน toKeep ที่ค่าจริงเปลี่ยน):**
`update`: `M (lock) + R (rename check, ถ้า rename) + toAdd.length (create) + toRemove.length (delete) + U×4
(chain-replace)` query — ไม่มี cap ทั้งหมดนี้ scale ตรงกับจำนวนห้องที่ผู้ใช้เลือก

## แนวทางแก้ไข

### Layer 1 — Domain: เพิ่ม method ใหม่ใน `IRoomSubscriptionRepository`

```ts
// server/billing/domain/repositories/roomSubscription.repository.ts

// คืน roomIds (subset ของ input) ที่มีแถว active (ไม่ถูกแทนที่แล้ว) ชื่อนี้อยู่แล้ว — แทนการวนเรียก findByName()
// ทีละห้อง ใช้ทั้งใน group-create และ group-update (rename-collision check)
findExistingNamesAcrossRooms(name: string, roomIds: string[], workSpaceId: string): Promise<string[]>;

// soft-delete หลายแถวพร้อมกันเป็น updateMany เดียว คืนจำนวนแถวที่ลบจริง (ผู้เรียกเทียบกับ ids.length เพื่อจับ
// race ที่แถวถูกลบไปแล้วระหว่างทาง — เทียบเท่า guard `if (!deleted) throw` เดิมแต่ที่ระดับ batch)
softDeleteMany(ids: string[], workSpaceId: string): Promise<number>;

// chain-replace หลายแถวพร้อมกัน (deactivate เดิม + create ใหม่) ใน $transaction เดียว ใช้แทนการวนเรียก
// update() ทีละแถวสำหรับ toKeep ที่ค่าจริงเปลี่ยน — คืน null ถ้ามีแถวใดถูกแทนที่ไปแล้ว (supersededBy) ก่อนหน้านี้
// (ทั้ง batch fail ไม่ทำบางส่วน เทียบเท่า guard เดิมใน update())
replaceMany(changes: {
    itemId: string;
    roomId: string;
    name: string;
    amount: number;
    isActive: boolean;
}[], workSpaceId: string): Promise<RoomSubscriptionEntity[] | null>;
```

### Layer 2 — Infrastructure: `RoomSubscriptionPrismaRepository`

```ts
public async findExistingNamesAcrossRooms(name: string, roomIds: string[], workSpaceId: string): Promise<string[]> {
    if (roomIds.length === 0) return [];
    const referencedIds = await this.client.roomSubscription.findMany({
        where: {workSpaceId, referenceId: {not: null}, deletedAt: null},
        select: {referenceId: true},
    }).then((rows) => rows.map((r) => r.referenceId!).filter(Boolean));

    const rows = await this.client.roomSubscription.findMany({
        where: {name, roomId: {in: roomIds}, workSpaceId, id: {notIn: referencedIds}, deletedAt: null},
        select: {roomId: true},
    });
    return [...new Set(rows.map((r) => r.roomId))];
}

public async softDeleteMany(ids: string[], workSpaceId: string): Promise<number> {
    if (ids.length === 0) return 0;
    const result = await this.client.roomSubscription.updateMany({
        where: {id: {in: ids}, workSpaceId, deletedAt: null},
        data: {deletedAt: new Date(), isActive: false, reason: REASON_REMOVED_FROM_INVOICE},
    });
    return result.count;
}

public async replaceMany(changes: {itemId: string; roomId: string; name: string; amount: number; isActive: boolean}[], workSpaceId: string): Promise<RoomSubscriptionEntity[] | null> {
    if (changes.length === 0) return [];
    // supersededBy guard แบบ batched — เทียบเท่า per-row check เดิมใน update() แต่เป็น 1 query แทน N
    // (ไม่เช็ค targetRoom ซ้ำ เพราะ roomId ของ toKeep ไม่เปลี่ยนจากแถวที่เพิ่ง findByNameAcrossRooms()
    // มาหมาดๆ ในคำขอเดียวกัน — ห้องนั้นมีอยู่จริงแน่นอนอยู่แล้ว)
    const itemIds = changes.map((c) => c.itemId);
    const superseded = await this.client.roomSubscription.findMany({
        where: {referenceId: {in: itemIds}, deletedAt: null},
        select: {referenceId: true},
    });
    if (superseded.length > 0) return null;

    return this.client.$transaction(async (tx) => {
        await tx.roomSubscription.updateMany({
            where: {id: {in: itemIds}, workSpaceId, deletedAt: null},
            data: {isActive: false},
        });
        const created = await tx.roomSubscription.createManyAndReturn({
            data: changes.map((c) => ({
                roomId: c.roomId, workSpaceId, name: c.name, amount: c.amount, isActive: c.isActive,
                reason: REASON_CORRECTION, referenceId: c.itemId,
            })),
        });
        return created.map((row) => this.toDomain(row));
    });
}
```

### Layer 3 — Application: orchestrators

**`RoomSubscriptionGroupCreateOrchestrator.execute()`** — เปลี่ยนแค่ validation loop, ส่วน `createMany()`
เดิมไม่แตะ (ถูกแบบ batched อยู่แล้ว):

```ts
const collisions = await this.roomSubscriptionRepository.findExistingNamesAcrossRooms(command.name, command.roomIds, workSpaceId);
if (collisions.length > 0) {
    throw new RoomSubscriptionNameExistError();
}
```

**`RoomSubscriptionGroupUpdateOrchestrator.execute()`** — แก้ทั้ง 5 loop:

```ts
// Rule 4: lock check — memoize ด้วย ym (เดือนที่สร้าง) เพราะ isLocked() คำนวณจาก ym ของ createdAt เท่านั้น
// สมาชิกที่ถูกสร้างเดือนเดียวกันได้ผลลัพธ์เดียวกันเสมอ ไม่ต้อง query ซ้ำ (memoization ล้วนๆ ไม่ต้องเพิ่ม
// method repository ใหม่ ไม่กระทบผลลัพธ์)
const lockedYmCache = new Map<string, boolean>();
for (const currentMember of currentMembers) {
    const ym = ymOf(currentMember.createdAt as Date);
    if (!lockedYmCache.has(ym)) {
        lockedYmCache.set(ym, await this.roomSubscriptionEditableGuard.isLocked(workSpaceId, currentMember.createdAt as Date));
    }
    if (lockedYmCache.get(ym)) throw new RoomSubscriptionBillingCycleLockedError();
}

// Rule 8: rename-collision check — batched
if (command.name !== command.originalName) {
    const collisions = await this.roomSubscriptionRepository.findExistingNamesAcrossRooms(command.name, command.roomIds, workSpaceId);
    if (collisions.length > 0) throw new RoomSubscriptionNameExistError();
}

// ... toAdd/toRemove/toKeep split เดิมไม่เปลี่ยน ...

const result: RoomSubscriptionEntity[] = [];

// Rule 5: batched create
if (toAdd.length > 0) {
    const entities = toAdd.map((roomId) => RoomSubscriptionEntity.create({
        roomId, workSpaceId, name: command.name, amount: command.amount, isActive: command.isActive,
        reason: REASON_INITIAL, referenceId: null,
    }));
    const created = await this.roomSubscriptionRepository.createMany(entities);
    if (!created) throw new Error('Failed to create room subscription');
    result.push(...created);
}

// Rule 6: batched soft-delete
if (toRemove.length > 0) {
    const removedIds = toRemove.map((m) => m.id as string);
    const deletedCount = await this.roomSubscriptionRepository.softDeleteMany(removedIds, workSpaceId);
    if (deletedCount !== removedIds.length) throw new Error('Failed to delete room subscription');
}

// Rule 7: batched chain-replace เฉพาะ toKeep ที่ค่าจริงเปลี่ยน — คง order เดิมของ toKeep ด้วย Map correlate
// กลับด้วย itemId (natural key ไม่อิง order ที่ createManyAndReturn คืนมา)
const changed = toKeep.filter((m) => m.name !== command.name || m.amount !== command.amount || m.isActive !== command.isActive);
let replacedById = new Map<string, RoomSubscriptionEntity>();
if (changed.length > 0) {
    const changes = changed.map((m) => ({itemId: m.id as string, roomId: m.roomId, name: command.name, amount: command.amount, isActive: command.isActive}));
    const replaced = await this.roomSubscriptionRepository.replaceMany(changes, workSpaceId);
    if (!replaced) throw new Error('Failed to update room subscription');
    replacedById = new Map(replaced.map((r) => [r.toJSON().referenceId as string, r]));
}
for (const currentMember of toKeep) {
    result.push(replacedById.get(currentMember.id as string) ?? currentMember);
}

return result;
```

### Query/Write Effect ก่อน–หลัง

| # | Operation | ก่อน | หลัง |
|---|---|---|---|
| 1 | lock check (group-update) | `isLocked` × M (1 query/แถว) | `isLocked` × unique(ym) ≤ M |
| 2 | rename collision check | `findByName` × R (2 query/ห้อง) | `findExistingNamesAcrossRooms` × 1 (2 query รวม) |
| 3 | สร้างห้องใหม่ (toAdd) | `create` × toAdd.length | `createMany` × 1 |
| 4 | ลบห้องที่ถอดติ๊ก (toRemove) | `findFirst`+`update` × toRemove.length | `updateMany` × 1 |
| 5 | chain-replace (toKeep เปลี่ยน) | `update()` × U (4 query/แถว = 4U) | `replaceMany` × 1 (2-3 query รวม) |

**สรุป:** ก่อนแก้ = ไม่มี cap, scale เชิงเส้นกับจำนวนห้อง (`M + R + toAdd + toRemove + 4U` query) → หลังแก้ =
จำนวน query คงที่ (ไม่เกิน ~8 query) ไม่ว่าจะมีกี่ห้องในกลุ่ม ยกเว้นข้อ 1 (lock check) ที่ยังคง scale ตาม
**จำนวนเดือนที่ต่างกัน** ของสมาชิกกลุ่ม (ปกติน้อยกว่าจำนวนห้องมาก เพราะสมาชิกกลุ่มเดียวกันมักถูกสร้างพร้อมกัน)

## Tests

### Business rule tests

**`server/billing/infrastructure/prisma/roomSubscription.prisma.repository.spec.ts`** (เพิ่มเข้าไฟล์เดิม)

- **Rule A:** `findExistingNamesAcrossRooms` คืนเฉพาะ roomId ที่มีแถว active ชื่อนี้จริง ไม่รวม roomId ที่ไม่มี
- **Rule B:** `findExistingNamesAcrossRooms` ไม่นับแถวที่ถูกแทนที่แล้ว (referenceId ชี้มาหา)
- **Rule C:** `softDeleteMany` คืนจำนวนแถวที่ลบจริงจาก `updateMany.count` (ไม่ใช่ `ids.length` เสมอไป — ต้อง
  สะท้อนค่าจริงจาก DB เพื่อให้ orchestrator จับ race ได้)
- **Rule D:** `replaceMany` คืน `null` โดยไม่เขียนอะไรเลยเมื่อมีแถวใดใน `changes` ถูกแทนที่ไปแล้วก่อนหน้านี้
  (supersededBy guard ต้องเช็คก่อน `$transaction` เริ่ม)
- **Rule E:** `replaceMany` deactivate แถวเดิมทั้งหมดและสร้างแถวใหม่ที่มี `referenceId` ชี้กลับไปแถวเดิมของ
  ตัวเองแต่ละคู่ให้ถูกต้อง (ไม่ผสมกันข้ามแถว) แม้ `changes` มีมากกว่า 1 รายการ

**`server/billing/applications/room-subscription-group-create/roomSubscriptionGroupCreate.orchestrator.spec.ts`**
(ปรับ Rule 2/3 เดิมให้ตรงกับ mock shape ใหม่ — พฤติกรรมภายนอกไม่เปลี่ยน)

- **Rule 2 (คงเดิม):** สร้าง 1 แถวต่อห้องที่เลือก ทุกแถวมีค่า name/amount/isActive เดียวกัน ผ่าน `createMany` ครั้งเดียว
- **Rule 3 (คงเดิม):** ถ้ามีห้องใดห้องหนึ่งชื่อซ้ำ → reject ทั้ง batch ไม่สร้างอะไรเลย (ตอนนี้ผ่าน
  `findExistingNamesAcrossRooms` แทน `findByName` ทีละห้อง)

**`server/billing/applications/room-subscription-group-update/roomSubscriptionGroupUpdate.orchestrator.spec.ts`**
(ปรับ Rule 4-8 เดิมให้เรียก method ใหม่ — พฤติกรรมภายนอกไม่เปลี่ยน)

- **Rule 4 (คงเดิม):** บล็อกทั้งกลุ่มและไม่แก้อะไรเลยถ้ามีสมาชิกใดถูกล็อก
- **Rule 4b (ใหม่):** สมาชิก 2 คนที่ `createdAt` อยู่เดือนเดียวกัน → เรียก `isLocked` แค่ 1 ครั้ง (ยืนยัน memoization ทำงาน)
- **Rule 5 (คงเดิม):** ห้องที่เพิ่งติ๊กเข้ามาใหม่ → สร้างแถวใหม่ผ่าน `createMany`
- **Rule 6 (คงเดิม):** ห้องที่ถอดติ๊กออก → `softDeleteMany` ด้วย id ของทุกห้องที่ถอด
- **Rule 6b (ใหม่):** `softDeleteMany` คืนจำนวนไม่เท่ากับที่ขอ → throw (จับ race ที่ระดับ batch)
- **Rule 7 (คงเดิม):** ห้องที่ยังเป็นสมาชิกและค่าจริงเปลี่ยน → เข้า `replaceMany`, ห้องที่ไม่เปลี่ยน → ไม่เข้า
- **Rule 7b (ใหม่):** ผลลัพธ์สุดท้าย (`result` array) เรียงตาม `toKeep` เดิม แม้บาง entry จะถูกแทนที่และบาง entry ไม่ถูกแทนที่
- **Rule 8 (คงเดิม):** ชื่อใหม่ชนกับห้องเป้าหมาย → reject ทั้ง batch, ไม่มี `create`/`softDeleteMany`/`replaceMany` ถูกเรียก

### Wiring/plumbing tests

- `findExistingNamesAcrossRooms` ถูกเรียกด้วย `roomIds` ครบทุกห้องใน `command.roomIds` (ไม่ใช่แค่ toAdd/toKeep)
- `replaceMany` ได้ `changes` ที่มี `roomId`/`name`/`amount`/`isActive` ใหม่ล่าสุดจาก command ตรงกับที่ orchestrator ตั้งใจส่ง
- `roomSubscriptionGroupUpdate.orchestrator.spec.ts` mock ของ `IRoomSubscriptionRepository` ต้องเพิ่ม
  `findExistingNamesAcrossRooms`/`softDeleteMany`/`replaceMany` เข้า `makeRepo()` (แทนที่ `findByName` เดิมใน
  test ที่เกี่ยวกับ rename-collision)

## Verification

- `pnpm vitest run server/billing/infrastructure/prisma/roomSubscription.prisma.repository.spec.ts` — Rule A-E ผ่านหมด (แดงก่อน เขียนจริงทีหลัง)
- `pnpm vitest run server/billing/applications/room-subscription-group-create server/billing/applications/room-subscription-group-update`
- `pnpm test` (full suite) ต้องผ่าน 100%
- `pnpm lint` ต้องไม่มี error ใหม่
- `pnpm tsc --noEmit` ต้องไม่มี type error ใหม่ (เทียบ baseline ด้วย `git stash` เหมือนที่ทำในแผนก่อนหน้า)
- Manual: สร้าง room subscription กลุ่มใหม่ (เลือกหลายห้อง) → แก้ไขกลุ่มนั้น (เพิ่ม 1 ห้อง, ถอด 1 ห้อง, แก้ยอด
  ของห้องที่เหลือ ในการบันทึกครั้งเดียว) → ยืนยันผลลัพธ์แต่ละห้องถูกต้องเหมือนก่อนแก้โค้ด
