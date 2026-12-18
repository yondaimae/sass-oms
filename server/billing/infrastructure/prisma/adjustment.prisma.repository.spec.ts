import {describe, it, expect, vi, beforeEach} from 'vitest';
import {expectPlainScope} from './plainScope.testing';
import {AdjustmentPrismaRepository} from './adjustment.prisma.repository';
import {Prisma, PrismaClient, Adjustment} from '@/server/share/libs/prisma';
import {AdjustmentEntity} from '@/server/billing/domain/entities/adjustment.entity';

const makeDecimal = (value: number) => new Prisma.Decimal(value);

const makeTx = () => ({
    adjustment: {
        update: vi.fn(),
        create: vi.fn(),
    },
});

type Tx = ReturnType<typeof makeTx>;

const makePrisma = (tx: Tx) =>
    ({
        adjustment: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
            count: vi.fn(),
        },
        room: {
            findFirst: vi.fn(),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: Tx) => Promise<unknown>) => fn(tx)),
    }) as unknown as PrismaClient;

const WORKSPACE_ID = 'ws-1';
const ROOM_ID = 'room-1';
const OLD_ID = 'adj-old-1';
const NEW_ID = 'adj-new-1';

const mockExisting: Adjustment = {
    id: OLD_ID,
    roomId: ROOM_ID,
    workSpaceId: WORKSPACE_ID,
    name: 'ส่วนลดค่าห้องพิเศษ',
    amount: makeDecimal(500),
    type: 'DISCOUNT',
    startMonth: '2026-01',
    endMonth: '9999-12',
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
};

const updateCommand = () =>
    AdjustmentEntity.create({
        id: OLD_ID,
        roomId: ROOM_ID,
        workSpaceId: WORKSPACE_ID,
        name: 'ส่วนลดค่าห้องพิเศษ',
        amount: 600,
        type: 'DISCOUNT',
        startMonth: '2026-01',
        endMonth: '9999-12',
    });

describe('AdjustmentPrismaRepository.update', () => {
    let tx: Tx;
    let prisma: PrismaClient;
    let repo: AdjustmentPrismaRepository;

    beforeEach(() => {
        tx = makeTx();
        prisma = makePrisma(tx);
        repo = new AdjustmentPrismaRepository(prisma);
    });

    it('returns null when the row does not exist', async () => {
        vi.mocked(prisma.adjustment.findFirst).mockResolvedValueOnce(null);

        const result = await repo.update(updateCommand());

        expect(result).toBeNull();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('returns null when the row was already superseded by a newer version', async () => {
        vi.mocked(prisma.adjustment.findFirst)
            .mockResolvedValueOnce(mockExisting)
            .mockResolvedValueOnce({id: 'adj-newer-1'} as any);

        const result = await repo.update(updateCommand());

        expect(result).toBeNull();
    });

    // Rule B — แถวของ workspace อื่นทำให้แถวของเรา "ถูกแทนที่" ไม่ได้ (docs/fix/billing/adjustment-previous-id-unvalidated.md)
    it('scopes the superseded check to the caller workspace', async () => {
        vi.mocked(prisma.adjustment.findFirst)
            .mockResolvedValueOnce(mockExisting)
            .mockResolvedValueOnce({id: 'newer-row'} as any);

        await repo.update(updateCommand());

        expect(prisma.adjustment.findFirst).toHaveBeenNthCalledWith(2, {
            where: {referenceId: mockExisting.id, workSpaceId: WORKSPACE_ID, deletedAt: null},
        });
    });

    describe('soft-replace — legitimate edit of the current head', () => {
        beforeEach(() => {
            vi.mocked(prisma.adjustment.findFirst)
                .mockResolvedValueOnce(mockExisting)
                .mockResolvedValueOnce(null);
            vi.mocked(prisma.room.findFirst).mockResolvedValueOnce({id: ROOM_ID} as any);
            tx.adjustment.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        });

        it('deactivates the old row without touching reason/referenceId', async () => {
            await repo.update(updateCommand());

            expect(tx.adjustment.update).toHaveBeenCalledWith({
                where: {id: OLD_ID},
                data: {isActive: false},
            });
        });

        it('always creates the new row as isActive:true (no user-facing toggle for Adjustment)', async () => {
            await repo.update(updateCommand());

            expect(tx.adjustment.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    amount: 600,
                    isActive: true,
                    reason: 'แก้ไขข้อมูล',
                    referenceId: OLD_ID,
                }),
            });
        });

        it('deactivates before creating', async () => {
            await repo.update(updateCommand());

            const updateOrder = tx.adjustment.update.mock.invocationCallOrder[0];
            const createOrder = tx.adjustment.create.mock.invocationCallOrder[0];
            expect(updateOrder).toBeLessThan(createOrder);
        });
    });
});

