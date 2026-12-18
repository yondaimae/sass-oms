# Task: Fix Endpoint Gap — Public Service Layer สำหรับ Cross-Domain Communication

## บริบท/ปัญหา

ปัจจุบัน Cross-Domain Dependency Injection (ตาม `@CLAUDE.md` § Cross-Domain Dependency Injection) ทำงานแบบนี้:

- Domain ผู้เรียก (เช่น `billing`) กำหนด contract แคบๆ ของตัวเองใน `domain/contracts/<name>.repository.ts`
  (เช่น `IRoomRepository.findOccupiedByIds()`, `IMeterReadingRepository.findByCycle()`)
- DI container ของ domain ผู้เรียก (`server/billing/di/billing.container.ts`) import
  **`RoomPrismaRepository`/`MeterRecordPrismaRepository` ตรงๆ** จาก domain เจ้าของ แล้วพึ่งพา structural
  typing ของ TypeScript ให้ class เหล่านี้ "บังเอิญ" implement contract แคบๆ ที่ billing ต้องการ

ปัญหาที่พบ 2 เรื่อง (ตรงกับที่ผู้ใช้อธิบาย):

1. **Tight coupling ที่ไม่ตั้งใจ** — object ที่ถูก inject เข้าไปคือ `PrismaRepository` ซึ่งเป็น
   persistence detail ภายในของ domain เจ้าของ (private layer) ไม่ใช่ API ที่ domain เจ้าของ "ตั้งใจ"
   จะ expose ให้ใครก็ตามเรียก การ implement contract ของผู้เรียกจึงเป็นเรื่องบังเอิญ ไม่มีจุดใดในโค้ดที่
   domain เจ้าของประกาศชัดๆ ว่า "นี่คือ public surface ของฉัน"
2. **Endpoint Gap** — ถ้าต้องแยก domain ออกเป็น microservice ในอนาคต ไม่มี layer ไหนที่บังคับให้ต้องมี
   HTTP endpoint รองรับ method ที่ domain อื่นเรียกอยู่จริง เพราะทุกอย่างเป็น in-process function call
   ผ่าน Prisma repository ตรงๆ

**สิ่งที่ไม่ใช่ปัญหา (อย่าแก้)** — การที่แต่ละ domain ผู้เรียกกำหนด contract ของตัวเองแบบแคบ (Interface
Segregation) เช่น billing มี `IRoomRepository.findOccupiedByIds()` ในขณะที่ meter มี
`IRoomRepository.findExistByIds()` — คนละ shape กัน คนละ interface กัน — เป็นแนวทางที่ถูกต้องอยู่แล้ว
**ไม่ต้องรวมเป็น interface กลางอันเดียว** เพราะจะทำให้ domain เจ้าของผูกกับความต้องการของทุก consumer
(กลับไปเป็นปัญหาแบบ God Interface)

## Cross-Domain Call Graph ปัจจุบัน (verified จาก import จริง)

ตรวจ import ตรงๆ ใน DI container ทุกตัวแล้ว **ความสัมพันธ์ระหว่าง `billing` กับ `meter` เป็นแบบสองทาง
(bidirectional)** ไม่ใช่ billing เรียก meter ทางเดียวตามที่ร่างไว้รอบแรก:

| ผู้เรียก (caller) | ผู้ถูกเรียก (owner) | Contract ที่ผู้เรียกประกาศเอง | Inject ผ่าน container |
|---|---|---|---|
| `billing` | `meter` | `IMeterReadingRepository`, `IMeterRecordReviseRepository` (ใน `server/billing/domain/contracts/`) | `billing.container.ts`/`invoice.container.ts` → `MeterRecordPrismaRepository` |
| `billing` | `rooms` | `IRoomRepository` (findOccupiedByIds, ใน `server/billing/domain/contracts/`) | `billing.container.ts` → `RoomPrismaRepository` |
| `meter` | `billing` | `IBillingConfigRepository`, `IUtilitySettingRepository`, `IBillingCycleUpdateRepository` (ใน `server/meter/domain/contracts/`) | `meterRecord.container.ts` → `BillingConfigPrismaRepository`, `UtilitySettingPrismaRepository`, `BillingCyclePrismaRepository` |
| `meter` | `rooms` | `IRoomRepository` (findExistByIds, ใน `server/meter/domain/contracts/rooms.repository.ts`) | `meterRecord.container.ts` → `RoomPrismaRepository` |

สรุป: `rooms` เป็น leaf จริง (ถูกเรียกอย่างเดียว ไม่เรียกใคร) แต่ `billing` ↔ `meter` เรียกกันทั้งสองทาง —
แผนด้านล่างจึงแยก Task ให้ทั้งสองทิศทางของคู่ `billing`/`meter` เป็นคนละ Task ที่เท่ากัน ไม่ใช่ทางหนึ่งเป็น
"pilot" อีกทางเป็นแค่ "rollout ที่เหลือ"

> พบไฟล์ที่ไม่ได้ถูกเรียกใช้จริงในโค้ด: `server/meter/infrastructure/remote/billinConfigRemote.repository.ts`
> — implement `IBillingConfigRepository` แต่ยิงไปที่ `https://api.jsonbin.io/...` (ไม่ใช่ endpoint จริงของ
> เรา) และไม่มีที่ไหน import ใช้เลย ดูเหมือนเป็นโค้ดทดลอง Local/Remote pattern ที่ค้างไว้ก่อนหน้านี้ —
> จะไม่แตะไฟล์นี้ในแผนนี้ (ตัดสินใจเรื่อง เก็บ/ลบ/เอามาต่อยอด ค่อยถามผู้ใช้แยกต่างหาก อยู่นอก scope ของ
> endpoint-gap fix)

## เป้าหมาย

เพิ่ม layer ใหม่คั่นกลางระหว่าง "Internal Repository" (private, DB-shaped) กับ "สิ่งที่ domain อื่น inject
ใช้งาน" โดยไม่รื้อ pattern ปัจจุบันทั้งหมด — ทำให้:

- domain เจ้าของมีจุดเดียวที่ประกาศชัดเจนว่า public surface ของตัวเองมีอะไรบ้าง
- สลับจาก in-process (Local) ไปเป็น HTTP call (Remote) ได้โดยแก้แค่ DI container บรรทัดเดียว
  ไม่กระทบ orchestrator ของ domain ผู้เรียกเลย
- มี "checklist" บังคับว่าเมื่อไหร่ก็ตามที่เพิ่ม/แก้ contract method ใหม่ ต้องรู้ตัวว่ามี endpoint รองรับหรือยัง
- **ทุก cross-domain call มี audit log** (ผ่าน `AuditLog` table เดิม) ไม่ใช่แค่ business action ชั้นนอกสุด —
  รวมถึง pure read ที่ข้าม domain ด้วย เพื่อให้ตอนแยก microservice จริง มี trace ว่า "service ไหนขอข้อมูล
  อะไรจาก service ไหน ตอนไหน" ครบทุกจุด ไม่ใช่แค่บาง endpoint

