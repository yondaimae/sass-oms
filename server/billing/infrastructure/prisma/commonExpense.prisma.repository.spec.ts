import {describe, it, expect, vi, beforeEach} from 'vitest';
import {expectPlainScope} from './plainScope.testing';
import {CommonExpensePrismaRepository} from './commonExpense.prisma.repository';
import {Prisma, PrismaClient, CommonExpense} from '@/server/share/libs/prisma';
import {CommonExpenseEntity} from '@/server/billing/domain/entities/commonExpense.entity';

const makeDecimal = (value: number) => new Prisma.Decimal(value);

const makeTx = () => ({
    commonExpense: {
        update: vi.fn(),
        create: vi.fn(),
    },
});

type Tx = ReturnType<typeof makeTx>;

const makePrisma = (tx: Tx) =>
    ({
        commonExpense: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
            count: vi.fn(),
            update: vi.fn(),
            updateMany: vi.fn(),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: Tx) => Promise<unknown>) => fn(tx)),
    }) as unknown as PrismaClient;

const WORKSPACE_ID = 'ws-1';
const OLD_ID = 'expense-old-1';
const NEW_ID = 'expense-new-1';

const mockExisting: CommonExpense = {
    id: OLD_ID,
    workSpaceId: WORKSPACE_ID,
    name: 'ค่าเก็บขยะ',
    amount: makeDecimal(100),
    method: 'FIXED' as const,
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
};

const updateCommand = () =>
    CommonExpenseEntity.create({
        id: OLD_ID,
        workSpaceId: WORKSPACE_ID,
        name: 'ค่าเก็บขยะ',
        amount: 150,
        method: 'FIXED',
        isActive: true,
    });

describe('CommonExpensePrismaRepository.update', () => {
    let tx: Tx;
    let prisma: PrismaClient;
    let repo: CommonExpensePrismaRepository;

    beforeEach(() => {
        tx = makeTx();
        prisma = makePrisma(tx);
        repo = new CommonExpensePrismaRepository(prisma);
    });

    it('returns null when the row does not exist', async () => {
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce(null);

        const result = await repo.update(updateCommand());

        expect(result).toBeNull();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('returns null when the row was already superseded by a newer version', async () => {
        vi.mocked(prisma.commonExpense.findFirst)
            .mockResolvedValueOnce(mockExisting) // existing lookup by id
            .mockResolvedValueOnce({id: 'expense-newer-1'} as any); // supersededBy check

        const result = await repo.update(updateCommand());

        expect(result).toBeNull();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    // Rule B — แถวของ workspace อื่นทำให้แถวของเรา "ถูกแทนที่" ไม่ได้ (docs/fix/billing/adjustment-previous-id-unvalidated.md)
    it('scopes the superseded check to the caller workspace', async () => {
        vi.mocked(prisma.commonExpense.findFirst)
            .mockResolvedValueOnce(mockExisting)
            .mockResolvedValueOnce({id: 'newer-row'} as any);

        await repo.update(updateCommand());

        expect(prisma.commonExpense.findFirst).toHaveBeenNthCalledWith(2, {
            where: {referenceId: mockExisting.id, workSpaceId: WORKSPACE_ID, deletedAt: null},
        });
    });

    describe('soft-replace — legitimate edit of the current head', () => {
        beforeEach(() => {
            vi.mocked(prisma.commonExpense.findFirst)
                .mockResolvedValueOnce(mockExisting) // existing lookup by id
                .mockResolvedValueOnce(null); // supersededBy check — nothing references it yet
            tx.commonExpense.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        });

        it('deactivates the old row without touching reason/referenceId', async () => {
            await repo.update(updateCommand());

            expect(tx.commonExpense.update).toHaveBeenCalledWith({
                where: {id: OLD_ID},
                data: {isActive: false},
            });
        });

        it('creates a new row with reason=แก้ไขข้อมูล and referenceId pointing to the old row', async () => {
            await repo.update(updateCommand());

            expect(tx.commonExpense.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    name: 'ค่าเก็บขยะ',
                    amount: 150,
                    reason: 'แก้ไขข้อมูล',
                    referenceId: OLD_ID,
                }),
            });
            const callArg = tx.commonExpense.create.mock.calls[0][0];
            expect(callArg.data.id).toBeUndefined();
        });

        it('deactivates the old row before creating the new one', async () => {
            await repo.update(updateCommand());

            const updateOrder = tx.commonExpense.update.mock.invocationCallOrder[0];
            const createOrder = tx.commonExpense.create.mock.invocationCallOrder[0];
            expect(updateOrder).toBeLessThan(createOrder);
        });

        it('uses the submitted isActive value on the new row instead of forcing true', async () => {
            const toggledOff = CommonExpenseEntity.create({
                id: OLD_ID,
                workSpaceId: WORKSPACE_ID,
                name: 'ค่าเก็บขยะ',
                amount: 150,
                method: 'FIXED',
                isActive: false,
            });

            await repo.update(toggledOff);

            expect(tx.commonExpense.create).toHaveBeenCalledWith({
                data: expect.objectContaining({isActive: false}),
            });
        });
    });
});

describe('CommonExpensePrismaRepository.findByName', () => {
    it('returns null when no row matches', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce(null);

        const repo = new CommonExpensePrismaRepository(prisma);
        const result = await repo.findByName('ค่าเก็บขยะ', WORKSPACE_ID);

        expect(result).toBeNull();
    });

    it('excludes rows superseded by a newer version from the match', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findMany).mockResolvedValueOnce([{referenceId: OLD_ID}] as any);
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce(null);

        const repo = new CommonExpensePrismaRepository(prisma);
        await repo.findByName('ค่าเก็บขยะ', WORKSPACE_ID);

        expect(prisma.commonExpense.findFirst).toHaveBeenCalledWith({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        });
    });

    it('also excludes excludeId (self) when provided, for update-time checks', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce(null);

        const repo = new CommonExpensePrismaRepository(prisma);
        await repo.findByName('ค่าเก็บขยะ', WORKSPACE_ID, OLD_ID);

        expect(prisma.commonExpense.findFirst).toHaveBeenCalledWith({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        });
    });

    it('returns the matching entity when a name collides', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce(mockExisting);

        const repo = new CommonExpensePrismaRepository(prisma);
        const result = await repo.findByName('ค่าเก็บขยะ', WORKSPACE_ID);

        expect(result?.id).toBe(OLD_ID);
    });
});

