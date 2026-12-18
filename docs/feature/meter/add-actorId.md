# Implement `actorId` — MeterReading

## ภาพรวม

Schema `MeterReading` เพิ่ม field ใหม่ (แก้ไว้แล้วใน `prisma/schema.prisma`, ยังไม่ได้ `prisma generate` / commit migration):

```prisma
model MeterReading {
  ...
  reason      String  @db.Text
  referenceId String?
  actorId     String   // ← ใหม่ (required, ไม่มี default)
  ...
}
```

`actorId` เก็บ **user id ของคนที่บันทึก/แก้ไข** meter reading แถวนั้น (ใช้ตรวจสอบย้อนหลังว่าใครเป็นคนกรอกเลขมิเตอร์ ณ แถวนี้) — คนละอันกับ `AuditLog.actorId` (log กลางของทั้งระบบ) แต่ **มาจาก source เดียวกัน**

### ผลกระทบที่ตรวจพบ (Effect Point สำคัญ)

ทุก UseCase ใน `server/meter/applications/**/*.usecase.ts` มีการอ่าน `audit?.actorId` เพื่อเขียนลง `AuditLog` อยู่แล้ว (`logAuditSuccess` / `logAuditFail`) **แต่ทุก action ใน `server/meter/infrastructure/actions/` ไม่เคยส่ง `actorId` เข้ามาเลย** — ส่งแค่ `{ip, userAgent}` เท่านั้น ทำให้ `AuditLog.actorId` เป็น `null` เสมอมาโดยตลอด (ตรวจสอบแล้วว่า `authorizedHelper()` มี `id` (= user id) return กลับมาอยู่แล้ว แต่ไม่มีจุดไหนดึงมาใช้)

งานนี้จึงมี 2 ผลลัพธ์ควบกัน:
1. เติม `MeterReading.actorId` (required column ใหม่) ให้มีค่าทุกครั้งที่ create/update
2. แก้ `AuditLog.actorId` ที่เป็น `null` เสมอ ให้มีค่าจริงไปด้วย (จุดเดียวกัน, source เดียวกัน)

---

## Design Decision

- **ไม่รับ `actorId` จาก client** — ต้อง derive จาก session ฝั่ง server เท่านั้น (เหมือน `reason`/`referenceId` ที่ server คำนวณเอง ไม่ใช่ client ส่งมา)
- **ไม่ใส่ `actorId` เป็น required field ใน `MeterRecordSchema`** — thread เป็น parameter แยกจาก `action → usecase → orchestrator` แบบเดียวกับ `workSpaceId` (ไม่ใช่ field ที่ client กรอก) แต่เพิ่มเป็น **optional** ใน DTO base schema เพื่อให้ type `MeterRecordCommand` ครอบคลุม field นี้ตอน map เป็น entity/output ได้โดยไม่ต้องแยก type ใหม่
- source ของ `actorId` คือ `authorizedHelper()` ที่ return `{id, workSpaceId}` อยู่แล้ว (`id` = `user.id` จาก Supabase Auth / `Profile.id`) — ปัจจุบันมีแค่ `workSpaceId` ที่ถูกดึงไปใช้
- **Create**: ทุก entity ใน batch เดียวกันใช้ `actorId` เดียวกัน (คนที่กดบันทึกรอบนั้น)
- **Update**: `update` เป็น full-replace อยู่แล้ว (client ต้องส่งทุก field ใหม่) → `actorId` ก็ถูกแทนที่เป็นคนที่แก้ไขล่าสุดไปด้วย ไม่ต้อง fetch ค่าเดิมมาต่อ
- **Delete**: ไม่แตะ `actorId` ของแถวเดิม (soft delete ไม่เปลี่ยนเจ้าของ record — "ใครลบ" ไปอยู่ใน `AuditLog.actorId` แทน)
- **List**: ไม่บังคับต้อง expose แต่เพิ่มใน output ได้ฟรีเพราะ entity มี field อยู่แล้ว (เผื่อ frontend อยากโชว์ "บันทึกโดย")

---

## Effect Points

### 0. Prisma Schema — `prisma/schema.prisma`

**สถานะ:** แก้ไขแล้ว (`actorId String` เพิ่มใน `MeterReading`), มี migration ค้างอยู่ที่ยังไม่ commit:
`prisma/migrations/20260702031147_add_actor_id_meter/migration.sql`

