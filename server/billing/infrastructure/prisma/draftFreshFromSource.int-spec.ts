import {describe, it, expect, afterAll, beforeAll, vi} from 'vitest';
import {ITransactionClient, prisma, PrismaClient} from '@/server/share/libs/prisma';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {InvoicePrismaRepository} from './invoice.prisma.repository';
import {SpecialChargePrismaRepository} from './specialCharge.prisma.repository';
import {AdjustmentPrismaRepository} from './adjustment.prisma.repository';
import {RoomSubscriptionPrismaRepository} from './roomSubscription.prisma.repository';
import {InvoiceBatchCreateOrchestrator} from '@/server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator';
import {InvoiceDeleteOrchestrator} from '@/server/billing/applications/invoice-delete/invoiceDelete.orchestrator';
import {InvoiceItemReviseOrchestrator} from '@/server/billing/applications/invoice-item-revise/invoiceItemRevise.orchestrator';
import {InvoiceStaleDraftCheck} from '@/server/billing/applications/invoice-stale-draft-check/invoiceStaleDraftCheck.service';
import {SpecialChargeInvoiceReviseStrategy} from '@/server/billing/applications/invoice-item-revise/strategies/specialChargeRevise.strategy';
import {AdjustmentInvoiceReviseStrategy} from '@/server/billing/applications/invoice-item-revise/strategies/adjustmentRevise.strategy';
import {RoomSubscriptionInvoiceReviseStrategy} from '@/server/billing/applications/invoice-item-revise/strategies/roomSubscriptionRevise.strategy';
import {MeterInvoiceReviseStrategy} from '@/server/billing/applications/invoice-item-revise/strategies/meterRevise.strategy';
import {BillingCalculationService} from '@/server/billing/domain/services/billingCalculation.service';
import {BillingPeriodCalculationService} from '@/server/billing/domain/services/billingPeriod.service';
import {InvoiceStaleDraftFinder} from '@/server/billing/domain/services/invoiceStaleDraft.service';
import {IMeterReadingRepository} from '@/server/billing/domain/contracts/meterReading.repository';
import {IMeterRecordReviseRepository} from '@/server/billing/domain/contracts/meterRecordRevise.repository';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {InvoiceItemReviseCommand} from '@/server/billing/applications/dto/invoiceItemRevise.dto';
import {REASON_DEFERRED} from '@/server/billing/domain/constants/auditReason.constant';
import {SpecialChargeCreateOrchestrator} from '@/server/billing/applications/special-charge-create/specialChargeCreate.orchestrator';
import {AdjustmentCreateOrchestrator} from '@/server/billing/applications/adjustment-create/adjustmentCreate.orchestrator';
import {SpecialChargeEditableGuardService} from '@/server/billing/domain/services/specialChargeEditableGuard.service';
import {AdjustmentEditableGuardService} from '@/server/billing/domain/services/adjustmentEditableGuard.service';
import {calendarMonthPeriod} from '@/server/billing/domain/repositories/billingCycle.repository';
import {InvoiceDraftRevisionNotAllowedError, SpecialChargeBillingCycleLockedError} from '@/server/billing/domain/errors/billing.error';

// ก่อนเผยแพร่แก้ที่ต้นทางแล้วสร้างบิลใหม่ — บิลร่างเท่ากับการคำนวณใหม่จากต้นทางเสมอ และค่าใช้จ่ายพิเศษใช้เดือนปฏิทินทั้งล็อกและการอ่าน
// docs/fix/billing/draft-removals-and-charge-month.md (+ special-charge-cycle-date.md) — ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback
// รอบ ต.ค. 2032 ตัดรอบวันที่ 25 → เริ่ม 26 ก.ย. (วันเริ่มรอบอยู่นอกเดือนปฏิทินที่ generation อ่าน)
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 120000, maxWait: 30000})).rejects.toBeInstanceOf(Rollback); // maxWait: เปิด tx กับ DB dev ที่อยู่ไกลเกิน 2 วิ (ค่าเริ่มต้น) ได้
};

// repository ที่เปิด $transaction ของตัวเอง — ใน test ให้รันต่อใน tx เดิม (rollback ทั้งก้อน)
const asClient = (tx: ITransactionClient) => new Proxy(tx, {
    get: (target, prop) => prop === '$transaction'
        ? (fn: (inner: ITransactionClient) => Promise<unknown>) => fn(target)
        : Reflect.get(target, prop),
}) as unknown as PrismaClient;

const marker = `itest-${Date.now().toString(36)}`;
const ACTOR = `${marker}-actor`;
const MONTH = 10;
const YEAR = 2032;
const ROOM_A = `${marker}-room-a`;
const ROOM_B = `${marker}-room-b`;
const RENT: Record<string, number> = {[ROOM_A]: 3000, [ROOM_B]: 3500};
const WATER_PRICE = 10;