> **การตัดสินใจ:** Public Service ทุก method (รวมถึง pure read) จะถูก wrap ด้วย UseCase (audit logging
> layer ตาม pattern เดิมของโปรเจกต์) แทนที่จะเรียก repository ตรงๆ แบบ pass-through เหมือนร่างแรก เหตุผล:
> (1) ตรวจโค้ดจริงแล้วว่า method พวกนี้ถูกเรียก **ครั้งเดียวต่อ business action** (ไม่ใช่ N+1 loop ต่อแถว —
> ดูตัวอย่าง `billingCycle.orchestrator.ts:26,32`) เพิ่ม audit log จึงไม่เพิ่ม volume แบบมีนัยสำคัญ (2) ปิด
> ช่องว่างเดิม (บาง method ไม่มี UseCase ให้ Route Handler ในอนาคตเรียก — ดู Task 8.1) ไปตั้งแต่ตอนนี้เลย —
> ทุก Public Service method จะ map 1:1 กับ UseCase เสมอ รายละเอียดวิธีทำให้ audit context (`traceId`/`ip`/
> `userAgent`) ไหลไปถึง usecase ที่ถูกเรียกข้าม domain โดยไม่ต้องแก้ signature ทุก contract อยู่ในหัวข้อ
> "Audit Context Propagation" ด้านล่าง

## สถาปัตยกรรมที่เสนอ

### Layer ใหม่: `infrastructure/services/<name>Public.service.ts`

```
server/<owning-domain>/
├── domain/
│   └── repositories/<name>.repository.ts        # internal repo interface (เดิม) — PRIVATE ใช้ในโดเมนเท่านั้น
├── applications/
│   └── <verb>-<name>/                            # ★ ใหม่ — usecase เล็กๆ ต่อ 1 public method (ถ้ายังไม่มี)
│       ├── <verb><Name>.orchestrator.ts          #   เรียก internal repository ตรงๆ (แทบไม่มี business rule)
│       └── <verb><Name>.usecase.ts               #   ห่อ audit log ตาม pattern UseCase เดิมของโปรเจกต์
├── infrastructure/
│   ├── prisma/<name>.prisma.repository.ts        # implement internal repo (เดิม) — PRIVATE
│   └── services/<name>Public.service.ts          # ★ ใหม่ — Public Service (Local adapter, เรียก usecase)
```

- `<Name>PublicService` เป็น class ธรรมดา รับ **usecase** (ไม่ใช่ repository ตรงๆ) ผ่าน constructor —
  method ที่เดิมเป็น business mutation ที่มี Orchestrator/UseCase อยู่แล้วก็ inject usecase เดิมได้เลย
  ส่วน method ที่เดิมเป็น pure read ไม่เคยมี UseCase มาก่อน (เช่น `findOccupiedByIds`, `findExistByIds`)
  ต้องสร้าง Orchestrator/UseCase เล็กๆ ใหม่ให้มันก่อน — Orchestrator พวกนี้อาจมีแค่ 3-4 บรรทัดเรียก
  repository ตรงๆ ไม่มี business rule ก็ไม่เป็นไร จุดประสงค์คือได้ audit logging layer ของ UseCase ไม่ใช่
  เพิ่ม business logic
- `<Name>PublicService` **implements ทุก contract interface ที่ domain อื่นประกาศไว้กับตัวเอง** — signature
  ของ method พวกนี้ **ไม่เปลี่ยน** (ยังเป็น `findOccupiedByIds(ids, workSpaceId)` เหมือนเดิม ไม่มี
  `traceId`/`audit` เพิ่มเข้ามาในพารามิเตอร์) เพราะ `traceId`/`audit` context จะดึงจาก AsyncLocalStorage
  แทนการรับเป็นพารามิเตอร์ (ดูหัวข้อ "Audit Context Propagation" ถัดไป) — เพื่อไม่ให้ contract ของผู้เรียก
  ทุก domain ต้องเปลี่ยน signature

```ts
// server/rooms/applications/room-find-occupied/roomFindOccupied.orchestrator.ts (ใหม่ — เล็กมาก ไม่มี business rule)
export class RoomFindOccupiedOrchestrator {
    constructor(private readonly roomRepository: IRoomRepository) {}
    execute(ids: string[], workSpaceId: string) {
        return this.roomRepository.findOccupiedByIds(ids, workSpaceId);
    }
}

// server/rooms/applications/room-find-occupied/roomFindOccupied.usecase.ts (ใหม่ — audit logging layer ปกติ)
export class RoomFindOccupiedUseCase {
    constructor(private readonly orchestrator: RoomFindOccupiedOrchestrator, private readonly logger: WinstonLogger) {}
    async handle(command: {ids: string[]; workSpaceId: string}, traceId?: string, audit?: {ip: string; userAgent: string}) {
        try {
            const result = await this.orchestrator.execute(command.ids, command.workSpaceId);
            logAuditSuccess(this.logger, 'RoomFindOccupied', {
                domain: ErrorDomain.ROOMS, action: 'RoomFindOccupied', entityType: 'Room',
                input: command, result, traceId, ...audit,
            });
            return result;
        } catch (error) {
            logAuditFail(this.logger, 'RoomFindOccupied', {domain: ErrorDomain.ROOMS, action: 'RoomFindOccupied', entityType: 'Room', input: command, error, traceId, ...audit});
            logError(this.logger, error, traceId);
            throw error;
        }
    }
}

// server/rooms/infrastructure/services/roomPublic.service.ts
import {IRoomRepository as IBillingRoomContract} from "@/server/billing/domain/contracts/room.repository";
import {IRoomRepository as IMeterRoomContract} from "@/server/meter/domain/contracts/rooms.repository";
import {getAuditContext} from "@/server/share/libs/withTrace"; // ★ ดึง traceId/audit จาก ALS แทนรับเป็นพารามิเตอร์
import {RoomFindOccupiedUseCase} from "@/server/rooms/applications/room-find-occupied/roomFindOccupied.usecase";
import {RoomFindExistUseCase} from "@/server/rooms/applications/room-find-exist/roomFindExist.usecase";

export class RoomPublicService implements IBillingRoomContract, IMeterRoomContract {
    constructor(
        private readonly roomFindOccupiedUseCase: RoomFindOccupiedUseCase, // ★ inject usecase ไม่ใช่ repository
        private readonly roomFindExistUseCase: RoomFindExistUseCase,
    ) {}

    findOccupiedByIds(ids: string[], workSpaceId: string) {
        const {traceId, audit} = getAuditContext(); // ★ อ่านจาก ALS ที่ withTrace ตั้งไว้ตอน request เข้า
        return this.roomFindOccupiedUseCase.handle({ids, workSpaceId}, traceId, audit); // ใช้ตามสัญญาของ billing
    }

    findExistByIds(ids: string[], workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.roomFindExistUseCase.handle({ids, workSpaceId}, traceId, audit); // ใช้ตามสัญญาของ meter
    }
}
```

  `RoomPublicService` ยังคงขึ้นกับ interface (usecase แทน repository) ตาม DIP เดิมของโปรเจกต์ — unit test
  ได้ด้วย `vi.fn()` mock usecase ธรรมดา ไม่ต้องแตะ Prisma หรือ ALS จริง ตรงกับ Testing Strategy ใน
  `@CLAUDE.md` § 3

  ผลคือ `server/rooms/infrastructure/services/roomPublic.service.ts` กลายเป็น **จุดเดียวในโค้ดทั้งหมด**
  ที่บอกว่า "rooms เปิด public surface อะไรให้ domain ไหนบ้าง" — ถ้าใครลบ method ออกจากคลาสนี้ TypeScript
  จะ error ทันทีที่ domain ผู้เรียก (`implements` ไม่ครบ) แทนที่จะรู้ตัวตอน runtime — และทุก method ที่ผ่าน
  service นี้มี audit log ครบตาม UseCase pattern เดิมโดยอัตโนมัติ

