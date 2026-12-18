import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';
import {REASON_DEFERRED} from '@/server/billing/domain/constants/auditReason.constant';
import {calendarMonthPeriod} from '@/server/billing/domain/repositories/billingCycle.repository';
import {specialChargeDateOfCycle} from '@/server/billing/domain/services/specialChargeDate.policy';

const makeDecimal = (value: number) => ({toNumber: () => value});

const WORKSPACE_ID = 'ws-1';
const ROOM_ID = 'room-1';
const DEFERRED_ID = 'charge-deferred-1';
const CARRIED_NEW_ID = 'charge-carried-1';

// fetchDeferredSpecialCharges / active-range query both call specialCharge.findMany — branch on the `where`
// shape instead of relying on call order (Promise.all starts all queries concurrently)
const makeSpecialChargeFindManyImpl = (opts: {
    activeCharges?: unknown[];
    deferredCharges?: unknown[];
    referencedIds?: { referenceId: string }[];
}) => (args: { where: Record<string, unknown> }) => {
    if (args.where.reason === REASON_DEFERRED) {
        return Promise.resolve(opts.deferredCharges ?? []);
    }
    if (args.where.referenceId) {
        return Promise.resolve(opts.referencedIds ?? []);
    }
    return Promise.resolve(opts.activeCharges ?? []);
};

describe('BillingCyclePrismaRepository — deferred carry-over fetch', () => {
    let prisma: PrismaClient;
    let repo: BillingCyclePrismaRepository;

    beforeEach(() => {
        prisma = {
            room: {findFirst: vi.fn(), findMany: vi.fn()},
            commonExpense: {findMany: vi.fn().mockResolvedValue([])},
            meterReading: {findMany: vi.fn().mockResolvedValue([])},
            roomSubscription: {findMany: vi.fn().mockResolvedValue([])},
            adjustment: {findMany: vi.fn().mockResolvedValue([])},
            specialCharge: {findMany: vi.fn()},
        } as unknown as PrismaClient;
        repo = new BillingCyclePrismaRepository(prisma);
    });

    it('merges a deferred carry candidate into specialCharges with deferredSourceId set', async () => {
        vi.mocked(prisma.specialCharge.findMany).mockImplementation(makeSpecialChargeFindManyImpl({
            activeCharges: [],
            referencedIds: [],
            deferredCharges: [{id: DEFERRED_ID, roomId: ROOM_ID, description: 'ค่าทำความสะอาด', amount: makeDecimal(300)}],
        }) as any);

        const data = await repo.fetchGenerationData(WORKSPACE_ID, [{id: ROOM_ID, baseRent: 5000}], calendarMonthPeriod(7, 2026));

        expect(data.rooms[0].specialCharges).toContainEqual({
            id: DEFERRED_ID,
            description: 'ค่าทำความสะอาด',
            amount: 300,
            deferredSourceId: DEFERRED_ID,
        });
    });

    it('excludes a deferred row that has already been carried over (superseded by a newer row)', async () => {
        vi.mocked(prisma.specialCharge.findMany).mockImplementation(makeSpecialChargeFindManyImpl({
            activeCharges: [],
            referencedIds: [{referenceId: DEFERRED_ID}],
            deferredCharges: [{id: DEFERRED_ID, roomId: ROOM_ID, description: 'ค่าทำความสะอาด', amount: makeDecimal(300)}], // ตัดออกในหน่วยความจำด้วย referencedIds (phase 5b)
        }) as any);

        const data = await repo.fetchGenerationData(WORKSPACE_ID, [{id: ROOM_ID, baseRent: 5000}], calendarMonthPeriod(7, 2026));

        expect(data.rooms[0].specialCharges).toHaveLength(0);
    });

    it('normal active special charges (occurredAt in range) have no deferredSourceId', async () => {
        vi.mocked(prisma.specialCharge.findMany).mockImplementation(makeSpecialChargeFindManyImpl({
            activeCharges: [{id: 'sc-1', roomId: ROOM_ID, description: 'ค่าทำกุญแจหาย', amount: makeDecimal(200)}],
            referencedIds: [],
            deferredCharges: [],
        }) as any);

        const data = await repo.fetchGenerationData(WORKSPACE_ID, [{id: ROOM_ID, baseRent: 5000}], calendarMonthPeriod(7, 2026));

        expect(data.rooms[0].specialCharges).toEqual([{id: 'sc-1', description: 'ค่าทำกุญแจหาย', amount: 200}]);
    });
});