// meter เป็นของอีก domain — จำลองในหน่วยความจำ (append-only แบบ meter จริง: แก้ = แถวใหม่, แถวเดิม inactive)
const makeMeter = () => {
    let next = 0;
    const readings: { id: string; roomId: string; type: 'ELECTRIC' | 'WATER'; prevReading: number; currReading: number; isActive: boolean }[] = [];
    const add = (roomId: string, type: 'ELECTRIC' | 'WATER', prevReading: number, currReading: number) => {
        const reading = {id: `${marker}-reading-${++next}`, roomId, type, prevReading, currReading, isActive: true};
        readings.push(reading);
        return reading;
    };
    const amountOf = (r: { prevReading: number; currReading: number }) => (r.currReading - r.prevReading) * WATER_PRICE;
    const readingRepo: IMeterReadingRepository = {
        findByCycle: async (_ws, roomIds) => readings
            .filter((r) => r.isActive && roomIds.includes(r.roomId))
            .map((r) => ({...r, unitPrice: WATER_PRICE, totalAmount: amountOf(r), cycleMonth: MONTH, cycleYear: YEAR, reason: 'r', referenceId: null})),
    };
    const reviseRepo: IMeterRecordReviseRepository = {
        reviseCorrection: async ({previousSourceId, newPrevReading, newCurrReading}) => {
            const old = readings.find((r) => r.id === previousSourceId)!;
            old.isActive = false;
            const revised = add(old.roomId, old.type, newPrevReading, newCurrReading);
            return {sourceId: revised.id, amount: amountOf(revised)};
        },
        createForInvoice: async ({roomId, type, prevReading, currReading}) => {
            const created = add(roomId, type, prevReading, currReading);
            return {sourceId: created.id, amount: amountOf(created)};
        },
    };
    return {add, readingRepo, reviseRepo};
};

const rooms = {
    findExistByIds: async (ids: string[]) => ids,
    findLiveRentsByWorkSpaceId: async (_ws: string, ids?: string[]) => (ids ?? []).map((id) => ({id, baseRent: RENT[id]})),
} as unknown as IRoomRepository;

const makeFlow = async (tx: ITransactionClient, ws: string) => {
    const client = asClient(tx);
    await tx.billingCycle.create({
        data: {
            workSpaceId: ws, cycleMonth: MONTH, cycleYear: YEAR, status: 'DRAFT', totalAmount: 0, actorId: ACTOR,
            startDate: new Date(Date.UTC(YEAR, MONTH - 2, 26)),
            endDate: new Date(Date.UTC(YEAR, MONTH - 1, 25)),
            dueDate: new Date(Date.UTC(YEAR, MONTH - 1, 30)),
        },
    });
    const meter = makeMeter();
    meter.add(ROOM_A, 'WATER', 0, 10);
    meter.add(ROOM_B, 'WATER', 0, 12);

    const billingCycles = new BillingCyclePrismaRepository(client);
    const invoices = new InvoicePrismaRepository(client);
    const batchCreate = new InvoiceBatchCreateOrchestrator(
        billingCycles, invoices, new BillingCalculationService(),
        {findByWorkSpaceId: async () => ({cutOffDay: 1})}, new BillingPeriodCalculationService(),
        meter.readingRepo, rooms, {assertComplete: async () => undefined},
    );
    const revise = new InvoiceItemReviseOrchestrator(invoices, {
        UTILITY: new MeterInvoiceReviseStrategy(meter.reviseRepo),
        ADJUSTMENT: new AdjustmentInvoiceReviseStrategy(new AdjustmentPrismaRepository(client)),
        SPECIAL_CHARGE: new SpecialChargeInvoiceReviseStrategy(new SpecialChargePrismaRepository(client)),
        SUBSCRIPTION: new RoomSubscriptionInvoiceReviseStrategy(new RoomSubscriptionPrismaRepository(client)),
    }, rooms);
    const specialChargeCreate = new SpecialChargeCreateOrchestrator(new SpecialChargePrismaRepository(client),
        new SpecialChargeEditableGuardService(billingCycles), rooms);
    const adjustmentCreate = new AdjustmentCreateOrchestrator(new AdjustmentPrismaRepository(client),
        new AdjustmentEditableGuardService(billingCycles), rooms);
    const staleCheck = new InvoiceStaleDraftCheck(billingCycles, rooms, meter.readingRepo,
        new BillingCalculationService(), new InvoiceStaleDraftFinder());

    const invoiceOf = async (roomId: string) => {
        const cycle = await billingCycles.findByMonth(ws, MONTH, YEAR);
        return cycle!.invoices!.find((invoice) => invoice.roomId === roomId)!;
    };
    const generate = () => batchCreate.execute({workSpaceId: ws, cycleMonth: MONTH, cycleYear: YEAR, roomIds: [ROOM_A, ROOM_B]}, ACTOR);

    return {
        billingCycles,
        generate,
        invoiceOf,
        // หน้าตั้งค่า (ต้นทาง) — ผ่าน orchestrator จริงพร้อม guard ล็อกเดือน
        addSpecialCharge: (roomId: string, amount: number, occurredAt: Date) =>
            specialChargeCreate.execute({workSpaceId: ws, roomId, description: 'ค่าซ่อม', amount, isPaid: false, occurredAt}),
        addDiscount: (roomId: string, amount: number) =>
            adjustmentCreate.execute({workSpaceId: ws, roomId, name: 'ยกเว้นค่าส่วนกลาง', amount, type: 'DISCOUNT', startMonth: '2032-10', endMonth: '2032-10'}),
        itemOf: async (roomId: string, category: string) =>
            (await invoiceOf(roomId)).items!.find((item) => item.category === category && item.isActive)!,
        editInvoice: async (roomId: string, items: InvoiceItemReviseCommand['items']) => {
            const invoice = await invoiceOf(roomId);
            const cycleInfo = await billingCycles.findCycleInfoByInvoiceId(invoice.id!, ws);
            await revise.execute({invoiceId: invoice.id!, reason: 'แก้บิล', items}, ws, ACTOR, cycleInfo);
        },
        // ลบบิลร่างของห้อง A แล้วสร้างบิลห้อง A ใหม่ (ห้อง B คงไว้ — รอบไม่ถูกลบตาม)
        deleteAndRecreate: async () => {
            const invoice = await invoiceOf(ROOM_A);
            await new InvoiceDeleteOrchestrator(invoices).execute({workSpaceId: ws, id: invoice.id!}, ACTOR);
            await generate();
        },
        staleRoomIds: async () => (await staleCheck.findStale(ws, MONTH, YEAR)).map((stale) => stale.roomId),
        activeAmounts: async (roomId: string, category: string) =>
            (await invoiceOf(roomId)).items!.filter((item) => item.category === category && item.isActive).map((item) => item.amount),
    };
};

