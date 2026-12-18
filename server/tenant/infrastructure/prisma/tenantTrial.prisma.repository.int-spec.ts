import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {TenantTrialPrismaRepository} from './tenantTrial.prisma.repository';

// Integration: ยิง dev DB จริง — rollback ทุกข้อ — C2 docs/feature/auth/email-confirmation-and-trial-block.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const NOW = new Date('2026-10-06T03:00:00.000Z');
const LATER = new Date('2026-11-01T00:00:00.000Z');

const addTenantWithWorkspace = async (tx: ITransactionClient, status: 'TRIALING' | 'ACTIVE' | 'PAST_DUE') => {
    const tenant = await tx.tenant.create({data: {name: 'itest-trial', planId: 'FreeTrial', status, trialEndsAt: LATER, currentPeriodEnd: status === 'TRIALING' ? null : LATER}});
    const workspace = await tx.workSpaces.create({data: {name: 'itest-trial', tenantId: tenant.id}});
    return {tenant, workspace};
};

describe.skipIf(!process.env.DATABASE_URL)('TenantTrialPrismaRepository (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule K: ends the trial of a trialing tenant now', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {tenant, workspace} = await addTenantWithWorkspace(tx, 'TRIALING');
            expect(await new TenantTrialPrismaRepository(tx).endTrialByWorkSpaceId(workspace.id, NOW)).toBe(true);
            expect(await tx.tenant.findUnique({where: {id: tenant.id}, select: {status: true, trialEndsAt: true}}))
                .toEqual({status: 'EXPIRED', trialEndsAt: NOW});
        });
    });

    it('Rule K: does not touch a paying tenant or other tenants', async () => {
        await inRolledBackTransaction(async (tx) => {
            const paying = await addTenantWithWorkspace(tx, 'ACTIVE');
            const other = await addTenantWithWorkspace(tx, 'TRIALING');
            expect(await new TenantTrialPrismaRepository(tx).endTrialByWorkSpaceId(paying.workspace.id, NOW)).toBe(false);
            expect((await tx.tenant.findUnique({where: {id: paying.tenant.id}}))?.status).toBe('ACTIVE');
            expect((await tx.tenant.findUnique({where: {id: other.tenant.id}}))?.status).toBe('TRIALING');
        });
    });

    it('returns false for an unknown or deleted workspace', async () => {
        await inRolledBackTransaction(async (tx) => {
            expect(await new TenantTrialPrismaRepository(tx).endTrialByWorkSpaceId('no-such-workspace', NOW)).toBe(false);
        });
    });
});
