import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {PaymentSetupSettingPrismaRepository} from './paymentSetupSetting.prisma.repository';

// K9-1 — ยิง dev DB จริง (DATABASE_URL) ใน transaction ที่ rollback ทุกข้อ — docs/keen/k9-onboarding-skip-payment-plan.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

describe.skipIf(!process.env.DATABASE_URL)('PaymentSetupSettingPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule E1: a workspace without a row is not skipped (existing dorms need no backfill)', async () => {
        await inRolledBackTransaction(async (tx) => {
            expect(await new PaymentSetupSettingPrismaRepository(tx).isSkipped(`itest-${randomUUID()}`)).toBe(false);
        });
    });

    it('Rule A1: markSkipped makes the workspace skipped and records the actor', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PaymentSetupSettingPrismaRepository(tx);
            const workSpaceId = `itest-${randomUUID()}`;
            const actorId = randomUUID();

            await repo.markSkipped(workSpaceId, actorId);

            expect(await repo.isSkipped(workSpaceId)).toBe(true);
            const row = await tx.paymentSetupSetting.findUniqueOrThrow({where: {workSpaceId}});
            expect(row.skippedBy).toBe(actorId);
            expect(row.skippedAt).toBeInstanceOf(Date);
        });
    });

    it('Rule A5: skipping twice keeps the first skippedAt and first actor', async () => {
        await inRolledBackTransaction(async (tx) => {
            const repo = new PaymentSetupSettingPrismaRepository(tx);
            const workSpaceId = `itest-${randomUUID()}`;
            const firstActor = randomUUID();

            await repo.markSkipped(workSpaceId, firstActor);
            const first = await tx.paymentSetupSetting.findUniqueOrThrow({where: {workSpaceId}});
            await repo.markSkipped(workSpaceId, randomUUID());
            const second = await tx.paymentSetupSetting.findUniqueOrThrow({where: {workSpaceId}});

            expect(second.skippedAt?.getTime()).toBe(first.skippedAt?.getTime());
            expect(second.skippedBy).toBe(firstActor);
        });
    });
});
