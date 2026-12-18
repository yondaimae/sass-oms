import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {BillingCycle, PrismaClient} from '@/server/share/libs/prisma';

// --- helpers ---

const makeDecimal = (value: number) => ({toNumber: () => value});

const makeTx = () => ({
    invoice: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
    },
    invoiceItem: {
        findFirst: vi.fn(),
        findMany: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
    },
    billingCycle: {
        update: vi.fn(),
    },
});

type Tx = ReturnType<typeof makeTx>;

const makePrisma = (tx: Tx) =>
    ({
        billingCycle: {findFirst: vi.fn()},
        $transaction: vi.fn().mockImplementation((fn: (tx: Tx) => Promise<void>) => fn(tx)),
    }) as unknown as PrismaClient;

// --- fixtures ---

const WORKSPACE_ID = 'ws-1';
const CYCLE_ID = 'cycle-1';
const INVOICE_ID = 'invoice-1';
const ROOM_ID = 'room-1';
const OLD_ITEM_ID = 'item-old-1';

const mockCycle = {id: CYCLE_ID, workSpaceId: WORKSPACE_ID} as unknown as BillingCycle;
const mockInvoice = {id: INVOICE_ID, roomId: ROOM_ID};
const mockActiveItem = {id: OLD_ITEM_ID, name: 'ค่าไฟฟ้า', isActive: true};

const inputItem = {
    roomId: ROOM_ID,
    name: 'ค่าไฟฟ้า',
    amount: 350,
    category: 'UTILITY',
    sourceId: 'meter-1',
};

// --- tests ---

