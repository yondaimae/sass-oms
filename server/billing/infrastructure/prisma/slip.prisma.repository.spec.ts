import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SlipPrismaRepository} from './slip.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';

const makeDecimal = (value: number) => ({toNumber: () => value});

const WORKSPACE_ID = 'ws-1';

describe('SlipPrismaRepository — findLatestByInvoiceIds', () => {
    let prisma: PrismaClient;
    let repo: SlipPrismaRepository;

    beforeEach(() => {
        prisma = {
            slip: {findMany: vi.fn().mockResolvedValue([])},
        } as unknown as PrismaClient;
        repo = new SlipPrismaRepository(prisma);
    });

    // Rule E (docs/fix/billing/report-missing-payment-slip.md) — must scope by workSpaceId via the
    // invoice->cycle relation, and must ask Postgres for the latest row per invoiceId via distinct+orderBy
    // instead of fetching everything and reducing in JS
    it('queries with invoiceId in-list, workSpaceId scoping, orderBy createdAt desc, and distinct on invoiceId', async () => {
        await repo.findLatestByInvoiceIds(['invoice-1', 'invoice-2'], WORKSPACE_ID);

        expect(prisma.slip.findMany).toHaveBeenCalledWith({
            where: {
                invoiceId: {in: ['invoice-1', 'invoice-2']},
                deletedAt: null,
                invoice: {deletedAt: null, cycle: {workSpaceId: WORKSPACE_ID, deletedAt: null}},
            },
            orderBy: {createdAt: 'desc'},
            distinct: ['invoiceId'],
        });
    });

    // Rule D — no invoiceIds means no rooms have an invoice yet; skip the DB round-trip entirely
    it('returns [] without querying the database when invoiceIds is empty', async () => {
        const result = await repo.findLatestByInvoiceIds([], WORKSPACE_ID);

        expect(prisma.slip.findMany).not.toHaveBeenCalled();
        expect(result).toEqual([]);
    });

    it('maps returned rows to SlipEntity, converting Decimal amount to number', async () => {
        vi.mocked(prisma.slip.findMany).mockResolvedValueOnce([
            {
                id: 'slip-1',
                invoiceId: 'invoice-1',
                amount: makeDecimal(1500),
                paymentDate: new Date('2026-09-01'),
                slipUrl: 'payments/invoice-1/latest.png',
                note: 'โอนผ่านพร้อมเพย์',
                createdAt: new Date('2026-09-01T10:00:00Z'),
                updatedAt: new Date('2026-09-01T10:00:00Z'),
                deletedAt: null,
            },
        ] as any);

        const result = await repo.findLatestByInvoiceIds(['invoice-1'], WORKSPACE_ID);

        expect(result).toHaveLength(1);
        expect(result[0].toJSON()).toMatchObject({
            id: 'slip-1',
            invoiceId: 'invoice-1',
            amount: 1500,
            slipUrl: 'payments/invoice-1/latest.png',
            note: 'โอนผ่านพร้อมเพย์',
        });
    });
});
