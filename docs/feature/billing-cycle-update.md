# Feature: Update BillingCycle Invoice When Meter Record Is Saved

## Goal

When a meter record is **created or updated**, if a `BillingCycle` in `DRAFT` status exists for the same `workSpaceId + cycleMonth + cycleYear`, automatically upsert the corresponding `InvoiceItem` inside the existing `Invoice` and recompute totals — without requiring the user to regenerate the entire billing cycle.

---

## Flow

```
MeterRecordCreate/UpdateOrchestrator
  → publish MeterRecordSavedEvent (via IEventBus)
    → BillingCycleUpdateOnMeterSavedHandler.handle()
      → IBillingCycleUpdateRepository.updateBillingCycle()
        → find DRAFT BillingCycle (workSpaceId, cycleMonth, cycleYear)
        → find Invoice by roomId inside that cycle
        → upsert InvoiceItem (name, amount, category='UTILITY', sourceId=meterRecordId)
        → recalculate invoice.grandTotal
        → recalculate billingCycle.totalAmount
        (all inside $transaction)
```

---

## Files to Create

### 1. `server/meter/domain/events/meterRecordSaved.event.ts`

Domain event published by both Create and Update orchestrators.

```ts
import { DomainEvent } from '@/server/share/events/domain/domainEvent';

export interface MeterRecordSavedItem {
    roomId: string;
    name: string;      // UTILITY_LABEL[type] e.g. 'ค่าไฟฟ้า'
    amount: number;    // entity.totalAmount
    sourceId: string;  // entity.id (meterRecord id)
}

export class MeterRecordSavedEvent extends DomainEvent {
    readonly eventName = 'meter.record.saved';

    constructor(
        readonly workSpaceId: string,
        readonly items: MeterRecordSavedItem[],
        readonly cycleMonth: number,
        readonly cycleYear: number,
    ) {
        super();
    }
}
```

### 2. `server/billing/applications/billing-cycle-update/billingCycleUpdateOnMeterSaved.handler.ts`

Event handler — lives in billing domain, wired up from meter container.

```ts
import { IEventHandler } from '@/server/share/events/domain/eventHandler.interface';
import { MeterRecordSavedEvent } from '@/server/meter/domain/events/meterRecordSaved.event';
import { IBillingCycleRepository } from '@/server/billing/domain/repositories/billingCycle.repository';

export class BillingCycleUpdateOnMeterSavedHandler implements IEventHandler<MeterRecordSavedEvent> {
    constructor(private readonly billingCycleRepository: IBillingCycleRepository) {}

    async handle(event: MeterRecordSavedEvent): Promise<void> {
        const items = event.items.map(item => ({
            roomId: item.roomId,
            name: item.name,
            amount: item.amount,
            category: 'UTILITY',
            sourceId: item.sourceId,
        }));
        await this.billingCycleRepository.updateBillingCycle(event.workSpaceId, items, event.cycleMonth, event.cycleYear);
    }
}
```

---

## Files to Create (continued)

### 3. `server/meter/domain/contracts/billingCycleUpdate.repository.ts`

Meter-side cross-domain contract — only the method the orchestrators need.

```ts
export interface IBillingCycleUpdateRepository {
    existsDraftCycle(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<boolean>;
}
```

---

## Files to Modify

### 4. `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts`

Two changes:

1. Add `status: 'DRAFT'` to `updateBillingCycle` findFirst — silently skips non-DRAFT cycles.

```ts
// change the findFirst where clause from:
where: { workSpaceId, cycleMonth, cycleYear, deletedAt: null }
// to:
where: { workSpaceId, cycleMonth, cycleYear, status: 'DRAFT', deletedAt: null }
```

2. Add `existsDraftCycle` method (used by orchestrators before publishing the event).

```ts
public async existsDraftCycle(workSpaceId: string, cycleMonth: number, cycleYear: number): Promise<boolean> {
    const count = await this.client.billingCycle.count({
        where: { workSpaceId, cycleMonth, cycleYear, status: 'DRAFT', deletedAt: null },
    });
    return count > 0;
}
```

### 5. `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts`

Inject `IEventBus` and `IBillingCycleUpdateRepository`. After saving, check if a DRAFT billing cycle exists — publish **one event** with all items packed into an array.

```ts
import { IEventBus } from '@/server/share/events/domain/eventBus.interface';
import { MeterRecordSavedEvent } from '@/server/meter/domain/events/meterRecordSaved.event';
import { IBillingCycleUpdateRepository } from '@/server/meter/domain/contracts/billingCycleUpdate.repository';

const UTILITY_LABEL: Record<MeterRecordUtilityType, string> = {
    ELECTRIC: 'ค่าไฟฟ้า',
    WATER: 'ค่าน้ำประปา',
};

export class MeterRecordCreateOrchestrator {
    constructor(
        private readonly meterRecordRepository: IMeterRecordRepository,
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly roomRepository: IRoomRepository,
        private readonly utilitySettingRepository: IUtilitySettingRepository,
        private readonly eventBus: IEventBus,
        private readonly billingCycleRepository: IBillingCycleUpdateRepository, // ← new (DRAFT check)
    ) {}

    public async execute(commands: MeterRecordCommand[], workSpaceId: string): Promise<void> {
        // ... existing logic unchanged ...
        await this.meterRecordRepository.createManyMeterRecord(entities);

        // All commands share the same cycleMonth/cycleYear (validated upstream)
        const { cycleMonth, cycleYear } = entities[0];
        const hasDraftCycle = await this.billingCycleRepository.existsDraftCycle(workSpaceId, cycleMonth, cycleYear);
        if (!hasDraftCycle) return;

        const items = entities.map(entity => ({
            roomId: entity.roomId,
            name: UTILITY_LABEL[entity.type],
            amount: entity.totalAmount!,
            sourceId: entity.id!,
        }));

        await this.eventBus.publish(new MeterRecordSavedEvent(workSpaceId, items, cycleMonth, cycleYear));
    }
}
```

