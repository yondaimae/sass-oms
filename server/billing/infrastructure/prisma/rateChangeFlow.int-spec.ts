import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma, PrismaClient} from '@/server/share/libs/prisma';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {InvoicePrismaRepository} from './invoice.prisma.repository';
import {UtilitySettingPrismaRepository} from './utilitySetting.prisma.repository';
import {UtilitySettingEntity} from '@/server/billing/domain/entities/utilitySetting.entity';
import {UtilitySettingUpdateOrchestrator} from '@/server/billing/applications/utility-setting-update/utilitySettingUpdate.orchestrator';
import {IMeterRateChangeRepository} from '@/server/billing/domain/contracts/meterRateChange.repository';

// เปลี่ยนอัตรากลางเดือน + กันบิลร่างไปถึงผู้เช่า — docs/fix/billing/rate-change-flow.md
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

// ปี 2032 ไกลจากข้อมูล dev
const seedCycle = async (tx: ITransactionClient, workSpaceId: string, status: Status, invoices: { roomId: string; grandTotal: number; status: Status }[], cycleMonth = 3) => {
    const cycle = await tx.billingCycle.create({
        data: {
            workSpaceId,
            startDate: new Date(Date.UTC(2032, cycleMonth - 1, 1)),
            endDate: new Date(Date.UTC(2032, cycleMonth, 1)),
            dueDate: new Date(Date.UTC(2032, cycleMonth, 10)),
            cycleMonth,
            cycleYear: 2032,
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

describe.skipIf(!process.env.DATABASE_URL)('rate change flow (DB)', () => {
    afterAll(() => prisma.$disconnect());

    // --- Rule F ---

    it('Rule F: marking a cycle paid marks only published bills paid', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-f1`;
            const {cycle, invoices: [published, draft]} = await seedCycle(tx, ws, 'PUBLISHED', [
                {roomId: 'r1', grandTotal: 100, status: 'PUBLISHED'},
                {roomId: 'r2', grandTotal: 200, status: 'DRAFT'},
            ]);

            await new BillingCyclePrismaRepository(asClient(tx)).markAllWithStatus(cycle.id, 'PAID', ws, ACTOR);

            expect((await tx.invoice.findUnique({where: {id: published.id}}))?.status).toBe('PAID');
            expect((await tx.invoice.findUnique({where: {id: draft.id}}))?.status).toBe('DRAFT');
        });
    });

    // --- Rule A (billing side) ---

    it('Rule A: finds rooms whose bill of the month is published or paid, ignoring drafts and deleted bills', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-a1`;
            const {invoices: [, , , deleted]} = await seedCycle(tx, ws, 'PUBLISHED', [
                {roomId: 'r1', grandTotal: 100, status: 'PUBLISHED'},
                {roomId: 'r2', grandTotal: 100, status: 'PAID'},
                {roomId: 'r3', grandTotal: 100, status: 'DRAFT'},
                {roomId: 'r4', grandTotal: 100, status: 'PUBLISHED'},
            ]);
            await tx.invoice.update({where: {id: deleted.id}, data: {deletedAt: new Date()}});

            const roomIds = await new InvoicePrismaRepository(tx).findPublishedRoomIds(ws, 3, 2032);

            expect(roomIds.sort()).toEqual(['r1', 'r2']);
        });
    });

    it('Rule A: saves the rate and the repriced readings together or not at all', async () => {
        const ws = `${marker}-a2`;
        const failingMeter: IMeterRateChangeRepository = {
            findLatestReadingCycle: async () => ({cycleMonth: 3, cycleYear: 2032}),
            countRepriceable: async () => ({readingCount: 0, roomCount: 0}),
            repriceReadings: async () => {
                throw new Error('reprice failed');
            },
        };
        // seed กับการเปลี่ยนอัตราอยู่ใน tx เดียวกัน — reprice พัง = rollback ทั้งก้อน ไม่มีแถวไหน commit
        await expect(prisma.$transaction(async (tx) => {
            const head = await tx.utilitySetting.create({
                data: {workSpaceId: ws, type: 'WATER', unitPrice: 8, isActive: true, reason: 'บันทึกประจำเดือน'},
            });
            await new UtilitySettingUpdateOrchestrator(new UtilitySettingPrismaRepository(tx), new InvoicePrismaRepository(tx), failingMeter)
                .execute({id: head.id, type: 'WATER', unitPrice: 7, isActive: true, effectiveFrom: 'LATEST_READING_MONTH'}, ws, ACTOR);
        }, {timeout: 60000})).rejects.toThrow('reprice failed');

        expect(await prisma.utilitySetting.count({where: {workSpaceId: ws}})).toBe(0);
    });

    // --- Rule B: rate of a month ---

    it('Rule B: returns the rate of a month — the latest decision that starts on or before it', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-b1`;
            const repo = new UtilitySettingPrismaRepository(tx);
            const a = await tx.utilitySetting.create({data: {workSpaceId: ws, type: 'WATER', unitPrice: 8, isActive: true, reason: 'r', createdAt: new Date(Date.UTC(2032, 0, 1))}});
            const b = await tx.utilitySetting.create({data: {workSpaceId: ws, type: 'WATER', unitPrice: 7, isActive: true, reason: 'r', referenceId: a.id, effectiveFromCycle: 203204, createdAt: new Date(Date.UTC(2032, 1, 1))}});
            await tx.utilitySetting.create({data: {workSpaceId: ws, type: 'WATER', unitPrice: 9, isActive: true, reason: 'r', referenceId: b.id, effectiveFromCycle: 203203, createdAt: new Date(Date.UTC(2032, 2, 1))}});

            expect((await repo.findForCycle(ws, 'WATER', 2, 2032))?.unitPrice).toBe(8);
            // ตัดสินใจครั้งหลัง (9 เริ่ม 3/2032) ชนะทั้ง 3 และ 4
            expect((await repo.findForCycle(ws, 'WATER', 3, 2032))?.unitPrice).toBe(9);
            expect((await repo.findForCycle(ws, 'WATER', 4, 2032))?.unitPrice).toBe(9);
        });
    });

    it('Rule B: treats a disabled rate as not configured', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-b2`;
            await tx.utilitySetting.create({data: {workSpaceId: ws, type: 'WATER', unitPrice: 8, isActive: false, reason: 'r'}});

            expect(await new UtilitySettingPrismaRepository(tx).findForCycle(ws, 'WATER', 3, 2032)).toBeNull();
        });
    });

    it('Rule B: deleting a rate removes the whole chain', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-b3`;
            const repo = new UtilitySettingPrismaRepository(tx);
            const a = await tx.utilitySetting.create({data: {workSpaceId: ws, type: 'WATER', unitPrice: 8, isActive: true, reason: 'r'}});
            const b = await tx.utilitySetting.create({data: {workSpaceId: ws, type: 'WATER', unitPrice: 7, isActive: true, reason: 'r', referenceId: a.id, effectiveFromCycle: 203204}});

            await repo.softDelete(b.id, ws);

            expect(await repo.findForCycle(ws, 'WATER', 3, 2032)).toBeNull();
            expect(await tx.utilitySetting.count({where: {workSpaceId: ws, deletedAt: null}})).toBe(0);
        });
    });

    it('Rule B: rejects a second change of a version that was already replaced', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-b4`;
            const repo = new UtilitySettingPrismaRepository(tx);
            const a = await tx.utilitySetting.create({data: {workSpaceId: ws, type: 'WATER', unitPrice: 8, isActive: true, reason: 'r'}});
            // อีกคนแทนแถว a ไปก่อน — update ของเราต้องได้ null ไม่ใช่ chain แตกเป็นสองกิ่ง
            await tx.utilitySetting.create({data: {workSpaceId: ws, type: 'WATER', unitPrice: 9, isActive: true, reason: 'r', referenceId: a.id}});

            const result = await repo.update(UtilitySettingEntity.create({id: a.id, workSpaceId: ws, type: 'WATER', unitPrice: 7, isActive: true, effectiveFromCycle: 203204, actorId: ACTOR}));

            expect(result).toBeNull();
            expect(await tx.utilitySetting.count({where: {workSpaceId: ws, referenceId: a.id}})).toBe(1);
        });
    });

    // --- Rule D / H: recreate stale drafts ---

    it('Rule H / A1-8: replaces stale drafts in one transaction, leaving fresh drafts untouched, with events and no inactive rows on the new bill', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-h1`;
            const {cycle, invoices: [stale, fresh]} = await seedCycle(tx, ws, 'DRAFT', [
                {roomId: 'r1', grandTotal: 3280, status: 'DRAFT'},
                {roomId: 'r2', grandTotal: 3000, status: 'DRAFT'},
            ]);
            await tx.invoiceItem.createMany({data: [
                {invoiceId: stale.id, name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true, reason: 'r', actorId: ACTOR},
                {invoiceId: stale.id, name: 'ค่าน้ำ', amount: 80, category: 'UTILITY', sourceId: 'reading-old', isActive: true, reason: 'r', actorId: ACTOR},
                {invoiceId: stale.id, name: 'ค่าขยะ', amount: 200, category: 'COMMON_EXPENSE', sourceId: 'expense-1', isActive: false, reason: 'ลบออกจากบิล', actorId: ACTOR},
            ]});

            const updated = await new BillingCyclePrismaRepository(asClient(tx)).replaceDraftInvoices(cycle.id, ws, [{
                invoiceId: stale.id,
                expected: {roomId: 'r1', grandTotal: 3070, items: [
                    {name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true},
                    {name: 'ค่าน้ำ', amount: 70, category: 'UTILITY', sourceId: 'reading-new', isActive: true},
                ]},
            }], ACTOR);

            expect(updated).not.toBeNull();
            expect((await tx.invoice.findUnique({where: {id: stale.id}}))?.deletedAt).not.toBeNull();
            expect((await tx.invoice.findUnique({where: {id: fresh.id}}))?.deletedAt).toBeNull();

            const replacement = await tx.invoice.findFirstOrThrow({where: {billingCycleId: cycle.id, roomId: 'r1', deletedAt: null}, include: {items: true}});
            expect(replacement.grandTotal.toNumber()).toBe(3070);
            expect(replacement.status).toBe('DRAFT');
            expect(replacement.items.filter((i) => i.isActive).map((i) => i.sourceId).sort()).toEqual(['reading-new', null].sort());
            // บิลร่าง = คำนวณใหม่จากต้นทางเท่านั้น ไม่ยกแถวที่ลบออกจากบิลเก่ามา (docs/fix/billing/draft-removals-and-charge-month.md Rule A1)
            expect(replacement.items.filter((i) => !i.isActive)).toEqual([]);

            const events = await tx.billingCycleEvent.findMany({where: {billingCycleId: cycle.id}});
            expect(events.map((e) => [e.action, e.invoiceId])).toEqual(expect.arrayContaining([
                ['INVOICE_CANCEL', stale.id], ['INVOICE_REGENERATE', replacement.id],
            ]));
            expect(events.every((e) => (e.metadata as { reason?: string })?.reason === 'STALE_DRAFT')).toBe(true);
            expect((await tx.billingCycle.findUniqueOrThrow({where: {id: cycle.id}})).totalAmount.toNumber()).toBe(6070);
        });
    });

    it('Rule H: changes nothing when a stale draft was published in between', async () => {
        await inRolledBackTransaction(async (tx) => {
            const ws = `${marker}-h2`;
            const {cycle, invoices: [published]} = await seedCycle(tx, ws, 'DRAFT', [{roomId: 'r1', grandTotal: 100, status: 'PUBLISHED'}]);

            const result = await new BillingCyclePrismaRepository(asClient(tx)).replaceDraftInvoices(cycle.id, ws, [{
                invoiceId: published.id, expected: {roomId: 'r1', grandTotal: 90, items: []},
            }], ACTOR);

            expect(result).toBeNull();
            expect(await tx.invoice.count({where: {billingCycleId: cycle.id, deletedAt: null}})).toBe(1);
            expect((await tx.invoice.findUniqueOrThrow({where: {id: published.id}})).status).toBe('PUBLISHED');
        });
    });
});