describe('CommonExpensePrismaRepository.list', () => {
    it('excludes rows that have been superseded (referenced by another row)', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findMany)
            .mockResolvedValueOnce([{referenceId: OLD_ID}] as any) // referencedIds lookup
            .mockResolvedValueOnce([]); // actual list data
        vi.mocked(prisma.commonExpense.count).mockResolvedValueOnce(0);

        const repo = new CommonExpensePrismaRepository(prisma);
        await repo.list({skip: 0, take: 50, filter: {workSpaceId: WORKSPACE_ID}} as any);

        expect(prisma.commonExpense.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        }));
    });
});

describe('CommonExpensePrismaRepository.softDelete', () => {
    it('returns null without writing when the row does not belong to workSpaceId (cross-tenant guard)', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce(null);

        const repo = new CommonExpensePrismaRepository(prisma);
        const result = await repo.softDelete(OLD_ID, 'ws-other');

        expect(result).toBeNull();
        expect(prisma.commonExpense.update).not.toHaveBeenCalled();
    });

    it('scopes the ownership check by id and workSpaceId together', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce(null);

        const repo = new CommonExpensePrismaRepository(prisma);
        await repo.softDelete(OLD_ID, 'ws-other');

        expect(prisma.commonExpense.findFirst).toHaveBeenCalledWith({
            where: {id: OLD_ID, workSpaceId: 'ws-other', deletedAt: null},
        });
    });

    it('soft deletes when the row belongs to the given workSpaceId', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce(mockExisting);
        vi.mocked(prisma.commonExpense.findMany).mockResolvedValueOnce([{id: OLD_ID, referenceId: null}] as any);

        const repo = new CommonExpensePrismaRepository(prisma);
        const result = await repo.softDelete(OLD_ID, WORKSPACE_ID);

        expect(result).not.toBeNull();
        expect(prisma.commonExpense.updateMany).toHaveBeenCalledWith({
            where: {id: {in: [OLD_ID]}, workSpaceId: WORKSPACE_ID, deletedAt: null},
            data: {deletedAt: expect.any(Date)},
        });
    });

    it('soft deletes the whole edit chain, scoped to the workspace', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.commonExpense.findFirst).mockResolvedValueOnce({...mockExisting, id: NEW_ID, referenceId: OLD_ID});
        vi.mocked(prisma.commonExpense.findMany).mockResolvedValueOnce([
            {id: OLD_ID, referenceId: null},
            {id: NEW_ID, referenceId: OLD_ID},
            {id: 'other-expense', referenceId: null},
        ] as any);

        const repo = new CommonExpensePrismaRepository(prisma);
        await repo.softDelete(NEW_ID, WORKSPACE_ID);

        expect(prisma.commonExpense.findMany).toHaveBeenCalledWith({
            where: {workSpaceId: WORKSPACE_ID, deletedAt: null},
            select: {id: true, referenceId: true},
        });
        expect(prisma.commonExpense.updateMany).toHaveBeenCalledWith({
            where: {id: {in: [NEW_ID, OLD_ID]}, workSpaceId: WORKSPACE_ID, deletedAt: null},
            data: {deletedAt: expect.any(Date)},
        });
    });
});

// phase 5a — docs/fix/architecture/phase5a-billing-workspace-boundary.md
describe('CommonExpensePrismaRepository — workspace as a plain column', () => {
    it('Rule A: stores the workspace as a plain column on create and soft-replace', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx) as any;
        prisma.commonExpense.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        const repo = new CommonExpensePrismaRepository(prisma);

        await repo.create(updateCommand());
        expectPlainScope(prisma.commonExpense.create.mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID});

        prisma.commonExpense.findFirst.mockResolvedValueOnce(mockExisting).mockResolvedValueOnce(null);
        tx.commonExpense.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        await repo.update(updateCommand());
        expectPlainScope(tx.commonExpense.create.mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID});
    });
});
