import {describe, it, expect, vi, beforeEach} from 'vitest';
import {expectPlainScope} from './plainScope.testing';
import {SpecialChargePrismaRepository} from './specialCharge.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';
import {SpecialChargeEntity} from '@/server/billing/domain/entities/specialCharge.entity';

const makeDecimal = (value: number) => ({toNumber: () => value});

const makeTx = () => ({
    specialCharge: {
        update: vi.fn(),
        create: vi.fn(),
    },
});

type Tx = ReturnType<typeof makeTx>;

const makePrisma = (tx: Tx) =>
    ({
        specialCharge: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
            count: vi.fn(),
            update: vi.fn(),
        },
        room: {
            findFirst: vi.fn(),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: Tx) => Promise<unknown>) => fn(tx)),
    }) as unknown as PrismaClient;

const WORKSPACE_ID = 'ws-1';
const ROOM_ID = 'room-1';
const OLD_ID = 'charge-old-1';
const NEW_ID = 'charge-new-1';

const mockExisting = {
    id: OLD_ID,
    roomId: ROOM_ID,
    workSpaceId: WORKSPACE_ID,
    description: 'ค่าทำกุญแจหาย',
    amount: makeDecimal(300),
    isPaid: false,
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    occurredAt: new Date('2026-06-01'),
    createdAt: new Date('2026-06-01'),
    updatedAt: new Date('2026-06-01'),
    deletedAt: null,
};

const updateCommand = () =>
    SpecialChargeEntity.create({
        id: OLD_ID,
        roomId: ROOM_ID,
        workSpaceId: WORKSPACE_ID,
        description: 'ค่าทำกุญแจหาย',
        amount: 350,
        isPaid: false,
    });

describe('SpecialChargePrismaRepository.update', () => {
    let tx: Tx;
    let prisma: PrismaClient;
    let repo: SpecialChargePrismaRepository;

    beforeEach(() => {
        tx = makeTx();
        prisma = makePrisma(tx);
        repo = new SpecialChargePrismaRepository(prisma);
    });

    it('returns null when the row does not exist', async () => {
        vi.mocked(prisma.specialCharge.findFirst).mockResolvedValueOnce(null);

        const result = await repo.update(updateCommand());

        expect(result).toBeNull();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('returns null when the row was already superseded by a newer version', async () => {
        vi.mocked(prisma.specialCharge.findFirst)
            .mockResolvedValueOnce(mockExisting as any)
            .mockResolvedValueOnce({id: 'charge-newer-1'} as any);

        const result = await repo.update(updateCommand());

        expect(result).toBeNull();
    });

    // Rule B — แถวของ workspace อื่นทำให้แถวของเรา "ถูกแทนที่" ไม่ได้ (docs/fix/billing/adjustment-previous-id-unvalidated.md)
    it('scopes the superseded check to the caller workspace', async () => {
        vi.mocked(prisma.specialCharge.findFirst)
            .mockResolvedValueOnce(mockExisting as any)
            .mockResolvedValueOnce({id: 'newer-row'} as any);

        await repo.update(updateCommand());

        expect(prisma.specialCharge.findFirst).toHaveBeenNthCalledWith(2, {
            where: {referenceId: mockExisting.id, workSpaceId: WORKSPACE_ID, deletedAt: null},
        });
    });

    describe('soft-replace — legitimate edit of the current head', () => {
        beforeEach(() => {
            vi.mocked(prisma.specialCharge.findFirst)
                .mockResolvedValueOnce(mockExisting as any)
                .mockResolvedValueOnce(null);
            vi.mocked(prisma.room.findFirst).mockResolvedValueOnce({id: ROOM_ID} as any);
            tx.specialCharge.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        });

        it('deactivates the old row without touching reason/referenceId', async () => {
            await repo.update(updateCommand());

            expect(tx.specialCharge.update).toHaveBeenCalledWith({
                where: {id: OLD_ID},
                data: {isActive: false},
            });
        });

        it('always creates the new row as isActive:true (no user-facing toggle for SpecialCharge)', async () => {
            await repo.update(updateCommand());

            expect(tx.specialCharge.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    amount: 350,
                    isActive: true,
                    reason: 'แก้ไขข้อมูล',
                    referenceId: OLD_ID,
                }),
            });
        });

        it('deactivates before creating', async () => {
            await repo.update(updateCommand());

            const updateOrder = tx.specialCharge.update.mock.invocationCallOrder[0];
            const createOrder = tx.specialCharge.create.mock.invocationCallOrder[0];
            expect(updateOrder).toBeLessThan(createOrder);
        });
    });
});