- DI container ของ `rooms` เองเป็นคนประกอบ `RoomPublicService` (inject usecase ของแต่ละ method เข้าไปที่
  จุดเดียวนี้ — composition root ของ owning domain) แล้ว export ฟังก์ชันประกอบใหม่ เช่น
  `roomPublicService()` ใน `server/rooms/di/roomPublic.container.ts`:

```ts
// server/rooms/di/roomPublic.container.ts (ใหม่ — composition root ของ Public Service)
import {RoomPrismaRepository} from "@/server/rooms/infrastructure/prisma/room.prisma.repository";
import {RoomFindOccupiedOrchestrator} from "@/server/rooms/applications/room-find-occupied/roomFindOccupied.orchestrator";
import {RoomFindOccupiedUseCase} from "@/server/rooms/applications/room-find-occupied/roomFindOccupied.usecase";
import {RoomFindExistOrchestrator} from "@/server/rooms/applications/room-find-exist/roomFindExist.orchestrator";
import {RoomFindExistUseCase} from "@/server/rooms/applications/room-find-exist/roomFindExist.usecase";
import {RoomPublicService} from "@/server/rooms/infrastructure/services/roomPublic.service";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";

export const roomPublicService = () => {
    const logger = new WinstonLogger();
    const roomRepository = new RoomPrismaRepository(prisma);
    const findOccupiedUseCase = new RoomFindOccupiedUseCase(new RoomFindOccupiedOrchestrator(roomRepository), logger);
    const findExistUseCase = new RoomFindExistUseCase(new RoomFindExistOrchestrator(roomRepository), logger);
    return new RoomPublicService(findOccupiedUseCase, findExistUseCase);
};
```

- Consumer domain's DI container **ไม่เปลี่ยนอะไรเพิ่มจากแผนเดิม** — ยังเปลี่ยนจาก import
  `RoomPrismaRepository` ตรงๆ มา import `roomPublicService` แทนเหมือนเดิม (การเปลี่ยนไปใช้ usecase ภายใน
  เป็นรายละเอียดที่ซ่อนอยู่หลัง `roomPublicService()` ทั้งหมด):

```ts
// server/billing/di/billing.container.ts (เปลี่ยนบรรทัดเดียว — เหมือนแผนเดิม ไม่เปลี่ยนเพิ่ม)
- import {RoomPrismaRepository} from "@/server/rooms/infrastructure/prisma/room.prisma.repository";
+ import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
  ...
- const roomRepository = new RoomPrismaRepository(prisma);
+ const roomRepository = roomPublicService();
```

### Audit Context Propagation — AsyncLocalStorage (ตัวเลือกที่เลือกใช้)

**ปัญหา:** `UseCase.handle(command, traceId?, audit)` ปกติรับ `traceId`/`audit` (`{ip, userAgent}`) มาจาก
`getAuthorizedActionContext()` ที่ Server Action เรียกตอนเริ่ม request แต่ `RoomPublicService` ถูกเรียกจาก
Orchestrator ของ **อีก domain หนึ่ง** (เช่น `BillingCycleOrchestrator`) ซึ่งไม่ใช่ Server Action และไม่มี
`traceId`/`audit` ส่งต่อมาให้ — ถ้าแก้ด้วยการเพิ่มพารามิเตอร์ `traceId`/`audit` เข้าไปใน contract interface
ทุกตัว (`IBillingRoomContract.findOccupiedByIds(ids, workSpaceId, traceId, audit)`) จะกระทบ signature ของ
ทุก orchestrator ที่เรียก cross-domain service อยู่ตอนนี้ทั้งหมด — เปลี่ยนเยอะเกินความจำเป็น

**ทางที่เลือก:** ต่อยอดจาก `withTrace()` (`server/share/libs/withTrace.ts`) ที่ใช้ `AsyncLocalStorage`
เก็บ `traceId` อยู่แล้ว — ขยาย store เดียวกันให้เก็บ `{ip, userAgent, actorId}` ไปด้วย (ตั้งค่าครั้งเดียวใน
`getAuthorizedActionContext()` ตอน request เข้า) แล้วเพิ่ม helper `getAuditContext()` อ่านค่าทั้งหมดคืนมา
เป็น `{traceId, audit: {ip, userAgent}}` — `RoomPublicService` (และ Public Service ของ domain อื่นๆ ทุกตัว)
เรียก `getAuditContext()` ภายในแต่ละ method แทนการรับเป็นพารามิเตอร์ ทำให้:

- contract interface ของทุก domain ผู้เรียก **ไม่ต้องเปลี่ยน signature เลย** (`findOccupiedByIds(ids,
  workSpaceId)` เหมือนเดิม 100%)
- orchestrator ที่เรียก cross-domain service อยู่แล้วก็ **ไม่ต้องแก้อะไรเลย** เพราะไม่รู้ตัวด้วยซ้ำว่า
  service ที่ตัวเองเรียกใช้ ALS อยู่เบื้องหลัง
- ใช้กลไกเดียวกับที่ `traceId` ใช้อยู่แล้วทั้งโปรเจกต์ ไม่ใช่กลไกใหม่ที่ต้องเรียนรู้เพิ่ม

**ไฟล์ที่ต้องแก้ (ดู Task 1):**
- `server/share/libs/withTrace.ts` — เพิ่ม field `ip`/`userAgent`/`actorId` เข้า ALS store เดิม (เดิมเก็บ
  แค่ `traceId`) และ export `getAuditContext()`
- `server/share/libs/actionContext.ts` — `getAuthorizedActionContext()` ตั้งค่า `ip`/`userAgent`/`actorId`
  เข้า ALS store ตอน resolve เสร็จ (นอกจาก return ค่าให้ action ใช้ตรงๆ เหมือนเดิม)
- Server Action เดิมทุกไฟล์ **ไม่ต้องแก้** — ยังคง destructure `{ip, userAgent, workSpaceId, actorId}` จาก
  `getAuthorizedActionContext()` มาส่งให้ `usecase.handle(command, traceId, {ip, userAgent})` ตรงๆ เหมือนเดิม
  (ALS เป็น fallback สำหรับตอนที่ไม่มีใครส่ง audit context มาให้ตรงๆ เท่านั้น เช่นตอนถูกเรียกจาก
  cross-domain service)

> **ข้อจำกัดที่รู้ไว้ล่วงหน้า:** ALS อยู่ได้แค่ในโปรเซสเดียว ข้าม HTTP request ไม่ได้ — พอถึง Task 8
> (แยก microservice จริง) ฝั่ง Remote adapter/Route Handler ต้อง forward `traceId`/`ip`/`userAgent` เป็น
> header/body ของ HTTP request เอง แล้ว Route Handler ฝั่งรับต้องตั้งค่าเข้า ALS ใหม่อีกรอบก่อนเรียก
> usecase ของตัวเอง (ดู Task 8.2) — ไม่ใช่ปัญหาต้องแก้ตอนนี้ เพราะตอนนี้ทุกอย่างยังอยู่ในโปรเซสเดียว (Local)

### Local vs Remote — ไว้สำหรับตอนแยก microservice จริง

เมื่อถึงเวลาต้องแยก `rooms` ออกเป็น service แยก ให้เพิ่ม
`server/rooms/infrastructure/services/roomPublic.remote.service.ts` ที่ **implements interface เดียวกัน**
(`IBillingRoomContract`, `IMeterRoomContract`) แต่ภายในยิง HTTP แทน:

```ts
export class RoomPublicRemoteService implements IBillingRoomContract, IMeterRoomContract {
    constructor(private readonly httpClient: RoomServiceHttpClient) {}
    findOccupiedByIds(ids: string[], workSpaceId: string) {
        return this.httpClient.post('/internal/rooms/find-occupied', {ids, workSpaceId});
    }
    // ...
}
```

แล้วสลับที่ DI container จุดเดียว (`new RoomPublicService(...)` → `new RoomPublicRemoteService(...)`)
โดยที่ orchestrator ของ billing/meter **ไม่ต้องแก้เลยแม้แต่บรรทัดเดียว** เพราะขึ้นกับ interface
(`IBillingRoomContract`) ไม่ใช่ implementation

> **หมายเหตุ (ตาม CLAUDE.md § หลักการไม่ over-engineer):** เนื่องจากยังไม่มีแผนแยก microservice จริงตอนนี้
> แผนนี้จะ **ไม่สร้าง** `*.remote.service.ts` หรือ HTTP endpoint จริงในตอนนี้ — จะสร้างแค่ pattern +
> เอกสารใน `@CLAUDE.md` ว่าต้องทำแบบนี้ตอนถึงเวลาจริง เพื่อไม่ให้เขียนโค้ดที่ยังไม่มีใครเรียกใช้
> (ถ้าผู้ใช้ต้องการให้สร้าง Remote adapter ตัวอย่างไว้ล่วงหน้าจริงๆ ให้แจ้งในขั้นตอน Task 1)

### กันไม่ให้ "ลืมสร้าง Endpoint" (Ensuring Consistency)

ใช้ 2 กลไกร่วมกัน:

1. **ESLint rule เดิม (`eslint-rules/ddd-boundaries.mjs`) เข้มขึ้น** — ปัจจุบัน rule อนุญาตให้
   `di/*.container.ts` import ข้าม domain ได้ทุกไฟล์ (รวม `infrastructure/prisma/*`) จะแก้เป็น: ถ้า import
   ข้าม domain มาจาก `infrastructure/prisma/*.prisma.repository.ts` โดยตรง → error (ต้อง import จาก
   `infrastructure/services/*Public.service.ts` เท่านั้น) วิธีนี้บังคับว่าใครจะ inject ข้าม domain
   ต้องผ่าน Public Service เสมอ ห้ามหยิบ Prisma repository ภายในมาใช้ตรงๆ
2. **Checklist ใน `<Name>PublicService`** — เพราะ class นี้ต้อง `implements` ทุก contract ที่มีคน
   ประกาศไว้กับตัวเอง การเพิ่ม method ใหม่ในฝั่งผู้เรียก (เช่น billing เพิ่ม method ใหม่ใน
   `domain/contracts/room.repository.ts`) จะทำให้ TypeScript build พังทันทีที่
   `RoomPublicService` (เพราะ implements ไม่ครบ) — เป็นการบังคับให้ domain เจ้าของต้อง "รับทราบ" ทุก
   method ที่ตัวเองต้อง expose แบบ compile-time แทนที่จะเป็น silent structural match เหมือนเดิม

## Task Breakdown

### Task 0: อ่านและยืนยันความเข้าใจ

- [ ] อ่าน `@CLAUDE.md` § Cross-Domain Dependency Injection และ Domain Events ให้ครบก่อนเริ่ม
- [ ] ยืนยัน scope: ทำ Local Public Service Layer เท่านั้นในรอบนี้ ไม่สร้าง Remote adapter/HTTP endpoint จริง
      (ตามหมายเหตุด้านบน) เว้นแต่ผู้ใช้ระบุเพิ่มเติม
- [ ] ยืนยัน scope เพิ่ม: Public Service **ทุก method ต้องผ่าน UseCase** (มี audit log) — รวม pure read
      ที่เดิมไม่มี UseCase ด้วย — และ audit context (`traceId`/`ip`/`userAgent`) ไหลผ่าน AsyncLocalStorage
      (ดู "Audit Context Propagation" ด้านบน) ไม่ใช่พารามิเตอร์เพิ่มใน contract

### Task 1: Audit Context Propagation Infra (prerequisite — ทำก่อน Task 2-4)

- [ ] แก้ `server/share/libs/withTrace.ts` — เพิ่ม field `ip`/`userAgent`/`actorId` เข้า ALS store เดิม
      (เดิมเก็บแค่ `traceId`) และ export `getAuditContext(): {traceId?: string; audit?: {ip: string; userAgent: string}}`
- [ ] แก้ `server/share/libs/actionContext.ts` — `getAuthorizedActionContext()` ตั้งค่า `ip`/`userAgent`/
      `actorId` เข้า ALS store ตอน resolve เสร็จ เพิ่มเติมจากการ return ค่าตรงๆ ให้ action ใช้เหมือนเดิม
      (Server Action เดิมทุกไฟล์ไม่ต้องแก้)
- [ ] เขียน unit test สั้นๆ ยืนยันว่า `getAuditContext()` คืนค่าถูกต้องเมื่อถูกเรียกจากโค้ดที่ซ้อนอยู่ลึก
      หลายชั้นภายใน `withTrace` เดียวกัน (จำลอง orchestrator เรียก public service ซ้อนอีกที)
- [ ] รัน `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่าน
- [ ] **หยุดรอ approval ก่อนไป Task ถัดไป**

### Task 2: Pilot — Rooms domain (ผู้ถูกเรียกจาก billing + meter) ✅ เสร็จแล้ว

- [x] สร้าง `server/rooms/applications/room-find-occupied/` (`roomFindOccupied.orchestrator.ts` +
      `roomFindOccupied.usecase.ts`) และ `server/rooms/applications/room-find-exist/`
      (`roomFindExist.orchestrator.ts` + `roomFindExist.usecase.ts`) — Orchestrator เรียก
      `IRoomRepository` (internal interface) ตรงๆ, UseCase ห่อ `logAuditSuccess`/`logAuditFail` ตาม
      pattern เดิมของโปรเจกต์ (พร้อม `.spec.ts` ทั้ง 4 ไฟล์)
- [x] สร้าง `server/rooms/infrastructure/services/roomPublic.service.ts` — constructor รับ
      `RoomFindOccupiedUseCase`, `RoomFindExistUseCase` (**ไม่ใช่** repository ตรงๆ) — implements
      `IRoomRepository` (จาก `server/billing/domain/contracts/room.repository.ts`) และ `IRoomRepository`
      (จาก `server/meter/domain/contracts/rooms.repository.ts` — ชื่อไฟล์จริงคือ `rooms.repository.ts`
      พหูพจน์ ไม่ใช่ `room.repository.ts` ตามที่ร่างไว้ตอนแรก) — แต่ละ method อ่าน `traceId`/`audit`
      จาก `getAuditContext()` แล้วส่งต่อให้ `usecase.handle()`
- [x] สร้าง `server/rooms/di/roomPublic.container.ts` export `roomPublicService()` — composition root
      ที่ประกอบ `RoomPrismaRepository` → orchestrator → usecase → `RoomPublicService` (จุดเดียวที่ยัง
      import Prisma repository ตรงๆ ได้ เพราะเป็น domain เจ้าของเอง)
- [x] แก้ `server/billing/di/billing.container.ts` และ `server/meter/di/meterRecord.container.ts`
      ให้เรียก `roomPublicService()` แทนการ `new RoomPrismaRepository(prisma)` ตรงๆ (rename ตัวแปร
      `roomPrismaRepository` → `roomRepository` ใน billing container ให้ตรงกับสิ่งที่มันเก็บจริง)
- [x] รัน `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่าน (unit test เดิมของ orchestrator ฝั่ง billing/meter
      ที่ mock contract interface ตรงๆ ไม่ต้องแก้ เพราะ contract signature ไม่เปลี่ยน — 442/442 ผ่าน)