describe('AdjustmentPrismaRepository.findOverlapping', () => {
    it('returns null when no row matches', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.adjustment.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.adjustment.findFirst).mockResolvedValueOnce(null);

        const repo = new AdjustmentPrismaRepository(prisma);
        const result = await repo.findOverlapping('ส่วนลดค่าห้องพิเศษ', ROOM_ID, WORKSPACE_ID, '2026-01', '9999-12');

        expect(result).toBeNull();
    });

    it('excludes rows superseded by a newer version from the match', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.adjustment.findMany).mockResolvedValueOnce([{referenceId: OLD_ID}] as any);
        vi.mocked(prisma.adjustment.findFirst).mockResolvedValueOnce(null);

        const repo = new AdjustmentPrismaRepository(prisma);
        await repo.findOverlapping('ส่วนลดค่าห้องพิเศษ', ROOM_ID, WORKSPACE_ID, '2026-01', '9999-12');

        expect(prisma.adjustment.findFirst).toHaveBeenCalledWith({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        });
    });

    it('also excludes excludeId (self) when provided, for update-time checks', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.adjustment.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.adjustment.findFirst).mockResolvedValueOnce(null);

        const repo = new AdjustmentPrismaRepository(prisma);
        await repo.findOverlapping('ส่วนลดค่าห้องพิเศษ', ROOM_ID, WORKSPACE_ID, '2026-01', '9999-12', OLD_ID);

        expect(prisma.adjustment.findFirst).toHaveBeenCalledWith({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        });
    });

    it('returns the matching entity when a name/period collides', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.adjustment.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.adjustment.findFirst).mockResolvedValueOnce(mockExisting);

        const repo = new AdjustmentPrismaRepository(prisma);
        const result = await repo.findOverlapping('ส่วนลดค่าห้องพิเศษ', ROOM_ID, WORKSPACE_ID, '2026-01', '9999-12');

        expect(result?.id).toBe(OLD_ID);
    });
});

describe('AdjustmentPrismaRepository.list', () => {
    it('excludes rows that have been superseded', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.adjustment.findMany)
            .mockResolvedValueOnce([{referenceId: OLD_ID}] as any)
            .mockResolvedValueOnce([]);
        vi.mocked(prisma.adjustment.count).mockResolvedValueOnce(0);

        const repo = new AdjustmentPrismaRepository(prisma);
        await repo.list({skip: 0, take: 50, filter: {workSpaceId: WORKSPACE_ID}} as any, [ROOM_ID]);

        expect(prisma.adjustment.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        }));
    });
});

