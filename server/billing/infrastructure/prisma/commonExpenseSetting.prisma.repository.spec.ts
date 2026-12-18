import {describe, it, expect, vi} from 'vitest';
import {PrismaClient} from '@/server/share/libs/prisma';
import {CommonExpenseSettingPrismaRepository} from './commonExpenseSetting.prisma.repository';

const makePrisma = () => ({
    commonExpenseSetting: {findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn()},
}) as unknown as PrismaClient;

describe('CommonExpenseSettingPrismaRepository', () => {
    it('treats a workspace without a row as collecting common expenses', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.commonExpenseSetting.findUnique).mockResolvedValueOnce(null);

        await expect(new CommonExpenseSettingPrismaRepository(prisma).isNotCollected('ws-1')).resolves.toBe(false);
    });

    it('upserts the row when marking not-collected', async () => {
        const prisma = makePrisma();

        await new CommonExpenseSettingPrismaRepository(prisma).setNotCollected('ws-1', true, 'actor-1');

        expect(prisma.commonExpenseSetting.upsert).toHaveBeenCalledWith({
            where: {workSpaceId: 'ws-1'},
            update: {notCollected: true, updatedBy: 'actor-1'},
            create: {workSpaceId: 'ws-1', notCollected: true, updatedBy: 'actor-1'},
        });
    });

    it('clears the flag without creating a row for workspaces that never set it', async () => {
        const prisma = makePrisma();

        await new CommonExpenseSettingPrismaRepository(prisma).setNotCollected('ws-1', false);

        expect(prisma.commonExpenseSetting.upsert).not.toHaveBeenCalled();
        expect(prisma.commonExpenseSetting.updateMany).toHaveBeenCalledWith({
            where: {workSpaceId: 'ws-1', notCollected: true},
            data: {notCollected: false, updatedBy: null},
        });
    });
});
