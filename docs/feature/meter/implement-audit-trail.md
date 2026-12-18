# Implement Audit Trail — MeterReading

## ภาพรวม

Schema `MeterReading` มี 3 field สำหรับ audit trail:

```prisma
isActive    Boolean  @default(false)
reason      String   @db.Text
referenceId String?              // nullable — null เมื่อไม่มี record ก่อนหน้า
```

**Audit Trail Logic (CREATE):**

1. หา active meter readings (`isActive=true`) สำหรับ `workSpaceId`/`cycleMonth`/`cycleYear` → ได้ list ออกมา
2. map list กับ command ด้วย `roomId + type`
3. ถ้าไม่มี match → `referenceId = null`, `reason = 'บันทึกประจำเดือน'`
4. ถ้ามี match → `referenceId = previous.id`, `reason = 'แก้ไขข้อมูล'`

ทั้ง `reason` และ `referenceId` คำนวณ server-side — frontend ไม่ต้องส่ง

---

## Effect Points

### 0. Prisma Schema — `server/meter/infrastructure/prisma/meterRecord.prisma`

**ปัญหา:** `referenceId String` (non-nullable) — ต้องเป็น nullable เพราะ record แรกในรอบไม่มีอะไรให้ reference

**แก้ไข:** เปลี่ยนเป็น `String?`

```prisma
referenceId String?
```

ต้องรัน `make migrate-create name=meter-referenceId-nullable` หลังแก้

---

### 1. Entity — `server/meter/domain/entities/meterRecord.entity.ts`

**ปัญหา:** `referenceId: string` ต้อง support null

**แก้ไข:**

```ts
// MeterRecordProps:
referenceId: string | null;
```

getter ไม่ต้องแก้ (return `string | null` ได้เลย)

---

### 2. DTO — `server/meter/applications/dto/meterRecord.dto.ts`

**ปัญหา:** ทั้ง `reason` และ `referenceId` ยังบังคับให้ frontend ส่งค่า แต่ทั้งคู่คำนวณ server-side แล้ว

**แก้ไข:** เปลี่ยนทั้งสองเป็น optional/nullable ใน base schema

```ts
reason: z.string().optional(),
    referenceId
:
z.string().nullable().optional(),
```

> `IResponseListMeterRecord.data` ใช้ `MeterRecordCommand[]` → ได้รับการเปลี่ยนแปลงโดยอัตโนมัติ

---

### 3. Repository Interface — `server/meter/domain/repositories/meterRecord.repository.ts`

**ปัญหา:** ยังไม่มี method หาเฉพาะ `isActive=true`

**แก้ไข:** เพิ่ม method `findActiveByCycle` และอัปเดต return type ของ `findByCycle`

```ts
// รับ workSpaceId/cycle — ไม่ผูกกับ roomIds จาก command
// return list ทั้งหมดแล้วให้ orchestrator map เอง
findActiveByCycle(
    workSpaceId
:
string,
    cycleMonth
:
number,
    cycleYear
:
number,
):
Promise<{ id: string; roomId: string; type: "ELECTRIC" | "WATER" }[]>;

// อัปเดต findByCycle — referenceId เป็น nullable
findByCycle(roomId
:
string[], cycleMonth
:
number, cycleYear
:
number
):
Promise<{
    id?: string;
    roomId: string;
    type: "ELECTRIC" | "WATER";
    prevReading: number;
    currReading: number;
    unitPrice: number;
    totalAmount?: number;
    cycleMonth: number;
    cycleYear: number;
    isActive?: boolean;
    reason: string;
    referenceId: string | null;  // เปลี่ยน
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}[]>
```

---

### 4. Cross-Domain Contract — `server/billing/domain/contracts/meterReading.repository.ts`

**แก้ไข:** อัปเดต `referenceId` ให้ nullable เช่นกัน

```ts
referenceId: string | null;  // เปลี่ยน
```

---

### 5. Prisma Repository — `server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts`