describe('BillingCyclePrismaRepository.updateBillingCycle', () => {
    let tx: Tx;
    let prisma: PrismaClient;
    let repo: BillingCyclePrismaRepository;

    beforeEach(() => {
        tx = makeTx();
        prisma = makePrisma(tx);
        repo = new BillingCyclePrismaRepository(prisma);

        // stub detail() ที่ถูกเรียกท้าย updateBillingCycle
        vi.spyOn(repo, 'detail').mockResolvedValue(null);
    });

    describe('when no draft cycle exists', () => {
        it('returns null without opening transaction', async () => {
            vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(null);

            const result = await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(result).toBeNull();
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });
    });

    describe('when invoice not found for room', () => {
        it('skips all invoiceItem operations', async () => {
            vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(mockCycle);
            tx.invoice.findFirst.mockResolvedValueOnce(null);
            tx.invoice.findMany.mockResolvedValueOnce([]);

            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(tx.invoiceItem.findFirst).not.toHaveBeenCalled();
            expect(tx.invoiceItem.update).not.toHaveBeenCalled();
            expect(tx.invoiceItem.create).not.toHaveBeenCalled();
        });
    });

    describe('soft-replace — active item exists', () => {
        beforeEach(() => {
            vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(mockCycle);
            tx.invoice.findFirst.mockResolvedValueOnce(mockInvoice);
            tx.invoiceItem.findFirst.mockResolvedValueOnce(mockActiveItem);
            tx.invoiceItem.create.mockResolvedValueOnce({id: 'item-new-1'});
            tx.invoiceItem.findMany.mockResolvedValueOnce([{amount: makeDecimal(350)}]);
            tx.invoice.findMany.mockResolvedValueOnce([{grandTotal: makeDecimal(350)}]);
        });

        it('queries existing item with isActive: true filter', async () => {
            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(tx.invoiceItem.findFirst).toHaveBeenCalledWith({
                where: {invoiceId: INVOICE_ID, name: 'ค่าไฟฟ้า', isActive: true},
            });
        });

        it('deactivates old item by setting isActive: false only', async () => {
            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(tx.invoiceItem.update).toHaveBeenCalledWith({
                where: {id: OLD_ITEM_ID},
                data: {isActive: false},
            });
        });

        it('creates new item with reason=แก้ไขข้อมูล and referenceId=previousItemId', async () => {
            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(tx.invoiceItem.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    invoiceId: INVOICE_ID,
                    name: 'ค่าไฟฟ้า',
                    amount: 350,
                    isActive: true,
                    reason: 'แก้ไขข้อมูล',
                    referenceId: OLD_ITEM_ID,
                    actorId: 'actor-1',
                }),
            });
        });

        it('deactivates before creating (order matters for referenceId)', async () => {
            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            const updateOrder = tx.invoiceItem.update.mock.invocationCallOrder[0];
            const createOrder = tx.invoiceItem.create.mock.invocationCallOrder[0];
            expect(updateOrder).toBeLessThan(createOrder);
        });
    });

    describe('new item — no active item exists', () => {
        beforeEach(() => {
            vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(mockCycle);
            tx.invoice.findFirst.mockResolvedValueOnce(mockInvoice);
            tx.invoiceItem.findFirst.mockResolvedValueOnce(null);
            tx.invoiceItem.create.mockResolvedValueOnce({id: 'item-new-2'});
            tx.invoiceItem.findMany.mockResolvedValueOnce([{amount: makeDecimal(350)}]);
            tx.invoice.findMany.mockResolvedValueOnce([{grandTotal: makeDecimal(350)}]);
        });

        it('does not deactivate any item', async () => {
            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(tx.invoiceItem.update).not.toHaveBeenCalled();
        });

        it('creates item with reason=บันทึกประจำเดือน and no referenceId', async () => {
            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(tx.invoiceItem.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    isActive: true,
                    reason: 'บันทึกประจำเดือน',
                    actorId: 'actor-1',
                }),
            });
            const callArg = tx.invoiceItem.create.mock.calls[0][0];
            expect(callArg.data).not.toHaveProperty('referenceId');
        });
    });

    describe('grandTotal calculation', () => {
        it('sums only isActive=true items', async () => {
            vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(mockCycle);
            tx.invoice.findFirst.mockResolvedValueOnce(mockInvoice);
            tx.invoiceItem.findFirst.mockResolvedValueOnce(mockActiveItem);
            tx.invoiceItem.create.mockResolvedValueOnce({id: 'item-new-3'});
            // active items only: new item 350 + base rent 5000
            tx.invoiceItem.findMany.mockResolvedValueOnce([
                {amount: makeDecimal(350)},
                {amount: makeDecimal(5000)},
            ]);
            tx.invoice.findMany.mockResolvedValueOnce([{grandTotal: makeDecimal(5350)}]);

            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(tx.invoiceItem.findMany).toHaveBeenCalledWith({
                where: {invoiceId: INVOICE_ID, isActive: true},
            });
            expect(tx.invoice.update).toHaveBeenCalledWith({
                where: {id: INVOICE_ID},
                data: {grandTotal: 5350},
            });
        });

        // ดู docs/fix/billing/floor-invoice-total.md
        it('floors grandTotal — 6,543.82 of items is a 6,543 bill', async () => {
            vi.mocked(prisma.billingCycle.findFirst).mockResolvedValueOnce(mockCycle);
            tx.invoice.findFirst.mockResolvedValueOnce(mockInvoice);
            tx.invoiceItem.findFirst.mockResolvedValueOnce(mockActiveItem);
            tx.invoiceItem.create.mockResolvedValueOnce({id: 'item-new-4'});
            tx.invoiceItem.findMany.mockResolvedValueOnce([
                {amount: makeDecimal(1543.82)},
                {amount: makeDecimal(5000)},
            ]);
            tx.invoice.findMany.mockResolvedValueOnce([{grandTotal: makeDecimal(6543)}]);

            await repo.updateBillingCycle(WORKSPACE_ID, [inputItem], 7, 2026, 'actor-1');

            expect(tx.invoice.update).toHaveBeenCalledWith({
                where: {id: INVOICE_ID},
                data: {grandTotal: 6543},
            });
        });
    });
});
