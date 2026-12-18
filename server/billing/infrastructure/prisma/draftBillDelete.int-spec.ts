import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma, PrismaClient} from '@/server/share/libs/prisma';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {InvoicePrismaRepository} from './invoice.prisma.repository';

// ลบบิลร่าง (ทั้งรอบ / รายห้อง) แล้วสร้างใหม่ — docs/fix/billing/draft-bill-delete-and-recreate.md
// ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล; workspace id สุ่มไม่ชนแถวจริง
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 60000})).rejects.toBeInstanceOf(Rollback);
};

// repository ที่เปิด $transaction ของตัวเอง — ใน test ให้รันต่อใน tx เดิม (rollback ทั้งก้อน)
const asClient = (tx: ITransactionClient) => new Proxy(tx, {
    get: (target, prop) => prop === '$transaction'
        ? (fn: (inner: ITransactionClient) => Promise<unknown>) => fn(target)
        : Reflect.get(target, prop),
}) as unknown as PrismaClient;

type Status = 'DRAFT' | 'PUBLISHED' | 'PAID';
const marker = `itest-${Date.now().toString(36)}`;
const ACTOR = `${marker}-actor`;

// ปี 2031 ไกลจากข้อมูล dev
const seedCycle = async (tx: ITransactionClient, workSpaceId: string, status: Status, invoices: { roomId: string; grandTotal: number; status: Status }[], cycleMonth = 3) => {
    const cycle = await tx.billingCycle.create({
        data: {
            workSpaceId,
            startDate: new Date(Date.UTC(2031, cycleMonth - 1, 1)),
            endDate: new Date(Date.UTC(2031, cycleMonth, 1)),
            dueDate: new Date(Date.UTC(2031, cycleMonth, 10)),
            cycleMonth,
            cycleYear: 2031,
            status,
            totalAmount: invoices.reduce((sum, i) => sum + i.grandTotal, 0),
            actorId: ACTOR,
        },
    });
    const created = [];
    for (const invoice of invoices) {
        created.push(await tx.invoice.create({data: {billingCycleId: cycle.id, actorId: ACTOR, ...invoice}}));
    }
    return {cycle, invoices: created};
};