> **สิ่งที่พบระหว่างทำ (ดึงบางส่วนของ Task 5 มาทำล่วงหน้า):** `eslint-rules/ddd-boundaries.mjs` เดิม block
> cross-domain import ทุกกรณีนอก `di/*.container.ts`/`infrastructure/actions/*` — ทำให้
> `roomPublic.service.ts` import `domain/contracts/room.repository.ts` ของ billing/meter (ซึ่งจำเป็นต้องทำ
> เพื่อ `implements`) ชน rule ทันที เพิ่ม exemption ใหม่: ไฟล์ที่ match
> `/infrastructure/services/[^/]+Public\.service\.ts$/` ได้รับอนุญาตให้ cross-domain import **เฉพาะ path
> ที่ตรงกับ `/domain/contracts/`** เท่านั้น (import repository/entity/prisma ข้าม domain ยังโดน block
> เหมือนเดิม) — Task 5 เหลือแค่ส่วน "block prisma import ตรงๆ ใน di container" ตามที่ร่างไว้เดิม
> ส่วน exemption ของ Public Service ทำเสร็จแล้วตรงนี้

- [x] **หยุดรอ approval ก่อนไป Task ถัดไป**

### Task 3: `meter` เปิด Public Service ให้ `billing` เรียก (ทิศทาง billing → meter) ✅ เสร็จแล้ว

- [x] สร้าง `server/meter/applications/meter-reading-find-by-cycle/` (pure read, `findByCycle`) และ
      `server/meter/applications/meter-record-revise-correction/` (`reviseCorrection`) — orchestrator +
      usecase + `.spec.ts` ทั้งหมด 8 ไฟล์
- [x] สร้าง `server/meter/infrastructure/services/meterReadingPublic.service.ts` — constructor รับ
      usecase ของ meter เอง (ไม่ใช่ `MeterRecordPrismaRepository` ตรงๆ) — implements
      `IMeterReadingRepository` จาก `server/billing/domain/contracts/meterReading.repository.ts`
      และ `IMeterRecordReviseRepository` จาก `server/billing/domain/contracts/meterRecordRevise.repository.ts`
      — แต่ละ method อ่าน `traceId`/`audit` จาก `getAuditContext()`
- [x] สร้าง composition root `server/meter/di/meterReadingPublic.container.ts` export
      `meterReadingPublicService()`
- [x] แก้ `server/billing/di/billing.container.ts` และ `invoice.container.ts` ให้เรียก
      `meterReadingPublicService()` แทนการ `new MeterRecordPrismaRepository(...)` ตรงๆ
- [x] รัน `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่าน — 456/456

> **สิ่งที่พบระหว่างทำ #1 — `reviseCorrection` ไม่เคยเป็น method ของ `IMeterRecordRepository` (internal)
> มาก่อน** เป็นแค่ method บน `MeterRecordPrismaRepository` (concrete class) ที่ implement
> `IMeterRecordReviseRepository` ของ billing แบบ structural เท่านั้น (มี comment เดิมบอกไว้ตรงๆ) — เพื่อให้
> Orchestrator ของ meter (ซึ่งต้อง depend on interface ตาม DIP เดิม ไม่ใช่ concrete class) เรียกมันได้ ต้อง
> เพิ่ม `reviseCorrection` เข้าไปใน `server/meter/domain/repositories/meterRecord.repository.ts` ให้เป็น
> method จริงของ meter เอง (สมเหตุสมผลเพราะมันทำงานล้วนๆ บน schema ของ meter เอง) — เปลี่ยนนี้ทำให้
> in-memory test double (`InMemoryMeterRecordRepository` ใน `meterRecordCreate.int-spec.ts`) พังตอน build
> (TypeScript บังคับ implement ให้ครบ) ต้องเพิ่ม stub method เข้าไป — **นี่คือ compile-time checklist ที่
> แผนนี้ตั้งใจให้เกิดขึ้นจริง** (ดูหัวข้อ "กันไม่ให้ลืมสร้าง Endpoint")

> **สิ่งที่พบระหว่างทำ #2 — `reviseCorrection` ผูกกับ transaction ของ billing อยู่ (Unit of Work)** —
> `server/billing/di/invoice.container.ts` เดิมสร้าง `new MeterRecordPrismaRepository(tx)` ภายใน
> `invoiceItemReviseOrchestratorFactory(tx)` เพื่อให้ MeterReading write เป็น atomic กับ
> InvoiceItem/Invoice/BillingCycle write ใน `$transaction` เดียวกัน — ถ้า `meterReadingPublicService()`
> สร้าง repository ผูกกับ `prisma` (top-level) ตายตัวแบบ `roomPublicService()` จะทำให้เสีย atomicity นี้ไป
> แก้โดยให้ `meterReadingPublicService(client: PrismaClientLike = prisma)` **รับ client param ได้**
> (default เป็น top-level `prisma` สำหรับ path ที่เป็น read-only) — เรียกจาก `invoice.container.ts` เป็น
> `meterReadingPublicService(tx)` เพื่อให้ repository ภายในยังผูกกับ tx เดิม ส่วน audit log (ผ่าน Winston →
> `AuditLog` table) ยังคง async/นอก transaction เหมือนเดิมทั้งระบบ (ดู Task 1) — หมายความว่าในเคส
> ที่ transaction ของ billing rollback หลังจาก `reviseCorrection` เขียนสำเร็จแล้ว (แต่ก่อน commit) audit log
> "สำเร็จ" อาจค้างอยู่ทั้งที่ข้อมูลจริงถูก rollback ไป — เป็น tradeoff เดิมที่มีอยู่แล้วทั่วทั้งระบบ
> (audit log เป็น best-effort/eventual, ไม่ใช่ source of truth) ไม่ใช่ความเสี่ยงใหม่ที่เกิดจากการ refactor นี้
> แต่ควรรู้ไว้ — ถ้าต้องการความแม่นยำกว่านี้ค่อยพิจารณาแยกต่างหาก ไม่ทำในแผนนี้ (over-engineering)

- [x] **หยุดรอ approval ก่อนไป Task ถัดไป**

### Task 4: `billing` เปิด Public Service ให้ `meter` เรียก (ทิศทาง meter → billing — คู่กับ Task 3) ✅ เสร็จแล้ว

> ทิศทางนี้เป็น "อีกด้าน" ของคู่ billing/meter (ดูตาราง Call Graph ด้านบน) — ทำเป็น Task แยกเท่าๆ กับ
> Task 3 ไม่ใช่ afterthought

- [x] `findByWorkSpaceId` — มี `BillingConfigReadUseCase`/`BillingConfigReadOrchestrator` อยู่แล้ว (ใช้โดย
      `billingConfigReadAction` ของ billing เองด้วย) → **reuse ของเดิม** แทนสร้างใหม่ซ้ำ แต่พบว่า usecase
      เดิมมี `logAuditFail`/`logError` เฉพาะ error path ไม่มี `logAuditSuccess` ตอนสำเร็จ (ช่องว่างเดียวกับที่
      เจอใน `billingCycle.usecase.ts` ตอนคุย Task 7/8) — เพิ่ม `logAuditSuccess` เข้าไปให้ครบ พร้อมเขียน
      `billingConfigRead.usecase.spec.ts` ที่ไม่เคยมีมาก่อน
- [x] `findByType` — ไม่เคยมี usecase (มีแค่ create/list/update/delete) → สร้าง
      `server/billing/applications/utility-setting-find-by-type/` (orchestrator+usecase+spec 4 ไฟล์)
- [x] `findCycleStatus` — **พบว่าไม่เคยเป็น method ของ `IBillingCycleRepository` (internal ของ billing เอง)
      มาก่อน** เหมือนสถานการณ์ `reviseCorrection` ใน Task 3 เป๊ะๆ (มีแค่บน `BillingCyclePrismaRepository`
      concrete class ให้ meter ใช้แบบ structural) — เพิ่มเข้า interface ก่อน แล้วสร้าง
      `server/billing/applications/billing-cycle-find-status/` (orchestrator+usecase+spec 4 ไฟล์) —
      การเพิ่ม method เข้า interface ทำให้ mock factory (`makeRepo(): IBillingCycleRepository => ({...})`)
      ใน **12 ไฟล์ spec** พังตอน build (TypeScript บังคับ implement ครบ) ต้องเติม `findCycleStatus: vi.fn()`
      ทุกไฟล์ — compile-time checklist ทำงานตามที่ออกแบบไว้อีกครั้ง
- [x] สร้าง `server/billing/infrastructure/services/billingConfigPublic.service.ts` — constructor รับ
      usecase ของ billing เอง (ไม่ใช่ `BillingConfigPrismaRepository`/`UtilitySettingPrismaRepository`/
      `BillingCyclePrismaRepository` ตรงๆ) — implements `IBillingConfigRepository`,
      `IUtilitySettingRepository`, `IBillingCycleUpdateRepository` จาก `server/meter/domain/contracts/`
      ในคลาสเดียว (ไม่แยก เพราะ 3 usecase คนละ area กันอยู่แล้ว รวมเป็น service เดียวยังอ่านง่าย)
- [x] สร้าง composition root `server/billing/di/billingConfigPublic.container.ts` export
      `billingConfigPublicService()`
- [x] แก้ `server/meter/di/meterRecord.container.ts` ให้เรียก `billingConfigPublicService()` แทนการ
      `new BillingConfigPrismaRepository(prisma)` / `new UtilitySettingPrismaRepository(prisma)` /
      `new BillingCyclePrismaRepository(prisma)` ตรงๆ — instance เดียวใช้แทนได้ทั้ง 3 ตัวแปรเดิม
      (`billingConfigRepo`/`utilitySettingRepo`/`billingCycleRepo`) เพราะ implements ครบทั้ง 3 contract
- [x] รัน `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่าน — 475/475