describe('AdjustmentPrismaRepository.deactivateSource — lineage retrofit', () => {
    it('stamps reason:REASON_REMOVED_FROM_INVOICE instead of leaving the old reason untouched', async () => {
        const client = {
            adjustment: {
                findFirst: vi.fn().mockResolvedValueOnce(mockExisting),
                update: vi.fn(),
            },
        } as any;
        const repo = new AdjustmentPrismaRepository(client);

        await repo.deactivateSource(OLD_ID, WORKSPACE_ID);

        expect(client.adjustment.update).toHaveBeenCalledWith({
            where: {id: OLD_ID},
            data: {isActive: false, reason: 'ลบออกจากบิลผ่านการแก้ไขบิล'},
        });
    });

    it('does nothing when the row does not exist', async () => {
        const client = {
            adjustment: {
                findFirst: vi.fn().mockResolvedValueOnce(null),
                update: vi.fn(),
            },
        } as any;
        const repo = new AdjustmentPrismaRepository(client);

        await repo.deactivateSource(OLD_ID, WORKSPACE_ID);

        expect(client.adjustment.update).not.toHaveBeenCalled();
    });
});

// phase 5a — docs/fix/architecture/phase5a-billing-workspace-boundary.md
describe('AdjustmentPrismaRepository — workspace and room as plain columns', () => {
    it('Rule A/B: stores the workspace and room as plain columns on create, revise and add-from-invoice', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx) as any;
        prisma.adjustment.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        prisma.adjustment.update = vi.fn();
        const repo = new AdjustmentPrismaRepository(prisma);

        prisma.room.findFirst.mockResolvedValueOnce({id: ROOM_ID});
        await repo.create(updateCommand());
        expectPlainScope(prisma.adjustment.create.mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        prisma.adjustment.findFirst.mockResolvedValueOnce(mockExisting).mockResolvedValueOnce(null);
        prisma.room.findFirst.mockResolvedValueOnce({id: ROOM_ID});
        tx.adjustment.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        await repo.update(updateCommand());
        expectPlainScope(tx.adjustment.create.mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        prisma.adjustment.findFirst.mockResolvedValueOnce(mockExisting);
        await repo.reviseCorrection({previousSourceId: OLD_ID, name: 'x', amount: 1, type: 'DISCOUNT', actorId: 'a', workSpaceId: WORKSPACE_ID});
        expectPlainScope(prisma.adjustment.create.mock.calls[1][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        await repo.createForInvoice({roomId: ROOM_ID, name: 'x', amount: 1, type: 'DISCOUNT', cycleMonth: '2026-06', actorId: 'a', workSpaceId: WORKSPACE_ID});
        expectPlainScope(prisma.adjustment.create.mock.calls[2][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});
    });
});

// phase 5b — ห้องเช็คที่ orchestrator (RoomPublicService) ไม่ใช่ใน repository และแหล่งข้อมูลของบิล scope ด้วย workSpaceId ของแถวเอง
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
describe('AdjustmentPrismaRepository — no reads of rooms', () => {
    it('creates and updates without reading rooms', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx) as any;
        prisma.adjustment.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        const repo = new AdjustmentPrismaRepository(prisma);

        await repo.create(updateCommand());
        prisma.adjustment.findFirst.mockResolvedValueOnce(mockExisting).mockResolvedValueOnce(null);
        tx.adjustment.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        await repo.update(updateCommand());

        expect(prisma.room.findFirst).not.toHaveBeenCalled();
        expect(prisma.room.findMany ?? vi.fn()).not.toHaveBeenCalled();
    });

    it('finds the source of an invoice revision by its own workspace, not through the room', async () => {
        const prisma = makePrisma(makeTx()) as any;
        prisma.adjustment.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        prisma.adjustment.update = vi.fn();
        prisma.adjustment.findFirst.mockResolvedValue(mockExisting);
        const repo = new AdjustmentPrismaRepository(prisma);

        await repo.reviseCorrection({previousSourceId: OLD_ID, name: 'x', amount: 1, type: 'DISCOUNT', actorId: 'a', workSpaceId: WORKSPACE_ID});
        await repo.deactivateSource(OLD_ID, WORKSPACE_ID);

        for (const [args] of prisma.adjustment.findFirst.mock.calls) {
            expect(args.where).toMatchObject({id: OLD_ID, workSpaceId: WORKSPACE_ID, deletedAt: null});
            expect(args.where).not.toHaveProperty('room');
        }
    });
});

