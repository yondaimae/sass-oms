import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {InvoicePrismaRepository} from './invoice.prisma.repository';
import {SlipPrismaRepository} from './slip.prisma.repository';
import {InvoiceConfirmPaymentOrchestrator} from '@/server/billing/applications/invoice-confirm-payment/invoiceConfirmPayment.orchestrator';
import {PaymentAmountBelowTotalError} from '@/server/billing/domain/errors/billing.error';

// docs/fix/billing/confirm-payment-full-amount.md — markPaid ทำงานใน transaction ของผู้เรียก (บิล + event + ปิดรอบ)
// ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล; workspace id สุ่ม, รอบปี 2031 ไม่ชนข้อมูล dev
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const marker = `itest-${Date.now().toString(36)}`;
const actorId = `${marker}-actor`;

const seedCycle = async (tx: ITransactionClient, workSpaceId: string, statuses: ('DRAFT' | 'PUBLISHED' | 'PAID')[]) => {
    const cycle = await tx.billingCycle.create({
        data: {
            workSpaceId,
            startDate: new Date(Date.UTC(2031, 1, 26)),
            endDate: new Date(Date.UTC(2031, 2, 25)),
            dueDate: new Date(Date.UTC(2031, 3, 5)),
            cycleMonth: 3,
            cycleYear: 2031,
            status: 'PUBLISHED',
            totalAmount: 5000 * statuses.length,
            actorId,
        },
    });
    const invoices = [];
    for (const [i, status] of statuses.entries()) {
        invoices.push(await tx.invoice.create({
            data: {billingCycleId: cycle.id, roomId: `${marker}-room-${i}`, grandTotal: 5000, status, actorId},
        }));
    }
    return {cycle, invoices};
};

const events = (tx: ITransactionClient, billingCycleId: string) =>
    tx.billingCycleEvent.findMany({where: {billingCycleId}, select: {action: true, invoiceId: true}, orderBy: {createdAt: 'asc'}});

describe.skipIf(!process.env.DATABASE_URL)('InvoicePrismaRepository.markPaid inside the caller transaction (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule D: paying a bill while another room is unpaid leaves the cycle published', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-ws1`;
            const {cycle, invoices} = await seedCycle(tx, ws, ['PUBLISHED', 'PUBLISHED']);

            const paid = await new InvoicePrismaRepository(tx).markPaid(invoices[0].id, ws, actorId);

            expect(paid?.status).toBe('PAID');
            expect((await tx.billingCycle.findUniqueOrThrow({where: {id: cycle.id}})).status).toBe('PUBLISHED');
            expect(await events(tx, cycle.id)).toEqual([{action: 'INVOICE_MARK_PAID', invoiceId: invoices[0].id}]);
        });
    });

    it('Rule D: paying the last unpaid bill marks the cycle paid with a MARK_PAID event', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-ws2`;
            const {cycle, invoices} = await seedCycle(tx, ws, ['PAID', 'PUBLISHED']);

            await new InvoicePrismaRepository(tx).markPaid(invoices[1].id, ws, actorId);

            expect((await tx.billingCycle.findUniqueOrThrow({where: {id: cycle.id}})).status).toBe('PAID');
            expect(await events(tx, cycle.id)).toEqual([
                {action: 'INVOICE_MARK_PAID', invoiceId: invoices[1].id},
                {action: 'MARK_PAID', invoiceId: null},
            ]);
        });
    });

    it.each(['DRAFT', 'PAID'] as const)('Rule D: a %s bill is not changed and returns null', async (status) => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-ws3-${status}`;
            const {cycle, invoices} = await seedCycle(tx, ws, [status]);

            expect(await new InvoicePrismaRepository(tx).markPaid(invoices[0].id, ws, actorId)).toBeNull();
            expect((await tx.invoice.findUniqueOrThrow({where: {id: invoices[0].id}})).status).toBe(status);
            expect(await events(tx, cycle.id)).toEqual([]);
        });
    });

    it('Rule D: a bill of another dorm is not changed', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {invoices} = await seedCycle(tx, `${marker}-ws4`, ['PUBLISHED']);

            expect(await new InvoicePrismaRepository(tx).markPaid(invoices[0].id, `${marker}-ws-other`, actorId)).toBeNull();
            expect((await tx.invoice.findUniqueOrThrow({where: {id: invoices[0].id}})).status).toBe('PUBLISHED');
        });
    });

    it('Rule A+B: confirming with the full amount saves the slip and marks the bill paid in the same transaction', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-ws5`;
            const {invoices} = await seedCycle(tx, ws, ['PUBLISHED']);
            const orchestrator = new InvoiceConfirmPaymentOrchestrator(new InvoicePrismaRepository(tx), new SlipPrismaRepository(tx));

            await expect(orchestrator.execute({
                invoiceId: invoices[0].id, workSpaceId: ws, amount: 3000, paymentDate: new Date(Date.UTC(2031, 2, 30)), slipPath: `payments/${ws}/a.jpg`,
            }, actorId)).rejects.toBeInstanceOf(PaymentAmountBelowTotalError);
            expect(await tx.slip.count({where: {invoiceId: invoices[0].id}})).toBe(0);

            await orchestrator.execute({
                invoiceId: invoices[0].id, workSpaceId: ws, amount: 5000, paymentDate: new Date(Date.UTC(2031, 2, 30)), slipPath: `payments/${ws}/b.jpg`,
            }, actorId);
            expect((await tx.invoice.findUniqueOrThrow({where: {id: invoices[0].id}})).status).toBe('PAID');
            expect(await tx.slip.findMany({where: {invoiceId: invoices[0].id}, select: {amount: true}})).toEqual([{amount: expect.anything()}]);
        });
    });
});