> **สิ่งที่พบระหว่างทำ — narrow return type ของ `BillingConfigReadUseCase.handle()` ทำให้ build พังที่
> `app/billing/page.tsx`** เดิม `handle()` ประกาศ return type กว้างเกินจริงเป็น
> `Promise<{cutOffDay: number} | ResponseError>` ทั้งที่ implementation ไม่เคย return `ResponseError`
> (catch block throw เสมอ) — ต้อง narrow เป็น `Promise<{cutOffDay: number}>` เพื่อให้ตรงกับ contract ของ
> meter (`IBillingConfigRepository.findByWorkSpaceId` ไม่รับ `ResponseError` เป็นไปได้) การ narrow นี้ทำให้
> `withTrace<T>()` ที่ `billingConfigReadAction` เรียกอยู่ infer type ของ `configRes` ใน `page.tsx` เป็น
> `unknown` แทน (generic inference ระหว่าง success branch `{cutOffDay}` กับ `onError` branch
> `ResponseError` ไม่รวมกันเป็น union อัตโนมัติเหมือนที่คาดไว้) แก้โดยเพิ่ม explicit return type annotation
> `Promise<{cutOffDay: number} | ResponseError>` ที่ callback ของ `billingConfigReadAction` เอง —
> ตรงกับ convention ที่ action อื่นๆ ส่วนใหญ่ในโปรเจกต์ทำอยู่แล้ว (เช่น `slipCreate.action.ts`,
> `invoiceCancel.action.ts` ที่ annotate `Promise<X | ResponseError>` ไว้ตรงๆ) — ไฟล์เดิมของ
> `billingConfigReadAction` แค่ไม่เคย annotate มาก่อนเพราะพึ่ง type inference เฉยๆ ซึ่งเปราะกว่า

- [x] **หยุดรอ approval ก่อนไป Task ถัดไป**

### Task 5: บังคับ pattern ด้วย ESLint ✅ เสร็จแล้ว

> **อัปเดต:** exemption ส่วน "Public Service ประกาศ `implements` ข้าม domain ได้เฉพาะกับ
> `domain/contracts/`" ถูกดึงมาทำล่วงหน้าแล้วใน Task 2 (ดูหมายเหตุใน Task 2) — Task นี้เหลือแค่ส่วน
> "ห้าม import prisma repository ข้าม domain ตรงๆ ใน di container" ตามเดิม

- [x] แก้ `eslint-rules/ddd-boundaries.mjs` — เพิ่มเงื่อนไข: ใน `di/*.container.ts` ถ้า import ข้าม domain
      มาจาก path ที่ตรงกับ `/infrastructure/prisma/` **หรือ `/infrastructure/supabase/`** (ขยายจากแผนเดิม
      ที่ระบุแค่ prisma — เพราะ `storage` domain ใช้ Supabase Storage ไม่ใช่ Prisma แต่เป็นปัญหาเดียวกัน
      เป๊ะๆ) → report error ใหม่ (`crossDomainPrismaInContainer`) บอกให้ import
      `<domain>PublicService` จาก `server/<domain>/di/*Public.container.ts` แทน ยกเว้น import ภายใน
      domain ตัวเอง (`importedDomain === currentDomain` ซึ่งเดิม rule ก็ปล่อยผ่านอยู่แล้ว)
- [x] รัน `pnpm lint` ทั้งโปรเจกต์ พบ **6 ไฟล์ container ที่ชน rule ใหม่** (มากกว่าที่คาดไว้ตอนแรกที่พูดถึงแค่
      `slip.container.ts`):
      - `server/billing/di/paymentMethod.container.ts`, `server/billing/di/slip.container.ts` — import
        `StorageSupabaseRepository` ตรงๆ → **ตรงตามแผนเดิม จะแก้ใน Task 6 (storage rollout)**
      - `server/auth/di/authorize.container.ts`, `server/auth/di/auth.container.ts` — import
        `ProfilePrismaRepository` (จาก `users`) ตรงๆ; `server/auth/di/auth.container.ts` ยัง import
        `WorkSpacePrismaRepository` (จาก `workSpaces`) ด้วย; `server/workSpaces/di/workSpace.container.ts`
        และ `server/users/di/user.container.ts` import `StorageSupabaseRepository` ตรงๆ เช่นกัน —
        **ไม่ได้อยู่ใน scope เดิมของแผนนี้เลย (ไม่เคยพูดถึง auth/users/workSpaces มาก่อน)** เหตุผลที่ยังไม่แตะ:
        signup flow (`signupEmail.orchestrator.ts`) ต้องการ rollback ข้าม auth/users/workSpaces แบบ
        synchronous ตามที่ `@CLAUDE.md` § Cross-Domain Dependency Injection ระบุไว้ตรงๆ ว่าเป็นกรณีที่ต้องใช้
        DI Contract ตรงๆ (ไม่ใช่ event) — การเปลี่ยนไปใช้ Public Service/UseCase-audit pattern ตรงนี้อาจกระทบ
        rollback semantics ต้องคุยแยกต่างหาก **ไม่ auto-fix ในแผนนี้**
      - เพื่อไม่ให้ quality gate "`pnpm lint` ต้องไม่มี error ใหม่" พังจากการเปิด rule ใหม่ทันที เพิ่ม
        `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` allowlist ใน `ddd-boundaries.mjs` (มี comment อธิบายเหตุผลแยกราย
        ไฟล์ + ลิงก์กลับมาที่ observation นี้) — ไฟล์ใหม่ที่ยังไม่เคยอยู่ใน allowlist นี้จะโดน error ทันทีถ้า
        ทำผิด pattern (verify แล้วด้วย ESLint `RuleTester` สคริปต์ทดสอบชั่วคราว) — เอา entry ออกจาก
        allowlist ทีละไฟล์เมื่อ migrate เสร็จ (Task 6 จะเอา `paymentMethod.container.ts`/
        `slip.container.ts` ออก 2 รายการ)