describe('SpecialChargePrismaRepository.deactivateSource', () => {
    let tx: Tx;
    let prisma: PrismaClient;
    let repo: SpecialChargePrismaRepository;

    beforeEach(() => {
        tx = makeTx();
        prisma = makePrisma(tx);
        repo = new SpecialChargePrismaRepository(prisma);
        vi.mocked(prisma.specialCharge.findFirst).mockResolvedValueOnce(mockExisting as any);
    });

    it('no intent (default) sets isActive:false, reason: REASON_WAIVED (terminal)', async () => {
        await repo.deactivateSource(OLD_ID, WORKSPACE_ID);

        expect(prisma.specialCharge.update).toHaveBeenCalledWith({
            where: {id: OLD_ID},
            data: {isActive: false, reason: 'ยกเลิกรายการ ไม่เรียกเก็บเงิน'},
        });
    });

    it("intent: 'waive' sets isActive:false, reason: REASON_WAIVED (terminal)", async () => {
        await repo.deactivateSource(OLD_ID, WORKSPACE_ID, 'waive');

        expect(prisma.specialCharge.update).toHaveBeenCalledWith({
            where: {id: OLD_ID},
            data: {isActive: false, reason: 'ยกเลิกรายการ ไม่เรียกเก็บเงิน'},
        });
    });

    it("intent: 'defer' sets isActive:false, reason: REASON_DEFERRED (carry candidate)", async () => {
        await repo.deactivateSource(OLD_ID, WORKSPACE_ID, 'defer');

        expect(prisma.specialCharge.update).toHaveBeenCalledWith({
            where: {id: OLD_ID},
            data: {isActive: false, reason: 'เลื่อนเก็บเงินไปงวดถัดไป'},
        });
    });
});

describe('SpecialChargePrismaRepository.list', () => {
    it('excludes rows that have been superseded', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.specialCharge.findMany)
            .mockResolvedValueOnce([{referenceId: OLD_ID}] as any)
            .mockResolvedValueOnce([]);
        vi.mocked(prisma.specialCharge.count).mockResolvedValueOnce(0);

        const repo = new SpecialChargePrismaRepository(prisma);
        await repo.list({skip: 0, take: 50, filter: {workSpaceId: WORKSPACE_ID}} as any, [ROOM_ID]);

        expect(prisma.specialCharge.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        }));
    });
});

// phase 5a — docs/fix/architecture/phase5a-billing-workspace-boundary.md
describe('SpecialChargePrismaRepository — workspace and room as plain columns', () => {
    it('Rule A/B: stores the workspace and room as plain columns on create, revise and add-from-invoice', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx) as any;
        prisma.specialCharge.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        const repo = new SpecialChargePrismaRepository(prisma);

        prisma.room.findFirst.mockResolvedValueOnce({id: ROOM_ID});
        await repo.create(updateCommand());
        expectPlainScope(prisma.specialCharge.create.mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        prisma.specialCharge.findFirst.mockResolvedValueOnce(mockExisting).mockResolvedValueOnce(null);
        prisma.room.findFirst.mockResolvedValueOnce({id: ROOM_ID});
        tx.specialCharge.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        await repo.update(updateCommand());
        expectPlainScope(tx.specialCharge.create.mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        prisma.specialCharge.findFirst.mockResolvedValueOnce(mockExisting);
        await repo.reviseCorrection({previousSourceId: OLD_ID, description: 'x', amount: 1, actorId: 'a', workSpaceId: WORKSPACE_ID});
        expectPlainScope(prisma.specialCharge.create.mock.calls[1][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        await repo.createForInvoice({roomId: ROOM_ID, description: 'x', amount: 1, occurredAt: new Date('2026-06-01'), actorId: 'a', workSpaceId: WORKSPACE_ID});
        expectPlainScope(prisma.specialCharge.create.mock.calls[2][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});
    });
});

// phase 5b — ห้องเช็คที่ orchestrator (RoomPublicService) ไม่ใช่ใน repository และแหล่งข้อมูลของบิล scope ด้วย workSpaceId ของแถวเอง
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
describe('SpecialChargePrismaRepository — no reads of rooms', () => {
    it('creates and updates without reading rooms', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx) as any;
        prisma.specialCharge.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        const repo = new SpecialChargePrismaRepository(prisma);

        await repo.create(updateCommand());
        prisma.specialCharge.findFirst.mockResolvedValueOnce(mockExisting).mockResolvedValueOnce(null);
        tx.specialCharge.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        await repo.update(updateCommand());

        expect(prisma.room.findFirst).not.toHaveBeenCalled();
        expect(prisma.room.findMany ?? vi.fn()).not.toHaveBeenCalled();
    });

    it('finds the source of an invoice revision by its own workspace, not through the room', async () => {
        const prisma = makePrisma(makeTx()) as any;
        prisma.specialCharge.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        prisma.specialCharge.update = vi.fn();
        prisma.specialCharge.findFirst.mockResolvedValue(mockExisting);
        const repo = new SpecialChargePrismaRepository(prisma);

        await repo.reviseCorrection({previousSourceId: OLD_ID, description: 'x', amount: 1, actorId: 'a', workSpaceId: WORKSPACE_ID});
        await repo.deactivateSource(OLD_ID, WORKSPACE_ID);

        for (const [args] of prisma.specialCharge.findFirst.mock.calls) {
            expect(args.where).toMatchObject({id: OLD_ID, workSpaceId: WORKSPACE_ID, deletedAt: null});
            expect(args.where).not.toHaveProperty('room');
        }
    });
});