### 6. `server/meter/applications/meter-record-update/meterRecordUpdate.orchestrator.ts`

> **[อัปเดต 2026-09-30] ถูกลบแล้ว** — update path ของมิเตอร์ไม่มี UI ใช้ และแก้แถวเดิมทับ/ข้าม billing lock ได้
> การแก้ค่ามิเตอร์ทำผ่าน create (soft-replace) บนหน้า `/meter-record` หรือ Edit Invoice หลังออกบิล ดู
> `docs/fix/meter/meter-record-write-integrity.md`

When a meter record is **corrected** (e.g., wrong reading entered), `totalAmount` changes. A DRAFT invoice item for that utility still holds the old amount — it must be updated to stay consistent. Same event pattern, single item.

```ts
export class MeterRecordUpdateOrchestrator {
    constructor(
        private readonly meterRecordRepository: IMeterRecordRepository,
        private readonly eventBus: IEventBus,
        private readonly billingCycleRepository: IBillingCycleUpdateRepository,
    ) {}

    public async execute(command: MeterRecordCommand, workSpaceId: string): Promise<MeterRecordEntity | null> {
        const entity = MeterRecordEntity.create(command);
        const result = await this.meterRecordRepository.update(entity, workSpaceId);
        if (!result) throw new Error('Failed to update meter record');

        const hasDraftCycle = await this.billingCycleRepository.existsDraftCycle(workSpaceId, result.cycleMonth, result.cycleYear);
        if (hasDraftCycle) {
            await this.eventBus.publish(new MeterRecordSavedEvent(
                workSpaceId,
                [{ roomId: result.roomId, name: UTILITY_LABEL[result.type], amount: result.totalAmount!, sourceId: result.id! }],
                result.cycleMonth,
                result.cycleYear,
            ));
        }

        return result;
    }
}
```

### 7. `server/meter/di/meterRecord.container.ts`

Wire up event bus, handler, and subscribe.

```ts
import { createEventBus } from '@/server/share/events/eventBus.factory';
import { BillingCyclePrismaRepository } from '@/server/billing/infrastructure/prisma/billingCycle.prisma.repository';
import { BillingCycleUpdateOnMeterSavedHandler } from '@/server/billing/applications/billing-cycle-update/billingCycleUpdateOnMeterSaved.handler';

export const meterRecordContainer = () => {
    const logger = new WinstonLogger();
    const eventBus = createEventBus();

    // Cross-domain: billing repo used as handler dependency
    const billingCycleRepo = new BillingCyclePrismaRepository(prisma);
    const billingCycleUpdateHandler = new BillingCycleUpdateOnMeterSavedHandler(billingCycleRepo);
    eventBus.subscribe('meter.record.saved', billingCycleUpdateHandler);

    const meterRecordPrismaRepository = new MeterRecordPrismaRepository(prisma);
    const billingConfigRepo = new BillingConfigPrismaRepository(prisma);
    const roomRepo = new RoomPrismaRepository(prisma);
    const utilitySettingRepo = new UtilitySettingPrismaRepository(prisma);

    const meterRecordCreateOrchestrator = new MeterRecordCreateOrchestrator(
        meterRecordPrismaRepository, billingConfigRepo, roomRepo, utilitySettingRepo, eventBus,
    );
    const meterRecordUpdateOrchestrator = new MeterRecordUpdateOrchestrator(
        meterRecordPrismaRepository, eventBus,
    );
    // ... rest unchanged ...
};
```

---

## Summary of All Changes

| File | Action |
|------|--------|
| `server/meter/domain/events/meterRecordSaved.event.ts` | **Create** — domain event (array payload) |
| `server/meter/domain/contracts/billingCycleUpdate.repository.ts` | **Create** — meter-side contract for DRAFT check |
| `server/billing/applications/billing-cycle-update/billingCycleUpdateOnMeterSaved.handler.ts` | **Create** — event handler |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` | **Modify** — add `status: 'DRAFT'` to `updateBillingCycle` findFirst + add `existsDraftCycle` method |
| `server/billing/domain/repositories/billingCycle.repository.ts` | **Modify** — add `existsDraftCycle` to interface |
| `server/meter/applications/meter-record-create/meterRecordCreate.orchestrator.ts` | **Modify** — inject `IEventBus` + contract, check DRAFT, publish one event |
| `server/meter/applications/meter-record-update/meterRecordUpdate.orchestrator.ts` | **Modify** — inject `IEventBus` + contract, check DRAFT, publish event |
| `server/meter/di/meterRecord.container.ts` | **Modify** — wire event bus + handler subscription |

---

## Key Design Decisions

- **Event is published after DB write** — guarantees event only fires on successful save; if `createManyMeterRecord` throws, no event is published.
- **Handler is silent on missing cycle** — `updateBillingCycle` returns `null` when no DRAFT cycle exists; handler does nothing, no error thrown.
- **UTILITY_LABEL moved into meter domain** — instead of importing from `billingCalculation.service.ts` (billing domain), each orchestrator defines or imports the label map locally to avoid reverse dependency.
- **`category` is always `'UTILITY'`** — meter records map to `InvoiceItem.category = UTILITY`; the handler hard-codes this, matching the existing `BillingCalculationService` behavior.
- **No extra contract needed** — `BillingCycleUpdateOnMeterSavedHandler` is in the billing domain and depends on `IBillingCycleRepository` (already defined there). A contract file is only needed when the *calling* domain differs from the *owning* domain (e.g., `meter/domain/contracts/billingConfig.repository.ts`).