- [x] รัน `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่าน — 475/475, ไม่มี error ใหม่

> **คำถามเปิดสำหรับผู้ใช้ (ไม่ใช่ blocker ของแผนนี้):** auth/users/workSpaces 4 ไฟล์ข้างต้นควร (ก) migrate
> ไปใช้ Public Service pattern เหมือนกันในอนาคต (ต้องออกแบบ rollback ผ่าน UseCase ให้รอบคอบกว่านี้ เพราะ
> audit log เป็น side-channel แยกจาก transaction) หรือ (ข) เป็นข้อยกเว้นถาวรที่ยอมรับได้เพราะเป็น bootstrap
> flow พิเศษ (signup) ที่ไม่ได้เกิดถี่/ไม่ต้องมี audit log ระดับเดียวกับ business data — ยังไม่ตัดสินใจตอนนี้

- [x] **หยุดรอ approval ก่อนไป Task ถัดไป**

### Task 6: Rollout ที่เหลือ — `storage` (mechanical, ทำตาม pattern จาก Task 2-4) ✅ เสร็จแล้ว

- [x] `server/billing/domain/contracts/billingConfig.repository.ts` — ตรวจสอบแล้ว: ไฟล์นี้ใช้เฉพาะภายใน
      `billing` เอง (consumer คือ `invoiceBatchCreate`, `billingCyclePeriodPreview`, `invoiceRegenerate`
      orchestrator — ทั้งหมดอยู่ใน `server/billing/`) **ไม่ใช่ cross-domain contract** แม้จะอยู่ในโฟลเดอร์
      `domain/contracts/` ก็ตาม → **ข้าม ไม่ต้องแก้อะไรในไฟล์นี้**
- [x] `server/billing/domain/contracts/paymentMethodStorage.repository.ts`,
      `slipStorage.repository.ts` (`IPaymentMethodStorageRepository`/`ISlipStorageRepository` — shape
      เหมือนกันเป๊ะทั้งคู่ `createSignedUrl(path, bucket, expiresIn)`/`delete(path, bucket)`) ← ผู้เจ้าของคือ
      `storage` — `delete` มี `StorageDeleteUseCase` อยู่แล้ว (reuse ตรงๆ) `createSignedUrl` ไม่เคยมี
      usecase มาก่อน → สร้าง `server/storage/applications/storage-create-signed-url/`
      (orchestrator+usecase+spec 4 ไฟล์)
- [x] สร้าง `server/storage/infrastructure/services/storagePublic.service.ts` (รับ usecase ทั้ง 2 ตัว
      ไม่ใช่ repository ตรงๆ) — implements `IPaymentMethodStorageRepository` และ `ISlipStorageRepository`
      พร้อมกันในคลาสเดียว (shape เหมือนกัน) + composition root `server/storage/di/storagePublic.container.ts`
      export `storagePublicService()`
- [x] แก้ `server/billing/di/paymentMethod.container.ts`, `slip.container.ts` ให้เรียก
      `storagePublicService()` แทน `new StorageSupabaseRepository()` ตรงๆ
- [x] เอา 2 entry ที่เพิ่งแก้ (`paymentMethod.container.ts`, `slip.container.ts`) ออกจาก
      `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` ใน `eslint-rules/ddd-boundaries.mjs` (Task 5) — เหลือแค่
      auth/users/workSpaces 4 ไฟล์ที่ยังเป็นคำถามเปิดอยู่
- [x] รัน `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่านทั้งหมดหลังแก้ทุกจุด — 483/483, ไม่มี error ใหม่
- [x] **หยุดรอ approval ก่อนไป Task ถัดไป**

### Task 7: อัปเดตเอกสาร `@CLAUDE.md` ✅ เสร็จแล้ว

- [x] เพิ่ม subsection ใหม่ใต้ "Cross-Domain Dependency Injection" ชื่อ "Public Service Layer (Local vs
      Remote)" อธิบาย pattern ตามที่ทำจริงใน Task 2-6 พร้อมตัวอย่างโค้ดจริงจาก `RoomPublicService`/
      `roomPublic.container.ts` ครอบคลุม (1) UseCase-backed Public Service (ทุก method มี audit log ผ่าน
      UseCase เดิม ไม่มี pass-through method เปล่าๆ) (2) Audit Context Propagation ผ่าน AsyncLocalStorage
      (`getAuditContext()`/`setAuditContext()`) (3) composition root รับ `client` param ได้สำหรับ mutation
      ที่ต้อง atomic กับ transaction ของผู้เรียก (พบใน Task 3 — `reviseCorrection`) (4) เมื่อไหร่ที่ต้อง
      สร้าง `*.remote.service.ts` (ตอนแยก microservice จริงเท่านั้น อ้างอิงกลับมาที่ Task 8 ของเอกสารนี้) —
      พร้อมอัปเดต step 2 ของ "Cross-Domain Dependency Injection" เดิม (โค้ดตัวอย่างเก่าสอน pattern ที่ผิดไป
      แล้วหลัง Task 2-6 — inject `BillingConfigPrismaRepository` ตรงๆ ข้าม domain ซึ่งตอนนี้ ESLint บล็อก
      แล้ว) ให้ตรงกับโค้ดจริงในโปรเจกต์ (inject `billingConfigPublicService()` แทน) และอัปเดต ESLint Guard
      blockquote เดิมให้ตรงกับ 4 exemption จริงใน `ddd-boundaries.mjs` (ของเดิมมีแค่ 3 และไม่ได้พูดถึง
      Public Service exemption เลย)
- [x] อัปเดตข้อความ error message ใน `ddd-boundaries.mjs` — `meta.docs.description` และ
      `crossDomainPrismaInContainer` (เพิ่มใน Task 5) ชี้ไปที่ CLAUDE.md § Public Service Layer แล้ว
