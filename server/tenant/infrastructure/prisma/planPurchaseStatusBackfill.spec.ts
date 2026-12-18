import {describe, it, expect, vi} from 'vitest';
import {backfillPlanPurchaseStatus} from './planPurchaseStatusBackfill';
import {PrismaClient} from '@/server/share/libs/prisma';

const makeClient = (legacyRows: {id: string; planId: string}[], plans: {id: string; billingPeriodDays: number}[]) => {
    const findMany = vi.fn().mockResolvedValue(legacyRows);
    const updateMany = vi.fn().mockImplementation(async ({where}: {where: {id: {in: string[]}}}) => ({count: where.id.in.length}));
    const planFindMany = vi.fn().mockResolvedValue(plans);
    const client = {tenantPlanPurchase: {findMany, updateMany}, plan: {findMany: planFindMany}} as unknown as PrismaClient;
    return {client, findMany, updateMany, planFindMany};
};

describe('backfillPlanPurchaseStatus()', () => {
    it('only targets legacy rows: still PENDING by default, no workspace, never reviewed, not deleted', async () => {
        const {client, findMany} = makeClient([], []);
        await backfillPlanPurchaseStatus(client);
        expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: {workSpaceId: null, status: 'PENDING', reviewedBy: null, deletedAt: null},
        }));
    });

    it('turns legacy purchases (which activated the plan immediately) into APPROVED rows in the old slips bucket with the plan period', async () => {
        const {client, updateMany} = makeClient(
            [{id: 'a', planId: 'Basic'}, {id: 'b', planId: 'Basic'}, {id: 'c', planId: 'Starter'}],
            [{id: 'Basic', billingPeriodDays: 30}, {id: 'Starter', billingPeriodDays: 365}],
        );

        const result = await backfillPlanPurchaseStatus(client);

        expect(result).toEqual({updated: 3});
        expect(updateMany).toHaveBeenCalledTimes(2); // 1 ครั้งต่อ plan ไม่ใช่ 1 ครั้งต่อแถว
        expect(updateMany).toHaveBeenCalledWith({
            where: {id: {in: ['a', 'b']}, status: 'PENDING', workSpaceId: null},
            data: {status: 'APPROVED', slipBucket: 'slips', billingPeriodDays: 30},
        });
        expect(updateMany).toHaveBeenCalledWith({
            where: {id: {in: ['c']}, status: 'PENDING', workSpaceId: null},
            data: {status: 'APPROVED', slipBucket: 'slips', billingPeriodDays: 365},
        });
    });

    it('is idempotent: with nothing left to migrate it writes nothing', async () => {
        const {client, updateMany, planFindMany} = makeClient([], []);
        expect(await backfillPlanPurchaseStatus(client)).toEqual({updated: 0});
        expect(updateMany).not.toHaveBeenCalled();
        expect(planFindMany).not.toHaveBeenCalled();
    });

    it('leaves a legacy row alone (rather than guessing its period) when its plan no longer exists', async () => {
        const {client, updateMany} = makeClient([{id: 'a', planId: 'Gone'}], []);
        expect(await backfillPlanPurchaseStatus(client)).toEqual({updated: 0});
        expect(updateMany).not.toHaveBeenCalled();
    });
});
