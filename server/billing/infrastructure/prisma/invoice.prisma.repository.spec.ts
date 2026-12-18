import {describe, it, expect, vi, beforeEach} from 'vitest';
import {InvoicePrismaRepository} from './invoice.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';
import {InvoiceItemReviseChanges} from '@/server/billing/domain/repositories/invoice.repository';

const makeDecimal = (value: number) => ({toNumber: () => value});

const WORKSPACE_ID = 'ws-1';
const INVOICE_ID = 'invoice-1';
const BILLING_CYCLE_ID = 'cycle-1';
const ACTOR_ID = 'actor-1';
const REASON = 'ปรับยอดตามจริง';

const makeChanges = (overrides: Partial<InvoiceItemReviseChanges> = {}): InvoiceItemReviseChanges => ({
    updates: [],
    deletes: [],
    creates: [],
    ...overrides,
});

describe('InvoicePrismaRepository.reviseItems — batched writes', () => {
    const makeClient = () => ({
        invoice: {findFirst: vi.fn(), update: vi.fn(), aggregate: vi.fn()},
        invoiceItem: {updateMany: vi.fn(), createMany: vi.fn(), aggregate: vi.fn()},
        billingCycleEvent: {create: vi.fn()},
        billingCycle: {update: vi.fn()},
    });
    type Client = ReturnType<typeof makeClient>;

    let client: Client;
    let repo: InvoicePrismaRepository;
    const REFETCHED = {id: INVOICE_ID} as unknown as InvoiceEntity;

    beforeEach(() => {
        client = makeClient();
        client.invoice.findFirst.mockResolvedValue({id: INVOICE_ID, billingCycleId: BILLING_CYCLE_ID});
        client.invoiceItem.aggregate.mockResolvedValue({_sum: {amount: makeDecimal(0)}});
        client.invoice.aggregate.mockResolvedValue({_sum: {grandTotal: makeDecimal(0)}});
        repo = new InvoicePrismaRepository(client as unknown as PrismaClient);
        vi.spyOn(repo, 'findById').mockResolvedValue(REFETCHED);
    });

    it('Rule A: op update deactivates the old item and creates a replacement with referenceId pointing back to it', async () => {
        const changes = makeChanges({
            updates: [{itemId: 'item-1', name: 'ค่าน้ำประปา', category: 'UTILITY', amount: 720, sourceId: 'meter-2'}],
        });

        await repo.reviseItems(INVOICE_ID, changes, REASON, ACTOR_ID, WORKSPACE_ID);

        expect(client.invoiceItem.updateMany).toHaveBeenCalledWith({
            where: {id: {in: ['item-1']}, invoiceId: INVOICE_ID, isActive: true, deletedAt: null},
            data: {isActive: false},
        });
        expect(client.invoiceItem.createMany).toHaveBeenCalledWith({
            data: [{
                invoiceId: INVOICE_ID, name: 'ค่าน้ำประปา', amount: 720, category: 'UTILITY', sourceId: 'meter-2',
                isActive: true, reason: REASON, referenceId: 'item-1', actorId: ACTOR_ID,
            }],
        });
    });

    it('Rule B: op delete deactivates the old item without creating any replacement', async () => {
        const changes = makeChanges({deletes: [{itemId: 'item-2'}]});

        await repo.reviseItems(INVOICE_ID, changes, REASON, ACTOR_ID, WORKSPACE_ID);

        expect(client.invoiceItem.updateMany).toHaveBeenCalledWith({
            where: {id: {in: ['item-2']}, invoiceId: INVOICE_ID, isActive: true, deletedAt: null},
            data: {isActive: false},
        });
        expect(client.invoiceItem.createMany).not.toHaveBeenCalled();
    });

    it('Rule C: op create adds a new item with referenceId null (not tied to any prior item)', async () => {
        const changes = makeChanges({
            creates: [{name: 'ค่าปรับ', category: 'ADJUSTMENT', amount: 100, sourceId: null}],
        });

        await repo.reviseItems(INVOICE_ID, changes, REASON, ACTOR_ID, WORKSPACE_ID);

        expect(client.invoiceItem.updateMany).not.toHaveBeenCalled();
        expect(client.invoiceItem.createMany).toHaveBeenCalledWith({
            data: [{
                invoiceId: INVOICE_ID, name: 'ค่าปรับ', amount: 100, category: 'ADJUSTMENT', sourceId: null,
                isActive: true, reason: REASON, referenceId: null, actorId: ACTOR_ID,
            }],
        });
    });

    it('Rule D: grandTotal is set from the sum of active items only (via aggregate)', async () => {
        client.invoiceItem.aggregate.mockResolvedValueOnce({_sum: {amount: makeDecimal(950)}});

        await repo.reviseItems(INVOICE_ID, makeChanges(), REASON, ACTOR_ID, WORKSPACE_ID);

        expect(client.invoiceItem.aggregate).toHaveBeenCalledWith({
            where: {invoiceId: INVOICE_ID, isActive: true},
            _sum: {amount: true},
        });
        expect(client.invoice.update).toHaveBeenCalledWith({where: {id: INVOICE_ID}, data: {grandTotal: 950}});
    });

    // ดู docs/fix/billing/floor-invoice-total.md Rule C
    it('Rule D: floors grandTotal after revising items — 6,543.82 becomes 6,543', async () => {
        client.invoiceItem.aggregate.mockResolvedValueOnce({_sum: {amount: makeDecimal(6543.82)}});

        await repo.reviseItems(INVOICE_ID, makeChanges(), REASON, ACTOR_ID, WORKSPACE_ID);

        expect(client.invoice.update).toHaveBeenCalledWith({where: {id: INVOICE_ID}, data: {grandTotal: 6543}});
    });

    it('Rule E: totalAmount is recomputed from every invoice in the whole billing cycle, not just this one', async () => {
        client.invoice.aggregate.mockResolvedValueOnce({_sum: {grandTotal: makeDecimal(12345)}});

        await repo.reviseItems(INVOICE_ID, makeChanges(), REASON, ACTOR_ID, WORKSPACE_ID);

        expect(client.invoice.aggregate).toHaveBeenCalledWith({
            where: {billingCycleId: BILLING_CYCLE_ID, deletedAt: null},
            _sum: {grandTotal: true},
        });
        expect(client.billingCycle.update).toHaveBeenCalledWith({
            where: {id: BILLING_CYCLE_ID},
            data: {totalAmount: 12345},
        });
    });

    it('Rule F: a mixed batch (update + delete + create together) applies every op — none skipped', async () => {
        const changes = makeChanges({
            updates: [{itemId: 'item-1', name: 'ค่าน้ำประปา', category: 'UTILITY', amount: 720, sourceId: 'meter-2'}],
            deletes: [{itemId: 'item-2'}],
            creates: [{name: 'ค่าปรับ', category: 'ADJUSTMENT', amount: 100, sourceId: null}],
        });

        await repo.reviseItems(INVOICE_ID, changes, REASON, ACTOR_ID, WORKSPACE_ID);

        expect(client.invoiceItem.updateMany).toHaveBeenCalledWith({
            where: {id: {in: ['item-1', 'item-2']}, invoiceId: INVOICE_ID, isActive: true, deletedAt: null},
            data: {isActive: false},
        });
        const createManyCall = client.invoiceItem.createMany.mock.calls[0][0];
        expect(createManyCall.data).toHaveLength(2);
        expect(createManyCall.data).toContainEqual(expect.objectContaining({name: 'ค่าน้ำประปา', referenceId: 'item-1'}));
        expect(createManyCall.data).toContainEqual(expect.objectContaining({name: 'ค่าปรับ', referenceId: null}));
    });

    it('Rule G: returns null and writes nothing when the invoice does not belong to this workspace', async () => {
        client.invoice.findFirst.mockResolvedValueOnce(null);
        const changes = makeChanges({creates: [{name: 'ค่าปรับ', category: 'ADJUSTMENT', amount: 100, sourceId: null}]});

        const result = await repo.reviseItems(INVOICE_ID, changes, REASON, ACTOR_ID, WORKSPACE_ID);

        expect(result).toBeNull();
        expect(client.billingCycleEvent.create).not.toHaveBeenCalled();
        expect(client.invoiceItem.updateMany).not.toHaveBeenCalled();
        expect(client.invoiceItem.createMany).not.toHaveBeenCalled();
        expect(client.invoice.update).not.toHaveBeenCalled();
        expect(client.billingCycle.update).not.toHaveBeenCalled();
    });

    it('Rule H: an empty changes batch skips updateMany/createMany entirely (no empty-array queries)', async () => {
        await repo.reviseItems(INVOICE_ID, makeChanges(), REASON, ACTOR_ID, WORKSPACE_ID);

        expect(client.invoiceItem.updateMany).not.toHaveBeenCalled();
        expect(client.invoiceItem.createMany).not.toHaveBeenCalled();
    });

    describe('wiring/plumbing', () => {
        it('creates one billingCycleEvent regardless of batch size', async () => {
            await repo.reviseItems(INVOICE_ID, makeChanges({deletes: [{itemId: 'item-1'}]}), REASON, ACTOR_ID, WORKSPACE_ID);

            expect(client.billingCycleEvent.create).toHaveBeenCalledTimes(1);
            expect(client.billingCycleEvent.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    workSpaceId: WORKSPACE_ID,
                    billingCycleId: BILLING_CYCLE_ID,
                    invoiceId: INVOICE_ID,
                    action: 'INVOICE_ITEM_REVISE',
                    actorId: ACTOR_ID,
                }),
            });
        });

        it('re-fetches and returns the invoice via findById after writing', async () => {
            const result = await repo.reviseItems(INVOICE_ID, makeChanges(), REASON, ACTOR_ID, WORKSPACE_ID);

            expect(repo.findById).toHaveBeenCalledWith(INVOICE_ID, WORKSPACE_ID);
            expect(result).toBe(REFETCHED);
        });
    });
});