**ปัญหา:**

- `toDomain()` / `toPersistence()` ต้องรับ `referenceId: string | null`
- ต้องเพิ่ม `findActiveByCycle`

**แก้ไข `toDomain()`:** (ไม่ต้องแก้เพิ่ม — spread prismaData แล้ว referenceId ก็ null ได้)

**แก้ไข `toPersistence()`:**

```ts
referenceId: data.referenceId ?? null,
```

**เพิ่ม `findActiveByCycle()`:**

```ts
async
findActiveByCycle(
    workSpaceId
:
string,
    cycleMonth
:
number,
    cycleYear
:
number,
):
Promise < {id: string; roomId: string; type: "ELECTRIC" | "WATER"}[] > {
    const data = await this.client.meterReading.findMany({
        where: {
            cycleMonth,
            cycleYear,
            isActive: true,
            deletedAt: null,
            room: {
                workSpaceId,
                deletedAt: null,
            },
        },
        select: {id: true, roomId: true, type: true},
    });
    return data as { id: string; roomId: string; type: "ELECTRIC" | "WATER" }[];
}
```

---

### 5b. Domain Error — `server/meter/domain/errors/meter.error.ts`

**เพิ่ม error สำหรับ empty commands:**

```ts
export class MeterRecordEmptyCommandError extends DomainError {
    readonly code = 'error.meter.emptyCommand';

    constructor() {
        super('error.meter.emptyCommand', 400);
    }
}
```

---

### 6. Orchestrator Create — `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`

**ปัญหา:** ยังไม่มี audit trail lookup — `reason` และ `referenceId` รับตรงจาก command

**แก้ไข:** guard empty commands ด้วย DomainError ที่บรรทัดแรก จากนั้น lookup แล้ว map กับ commands ก่อน build entities

```ts
const REASON_INITIAL = 'บันทึกประจำเดือน';
const REASON_CORRECTION = 'แก้ไขข้อมูล';

public async
execute(commands
:
MeterRecordCommand[], workSpaceId
:
string
):
Promise < void > {
    if(commands.length === 0
)
throw new MeterRecordEmptyCommandError();

// ... (cutOffDay, validRoomIds, utilityPriceMap logic เหมือนเดิม) ...

// Audit trail: batch นี้เป็น single cycle — ดึง active records ครั้งเดียวจาก commands[0]
// แล้ว map กับ command ด้วย roomId+type
const {cycleMonth, cycleYear} = commands[0];
const activeList = await this.meterRecordRepository.findActiveByCycle(workSpaceId, cycleMonth, cycleYear);

const validCmds = commands.filter(cmd => validRoomIds.includes(cmd.roomId));
const previousActiveMap = new Map<string, string>(); // key: `${roomId}-${type}` → id
for (const record of activeList) {
    previousActiveMap.set(`${record.roomId}-${record.type}`, record.id);
}

const entities = validCmds.map(cmd => {
    const unitPrice = utilityPriceMap.get(cmd.type) ?? cmd.unitPrice;
    const totalAmount = Math.round((cmd.currReading - cmd.prevReading) * unitPrice * 100) / 100;
    const referenceId = previousActiveMap.get(`${cmd.roomId}-${cmd.type}`) ?? null;
    const reason = referenceId ? REASON_CORRECTION : REASON_INITIAL;
    return MeterRecordEntity.create({
        ...cmd,
        unitPrice,
        totalAmount,
        isActive: false,
        reason,
        referenceId,
    });
});

// ... (createManyMeterRecord + event publish เหมือนเดิม) ...
}
```

---

### 7. Unit Tests — `meterRecordCreate.orchestrator.spec.ts`

**เพิ่ม mock สำหรับ `findActiveByCycle`:**

```ts
const makeMeterRepo = (): IMeterRecordRepository => ({
    // ...existing mocks...
    findActiveByCycle: vi.fn().mockResolvedValue([]),
});
```

