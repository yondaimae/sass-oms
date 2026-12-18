import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {TenantExpiryReminderPrismaRepository} from './tenantExpiryReminder.prisma.repository';

// Integration: ยิง dev DB จริง (DATABASE_URL) — ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล
// B5 — docs/feature/tenant/plan-expiry-reminder-email.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const at = (days: number) => new Date(NOW + days * DAY);
const FROM = at(-4);
const TO = at(3);

const addTenant = (tx: ITransactionClient, data: { status: 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED'; trialEndsAt?: Date; currentPeriodEnd?: Date; deletedAt?: Date }) =>
    tx.tenant.create({data: {name: 'itest-expiry', planId: 'FreeTrial', ...data}});

describe.skipIf(!process.env.DATABASE_URL)('TenantExpiryReminderPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule F: claims the same (tenant, stage, periodEnd) only once across runs', async () => {
        await inRolledBackTransaction(async (tx) => {
            const tenant = await addTenant(tx, {status: 'TRIALING', trialEndsAt: at(2)});
            const repo = new TenantExpiryReminderPrismaRepository(tx);
            const key = {tenantId: tenant.id, stage: 'ENDING_SOON' as const, periodEnd: tenant.trialEndsAt!};

            expect(await repo.claim([key])).toEqual([key]);
            expect(await repo.claim([key])).toEqual([]); // รันซ้ำ = ไม่ได้จองใหม่ = ไม่ส่งซ้ำ
            // stage อื่น / รอบใหม่หลังต่ออายุ ยังจองได้
            const ended = {...key, stage: 'ENDED' as const};
            const renewed = {...key, periodEnd: at(30)};
            expect(await repo.claim([key, ended, renewed])).toEqual(expect.arrayContaining([ended, renewed]));
            expect(await tx.tenantExpiryReminder.count({where: {tenantId: tenant.id}})).toBe(3);
        });
    });

    it('Rule H: returns only live trials and paid plans whose period ends within the window', async () => {
        await inRolledBackTransaction(async (tx) => {
            const inTrial = await addTenant(tx, {status: 'TRIALING', trialEndsAt: at(2)});
            const inPaid = await addTenant(tx, {status: 'ACTIVE', currentPeriodEnd: at(-1)});
            const inPastDue = await addTenant(tx, {status: 'PAST_DUE', currentPeriodEnd: at(-3)});
            const longAgo = await addTenant(tx, {status: 'TRIALING', trialEndsAt: at(-30)});
            const farAhead = await addTenant(tx, {status: 'ACTIVE', currentPeriodEnd: at(20)});
            const canceled = await addTenant(tx, {status: 'CANCELED', currentPeriodEnd: at(1)});
            const deleted = await addTenant(tx, {status: 'TRIALING', trialEndsAt: at(1), deletedAt: new Date()});
            const noEnd = await addTenant(tx, {status: 'ACTIVE'});

            const found = await new TenantExpiryReminderPrismaRepository(tx).findCandidates(FROM, TO);
            const ids = found.map((c) => c.tenantId);
            expect(ids).toEqual(expect.arrayContaining([inTrial.id, inPaid.id, inPastDue.id]));
            for (const excluded of [longAgo, farAhead, canceled, deleted, noEnd]) {
                expect(ids).not.toContain(excluded.id);
            }
            expect(found.find((c) => c.tenantId === inTrial.id)).toMatchObject({planName: expect.any(String), status: 'TRIALING'});
        });
    });
});