**ต้องทำ:** รัน `make prisma-generate` เพื่อให้ `Prisma.MeterReadingCreateInput` / `MeterReadingCreateManyInput` เปลี่ยนเป็น required `actorId` — ซึ่งจะทำให้ `meterRecord.prisma.repository.ts` **คอมไพล์ไม่ผ่านทันที** จนกว่าจะแก้ตาม effect point ที่ 4

---

### 1. Action Context — `server/share/libs/actionContext.ts`

**ปัญหา:** ดึงแค่ `workSpaceId` จาก `authorizedHelper()` ทั้งที่ `authorizedHelper()` return `{id, workSpaceId}` อยู่แล้ว

**แก้ไข:**

```ts
export async function getAuthorizedActionContext(traceId: string) {
    const {ip, userAgent} = await getRequestMeta();
    const cookieStore = await cookies();
    const supabaseServer = await getSupabaseServer(cookieStore);
    const {id: actorId, workSpaceId} = await authorizedHelper(supabaseServer, traceId);

    return {ip, userAgent, workSpaceId, actorId};
}
```

**เปลี่ยนแนวทาง:** เดิมมีแค่ `meterRecordCreate.action.ts` ที่ใช้ helper นี้ ส่วน `update`/`delete`/`list` เรียก `cookies()` + `getSupabaseServer()` + `authorizedHelper()` ตรงๆ ทีละไฟล์ — งานนี้ **รวมทั้ง 4 action ให้เรียกผ่าน `getAuthorizedActionContext()` ทั้งหมด** แทนที่จะเรียก `authorizedHelper()` ตรงๆ (ลด duplicate code, ได้ `actorId` มาฟรีทุก action) ดู effect point 7/10/11/12

---

### 2. Entity — `server/meter/domain/entities/meterRecord.entity.ts`

**แก้ไข:** เพิ่ม `actorId: string` ใน `MeterRecordProps` และ getter

```ts
export interface MeterRecordProps {
    id?: string;
    roomId: string;
    type: MeterRecordUtilityType;
    prevReading: number;
    currReading: number;
    unitPrice: number;
    totalAmount?: number;
    cycleMonth: number;
    cycleYear: number;
    isActive?: boolean;
    reason: string;
    referenceId: string | null;
    actorId: string;          // ← ใหม่
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}
```

```ts
get actorId() {
    return this.props.actorId;
}
```

พิจารณาเพิ่มใน `validate()` ให้สอดคล้องกับ field required อื่น (`cycleMonth`, `unitPrice`):

```ts
if (!this.props.actorId) {
    throw new Error('actorId is required');
}
```

---

### 3. DTO — `server/meter/applications/dto/meterRecord.dto.ts`

**แก้ไข:** เพิ่ม `actorId` เป็น optional ใน base schema (client ไม่ต้องส่ง, server override เสมอ — เหมือน `reason`/`referenceId`)

```ts
const MeterRecordBaseSchema = z.object({
    id: z.string().optional(),
    roomId: z.string().min(1, MessageKeyMap.validate.required),
    type: MeterRecordUtilityTypeSchema,
    prevReading: DecimalInputSchema,
    currReading: DecimalInputSchema,
    unitPrice: DecimalInputSchema,
    totalAmount: DecimalInputSchema.optional(),
    cycleMonth: z.union([z.string(), z.number()]).pipe(z.coerce.number().int().min(1).max(12)),
    cycleYear: z.union([z.string(), z.number()]).pipe(z.coerce.number().int().min(1)),
    isActive: z.boolean().default(false),
    reason: z.string().optional(),
    referenceId: z.string().nullable().optional(),
    actorId: z.string().optional(),   // ← ใหม่
    createdAt: z.date().optional(),
    updatedAt: z.date().optional(),
    deletedAt: z.date().nullable().optional(),
});
```

`MeterRecordUpdateSchema` extend จาก base อยู่แล้ว → ได้ `actorId` โดยอัตโนมัติ

---

### 4. Prisma Repository — `server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts`

**ปัญหา:** `toPersistence()` และ `toManyPersistence()` ไม่ได้ใส่ `actorId` เลย → คอมไพล์ไม่ผ่านหลัง `prisma generate` (effect point 0)

**แก้ไข `toPersistence()`:**