**อัปเดต `makeCmd`:** ลบทั้ง `reason` และ `referenceId` ออก (orchestrator คำนวณ server-side)

```ts
const makeCmd = (overrides: Record<string, unknown> = {}) => ({
    roomId: 'room-1',
    type: 'WATER' as const,
    prevReading: 50,
    currReading: 80,
    unitPrice: 999,
    cycleMonth: 6,
    cycleYear: 2025,
    isActive: false,
    // reason และ referenceId ลบออก — orchestrator คำนวณ server-side
    ...overrides,
});
```

**เพิ่ม test cases สำหรับ audit trail:**

```ts
describe('audit trail — reason & referenceId', () => {
    it('sets referenceId=null and reason=บันทึกประจำเดือน when no previous active record', async () => {
        vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([]);
        await orchestrator.execute([makeCmd()], 'ws-1');
        const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
        expect(saved[0].referenceId).toBeNull();
        expect(saved[0].reason).toBe('บันทึกประจำเดือน');
    });

    it('sets referenceId=previous.id and reason=แก้ไขข้อมูล when active record exists for same roomId+type', async () => {
        vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
            {id: 'prev-id-1', roomId: 'room-1', type: 'WATER'},
        ]);
        await orchestrator.execute([makeCmd({roomId: 'room-1', type: 'WATER'})], 'ws-1');
        const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
        expect(saved[0].referenceId).toBe('prev-id-1');
        expect(saved[0].reason).toBe('แก้ไขข้อมูล');
    });

    it('sets referenceId=null when active record exists but for different type', async () => {
        vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
            {id: 'prev-id-1', roomId: 'room-1', type: 'ELECTRIC'},
        ]);
        await orchestrator.execute([makeCmd({roomId: 'room-1', type: 'WATER'})], 'ws-1');
        const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
        expect(saved[0].referenceId).toBeNull();
    });

    it('calls findActiveByCycle exactly once with workSpaceId and cycle from first command', async () => {
        roomRepo = makeRoomRepo(['room-1', 'room-2']);
        orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeEventBus(), makeBillingCycleRepo());
        await orchestrator.execute([
            makeCmd({roomId: 'room-1', cycleMonth: 6, cycleYear: 2025}),
            makeCmd({roomId: 'room-2', cycleMonth: 6, cycleYear: 2025}),
        ], 'ws-1');
        expect(meterRepo.findActiveByCycle).toHaveBeenCalledOnce();
        expect(meterRepo.findActiveByCycle).toHaveBeenCalledWith('ws-1', 6, 2025);
    });
});
```

---

## ลำดับการแก้ไข

| ลำดับ | ไฟล์                                                                                   | เหตุผล                                                      |
|-------|----------------------------------------------------------------------------------------|-------------------------------------------------------------|
| 1     | `server/meter/infrastructure/prisma/meterRecord.prisma`                                | เปลี่ยน `referenceId String?` ก่อน migrate                  |
| 2     | `make migrate-create name=meter-referenceId-nullable`                                  | สร้าง migration                                             |
| 3     | `server/meter/domain/entities/meterRecord.entity.ts`                                   | `referenceId: string \| null`                               |
| 4     | `server/meter/applications/dto/meterRecord.dto.ts`                                     | `reason` + `referenceId` optional/nullable                  |
| 5     | `server/meter/domain/repositories/meterRecord.repository.ts`                           | เพิ่ม `findActiveByCycle`, อัปเดต `findByCycle` return type |
| 6     | `server/billing/domain/contracts/meterReading.repository.ts`                           | `referenceId: string \| null`                               |
| 7     | `server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts`                  | implement `findActiveByCycle`, null handling                |
| 8     | `server/meter/domain/errors/meter.error.ts`                                            | เพิ่ม `MeterRecordEmptyCommandError`                        |
| 9     | `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`      | guard + audit trail lookup logic                            |
| 10    | `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.spec.ts` | เพิ่ม mock + test cases                                     |

---

## Quality Gate