// Dashboard "ต้องดำเนินการ" — docs/feature/dashboard/needs-attention.md
describe('InvoicePrismaRepository — dashboard attention reads', () => {
    const makeClient = () => ({
        invoice: {aggregate: vi.fn(), count: vi.fn(), findMany: vi.fn()},
    });
    type Client = ReturnType<typeof makeClient>;

    let client: Client;
    let repo: InvoicePrismaRepository;
    const TODAY = new Date(Date.UTC(2026, 8, 26));

    beforeEach(() => {
        client = makeClient();
        repo = new InvoicePrismaRepository(client as unknown as PrismaClient);
    });

    describe('Rule H — only live, published, past-due invoices of this workspace count', () => {
        it('excludes soft-deleted invoices and cycles and other workspaces from the overdue aggregate', async () => {
            client.invoice.aggregate.mockResolvedValueOnce({_count: {_all: 0}, _sum: {grandTotal: null}});

            await repo.aggregateOverdue(WORKSPACE_ID, TODAY);

            expect(client.invoice.aggregate).toHaveBeenCalledWith(expect.objectContaining({
                where: {
                    status: 'PUBLISHED',
                    deletedAt: null,
                    cycle: {workSpaceId: WORKSPACE_ID, deletedAt: null, dueDate: {lt: TODAY}},
                },
            }));
        });

        it('excludes soft-deleted invoices and cycles and other workspaces from the draft count', async () => {
            client.invoice.count.mockResolvedValueOnce(4);

            const count = await repo.countDraft(WORKSPACE_ID);

            expect(count).toBe(4);
            expect(client.invoice.count).toHaveBeenCalledWith({
                where: {status: 'DRAFT', deletedAt: null, cycle: {workSpaceId: WORKSPACE_ID, deletedAt: null}},
            });
        });
    });

    it('uses a DB aggregate for the overdue total instead of loading invoices', async () => {
        client.invoice.aggregate.mockResolvedValueOnce({_count: {_all: 3}, _sum: {grandTotal: makeDecimal(12500.5)}});

        const result = await repo.aggregateOverdue(WORKSPACE_ID, TODAY);

        expect(result).toEqual({count: 3, amount: 12500.5});
        expect(client.invoice.findMany).not.toHaveBeenCalled();
    });

    it('returns zero amount when nothing is overdue (sum is null)', async () => {
        client.invoice.aggregate.mockResolvedValueOnce({_count: {_all: 0}, _sum: {grandTotal: null}});

        expect(await repo.aggregateOverdue(WORKSPACE_ID, TODAY)).toEqual({count: 0, amount: 0});
    });
});