```ts
private toPersistence(entity: MeterRecordEntity): Prisma.MeterReadingCreateInput {
    const data = entity.toJSON();
    return {
        id: data.id,
        type: data.type,
        prevReading: data.prevReading,
        currReading: data.currReading,
        unitPrice: data.unitPrice,
        totalAmount: data.totalAmount as number,
        cycleMonth: data.cycleMonth,
        cycleYear: data.cycleYear,
        isActive: data.isActive ?? false,
        reason: data.reason ?? '',
        referenceId: data.referenceId ?? null,
        actorId: data.actorId,        // ← ใหม่
        room: {
            connect: {id: data.roomId},
        },
    };
}
```

**แก้ไข `toManyPersistence()`:**

```ts
private toManyPersistence(entity: MeterRecordEntity): Prisma.MeterReadingCreateManyInput {
    const data = entity.toJSON();
    return {
        id: data.id,
        roomId: data.roomId,
        type: data.type,
        prevReading: data.prevReading,
        currReading: data.currReading,
        unitPrice: data.unitPrice,
        totalAmount: data.totalAmount as number,
        cycleMonth: data.cycleMonth,
        cycleYear: data.cycleYear,
        isActive: data.isActive ?? false,
        reason: data.reason ?? '',
        referenceId: data.referenceId ?? null,
        actorId: data.actorId,        // ← ใหม่
    };
}
```

`toDomain()` ไม่ต้องแก้ — `...prismaData` spread ครอบ `actorId` อัตโนมัติอยู่แล้ว

---

### 5. Orchestrator Create — `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`

**แก้ไข:** เพิ่ม parameter `actorId` และ set ให้ทุก entity ใน batch (วางหลัง `...cmd` เพื่อ override ค่าที่ client อาจส่งมาปนกับ `reason`)

```ts
public async execute(commands: MeterRecordCommand[], workSpaceId: string, actorId: string): Promise<void> {
    if (commands.length === 0) throw new MeterRecordEmptyCommandError();

    // ... (meterEditableGuard, cutOffDay, validRoomIds, utilityPriceMap, activeList เหมือนเดิม) ...

    const entities = commands
        .filter(cmd => validRoomIds.includes(cmd.roomId))
        .map(cmd => {
            const unitPrice = utilityPriceMap.get(cmd.type) ?? cmd.unitPrice;
            const totalAmount = Math.round((cmd.currReading - cmd.prevReading) * unitPrice * 100) / 100;
            const referenceId = previousActiveMap.get(`${cmd.roomId}-${cmd.type}`) ?? null;
            const reason = referenceId ? REASON_CORRECTION : REASON_INITIAL;
            return MeterRecordEntity.create({
                ...cmd,
                unitPrice,
                totalAmount,
                cycleMonth: cmd.cycleMonth,
                cycleYear: cmd.cycleYear,
                isActive: true,
                reason,
                referenceId,
                actorId,           // ← ใหม่, override เสมอ
                id: undefined,
            });
        });

    // ... (createManyMeterRecord, deactivateByIds, event publish เหมือนเดิม) ...
}
```

---

### 6. UseCase Create — `server/meter/applications/meter-record-create/meterRecordCreate.usecase.ts`

**แก้ไข:** รับ `actorId` เป็น parameter แยกจาก `audit` (เหตุผล: `audit` เป็น optional/best-effort สำหรับ logging, แต่ `actorId` เป็น required เพราะ DB บังคับ NOT NULL) แล้ว forward เข้า orchestrator — ส่วน `audit.actorId` ที่มีอยู่แล้วใน logging ก็จะได้ค่าจริงไปด้วยเพราะ action จะส่งค่าเดียวกันเข้ามาทั้งคู่ (effect point 7)

```ts
async handle(commands: MeterRecordCommand[], workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext) {
    try {
        await this.orchestrator.execute(commands, workSpaceId, actorId);
        logAuditSuccess(this.logger, 'Audit log: meter record create', {
            traceId,
            action: 'MeterRecordCreate',
            domain: ErrorDomain.METER,
            entityType: 'MeterRecord',
            entityId: undefined,
            actorId: audit?.actorId,
            ip: audit?.ip,
            userAgent: audit?.userAgent,
            before: null,
            after: commands,
            input: commands,
            result: {count: commands.length},
        });
    } catch (error: unknown) {
        // ... เหมือนเดิม (audit?.actorId ก็จะมีค่าแล้ว) ...
        throw error;
    }
}
```

---

### 7. Action Create — `server/meter/infrastructure/actions/meterRecordCreate.action.ts`

**แก้ไข:** ดึง `actorId` จาก `getAuthorizedActionContext` (effect point 1) แล้วส่งทั้งเป็น domain param และใส่ใน `audit`

