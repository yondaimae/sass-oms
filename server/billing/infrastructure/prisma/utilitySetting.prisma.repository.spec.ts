import {describe, it, expect, vi, beforeEach} from 'vitest';
import {expectPlainScope} from './plainScope.testing';
import {UtilitySettingPrismaRepository} from './utilitySetting.prisma.repository';
import {Prisma, PrismaClient, UtilitySetting} from '@/server/share/libs/prisma';
import {UtilitySettingEntity} from '@/server/billing/domain/entities/utilitySetting.entity';

const makeDecimal = (value: number) => new Prisma.Decimal(value);

const makePrisma = () =>
    ({
        utilitySetting: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
            count: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn(),
        },
        $transaction: vi.fn(),
    }) as unknown as PrismaClient;

const WORKSPACE_ID = 'ws-1';
const OLD_ID = 'util-old-1';
const NEW_ID = 'util-new-1';

const mockExisting: UtilitySetting = {
    id: OLD_ID,
    workSpaceId: WORKSPACE_ID,
    type: 'ELECTRIC',
    unitPrice: makeDecimal(7),
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    effectiveFromCycle: null,
    actorId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
};

const updateCommand = (isActive = true) =>
    UtilitySettingEntity.create({
        id: OLD_ID,
        workSpaceId: WORKSPACE_ID,
        type: 'ELECTRIC',
        unitPrice: 8,
        isActive,
        reason: 'เริ่มใช้เดือนถัดไป (11/2026)',
        effectiveFromCycle: 202611,
        actorId: 'actor-1',
    });

// อัตรามีเดือนที่เริ่มมีผล — docs/fix/billing/rate-change-flow.md
describe('UtilitySettingPrismaRepository.findForCycle', () => {
    it('Rule B: picks the newest row that starts on or before the month', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.utilitySetting.findFirst).mockResolvedValueOnce(mockExisting);

        await new UtilitySettingPrismaRepository(prisma).findForCycle(WORKSPACE_ID, 'ELECTRIC', 10, 2026);

        expect(prisma.utilitySetting.findFirst).toHaveBeenCalledWith({
            where: {
                workSpaceId: WORKSPACE_ID,
                type: 'ELECTRIC',
                deletedAt: null,
                OR: [{effectiveFromCycle: null}, {effectiveFromCycle: {lte: 202610}}],
            },
            orderBy: {createdAt: 'desc'},
        });
    });

    it('Rule B: treats a switched-off rate as not configured', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.utilitySetting.findFirst).mockResolvedValueOnce({...mockExisting, isActive: false});

        expect(await new UtilitySettingPrismaRepository(prisma).findForCycle(WORKSPACE_ID, 'ELECTRIC', 10, 2026)).toBeNull();
    });
});

describe('UtilitySettingPrismaRepository.findChainHead', () => {
    it('returns the newest live row of the type, switched off or not', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.utilitySetting.findFirst).mockResolvedValueOnce({...mockExisting, isActive: false});

        const head = await new UtilitySettingPrismaRepository(prisma).findChainHead(WORKSPACE_ID, 'ELECTRIC');

        expect(head?.isActive).toBe(false);
        expect(prisma.utilitySetting.findFirst).toHaveBeenCalledWith({
            where: {workSpaceId: WORKSPACE_ID, type: 'ELECTRIC', deletedAt: null},
            orderBy: {createdAt: 'desc'},
        });
    });
});