describe.skipIf(!process.env.DATABASE_URL)('draft bill delete and recreate (DB)', () => {
    afterAll(() => prisma.$disconnect());

    // --- Rule A ---

    it('Rule A: softDelete refuses a DRAFT cycle that contains a published invoice', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-a1`;
            const {cycle} = await seedCycle(tx, ws, 'DRAFT', [
                {roomId: 'r1', grandTotal: 100, status: 'DRAFT'},
                {roomId: 'r2', grandTotal: 200, status: 'PUBLISHED'},
            ]);
            const result = await new BillingCyclePrismaRepository(asClient(tx)).softDelete(cycle.id, ws, ACTOR);
            expect(result).toBeNull();
            expect((await tx.billingCycle.findUnique({where: {id: cycle.id}}))?.deletedAt).toBeNull();
        });
    });

    it('Rule A: softDelete removes a DRAFT cycle whose invoices are all DRAFT', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-a2`;
            const {cycle} = await seedCycle(tx, ws, 'DRAFT', [{roomId: 'r1', grandTotal: 100, status: 'DRAFT'}]);
            const result = await new BillingCyclePrismaRepository(asClient(tx)).softDelete(cycle.id, ws, ACTOR);
            expect(result?.id).toBe(cycle.id);
            expect((await tx.billingCycle.findUnique({where: {id: cycle.id}}))?.deletedAt).not.toBeNull();
        });
    });

    // --- Rule B / C / E ---

    it('Rule B: deleteDraft refuses a PUBLISHED invoice', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-b1`;
            const {invoices} = await seedCycle(tx, ws, 'DRAFT', [{roomId: 'r1', grandTotal: 100, status: 'PUBLISHED'}]);
            const result = await new InvoicePrismaRepository(asClient(tx)).deleteDraft(invoices[0].id, ws, ACTOR);
            expect(result).toBeNull();
            expect((await tx.invoice.findUnique({where: {id: invoices[0].id}}))?.deletedAt).toBeNull();
        });
    });

    it('Rule B: deleteDraft cannot reach an invoice of another workspace', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {invoices} = await seedCycle(tx, `${marker}-b2`, 'DRAFT', [{roomId: 'r1', grandTotal: 100, status: 'DRAFT'}]);
            const result = await new InvoicePrismaRepository(asClient(tx)).deleteDraft(invoices[0].id, `${marker}-other`, ACTOR);
            expect(result).toBeNull();
        });
    });

    it('Rule C: recalculates cycle totalAmount from the remaining live invoices after deleting one', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-c1`;
            const {cycle, invoices} = await seedCycle(tx, ws, 'DRAFT', [
                {roomId: 'r1', grandTotal: 1500, status: 'DRAFT'},
                {roomId: 'r2', grandTotal: 2500, status: 'DRAFT'},
            ]);
            const result = await new InvoicePrismaRepository(asClient(tx)).deleteDraft(invoices[0].id, ws, ACTOR);
            expect(result?.cycleDeleted).toBe(false);
            const after = await tx.billingCycle.findUnique({where: {id: cycle.id}});
            expect(after?.totalAmount.toNumber()).toBe(2500);
            expect(after?.deletedAt).toBeNull();
        });
    });

    it('Rule E: soft-deletes a DRAFT cycle when its last invoice is deleted', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-e1`;
            const {cycle, invoices} = await seedCycle(tx, ws, 'DRAFT', [{roomId: 'r1', grandTotal: 1500, status: 'DRAFT'}]);
            const result = await new InvoicePrismaRepository(asClient(tx)).deleteDraft(invoices[0].id, ws, ACTOR);
            expect(result?.cycleDeleted).toBe(true);
            expect((await tx.billingCycle.findUnique({where: {id: cycle.id}}))?.deletedAt).not.toBeNull();
        });
    });

    it('Rule E: keeps a PUBLISHED cycle when a late-added DRAFT invoice is deleted', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-e2`;
            const {cycle, invoices} = await seedCycle(tx, ws, 'PUBLISHED', [
                {roomId: 'r1', grandTotal: 1000, status: 'PUBLISHED'},
                {roomId: 'r2', grandTotal: 700, status: 'DRAFT'},
            ]);
            const result = await new InvoicePrismaRepository(asClient(tx)).deleteDraft(invoices[1].id, ws, ACTOR);
            expect(result?.cycleDeleted).toBe(false);
            const after = await tx.billingCycle.findUnique({where: {id: cycle.id}});
            expect(after?.deletedAt).toBeNull();
            expect(after?.totalAmount.toNumber()).toBe(1000);
        });
    });

    // --- Rule D ---

    it('Rule D: excludes deleted invoices from findByMonth and detail', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-d1`;
            const {cycle, invoices} = await seedCycle(tx, ws, 'DRAFT', [
                {roomId: 'r1', grandTotal: 100, status: 'DRAFT'},
                {roomId: 'r2', grandTotal: 200, status: 'DRAFT'},
            ]);
            await new InvoicePrismaRepository(asClient(tx)).deleteDraft(invoices[0].id, ws, ACTOR);

            const repo = new BillingCyclePrismaRepository(asClient(tx));
            expect((await repo.findByMonth(ws, 3, 2031))?.invoices?.map((i) => i.roomId)).toEqual(['r2']);
            expect((await repo.detail(cycle.id, ws))?.invoices?.map((i) => i.roomId)).toEqual(['r2']);
        });
    });

    it('Rule D: publish does not touch deleted invoices', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-d2`;
            const {cycle, invoices} = await seedCycle(tx, ws, 'DRAFT', [
                {roomId: 'r1', grandTotal: 100, status: 'DRAFT'},
                {roomId: 'r2', grandTotal: 200, status: 'DRAFT'},
            ]);
            await new InvoicePrismaRepository(asClient(tx)).deleteDraft(invoices[0].id, ws, ACTOR);
            await new BillingCyclePrismaRepository(asClient(tx)).publish(cycle.id, ws, ACTOR);

            expect((await tx.invoice.findUnique({where: {id: invoices[0].id}}))?.status).toBe('DRAFT');
            expect((await tx.invoice.findUnique({where: {id: invoices[1].id}}))?.status).toBe('PUBLISHED');
        });
    });

    // --- Rule H ---

    it('Rule H: findLatestCycleMonthInPeriod ignores draft-only cycles', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-h1`;
            await seedCycle(tx, ws, 'DRAFT', [{roomId: 'r1', grandTotal: 100, status: 'DRAFT'}]);
            const repo = new BillingCyclePrismaRepository(asClient(tx));
            expect(await repo.findLatestCycleMonthInPeriod(ws, '2031-01', '2031-12')).toBeNull();
            expect(await repo.isMonthLocked(ws, 3, 2031)).toBe(false);
        });
    });

    it('Rule H: a DRAFT cycle with an individually published invoice locks the month', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-h2`;
            await seedCycle(tx, ws, 'DRAFT', [
                {roomId: 'r1', grandTotal: 100, status: 'DRAFT'},
                {roomId: 'r2', grandTotal: 100, status: 'PUBLISHED'},
            ]);
            const repo = new BillingCyclePrismaRepository(asClient(tx));
            expect(await repo.findLatestCycleMonthInPeriod(ws, '2031-01', '2031-12')).toBe('2031-03');
            expect(await repo.isMonthLocked(ws, 3, 2031)).toBe(true);
        });
    });

    it('Rule H: a PUBLISHED cycle locks the month', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-h3`;
            await seedCycle(tx, ws, 'PUBLISHED', [{roomId: 'r1', grandTotal: 100, status: 'PUBLISHED'}], 4);
            await seedCycle(tx, ws, 'DRAFT', [{roomId: 'r1', grandTotal: 100, status: 'DRAFT'}], 5);
            const repo = new BillingCyclePrismaRepository(asClient(tx));
            expect(await repo.findLatestCycleMonthInPeriod(ws, '2031-01', '2031-12')).toBe('2031-04');
            expect(await repo.isMonthLocked(ws, 4, 2031)).toBe(true);
            expect(await repo.isMonthLocked(ws, 5, 2031)).toBe(false);
        });
    });

    it('Rule B: a deleted cycle does not lock its month', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-h4`;
            const {cycle} = await seedCycle(tx, ws, 'PUBLISHED', [{roomId: 'r1', grandTotal: 100, status: 'PUBLISHED'}], 6);
            await tx.billingCycle.update({where: {id: cycle.id}, data: {deletedAt: new Date()}});
            expect(await new BillingCyclePrismaRepository(asClient(tx)).isMonthLocked(ws, 6, 2031)).toBe(false);
        });
    });
});