const BASE_A = RENT[ROOM_A] + 10 * WATER_PRICE;
const atNoonUtc = (month: number, day: number) => new Date(Date.UTC(YEAR, month - 1, day, 12));

// แต่ละข้อยิง DB dev หลายสิบ query (~250ms/round trip)
describe.skipIf(!process.env.DATABASE_URL)('drafts follow their source; special charges use the calendar month (DB)', {timeout: 180000}, () => {
    // เดือนที่ออกบิล (ต.ค. 2032) เปิดตั้งแต่วันตัดรอบของเดือนนั้น — ตั้ง "วันนี้" ให้เลยตัดรอบแล้ว (เฉพาะ Date, timer จริง)
    // ดู docs/fix/billing/record-and-bill-after-cutoff.md
    beforeAll(() => {
        vi.useFakeTimers({toFake: ['Date'], shouldAdvanceTime: true});
        vi.setSystemTime(atNoonUtc(MONTH + 1, 5));
    });
    afterAll(async () => {
        vi.useRealTimers();
        await prisma.$disconnect();
    });

    describe('A1 — before publish, fix the source and recreate', () => {
        it('Rule A1-4: Edit Invoice on a draft is refused and the bill is unchanged', async () => {
            await inRolledBackTransaction(async (tx) => {
                const flow = await makeFlow(tx, `${marker}-a14`);
                await flow.generate();
                const item = await flow.itemOf(ROOM_A, 'UTILITY');

                await expect(flow.editInvoice(ROOM_A, [{op: 'delete', invoiceItemId: item.id!}]))
                    .rejects.toBeInstanceOf(InvoiceDraftRevisionNotAllowedError);

                expect(await flow.activeAmounts(ROOM_A, 'UTILITY')).toEqual([100]);
                expect((await flow.invoiceOf(ROOM_A)).grandTotal).toBe(BASE_A);
                expect(await flow.staleRoomIds()).toEqual([]);
            });
        });

        it("Rule A1-5: a special charge added in settings for a month with only drafts makes that room's draft stale; the recreated bill has it and is not stale", async () => {
            await inRolledBackTransaction(async (tx) => {
                const flow = await makeFlow(tx, `${marker}-a15`);
                await flow.generate();

                await flow.addSpecialCharge(ROOM_A, 250, atNoonUtc(MONTH, 15));
                expect(await flow.staleRoomIds()).toEqual([ROOM_A]);

                await flow.deleteAndRecreate();

                expect(await flow.activeAmounts(ROOM_A, 'SPECIAL_CHARGE')).toEqual([250]);
                expect((await flow.invoiceOf(ROOM_A)).grandTotal).toBe(BASE_A + 250);
                expect(await flow.staleRoomIds()).toEqual([]);
            });
        });

        it('Rule A1-6: a discount equal to the common expense waives it for one room — survives recreate, other rooms still pay', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ws = `${marker}-a16`;
                await tx.commonExpense.create({data: {workSpaceId: ws, name: 'ค่าขยะ', amount: 200, method: 'PER_ROOM'}});
                const flow = await makeFlow(tx, ws);
                await flow.generate();
                expect((await flow.invoiceOf(ROOM_A)).grandTotal).toBe(BASE_A + 200);

                await flow.addDiscount(ROOM_A, 200);
                expect(await flow.staleRoomIds()).toEqual([ROOM_A]);
                await flow.deleteAndRecreate();

                expect(await flow.activeAmounts(ROOM_A, 'COMMON_EXPENSE')).toEqual([200]);
                expect(await flow.activeAmounts(ROOM_A, 'ADJUSTMENT')).toEqual([-200]);
                expect((await flow.invoiceOf(ROOM_A)).grandTotal).toBe(BASE_A);
                expect((await flow.invoiceOf(ROOM_B)).grandTotal).toBe(RENT[ROOM_B] + 12 * WATER_PRICE + 200);
                expect(await flow.staleRoomIds()).toEqual([]);
            });
        });

        it('Rule A1-7: a charge carried over from last month is on the recreated bill exactly once, and the draft is not stale', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ws = `${marker}-a17`;
                await tx.specialCharge.create({data: {
                    workSpaceId: ws, roomId: ROOM_A, description: 'ค่าทำความสะอาด', amount: 150, isActive: false, reason: REASON_DEFERRED,
                    occurredAt: atNoonUtc(MONTH - 1, 10),
                }});
                const flow = await makeFlow(tx, ws);
                await flow.generate();
                expect(await flow.activeAmounts(ROOM_A, 'SPECIAL_CHARGE')).toEqual([150]);
                expect(await flow.staleRoomIds()).toEqual([]);

                await flow.deleteAndRecreate();

                expect(await flow.activeAmounts(ROOM_A, 'SPECIAL_CHARGE')).toEqual([150]);
                expect((await flow.invoiceOf(ROOM_A)).grandTotal).toBe(BASE_A + 150);
                expect(await flow.staleRoomIds()).toEqual([]);
            });
        });
    });

    describe('A2 — a deferred charge is carried only into a month after its own date', () => {
        it('Rule A2-1: a charge deferred from the October bill is not carried into October, and is carried into November', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ws = `${marker}-a21`;
                const deferred = await tx.specialCharge.create({data: {
                    workSpaceId: ws, roomId: ROOM_A, description: 'ค่าซ่อม', amount: 300, isActive: false, reason: REASON_DEFERRED,
                    occurredAt: atNoonUtc(MONTH, 10),
                }});
                const flow = await makeFlow(tx, ws);
                await flow.generate();

                expect(await flow.activeAmounts(ROOM_A, 'SPECIAL_CHARGE')).toEqual([]);
                const november = await flow.billingCycles.fetchGenerationData(ws, [{id: ROOM_A, baseRent: RENT[ROOM_A]}], calendarMonthPeriod(MONTH + 1, YEAR));
                expect(november.rooms[0].specialCharges).toEqual([expect.objectContaining({amount: 300, deferredSourceId: deferred.id})]);
            });
        });
    });

    describe('B — the special-charge lock and generation use the same calendar month', () => {
        it('Rule B-3: September published → a charge dated 28 Sep is refused; 1 Oct is accepted and picked by the October generation', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ws = `${marker}-b3`;
                const september = await tx.billingCycle.create({data: {
                    workSpaceId: ws, cycleMonth: MONTH - 1, cycleYear: YEAR, status: 'PUBLISHED', totalAmount: 0, actorId: ACTOR,
                    startDate: new Date(Date.UTC(YEAR, MONTH - 3, 26)),
                    endDate: new Date(Date.UTC(YEAR, MONTH - 2, 25)),
                    dueDate: new Date(Date.UTC(YEAR, MONTH - 2, 30)),
                }});
                await tx.invoice.create({data: {billingCycleId: september.id, roomId: ROOM_A, grandTotal: BASE_A, status: 'PUBLISHED', actorId: ACTOR}});
                const flow = await makeFlow(tx, ws);

                await expect(flow.addSpecialCharge(ROOM_A, 400, atNoonUtc(MONTH - 1, 28))).rejects.toBeInstanceOf(SpecialChargeBillingCycleLockedError);
                await flow.addSpecialCharge(ROOM_A, 400, atNoonUtc(MONTH, 1));
                await flow.generate();

                expect(await flow.activeAmounts(ROOM_A, 'SPECIAL_CHARGE')).toEqual([400]);
            });
        });
    });
});