describe('UtilitySettingPrismaRepository.update', () => {
    let prisma: PrismaClient;
    let repo: UtilitySettingPrismaRepository;

    beforeEach(() => {
        prisma = makePrisma();
        repo = new UtilitySettingPrismaRepository(prisma);
    });

    it('returns null when the row does not exist', async () => {
        vi.mocked(prisma.utilitySetting.findFirst).mockResolvedValueOnce(null);

        expect(await repo.update(updateCommand())).toBeNull();
        expect(prisma.utilitySetting.create).not.toHaveBeenCalled();
    });

    it('returns null when the row was already superseded by a newer version', async () => {
        vi.mocked(prisma.utilitySetting.findFirst)
            .mockResolvedValueOnce(mockExisting)
            .mockResolvedValueOnce({id: 'util-newer-1'} as never);

        expect(await repo.update(updateCommand())).toBeNull();
    });

    // Rule B — แถวของ workspace อื่นทำให้แถวของเรา "ถูกแทนที่" ไม่ได้ (docs/fix/billing/adjustment-previous-id-unvalidated.md)
    it('scopes the superseded check to the caller workspace', async () => {
        vi.mocked(prisma.utilitySetting.findFirst)
            .mockResolvedValueOnce(mockExisting)
            .mockResolvedValueOnce({id: 'newer-row'} as never);

        await repo.update(updateCommand());

        expect(prisma.utilitySetting.findFirst).toHaveBeenNthCalledWith(2, {
            where: {referenceId: mockExisting.id, workSpaceId: WORKSPACE_ID, deletedAt: null},
        });
    });

    describe('new version of the current head', () => {
        beforeEach(() => {
            vi.mocked(prisma.utilitySetting.findFirst)
                .mockResolvedValueOnce(mockExisting)
                .mockResolvedValueOnce(null);
            vi.mocked(prisma.utilitySetting.create).mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        });

        it('Rule B: keeps the old row as it is — it is still the rate of the months before the new one starts', async () => {
            await repo.update(updateCommand());

            expect(prisma.utilitySetting.update).not.toHaveBeenCalled();
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });

        it('Rule D: creates a new row linked to the old one with the start month, actor and choice', async () => {
            await repo.update(updateCommand());

            expect(prisma.utilitySetting.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    unitPrice: 8,
                    isActive: true,
                    referenceId: OLD_ID,
                    effectiveFromCycle: 202611,
                    actorId: 'actor-1',
                    reason: 'เริ่มใช้เดือนถัดไป (11/2026)',
                }),
            });
        });
    });

    it('returns null when someone else replaced the same version first (unique index)', async () => {
        vi.mocked(prisma.utilitySetting.findFirst)
            .mockResolvedValueOnce(mockExisting)
            .mockResolvedValueOnce(null);
        vi.mocked(prisma.utilitySetting.create).mockRejectedValueOnce(
            new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {code: 'P2002', clientVersion: 'test'}),
        );

        expect(await repo.update(updateCommand())).toBeNull();
    });
});

describe('UtilitySettingPrismaRepository.softDelete', () => {
    it('Rule B: deletes the whole chain of the type so an older row never becomes a rate again', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.utilitySetting.findFirst).mockResolvedValueOnce(mockExisting);
        vi.mocked(prisma.utilitySetting.updateMany).mockResolvedValueOnce({count: 3});

        await new UtilitySettingPrismaRepository(prisma).softDelete(OLD_ID, WORKSPACE_ID);

        expect(prisma.utilitySetting.updateMany).toHaveBeenCalledWith({
            where: {workSpaceId: WORKSPACE_ID, type: 'ELECTRIC', deletedAt: null},
            data: {deletedAt: expect.any(Date)},
        });
    });
});

describe('UtilitySettingPrismaRepository.list', () => {
    it('excludes rows that have been superseded', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.utilitySetting.findMany)
            .mockResolvedValueOnce([{referenceId: OLD_ID}] as never)
            .mockResolvedValueOnce([]);
        vi.mocked(prisma.utilitySetting.count).mockResolvedValueOnce(0);

        await new UtilitySettingPrismaRepository(prisma).list({skip: 0, take: 50, filter: {workSpaceId: WORKSPACE_ID}} as never);

        expect(prisma.utilitySetting.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        }));
    });
});

// phase 5a — docs/fix/architecture/phase5a-billing-workspace-boundary.md
describe('UtilitySettingPrismaRepository — workspace as a plain column', () => {
    it('Rule A: stores the workspace as a plain column on create and on a new version', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.utilitySetting.create).mockResolvedValue({...mockExisting, id: NEW_ID});
        const repo = new UtilitySettingPrismaRepository(prisma);

        await repo.create(updateCommand());
        expectPlainScope(vi.mocked(prisma.utilitySetting.create).mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID});

        vi.mocked(prisma.utilitySetting.findFirst).mockResolvedValueOnce(mockExisting).mockResolvedValueOnce(null);
        await repo.update(updateCommand());
        expectPlainScope(vi.mocked(prisma.utilitySetting.create).mock.calls[1][0].data, {workSpaceId: WORKSPACE_ID});
    });
});