describe('BillingCyclePrismaRepository — deferred carry-over persist (batched writes)', () => {
    const makePersistTx = () => ({
        billingCycle: {create: vi.fn(), findFirstOrThrow: vi.fn(), update: vi.fn()},
        invoice: {createManyAndReturn: vi.fn(), aggregate: vi.fn()},
        invoiceItem: {createMany: vi.fn()},
        specialCharge: {createManyAndReturn: vi.fn()},
        billingCycleEvent: {create: vi.fn(), createMany: vi.fn()},
    });
    type PersistTx = ReturnType<typeof makePersistTx>;

    let tx: PersistTx;
    let prisma: PrismaClient;
    let repo: BillingCyclePrismaRepository;

    beforeEach(() => {
        tx = makePersistTx();
        prisma = {
            $transaction: vi.fn().mockImplementation((fn: (tx: PersistTx) => Promise<unknown>) => fn(tx)),
        } as unknown as PrismaClient;
        repo = new BillingCyclePrismaRepository(prisma);
        vi.spyOn(repo, 'detail').mockResolvedValue({id: 'cycle-1'} as any);
        tx.billingCycle.create.mockResolvedValue({id: 'cycle-1'});
        tx.specialCharge.createManyAndReturn.mockResolvedValue([]);
        tx.invoice.aggregate.mockResolvedValue({_sum: {grandTotal: makeDecimal(0)}});
    });

    // รอบ ก.ค. ตัดรอบวันที่ 25 เริ่ม 26 มิ.ย. — แถวที่ยกมาต้องลงวันที่ในเดือน ก.ค. ไม่ใช่วันเริ่มรอบ (docs/fix/billing/special-charge-cycle-date.md)
    it('Rule A / SC-C: persistGeneration creates a new SpecialCharge row for a deferred item, dated in the cycle month, and uses its id as InvoiceItem.sourceId', async () => {
        tx.specialCharge.createManyAndReturn.mockResolvedValueOnce([{id: CARRIED_NEW_ID, referenceId: DEFERRED_ID}]);
        tx.invoice.createManyAndReturn.mockResolvedValueOnce([{id: 'invoice-1', roomId: ROOM_ID}]);
        const startDate = new Date(Date.UTC(2026, 5, 26));

        await repo.persistGeneration(WORKSPACE_ID, startDate, new Date('2026-08-01'), new Date('2026-08-05'), 7, 2026, [
            {
                roomId: ROOM_ID,
                grandTotal: 300,
                items: [{
                    name: 'ค่าทำความสะอาด', amount: 300, category: 'SPECIAL_CHARGE',
                    sourceId: DEFERRED_ID, deferredSourceId: DEFERRED_ID, isActive: true, reason: 'บันทึกประจำเดือน',
                }],
            },
        ], 'actor-1');

        expect(tx.specialCharge.createManyAndReturn).toHaveBeenCalledWith({
            data: [expect.objectContaining({
                roomId: ROOM_ID,
                workSpaceId: WORKSPACE_ID,
                description: 'ค่าทำความสะอาด',
                amount: 300,
                isPaid: false,
                occurredAt: specialChargeDateOfCycle(7, 2026),
                isActive: true,
                reason: 'ยกยอดจากงวดก่อนหน้า',
                referenceId: DEFERRED_ID,
            })],
        });
        expect(tx.invoiceItem.createMany).toHaveBeenCalledWith({
            data: [expect.objectContaining({invoiceId: 'invoice-1', sourceId: CARRIED_NEW_ID})],
        });
    });

    it('Rule B: persistGeneration does not create a SpecialCharge row for a normal (non-deferred) item and keeps its original sourceId', async () => {
        tx.invoice.createManyAndReturn.mockResolvedValueOnce([{id: 'invoice-1', roomId: ROOM_ID}]);

        await repo.persistGeneration(WORKSPACE_ID, new Date('2026-07-01'), new Date('2026-08-01'), new Date('2026-08-05'), 7, 2026, [
            {
                roomId: ROOM_ID,
                grandTotal: 200,
                items: [{
                    name: 'ค่าทำกุญแจหาย', amount: 200, category: 'SPECIAL_CHARGE',
                    sourceId: 'sc-1', isActive: true, reason: 'บันทึกประจำเดือน',
                }],
            },
        ], 'actor-1');

        expect(tx.specialCharge.createManyAndReturn).not.toHaveBeenCalled();
        expect(tx.invoiceItem.createMany).toHaveBeenCalledWith({
            data: [expect.objectContaining({invoiceId: 'invoice-1', sourceId: 'sc-1'})],
        });
    });

    it('Rule C: persistGeneration correlates each room to its own invoice/items when batching multiple rooms', async () => {
        const ROOM_2 = 'room-2';
        tx.specialCharge.createManyAndReturn.mockResolvedValueOnce([{id: CARRIED_NEW_ID, referenceId: DEFERRED_ID}]);
        tx.invoice.createManyAndReturn.mockResolvedValueOnce([
            {id: 'invoice-1', roomId: ROOM_ID},
            {id: 'invoice-2', roomId: ROOM_2},
        ]);

        await repo.persistGeneration(WORKSPACE_ID, new Date('2026-07-01'), new Date('2026-08-01'), new Date('2026-08-05'), 7, 2026, [
            {
                roomId: ROOM_ID,
                grandTotal: 300,
                items: [{
                    name: 'ค่าทำความสะอาด', amount: 300, category: 'SPECIAL_CHARGE',
                    sourceId: DEFERRED_ID, deferredSourceId: DEFERRED_ID, isActive: true, reason: 'บันทึกประจำเดือน',
                }],
            },
            {
                roomId: ROOM_2,
                grandTotal: 5000,
                items: [{name: 'ค่าเช่า', amount: 5000, category: 'BASE_RENT', isActive: true, reason: 'บันทึกประจำเดือน'}],
            },
        ], 'actor-1');

        const itemsData = tx.invoiceItem.createMany.mock.calls[0][0].data;
        expect(itemsData).toContainEqual(expect.objectContaining({invoiceId: 'invoice-1', name: 'ค่าทำความสะอาด', sourceId: CARRIED_NEW_ID}));
        expect(itemsData).toContainEqual(expect.objectContaining({invoiceId: 'invoice-2', name: 'ค่าเช่า', sourceId: null}));
    });

    it('Rule E: persistGeneration creates exactly one cycle-level GENERATE event, not one per invoice', async () => {
        tx.invoice.createManyAndReturn.mockResolvedValueOnce([{id: 'invoice-1', roomId: ROOM_ID}]);

        await repo.persistGeneration(WORKSPACE_ID, new Date('2026-07-01'), new Date('2026-08-01'), new Date('2026-08-05'), 7, 2026, [
            {roomId: ROOM_ID, grandTotal: 5000, items: [{name: 'ค่าเช่า', amount: 5000, category: 'BASE_RENT', isActive: true, reason: 'บันทึกประจำเดือน'}]},
        ], 'actor-1');

        expect(tx.billingCycleEvent.create).toHaveBeenCalledTimes(1);
        expect(tx.billingCycleEvent.create).toHaveBeenCalledWith({
            data: expect.objectContaining({workSpaceId: WORKSPACE_ID, billingCycleId: 'cycle-1', action: 'GENERATE'}),
        });
        expect(tx.billingCycleEvent.createMany).not.toHaveBeenCalled();
    });

    it('Rule A / SC-C: appendInvoicesToCycle dates the carried-over SpecialCharge in the cycle month, not on the cycle start date', async () => {
        tx.billingCycle.findFirstOrThrow.mockResolvedValueOnce({startDate: new Date(Date.UTC(2026, 5, 26)), cycleMonth: 7, cycleYear: 2026});
        tx.specialCharge.createManyAndReturn.mockResolvedValueOnce([{id: CARRIED_NEW_ID, referenceId: DEFERRED_ID}]);
        tx.invoice.createManyAndReturn.mockResolvedValueOnce([{id: 'invoice-1', roomId: ROOM_ID}]);
        tx.invoice.aggregate.mockResolvedValueOnce({_sum: {grandTotal: makeDecimal(300)}});

        await repo.appendInvoicesToCycle('cycle-1', WORKSPACE_ID, [
            {
                roomId: ROOM_ID,
                grandTotal: 300,
                items: [{
                    name: 'ค่าทำความสะอาด', amount: 300, category: 'SPECIAL_CHARGE',
                    sourceId: DEFERRED_ID, deferredSourceId: DEFERRED_ID, isActive: true, reason: 'บันทึกประจำเดือน',
                }],
            },
        ], 'actor-1', 'INVOICE_BATCH_CREATE');

        expect(tx.specialCharge.createManyAndReturn).toHaveBeenCalledWith({
            data: [expect.objectContaining({
                occurredAt: specialChargeDateOfCycle(7, 2026),
                referenceId: DEFERRED_ID,
                reason: 'ยกยอดจากงวดก่อนหน้า',
            })],
        });
        expect(tx.invoiceItem.createMany).toHaveBeenCalledWith({
            data: [expect.objectContaining({invoiceId: 'invoice-1', sourceId: CARRIED_NEW_ID})],
        });
    });

    it('Rule E: appendInvoicesToCycle creates one BillingCycleEvent per invoice via createMany', async () => {
        tx.billingCycle.findFirstOrThrow.mockResolvedValueOnce({startDate: new Date('2026-07-01'), cycleMonth: 7, cycleYear: 2026});
        tx.invoice.createManyAndReturn.mockResolvedValueOnce([
            {id: 'invoice-1', roomId: ROOM_ID},
            {id: 'invoice-2', roomId: 'room-2'},
        ]);
        tx.invoice.aggregate.mockResolvedValueOnce({_sum: {grandTotal: makeDecimal(9000)}});

        await repo.appendInvoicesToCycle('cycle-1', WORKSPACE_ID, [
            {roomId: ROOM_ID, grandTotal: 5000, items: [{name: 'ค่าเช่า', amount: 5000, category: 'BASE_RENT', isActive: true, reason: 'บันทึกประจำเดือน'}]},
            {roomId: 'room-2', grandTotal: 4000, items: [{name: 'ค่าเช่า', amount: 4000, category: 'BASE_RENT', isActive: true, reason: 'บันทึกประจำเดือน'}]},
        ], 'actor-1', 'INVOICE_REGENERATE');

        expect(tx.billingCycleEvent.createMany).toHaveBeenCalledWith({
            data: [
                expect.objectContaining({invoiceId: 'invoice-1', billingCycleId: 'cycle-1', action: 'INVOICE_REGENERATE'}),
                expect.objectContaining({invoiceId: 'invoice-2', billingCycleId: 'cycle-1', action: 'INVOICE_REGENERATE'}),
            ],
        });
        expect(tx.billingCycleEvent.create).not.toHaveBeenCalled();
    });

    it('Rule D: appendInvoicesToCycle sets totalAmount from aggregate() sum across the whole cycle, not just the new batch', async () => {
        tx.billingCycle.findFirstOrThrow.mockResolvedValueOnce({startDate: new Date('2026-07-01'), cycleMonth: 7, cycleYear: 2026});
        tx.invoice.createManyAndReturn.mockResolvedValueOnce([{id: 'invoice-2', roomId: 'room-2'}]);
        // ยอด aggregate (9000) มากกว่ายอดของ batch นี้เอง (4000) โดยตั้งใจ — จำลองว่ามี invoice เดิมอยู่ก่อนแล้ว
        tx.invoice.aggregate.mockResolvedValueOnce({_sum: {grandTotal: makeDecimal(9000)}});

        await repo.appendInvoicesToCycle('cycle-1', WORKSPACE_ID, [
            {roomId: 'room-2', grandTotal: 4000, items: [{name: 'ค่าเช่า', amount: 4000, category: 'BASE_RENT', isActive: true, reason: 'บันทึกประจำเดือน'}]},
        ], 'actor-1', 'INVOICE_BATCH_CREATE');

        expect(tx.invoice.aggregate).toHaveBeenCalledWith({
            where: {billingCycleId: 'cycle-1', deletedAt: null},
            _sum: {grandTotal: true},
        });
        expect(tx.billingCycle.update).toHaveBeenCalledWith({where: {id: 'cycle-1'}, data: {totalAmount: 9000}});
    });
});
