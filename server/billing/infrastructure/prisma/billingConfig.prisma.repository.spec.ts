import {describe, it, expect, vi, beforeEach} from 'vitest';
import {expectPlainScope} from './plainScope.testing';
import {BillingConfigPrismaRepository} from './billingConfig.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';
import {BillingConfigEntity} from '@/server/billing/domain/entities/billingConfig.entity';

const makePrisma = () =>
    ({
        billingConfig: {
            findFirst: vi.fn(),
            update: vi.fn(),
        },
    }) as unknown as PrismaClient;

const WORKSPACE_ID = 'ws-1';
const OTHER_WORKSPACE_ID = 'ws-2';
const CONFIG_ID = 'config-1';

const mockExisting = {
    id: CONFIG_ID,
    workspaceId: WORKSPACE_ID,
    cutoffDay: 25,
    invoiceOrientation: 'PORTRAIT' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
};

describe('BillingConfigPrismaRepository.update', () => {
    let prisma: PrismaClient;
    let repo: BillingConfigPrismaRepository;

    beforeEach(() => {
        prisma = makePrisma();
        repo = new BillingConfigPrismaRepository(prisma);
    });

    it('returns null without writing when the config does not belong to workSpaceId (cross-tenant guard)', async () => {
        vi.mocked(prisma.billingConfig.findFirst).mockResolvedValueOnce(null);

        const command = BillingConfigEntity.create({id: CONFIG_ID, workSpaceId: OTHER_WORKSPACE_ID, cutoffDay: 28});
        const result = await repo.update(command);

        expect(result).toBeNull();
        expect(prisma.billingConfig.update).not.toHaveBeenCalled();
    });

    it('scopes the ownership check by id and workspaceId together', async () => {
        vi.mocked(prisma.billingConfig.findFirst).mockResolvedValueOnce(null);

        const command = BillingConfigEntity.create({id: CONFIG_ID, workSpaceId: OTHER_WORKSPACE_ID, cutoffDay: 28});
        await repo.update(command);

        expect(prisma.billingConfig.findFirst).toHaveBeenCalledWith({
            where: {id: CONFIG_ID, workspaceId: OTHER_WORKSPACE_ID, deletedAt: null},
        });
    });

    it('updates when the config belongs to the given workSpaceId', async () => {
        vi.mocked(prisma.billingConfig.findFirst).mockResolvedValueOnce(mockExisting);
        vi.mocked(prisma.billingConfig.update).mockResolvedValueOnce({...mockExisting, cutoffDay: 28});

        const command = BillingConfigEntity.create({id: CONFIG_ID, workSpaceId: WORKSPACE_ID, cutoffDay: 28});
        const result = await repo.update(command);

        expect(result?.cutoffDay).toBe(28);
        expect(prisma.billingConfig.update).toHaveBeenCalledWith(expect.objectContaining({where: {id: CONFIG_ID}}));
    });
});

describe('BillingConfigPrismaRepository.softDelete', () => {
    let prisma: PrismaClient;
    let repo: BillingConfigPrismaRepository;

    beforeEach(() => {
        prisma = makePrisma();
        repo = new BillingConfigPrismaRepository(prisma);
    });

    it('returns null without writing when the config does not belong to workSpaceId (cross-tenant guard)', async () => {
        vi.mocked(prisma.billingConfig.findFirst).mockResolvedValueOnce(null);

        const result = await repo.softDelete(CONFIG_ID, OTHER_WORKSPACE_ID);

        expect(result).toBeNull();
        expect(prisma.billingConfig.update).not.toHaveBeenCalled();
    });

    it('scopes the ownership check by id and workspaceId together', async () => {
        vi.mocked(prisma.billingConfig.findFirst).mockResolvedValueOnce(null);

        await repo.softDelete(CONFIG_ID, OTHER_WORKSPACE_ID);

        expect(prisma.billingConfig.findFirst).toHaveBeenCalledWith({
            where: {id: CONFIG_ID, workspaceId: OTHER_WORKSPACE_ID, deletedAt: null},
        });
    });

    it('soft deletes when the config belongs to the given workSpaceId', async () => {
        vi.mocked(prisma.billingConfig.findFirst).mockResolvedValueOnce(mockExisting);
        vi.mocked(prisma.billingConfig.update).mockResolvedValueOnce({...mockExisting, deletedAt: new Date()});

        const result = await repo.softDelete(CONFIG_ID, WORKSPACE_ID);

        expect(result).not.toBeNull();
        expect(prisma.billingConfig.update).toHaveBeenCalledWith({
            where: {id: CONFIG_ID},
            data: {deletedAt: expect.any(Date)},
        });
    });
});

describe('BillingConfigPrismaRepository.findByWorkSpaceId', () => {
    let prisma: PrismaClient;
    let repo: BillingConfigPrismaRepository;

    beforeEach(() => {
        prisma = ({billingConfig: {findFirst: vi.fn()}}) as unknown as PrismaClient;
        repo = new BillingConfigPrismaRepository(prisma);
    });

    // Rule A
    it('defaults invoiceOrientation to PORTRAIT when no billing config row exists for the workspace', async () => {
        vi.mocked(prisma.billingConfig.findFirst).mockResolvedValueOnce(null);

        const result = await repo.findByWorkSpaceId(OTHER_WORKSPACE_ID);

        expect(result).toEqual({cutOffDay: 0, invoiceOrientation: 'PORTRAIT'});
    });

    it('returns the workspace saved invoiceOrientation when a config row exists', async () => {
        vi.mocked(prisma.billingConfig.findFirst).mockResolvedValueOnce({...mockExisting, invoiceOrientation: 'LANDSCAPE'});

        const result = await repo.findByWorkSpaceId(WORKSPACE_ID);

        expect(result).toEqual({cutOffDay: 25, invoiceOrientation: 'LANDSCAPE'});
    });
});

// phase 5a — docs/fix/architecture/phase5a-billing-workspace-boundary.md
describe('BillingConfigPrismaRepository — workspace as a plain column', () => {
    it('Rule A: stores the workspace as a plain column on create and update', async () => {
        const prisma = makePrisma() as any;
        prisma.billingConfig.create = vi.fn().mockResolvedValue(mockExisting);
        prisma.billingConfig.update.mockResolvedValue(mockExisting);
        const repo = new BillingConfigPrismaRepository(prisma);
        const command = BillingConfigEntity.create({id: CONFIG_ID, workSpaceId: WORKSPACE_ID, cutoffDay: 28});

        await repo.create(command);
        expectPlainScope(prisma.billingConfig.create.mock.calls[0][0].data, {workspaceId: WORKSPACE_ID});

        prisma.billingConfig.findFirst.mockResolvedValueOnce(mockExisting);
        await repo.update(command);
        expectPlainScope(prisma.billingConfig.update.mock.calls[0][0].data, {workspaceId: WORKSPACE_ID});
    });
});