```ts
'use server'
export const meterRecordCreateAction = async (commands: MeterRecordCommand[]): Promise<void | ResponseError> => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const newCommands = await z.array(MeterRecordSchema).parseAsync(commands);
            const {meterRecordCreateUseCase} = meterRecordContainer();
            await meterRecordCreateUseCase.handle(newCommands, workSpaceId, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath("/meter/meter-record");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

---

### 8. Orchestrator Update — `server/meter/applications/meter-record-update/meterRecordUpdate.orchestrator.ts`

**แก้ไข:** เพิ่ม parameter `actorId`, override เข้า entity ก่อนส่งไป repository

```ts
public async execute(command: MeterRecordCommand, workSpaceId: string, actorId: string): Promise<MeterRecordEntity | null> {
    await this.meterEditableGuard.assertEditable(workSpaceId, command.cycleMonth, command.cycleYear);

    const entity = MeterRecordEntity.create({...command, actorId});
    const result = await this.meterRecordRepository.update(entity, workSpaceId);
    if (!result) {
        throw new Error('Failed to update meter record');
    }

    // ... (event publish เหมือนเดิม) ...

    return result;
}
```

---

### 9. UseCase Update — `server/meter/applications/meter-record-update/meterRecordUpdate.usecase.ts`

**แก้ไข:** เหมือน effect point 6 (รับ `actorId` แยก, forward เข้า orchestrator)

```ts
async handle(command: MeterRecordCommand, workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext) {
    try {
        const id = await this.orchestrator.execute(command, workSpaceId, actorId);
        // ... เหมือนเดิม ...
```

---

### 10. Action Update — `server/meter/infrastructure/actions/meterRecordUpdate.action.ts`

**แก้ไข:** เปลี่ยนจากเรียก `authorizedHelper()` ตรงๆ (พร้อม `cookies()`/`getSupabaseServer()`/`getRequestMeta()` แยกกัน) มาเรียกผ่าน `getAuthorizedActionContext()` ตัวเดียว (effect point 1) — ได้ `actorId` มาด้วยในตัว ลด import ที่ไม่ใช้แล้ว (`cookies`, `getSupabaseServer`, `authorizedHelper`, `getRequestMeta`)

```ts
'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {MeterRecordCommand, MeterRecordUpdateSchema} from "@/server/meter/applications/dto/meterRecord.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {meterRecordContainer} from "@/server/meter/di/meterRecord.container";

export const meterRecordUpdateAction = async (command: MeterRecordCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await MeterRecordUpdateSchema.parseAsync(command);
            const {meterRecordUpdateUseCase} = meterRecordContainer();
            await meterRecordUpdateUseCase.handle(newCommand, workSpaceId, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath("/meterRecordContainer/meter-record");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

---

### 11. Action Delete — `server/meter/infrastructure/actions/meterRecordDelete.action.ts`

**แก้ไข:** เปลี่ยนมาเรียก `getAuthorizedActionContext()` เช่นกัน — ไม่มี domain field ต้องเซ็ต (soft delete ไม่แตะ `actorId` เดิม) แต่แก้ `audit.actorId` ให้มีค่าจริง (แก้ gap เดียวกับ effect point ที่ตรวจพบตอนต้น)

```ts
'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {meterRecordContainer} from "@/server/meter/di/meterRecord.container";

export const meterRecordDeleteAction = async (command: DeleteIdCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const id = await DeleteIdSchema.parseAsync(command);
            const {meterRecordDeleteUseCase} = meterRecordContainer();
            await meterRecordDeleteUseCase.handle(id, workSpaceId, traceId, {ip, userAgent, actorId});
            revalidatePath("/meter/meter-record");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

> `meterRecordDeleteUseCase.handle()` **ไม่ต้องเปลี่ยน signature** — `actorId` เข้าทาง `audit` เดิมที่มีอยู่แล้ว ไม่ใช่ domain param ใหม่

---

### 12. Action List — `server/meter/infrastructure/actions/meterRecordList.action.ts`

**แก้ไข:** เปลี่ยนมาเรียก `getAuthorizedActionContext()` เช่นเดียวกับ update/delete — เติม `actorId` เข้า `audit` เพื่อแก้ log gap (list แทบไม่ fail แต่เผื่อกรณี error path)

```ts
'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {
    RequestListMeterRecordCommand,
    RequestListMeterRecordSchema
} from "@/server/meter/applications/dto/meterRecord.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {meterRecordContainer} from "@/server/meter/di/meterRecord.container";

export const meterRecordListAction = async (command: RequestListMeterRecordCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await RequestListMeterRecordSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {meterRecordListUseCase} = meterRecordContainer();
            return await meterRecordListUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

### 12b. Orchestrator List — `server/meter/applications/meter-record-list/meterRecordList.orchestrator.ts` (optional)

ถ้าต้องการให้ frontend โชว์ "บันทึกโดย" ในตาราง ให้เพิ่ม `actorId` ใน mapping:

```ts
const data = list.data.map((item) => ({
    id: item.id,
    roomId: item.roomId,
    type: item.type,
    prevReading: item.prevReading,
    currReading: item.currReading,
    unitPrice: item.unitPrice,
    totalAmount: item.totalAmount,
    cycleMonth: item.cycleMonth,
    cycleYear: item.cycleYear,
    actorId: item.actorId,     // ← ใหม่ (optional, ไม่บังคับ)
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    deletedAt: item.deletedAt,
}));
```

ไม่ใช่ required สำหรับ scope นี้ — ทำได้ฟรีเพราะ DTO/Entity มี field แล้ว แยกได้เป็นงานถัดไป (เช่น join กับ `Profile` เพื่อโชว์ชื่อจริง)

---

### 13. Unit Tests

**`meterRecordCreate.orchestrator.spec.ts`:** ทุกจุดที่เรียก `orchestrator.execute(cmds, 'ws-1')` (มีประมาณ 20 จุดทั้งไฟล์) ต้องเพิ่ม argument ที่ 3:

```ts
await orchestrator.execute([makeCmd()], 'ws-1', 'actor-1');
```

เพิ่ม describe ใหม่:

```ts
describe('actorId', () => {
    it('sets actorId on every created entity from the execute() parameter', async () => {
        roomRepo = makeRoomRepo(['room-1', 'room-2']);
        orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeEventBus(), makeBillingCycleRepo(), makeMeterEditableGuard());
        await orchestrator.execute([
            makeCmd({roomId: 'room-1'}),
            makeCmd({roomId: 'room-2'}),
        ], 'ws-1', 'actor-1');
        const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
        expect(saved[0].actorId).toBe('actor-1');
        expect(saved[1].actorId).toBe('actor-1');
    });

    it('overrides any actorId present on the command with the execute() parameter', async () => {
        await orchestrator.execute([makeCmd({actorId: 'someone-else'})], 'ws-1', 'actor-1');
        const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
        expect(saved[0].actorId).toBe('actor-1');
    });
});
```

**`meterRecordCreate.usecase.spec.ts`:** อัปเดตทุก `useCase.handle(commands, 'ws-1')` → `useCase.handle(commands, 'ws-1', 'actor-1')` และแก้ assertion:

```ts
it('calls orchestrator.execute with commands, workSpaceId, and actorId', async () => {
    await useCase.handle(commands, 'ws-1', 'actor-1');
    expect(mockOrchestrator.execute).toHaveBeenCalledWith(commands, 'ws-1', 'actor-1');
});
```

**`meterRecordCreate.int-spec.ts`:** อัปเดตทุก `orchestrator.execute([...], 'ws-1')` → เพิ่ม `'actor-1'` เป็น argument ที่ 3 และเพิ่ม assertion อย่างน้อย 1 จุดตรวจ `meterRepo.saved[0].actorId === 'actor-1'`

**Update orchestrator/usecase:** ปัจจุบันไม่มี spec ไฟล์อยู่ก่อน (`meterRecordUpdate.orchestrator.ts` / `.usecase.ts` ไม่มี `.spec.ts`) — ตาม Quality Gate ข้อ 4 (coverage ≥80% สำหรับ business logic ที่แก้) ควรเพิ่ม `meterRecordUpdate.orchestrator.spec.ts` อย่างน้อย 1 test case ยืนยันว่า `actorId` ถูก override เข้า entity ก่อนส่ง `repository.update()`

---

## ลำดับการแก้ไข

| ลำดับ | ไฟล์ | เหตุผล |
|-------|------|--------|
| 0 | `prisma/schema.prisma` | มีอยู่แล้ว — ต้องรัน `make prisma-generate` |
| 1 | `server/share/libs/actionContext.ts` | เพิ่ม `actorId` ใน context กลาง (ใช้ร่วมกันทั้ง 4 action) |
| 2 | `server/meter/domain/entities/meterRecord.entity.ts` | เพิ่ม `actorId` prop + getter |
| 3 | `server/meter/applications/dto/meterRecord.dto.ts` | เพิ่ม `actorId` optional ใน base schema |
| 4 | `server/meter/infrastructure/prisma/meterRecord.prisma.repository.ts` | `toPersistence`/`toManyPersistence` ใส่ `actorId` (แก้ compile error จาก step 0) |
| 5 | `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts` | เพิ่ม param `actorId`, override เข้าทุก entity |
| 6 | `server/meter/applications/meter-record-create/meterRecordCreate.usecase.ts` | รับ-ส่ง `actorId` ต่อไป orchestrator |
| 7 | `server/meter/infrastructure/actions/meterRecordCreate.action.ts` | ดึง `actorId` จาก context, ส่งเข้า usecase + audit |
| 8 | `server/meter/applications/meter-record-update/meterRecordUpdate.orchestrator.ts` | เพิ่ม param `actorId`, override เข้า entity |
| 9 | `server/meter/applications/meter-record-update/meterRecordUpdate.usecase.ts` | รับ-ส่ง `actorId` ต่อไป orchestrator |
| 10 | `server/meter/infrastructure/actions/meterRecordUpdate.action.ts` | เปลี่ยนมาใช้ `getAuthorizedActionContext()` แทน `authorizedHelper()` ตรงๆ, ส่ง `actorId` เข้า usecase + audit |
| 11 | `server/meter/infrastructure/actions/meterRecordDelete.action.ts` | เปลี่ยนมาใช้ `getAuthorizedActionContext()`, เติม `actorId` เข้า `audit` เท่านั้น (ไม่มี domain param ใหม่) |
| 12 | `server/meter/infrastructure/actions/meterRecordList.action.ts` | เปลี่ยนมาใช้ `getAuthorizedActionContext()`, เติม `actorId` เข้า `audit` เท่านั้น |
| 12b | `server/meter/applications/meter-record-list/meterRecordList.orchestrator.ts` | (optional) expose `actorId` ใน list output |
| 13 | `*.spec.ts` / `*.int-spec.ts` ที่เกี่ยวข้อง | อัปเดต call site + เพิ่ม test case สำหรับ `actorId` |

---

## Quality Gate

```bash
make prisma-generate   # หลังแก้ prisma schema (ทำให้ actorId เป็น required ใน generated types)
pnpm build              # ตรวจ TypeScript strict ทั้งโปรเจกต์
pnpm test               # ตรวจ unit test ทั้งหมด (รวม test ใหม่ของ actorId)
pnpm lint                # ตรวจ ESLint
```

---

## หมายเหตุ

- **ห้าม** เพิ่ม `actorId` เป็น required field ที่ client ต้องกรอกใน form — ต้อง derive จาก session เท่านั้น ป้องกันการปลอมแปลงตัวตนผ่าน client payload
- `MeterRecordUpdateUseCase` / `MeterRecordCreateUseCase` มี 2 ที่ที่ใช้ actor id: (1) `actorId` param ใหม่ → เขียนลง `MeterReading.actorId` ผ่าน orchestrator, (2) `audit.actorId` เดิม → เขียนลง `AuditLog.actorId` — เป็นค่าเดียวกัน ส่งมาจาก action พร้อมกัน แต่คนละ column คนละตาราง อย่าสับสนรวมเป็น param เดียวโดยตัด `audit` ทิ้ง เพราะ `audit` ยัง optional (fail-soft สำหรับ logging) ส่วน `actorId` param เป็น required (DB บังคับ)
- `MeterRecordDeleteUseCase` / `MeterRecordListUseCase` **ไม่ต้องแก้ signature** เพราะไม่มี domain write ที่ต้องใช้ `actorId` — แก้แค่ action ให้ `audit.actorId` มีค่า
- Migration `20260702031147_add_actor_id_meter` เป็น `ALTER TABLE ... ADD COLUMN "actorId" TEXT NOT NULL` แบบไม่มี default — ถ้า table `MeterReading` มีข้อมูลอยู่แล้วใน DB (prod/staging) migration นี้จะ**รันไม่ผ่าน** ต้องแก้เป็นเพิ่มแบบ nullable ก่อน backfill แล้วค่อย alter เป็น NOT NULL ในอีก migration หรือใส่ default ชั่วคราว (เช่น system actor id) หากมีข้อมูลเก่าอยู่จริง — ตรวจสอบก่อน deploy