- [x] รัน `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่าน — 483/483, ไม่มี error ใหม่ (Task นี้แก้แค่
      เอกสาร + error message string ไม่แตะ runtime code)
- [x] **หยุดรอ approval — จบงาน**

### Task 8 (deferred — เอกสารไว้ก่อน ยังไม่ implement จนกว่าจะมีแผนแยก microservice จริง): ออกแบบ Remote Adapter + Internal Endpoint

> Task นี้ไม่มีโค้ดต้องเขียนตอนนี้ — เป็นการล็อกการตัดสินใจสถาปัตยกรรมไว้ล่วงหน้า เพื่อไม่ให้ตอนแยกจริง
> ต้องมานั่งเถียงเรื่องพื้นฐานพวกนี้ใหม่

#### 8.1 ทุก Public Service method มี UseCase แล้ว — Route Handler เรียกชั้นเดียวกันหมด ไม่ต้องแยกกรณี

เพราะ Task 2-6 ทำให้ทุก Public Service method (รวม pure read เดิมอย่าง `findOccupiedByIds`,
`findExistByIds`, `findByCycle`) มี Orchestrator/UseCase ของตัวเองแล้ว (ประเด็นที่เคยเป็นช่องว่างในร่าง
แรกของแผนนี้) Route Handler ในอนาคตจึงเรียก `usecase.handle(...)` เหมือนกันทุก endpoint ไม่ว่าจะเป็น
read หรือ mutation — ไม่ต้องมี logic แยกกรณีว่า "endpoint นี้ไม่มี UseCase ให้เรียก repository ตรงๆ" อีก
ต่อไป:

```ts
// app/api/internal/rooms/find-occupied/route.ts — ตัวอย่าง เรียก usecase เดียวกันทุก endpoint
export async function POST(req: Request) {
    return withTrace(
        async (traceId) => {
            const {workSpaceId, actorId, ip, userAgent} = await getInternalServiceContext(req, traceId); // ดู 8.2
            const {ids} = await findOccupiedSchema.parseAsync({...(await req.json()), workSpaceId});
            const {roomFindOccupiedUseCase} = roomPublicUseCaseContainer(); // ★ เรียก usecase เดียวกับที่ RoomPublicService ใช้
            const data = await roomFindOccupiedUseCase.handle({ids, workSpaceId}, traceId, {ip, userAgent});
            return NextResponse.json({success: true, data});
        },
        (error, traceId) => {
            const body = mapErrorToResponse(error, traceId);
            return NextResponse.json(body, {status: body.statusCode});
        }
    );
}
```

**สิ่งที่ต้องตัดสินใจก่อนแยกจริง:** ยืนยันว่า volume ของ `AuditLog` ที่เพิ่มขึ้นจริง (ทุก cross-domain
call เป็น audit row) ยังรับได้เมื่อเป็น network call จริงข้าม service (latency ของ Prisma write ใน
`PrismaTransport` จะเห็นผลชัดขึ้นกว่าตอนอยู่ในโปรเซสเดียว) — ถ้าต้อง throttle/sample ค่อยตัดสินใจตอนนั้น
ไม่ต้อง sample ตั้งแต่ตอนนี้

#### 8.2 Auth propagation — ไม่มี cookie ข้าม service และ ALS ก็ไม่ข้าม network hop

`getAuthorizedActionContext()` (`server/share/libs/actionContext.ts`) ผูกกับ cookie/Supabase session
ของ browser request โดยตรง — เมื่อ `rooms-service` เป็น deployable แยก การเรียกจาก `billing`/`meter` จะ
ไม่มี cookie ติดมาด้วย และ `getAuditContext()` (ALS จาก Task 1) ก็อ่านไม่ได้เพราะเป็นคนละโปรเซส ต้อง
ออกแบบ `getInternalServiceContext(req, traceId)` แยกต่างหาก ที่:

- เชื่อ credential แบบ service-to-service (shared internal secret header หรือ mTLS) แทน Supabase session
- อ่าน `workSpaceId`/`actorId`/`ip`/`userAgent` จาก request body/header ตรงๆ (ฝั่งเรียก คือ
  `RoomPublicRemoteService` ของ billing/meter ต้อง forward ค่าที่ตัวเองอ่านจาก `getAuditContext()` ของ
  ตัวเองมาเป็น header/body ของ HTTP request — ไม่ใช่ resolve ใหม่จาก request นี้)
- Route Handler ฝั่งรับต้อง **ตั้งค่าเข้า ALS ของโปรเซสตัวเองใหม่อีกรอบ** (เหมือนที่
  `getAuthorizedActionContext()` ทำกับ Server Action) ก่อนเรียก usecase ภายใน เพื่อให้ `getAuditContext()`
  ยังใช้งานได้ต่อถ้ามีการเรียกซ้อนข้าม domain อีกชั้นจากฝั่งนั้น
- ยังคง generate/forward `traceId` แบบเดิมผ่าน `withTrace` เพื่อ trace ข้าม service ได้

**ต้องตัดสินใจ:** เลือกกลไก auth (shared secret header ง่ายสุดสำหรับ internal network, mTLS ถ้าต้องการ
เข้มกว่านั้น) ก่อนเริ่ม implement — เขียนไว้เป็น ADR แยกตอนถึงเวลาจริง ไม่ต้องเลือกตอนนี้

#### 8.3 Contract safety net หายไปตอนข้าม repo

วันนี้ ถ้า `IRoomRepository` contract เปลี่ยน `RoomPublicService implements ...` จะ compile พังทันทีใน
repo เดียวกัน — นี่คือ guardrail ที่ป้องกัน endpoint gap ตอนนี้ พอ `rooms-service` แยก repo/deployable
จริง TypeScript compiler จะ**ไม่เห็นทั้งสองฝั่งพร้อมกันอีกต่อไป** — `RoomPublicRemoteService` กับ Route
Handler ของ `rooms-service` เปลี่ยนแปลงแยกจากกันได้โดย build ผ่านทั้งคู่ แล้วพังตอน runtime แทน

**ต้องเลือกกลไกทดแทนก่อนแยกจริง** (เลือกอย่างใดอย่างหนึ่ง หรือทำทั้งคู่):

1. เผยแพร่ zod DTO schema ของ contract เป็น shared package (เช่น internal npm package หรือ git submodule)
   ให้ทั้ง `RoomPublicRemoteService` และ Route Handler ของ `rooms-service` import schema เดียวกัน
2. เขียน contract/integration test ที่รัน `RoomPublicRemoteService` จริงชน Route Handler จริง (ไม่ mock)
   ใน CI ของทั้งสอง repo — ถ้าฝั่งใดฝั่งหนึ่งเปลี่ยน shape โดยไม่แจ้งอีกฝั่ง test ต้อง fail

- [ ] (deferred) บันทึกผลการตัดสินใจ 8.1-8.3 เป็นเอกสาร ADR แยก เมื่อมีแผนแยก `rooms` เป็น microservice จริง
- [ ] **ไม่ต้อง implement ใน task นี้ — ข้ามไปได้จนกว่าจะมีแผนแยกจริง**

## Quality Gates (ทุก Task)

1. `pnpm lint` — ต้องไม่มี error ใหม่
2. `pnpm build` (หรือ `tsc --noEmit`) — ต้องไม่มี type error
3. `pnpm test` — ต้องผ่าน 100% (business logic ของ orchestrator ฝั่งผู้เรียกไม่เปลี่ยน เพราะ contract
   signature เดิมทั้งหมด ไม่ต้องแก้ unit test ที่ mock contract interface อยู่แล้ว — ส่วนที่เพิ่มคือ
   audit logging ภายใน Public Service ของ domain เจ้าของเท่านั้น ซึ่งมี unit test ใหม่ของตัวเอง
   ตาม pattern `<name>.usecase.spec.ts` เดิม)

## Execution Instructions

เมื่อเริ่มงาน ให้พิมพ์ยืนยันว่า:
"ฉันได้อ่าน CLAUDE.md และแผนใน endpoint-gap.md แล้ว พร้อมเริ่ม Task 0"