```bash
make prisma-generate   # หลังแก้ prisma schema
pnpm build             # ตรวจ TypeScript strict ทั้งโปรเจกต์
pnpm test              # ตรวจ unit test ทั้งหมด
pnpm lint              # ตรวจ ESLint
```

---

## หมายเหตุ

- `reason` ตั้งค่าจาก constant ใน orchestrator: `'บันทึกประจำเดือน'` (ครั้งแรก) / `'แก้ไขข้อมูล'` (มี previous active) —
  ถ้าในอนาคตมี reason เพิ่ม ให้ย้ายเป็น domain enum
- `isActive` น่าจะถูก set เป็น `true` เมื่อ meter reading ถูก link เข้า `InvoiceItem`
- `findActiveByCycle` ใช้ `select` เฉพาะ 3 field ที่จำเป็น ไม่ดึงข้อมูลเกิน
- Orchestrator ทำ lookup ครั้งเดียวต่อ unique cycle (ไม่ loop per-command) เพื่อหลีกเลี่ยง N+1

---

## Part Fix: Deactivate Previous Active Records on Correction

**หัวข้อ:** เมื่อสร้าง meter record ใหม่สำหรับ `roomId + type` ที่มี active record อยู่แล้ว (correction) ให้ deactivate record เก่าโดยตั้ง `isActive = false`

**เหตุผล:** ต้องการให้มีเพียง record เดียวต่อ `roomId + type` ต่อ cycle ที่ `isActive = true` เสมอ — record เก่าที่ถูกแทนที่จะถูก deactivate ทันทีหลัง record ใหม่ถูก persist สำเร็จ

---

### Effect Points (Part Fix)

#### A. Repository Interface — `server/meter/domain/repositories/meterRecord.repository.ts`

เพิ่ม method:

```ts
deactivateByIds(ids: string[]): Promise<void>;
```

#### B. Prisma Repository — `server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts`

เพิ่ม implementation:

```ts
async deactivateByIds(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.client.meterReading.updateMany({
        where: { id: { in: ids } },
        data: { isActive: false },
    });
}
```

#### C. Orchestrator — `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`

เพิ่มหลังจาก `createManyMeterRecord` สำเร็จ:

```ts
const replacedIds = entities
    .map(e => e.referenceId)
    .filter((id): id is string => id !== null);
if (replacedIds.length > 0) {
    await this.meterRecordRepository.deactivateByIds(replacedIds);
}
```

> `replacedIds` คือ `referenceId` ของ entities ที่เพิ่งสร้าง — ซึ่งก็คือ id ของ active records เก่าที่ถูกแทนที่

#### D. Unit Test — `meterRecordCreate.orchestrator.spec.ts`

เพิ่ม mock ใน `makeMeterRepo`:

```ts
deactivateByIds: vi.fn().mockResolvedValue(undefined),
```

---

### ลำดับการแก้ไข (Part Fix)

| ลำดับ | ไฟล์                                                                                  | เหตุผล                                     |
|-------|---------------------------------------------------------------------------------------|--------------------------------------------|
| A     | `server/meter/domain/repositories/meterRecord.repository.ts`                         | เพิ่ม `deactivateByIds` interface          |
| B     | `server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts`                | implement `deactivateByIds` ด้วย `updateMany` |
| C     | `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`    | เรียก `deactivateByIds` หลัง create สำเร็จ |
| D     | `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.spec.ts` | เพิ่ม `deactivateByIds` mock             |

---

### หมายเหตุ (Part Fix)

- `deactivateByIds` ถูกเรียกหลัง `createManyMeterRecord` — ถ้า create ล้มเหลว จะ throw ก่อนถึง deactivate
- `updateMany` ไม่มี WHERE clause สำหรับ `isActive: true` โดยเจตนา — idempotent safe (deactivate ซ้ำไม่มีผลเสีย)
- batch เดียวต่อ request (ไม่ loop per-record) เพื่อหลีกเลี่ยง N+1
