import {describe, it, expect, vi, beforeEach} from 'vitest';
import {expectPlainScope} from './plainScope.testing';
import {RoomSubscriptionPrismaRepository} from './roomSubscription.prisma.repository';
import {Prisma, PrismaClient, RoomSubscription} from '@/server/share/libs/prisma';
import {RoomSubscriptionEntity} from '@/server/billing/domain/entities/roomSubscription.entity';
import {RoomSubscriptionNotFoundError} from '@/server/billing/domain/errors/billing.error';

const makeDecimal = (value: number) => new Prisma.Decimal(value);

const makeTx = () => ({
    roomSubscription: {
        update: vi.fn(),
        create: vi.fn(),
        findFirst: vi.fn(),
        updateMany: vi.fn(),
        createManyAndReturn: vi.fn(),
    },
});

type Tx = ReturnType<typeof makeTx>;

const makePrisma = (tx: Tx) =>
    ({
        roomSubscription: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
            count: vi.fn(),
            createManyAndReturn: vi.fn(),
            updateMany: vi.fn(),
        },
        room: {
            findFirst: vi.fn(),
            findMany: vi.fn(),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: Tx) => Promise<unknown>) => fn(tx)),
    }) as unknown as PrismaClient;

const WORKSPACE_ID = 'ws-1';
const ROOM_ID = 'room-1';
const OLD_ID = 'sub-old-1';
const NEW_ID = 'sub-new-1';

const mockExisting: RoomSubscription = {
    id: OLD_ID,
    roomId: ROOM_ID,
    workSpaceId: WORKSPACE_ID,
    name: 'ค่าที่จอดรถ',
    amount: makeDecimal(200),
    isActive: true,
    reason: 'บันทึกประจำเดือน',
    referenceId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
};

const updateCommand = (isActive = true) =>
    RoomSubscriptionEntity.create({
        id: OLD_ID,
        roomId: ROOM_ID,
        workSpaceId: WORKSPACE_ID,
        name: 'ค่าที่จอดรถ',
        amount: 250,
        isActive,
    });

describe('RoomSubscriptionPrismaRepository.update', () => {
    let tx: Tx;
    let prisma: PrismaClient;
    let repo: RoomSubscriptionPrismaRepository;

    beforeEach(() => {
        tx = makeTx();
        prisma = makePrisma(tx);
        repo = new RoomSubscriptionPrismaRepository(prisma);
    });

    it('returns null when the row does not exist', async () => {
        vi.mocked(prisma.roomSubscription.findFirst).mockResolvedValueOnce(null);

        const result = await repo.update(updateCommand());

        expect(result).toBeNull();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('returns null when the row was already superseded by a newer version', async () => {
        vi.mocked(prisma.roomSubscription.findFirst)
            .mockResolvedValueOnce(mockExisting)
            .mockResolvedValueOnce({id: 'sub-newer-1'} as any);

        const result = await repo.update(updateCommand());

        expect(result).toBeNull();
        expect(prisma.room.findFirst).not.toHaveBeenCalled();
    });

    // Rule B — แถวของ workspace อื่นทำให้แถวของเรา "ถูกแทนที่" ไม่ได้ (docs/fix/billing/adjustment-previous-id-unvalidated.md)
    it('scopes the superseded check to the caller workspace', async () => {
        vi.mocked(prisma.roomSubscription.findFirst)
            .mockResolvedValueOnce(mockExisting)
            .mockResolvedValueOnce({id: 'newer-row'} as any);

        await repo.update(updateCommand());

        expect(prisma.roomSubscription.findFirst).toHaveBeenNthCalledWith(2, {
            where: {referenceId: mockExisting.id, workSpaceId: WORKSPACE_ID, deletedAt: null},
        });
    });

    it('re-allows editing a row that is currently toggled off (isActive=false) but is still the chain head', async () => {
        vi.mocked(prisma.roomSubscription.findFirst)
            .mockResolvedValueOnce({...mockExisting, isActive: false})
            .mockResolvedValueOnce(null); // nothing supersedes it
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce({id: ROOM_ID} as any);
        tx.roomSubscription.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID, isActive: true});

        const result = await repo.update(updateCommand(true));

        expect(result).not.toBeNull();
        expect(tx.roomSubscription.create).toHaveBeenCalledWith({
            data: expect.objectContaining({isActive: true, reason: 'แก้ไขข้อมูล', referenceId: OLD_ID}),
        });
    });

    describe('soft-replace — legitimate edit of the current head', () => {
        beforeEach(() => {
            vi.mocked(prisma.roomSubscription.findFirst)
                .mockResolvedValueOnce(mockExisting)
                .mockResolvedValueOnce(null);
            vi.mocked(prisma.room.findFirst).mockResolvedValueOnce({id: ROOM_ID} as any);
            tx.roomSubscription.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        });

        it('deactivates the old row without touching reason/referenceId', async () => {
            await repo.update(updateCommand());

            expect(tx.roomSubscription.update).toHaveBeenCalledWith({
                where: {id: OLD_ID},
                data: {isActive: false},
            });
        });

        it('creates a new row referencing the old row id', async () => {
            await repo.update(updateCommand());

            expect(tx.roomSubscription.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    amount: 250,
                    reason: 'แก้ไขข้อมูล',
                    referenceId: OLD_ID,
                }),
            });
        });

        it('deactivates before creating', async () => {
            await repo.update(updateCommand());

            const updateOrder = tx.roomSubscription.update.mock.invocationCallOrder[0];
            const createOrder = tx.roomSubscription.create.mock.invocationCallOrder[0];
            expect(updateOrder).toBeLessThan(createOrder);
        });
    });
});

describe('RoomSubscriptionPrismaRepository.findByName', () => {
    it('returns null when no row matches', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.roomSubscription.findFirst).mockResolvedValueOnce(null);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.findByName('ค่าที่จอดรถ', ROOM_ID, WORKSPACE_ID);

        expect(result).toBeNull();
    });

    it('excludes rows superseded by a newer version from the match', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany).mockResolvedValueOnce([{referenceId: OLD_ID}] as any);
        vi.mocked(prisma.roomSubscription.findFirst).mockResolvedValueOnce(null);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        await repo.findByName('ค่าที่จอดรถ', ROOM_ID, WORKSPACE_ID);

        expect(prisma.roomSubscription.findFirst).toHaveBeenCalledWith({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        });
    });

    it('also excludes excludeId (self) when provided, for update-time checks', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.roomSubscription.findFirst).mockResolvedValueOnce(null);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        await repo.findByName('ค่าที่จอดรถ', ROOM_ID, WORKSPACE_ID, OLD_ID);

        expect(prisma.roomSubscription.findFirst).toHaveBeenCalledWith({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        });
    });

    it('returns the matching entity when a name collides', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany).mockResolvedValueOnce([]);
        vi.mocked(prisma.roomSubscription.findFirst).mockResolvedValueOnce(mockExisting);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.findByName('ค่าที่จอดรถ', ROOM_ID, WORKSPACE_ID);

        expect(result?.id).toBe(OLD_ID);
    });
});

describe('RoomSubscriptionPrismaRepository.list', () => {
    it('excludes rows that have been superseded', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany)
            .mockResolvedValueOnce([{referenceId: OLD_ID}] as any)
            .mockResolvedValueOnce([]);
        vi.mocked(prisma.roomSubscription.count).mockResolvedValueOnce(0);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        await repo.list({skip: 0, take: 50, filter: {workSpaceId: WORKSPACE_ID}} as any, [ROOM_ID]);

        expect(prisma.roomSubscription.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        }));
    });
});

describe('RoomSubscriptionPrismaRepository.createMany', () => {
    const entityFor = (roomId: string) => RoomSubscriptionEntity.create({
        roomId, workSpaceId: WORKSPACE_ID, name: 'ค่าอินเทอร์เน็ต', amount: 300, isActive: true,
    });

    it('returns [] without touching the DB when given an empty array', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        const result = await repo.createMany([]);

        expect(result).toEqual([]);
        expect(prisma.room.findFirst).not.toHaveBeenCalled();
    });

    // phase 5b — ห้องที่ไม่มีอยู่ถูกปฏิเสธที่ orchestrator แล้ว (Rule D ใน roomSubscriptionGroupCreate/Update.orchestrator.spec.ts)
    // repository จึงไม่อ่าน client.room อีก
    it('creates every row in a single createManyAndReturn call when all rooms exist', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.createManyAndReturn).mockResolvedValueOnce([
            {...mockExisting, id: 'sub-1', roomId: 'room-1'},
            {...mockExisting, id: 'sub-2', roomId: 'room-2'},
        ] as any);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.createMany([entityFor('room-1'), entityFor('room-2')]);

        expect(prisma.roomSubscription.createManyAndReturn).toHaveBeenCalledTimes(1);
        const callArgs = vi.mocked(prisma.roomSubscription.createManyAndReturn).mock.calls[0][0];
        expect(callArgs?.data).toEqual([
            expect.objectContaining({roomId: 'room-1', workSpaceId: WORKSPACE_ID}),
            expect.objectContaining({roomId: 'room-2', workSpaceId: WORKSPACE_ID}),
        ]);
        expect(result).toHaveLength(2);
        expect(result?.map((entity) => entity.id)).toEqual(['sub-1', 'sub-2']);
    });
});

describe('RoomSubscriptionPrismaRepository.findByNameAcrossRooms', () => {
    it('excludes rows that have been superseded and rows from other names/workspaces', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany)
            .mockResolvedValueOnce([{referenceId: OLD_ID}] as any)
            .mockResolvedValueOnce([{...mockExisting, id: NEW_ID}] as any);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.findByNameAcrossRooms('ค่าที่จอดรถ', WORKSPACE_ID);

        expect(prisma.roomSubscription.findMany).toHaveBeenNthCalledWith(2, {
            where: {
                name: 'ค่าที่จอดรถ',
                workSpaceId: WORKSPACE_ID,
                deletedAt: null,
                id: {notIn: [OLD_ID]},
            },
        });
        expect(result).toHaveLength(1);
        expect(result[0].id).toBe(NEW_ID);
    });
});

describe('RoomSubscriptionPrismaRepository.reviseCorrection', () => {
    it('deactivates the previous source and creates a new row referencing it', async () => {
        const client = {
            roomSubscription: {
                findFirst: vi.fn().mockResolvedValueOnce(mockExisting),
                update: vi.fn(),
                create: vi.fn().mockResolvedValueOnce({...mockExisting, id: NEW_ID}),
            },
        } as any;
        const repo = new RoomSubscriptionPrismaRepository(client);

        const result = await repo.reviseCorrection({
            previousSourceId: OLD_ID, amount: 300, actorId: 'actor-1', workSpaceId: WORKSPACE_ID,
        });

        expect(client.roomSubscription.update).toHaveBeenCalledWith({where: {id: OLD_ID}, data: {isActive: false}});
        // Rule B — ชื่อคงเดิม (key ของกลุ่ม) แก้จากบิลได้แค่ราคา
        expect(client.roomSubscription.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                name: 'ค่าที่จอดรถ', amount: 300, isActive: true, reason: 'แก้ไขข้อมูล', referenceId: OLD_ID,
            }),
        });
        expect(result).toEqual({sourceId: NEW_ID, amount: 300});
    });

    it('throws RoomSubscriptionNotFoundError when the previous source does not exist', async () => {
        const client = {
            roomSubscription: {findFirst: vi.fn().mockResolvedValueOnce(null), update: vi.fn(), create: vi.fn()},
        } as any;
        const repo = new RoomSubscriptionPrismaRepository(client);

        await expect(repo.reviseCorrection({
            previousSourceId: OLD_ID, amount: 1, actorId: 'actor-1', workSpaceId: WORKSPACE_ID,
        })).rejects.toBeInstanceOf(RoomSubscriptionNotFoundError);
    });
});

// Rule C — แก้ราคาจากบิลมีผลเฉพาะห้องนั้น: แตะแค่แถวต้นทางของบิล ไม่ใช่ทุกแถวที่ชื่อเดียวกัน
describe('RoomSubscriptionPrismaRepository.reviseCorrection — per room', () => {
    it("revising one room's amount leaves other rooms in the same group unchanged", async () => {
        const client = {
            roomSubscription: {
                findFirst: vi.fn().mockResolvedValueOnce(mockExisting),
                update: vi.fn(),
                updateMany: vi.fn(),
                create: vi.fn().mockResolvedValueOnce({...mockExisting, id: NEW_ID}),
            },
        } as any;
        const repo = new RoomSubscriptionPrismaRepository(client);

        await repo.reviseCorrection({previousSourceId: OLD_ID, amount: 300, actorId: 'actor-1', workSpaceId: WORKSPACE_ID});

        expect(client.roomSubscription.updateMany).not.toHaveBeenCalled();
        expect(client.roomSubscription.update).toHaveBeenCalledTimes(1);
        expect(client.roomSubscription.update.mock.calls[0][0].where).toEqual({id: OLD_ID});
        expect(client.roomSubscription.create.mock.calls[0][0].data).toMatchObject({roomId: ROOM_ID});
    });
});

// Rule D — ตัวเลือกกลุ่มในบิลอ่านจากแถวปัจจุบันชุดเดียวกับที่หน้า Settings แสดง
describe('RoomSubscriptionPrismaRepository.findCurrentActive', () => {
    it('reads active rows of live rooms, excluding superseded ones, newest first', async () => {
        const prisma = makePrisma(makeTx());
        vi.mocked(prisma.roomSubscription.findMany)
            .mockResolvedValueOnce([{referenceId: OLD_ID}] as any)
            .mockResolvedValueOnce([{...mockExisting, id: NEW_ID}] as any);
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        const result = await repo.findCurrentActive(WORKSPACE_ID, [ROOM_ID]);

        expect(prisma.roomSubscription.findMany).toHaveBeenNthCalledWith(2, {
            where: {
                workSpaceId: WORKSPACE_ID,
                roomId: {in: [ROOM_ID]},
                isActive: true,
                deletedAt: null,
                id: {notIn: [OLD_ID]},
            },
            orderBy: {createdAt: 'desc'},
        });
        expect(result.map((entity) => entity.id)).toEqual([NEW_ID]);
    });

    it('returns nothing without querying when there are no live rooms', async () => {
        const prisma = makePrisma(makeTx());
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        expect(await repo.findCurrentActive(WORKSPACE_ID, [])).toEqual([]);
        expect(prisma.roomSubscription.findMany).not.toHaveBeenCalled();
    });
});

describe('RoomSubscriptionPrismaRepository.createForInvoice', () => {
    it('creates a real recurring RoomSubscription row (not scoped to a single month)', async () => {
        const client = {
            roomSubscription: {create: vi.fn().mockResolvedValueOnce({...mockExisting, id: NEW_ID})},
        } as any;
        const repo = new RoomSubscriptionPrismaRepository(client);

        const result = await repo.createForInvoice({
            roomId: ROOM_ID, name: 'ค่าเน็ตเสริม', amount: 199, actorId: 'actor-1', workSpaceId: WORKSPACE_ID,
        });

        expect(client.roomSubscription.create).toHaveBeenCalledWith({
            data: expect.objectContaining({name: 'ค่าเน็ตเสริม', amount: 199, isActive: true, reason: 'เพิ่มรายการผ่านการแก้ไขบิล', referenceId: null}),
        });
        expect(result).toEqual({sourceId: NEW_ID, amount: 199});
    });
});

describe('RoomSubscriptionPrismaRepository.deactivateSource', () => {
    it('is a no-op when intent is not cancelSubscription (removeFromBill / undefined)', async () => {
        const client = {roomSubscription: {findFirst: vi.fn(), update: vi.fn()}} as any;
        const repo = new RoomSubscriptionPrismaRepository(client);

        await repo.deactivateSource(OLD_ID, WORKSPACE_ID);
        await repo.deactivateSource(OLD_ID, WORKSPACE_ID, 'removeFromBill');

        expect(client.roomSubscription.findFirst).not.toHaveBeenCalled();
        expect(client.roomSubscription.update).not.toHaveBeenCalled();
    });

    it('deactivates the source with REASON_SUBSCRIPTION_CANCELLED when intent is cancelSubscription', async () => {
        const client = {
            roomSubscription: {
                findFirst: vi.fn().mockResolvedValueOnce(mockExisting),
                update: vi.fn(),
            },
        } as any;
        const repo = new RoomSubscriptionPrismaRepository(client);

        await repo.deactivateSource(OLD_ID, WORKSPACE_ID, 'cancelSubscription');

        expect(client.roomSubscription.update).toHaveBeenCalledWith({
            where: {id: OLD_ID},
            data: {isActive: false, reason: 'ยกเลิกบริการเสริม ไม่เรียกเก็บเงินต่อ'},
        });
    });

    it('does nothing when the row does not exist', async () => {
        const client = {
            roomSubscription: {findFirst: vi.fn().mockResolvedValueOnce(null), update: vi.fn()},
        } as any;
        const repo = new RoomSubscriptionPrismaRepository(client);

        await repo.deactivateSource(OLD_ID, WORKSPACE_ID, 'cancelSubscription');

        expect(client.roomSubscription.update).not.toHaveBeenCalled();
    });
});

describe('RoomSubscriptionPrismaRepository.findExistingNamesAcrossRooms', () => {
    it('Rule A: returns only the roomIds that already have an active row with this name', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany)
            .mockResolvedValueOnce([]) // referencedIds scan
            .mockResolvedValueOnce([{roomId: 'room-2'}] as any);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.findExistingNamesAcrossRooms('ค่าเน็ต', ['room-1', 'room-2', 'room-3'], WORKSPACE_ID);

        expect(result).toEqual(['room-2']);
        expect(prisma.roomSubscription.findMany).toHaveBeenNthCalledWith(2, {
            where: {name: 'ค่าเน็ต', roomId: {in: ['room-1', 'room-2', 'room-3']}, workSpaceId: WORKSPACE_ID, id: {notIn: []}, deletedAt: null},
            select: {roomId: true},
        });
    });

    it('Rule B: excludes rows that have already been superseded by a newer version', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany)
            .mockResolvedValueOnce([{referenceId: OLD_ID}] as any) // referencedIds scan
            .mockResolvedValueOnce([]); // the superseded row itself is excluded via notIn, so no match returns

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.findExistingNamesAcrossRooms('ค่าเน็ต', [ROOM_ID], WORKSPACE_ID);

        expect(result).toEqual([]);
        expect(prisma.roomSubscription.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
            where: expect.objectContaining({id: {notIn: [OLD_ID]}}),
        }));
    });

    it('returns [] without touching the DB when given an empty roomIds array', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        const result = await repo.findExistingNamesAcrossRooms('ค่าเน็ต', [], WORKSPACE_ID);

        expect(result).toEqual([]);
        expect(prisma.roomSubscription.findMany).not.toHaveBeenCalled();
    });
});

describe('RoomSubscriptionPrismaRepository.softDeleteMany', () => {
    it('Rule C: returns the actual deleted count from updateMany, not just echoing ids.length', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.updateMany).mockResolvedValueOnce({count: 1} as any);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.softDeleteMany(['sub-1', 'sub-2'], WORKSPACE_ID);

        expect(result).toBe(1);
        expect(prisma.roomSubscription.updateMany).toHaveBeenCalledWith({
            where: {id: {in: ['sub-1', 'sub-2']}, workSpaceId: WORKSPACE_ID, deletedAt: null},
            data: expect.objectContaining({isActive: false}),
        });
    });

    it('returns 0 without touching the DB when given an empty array', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        const result = await repo.softDeleteMany([], WORKSPACE_ID);

        expect(result).toBe(0);
        expect(prisma.roomSubscription.updateMany).not.toHaveBeenCalled();
    });
});

describe('RoomSubscriptionPrismaRepository.replaceMany', () => {
    const CHANGES = [
        {itemId: 'sub-1', roomId: 'room-1', name: 'ค่าเน็ต', amount: 350, isActive: true},
        {itemId: 'sub-2', roomId: 'room-2', name: 'ค่าเน็ต', amount: 350, isActive: true},
    ];

    it('Rule D: returns null and writes nothing when any change targets an already-superseded row', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany).mockResolvedValueOnce([{referenceId: 'sub-1'}] as any);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.replaceMany(CHANGES, WORKSPACE_ID);

        expect(result).toBeNull();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    // Rule B (adjustment-previous-id-unvalidated) — batched superseded check ต้อง scope ด้วย workspace เช่นกัน
    it('scopes the batched superseded check in replaceMany to the caller workspace', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany).mockResolvedValueOnce([{referenceId: 'sub-1'}] as any);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        await repo.replaceMany(CHANGES, WORKSPACE_ID);

        expect(prisma.roomSubscription.findMany).toHaveBeenCalledWith({
            where: {referenceId: {in: ['sub-1', 'sub-2']}, workSpaceId: WORKSPACE_ID, deletedAt: null},
            select: {referenceId: true},
        });
    });

    it('Rule E: deactivates every old row and creates new rows each referencing its own original itemId', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        vi.mocked(prisma.roomSubscription.findMany).mockResolvedValueOnce([]);
        tx.roomSubscription.createManyAndReturn.mockResolvedValueOnce([
            {id: 'new-1', roomId: 'room-1', workSpaceId: WORKSPACE_ID, name: 'ค่าเน็ต', amount: makeDecimal(350), isActive: true, reason: 'แก้ไขข้อมูล', referenceId: 'sub-1'},
            {id: 'new-2', roomId: 'room-2', workSpaceId: WORKSPACE_ID, name: 'ค่าเน็ต', amount: makeDecimal(350), isActive: true, reason: 'แก้ไขข้อมูล', referenceId: 'sub-2'},
        ] as any);

        const repo = new RoomSubscriptionPrismaRepository(prisma);
        const result = await repo.replaceMany(CHANGES, WORKSPACE_ID);

        expect(tx.roomSubscription.updateMany).toHaveBeenCalledWith({
            where: {id: {in: ['sub-1', 'sub-2']}, workSpaceId: WORKSPACE_ID, deletedAt: null},
            data: {isActive: false},
        });
        const createArgs = tx.roomSubscription.createManyAndReturn.mock.calls[0][0];
        expect(createArgs.data).toContainEqual(expect.objectContaining({roomId: 'room-1', referenceId: 'sub-1'}));
        expect(createArgs.data).toContainEqual(expect.objectContaining({roomId: 'room-2', referenceId: 'sub-2'}));
        expect(result).toHaveLength(2);
        expect(result?.map((r) => r.toJSON().referenceId)).toEqual(['sub-1', 'sub-2']);
    });

    it('returns [] without touching the DB when given an empty changes array', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx);
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        const result = await repo.replaceMany([], WORKSPACE_ID);

        expect(result).toEqual([]);
        expect(prisma.roomSubscription.findMany).not.toHaveBeenCalled();
    });
});

// phase 5a — docs/fix/architecture/phase5a-billing-workspace-boundary.md
describe('RoomSubscriptionPrismaRepository — workspace and room as plain columns', () => {
    it('Rule A/B: stores the workspace and room as plain columns on create, revise and add-from-invoice', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx) as any;
        prisma.roomSubscription.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        prisma.roomSubscription.update = vi.fn();
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        prisma.room.findFirst.mockResolvedValueOnce({id: ROOM_ID});
        await repo.create(updateCommand());
        expectPlainScope(prisma.roomSubscription.create.mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        prisma.roomSubscription.findFirst.mockResolvedValueOnce(mockExisting).mockResolvedValueOnce(null);
        prisma.room.findFirst.mockResolvedValueOnce({id: ROOM_ID});
        tx.roomSubscription.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        await repo.update(updateCommand());
        expectPlainScope(tx.roomSubscription.create.mock.calls[0][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        prisma.roomSubscription.findFirst.mockResolvedValueOnce(mockExisting);
        await repo.reviseCorrection({previousSourceId: OLD_ID, amount: 1, actorId: 'a', workSpaceId: WORKSPACE_ID});
        expectPlainScope(prisma.roomSubscription.create.mock.calls[1][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});

        await repo.createForInvoice({roomId: ROOM_ID, name: 'x', amount: 1, actorId: 'a', workSpaceId: WORKSPACE_ID});
        expectPlainScope(prisma.roomSubscription.create.mock.calls[2][0].data, {workSpaceId: WORKSPACE_ID, roomId: ROOM_ID});
    });
});

// phase 5b — ห้องเช็คที่ orchestrator (RoomPublicService) ไม่ใช่ใน repository และแหล่งข้อมูลของบิล scope ด้วย workSpaceId ของแถวเอง
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
describe('RoomSubscriptionPrismaRepository — no reads of rooms', () => {
    it('creates and updates without reading rooms', async () => {
        const tx = makeTx();
        const prisma = makePrisma(tx) as any;
        prisma.roomSubscription.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        await repo.create(updateCommand());
        prisma.roomSubscription.findFirst.mockResolvedValueOnce(mockExisting).mockResolvedValueOnce(null);
        tx.roomSubscription.create.mockResolvedValueOnce({...mockExisting, id: NEW_ID});
        await repo.update(updateCommand());
        prisma.roomSubscription.createManyAndReturn = vi.fn().mockResolvedValue([{...mockExisting, id: NEW_ID}]);
        await repo.createMany([updateCommand()]);

        expect(prisma.room.findFirst).not.toHaveBeenCalled();
        expect(prisma.room.findMany ?? vi.fn()).not.toHaveBeenCalled();
    });

    it('finds the source of an invoice revision by its own workspace, not through the room', async () => {
        const prisma = makePrisma(makeTx()) as any;
        prisma.roomSubscription.create = vi.fn().mockResolvedValue({...mockExisting, id: NEW_ID});
        prisma.roomSubscription.update = vi.fn();
        prisma.roomSubscription.findFirst.mockResolvedValue(mockExisting);
        const repo = new RoomSubscriptionPrismaRepository(prisma);

        await repo.reviseCorrection({previousSourceId: OLD_ID, amount: 1, actorId: 'a', workSpaceId: WORKSPACE_ID});
        await repo.deactivateSource(OLD_ID, WORKSPACE_ID);

        for (const [args] of prisma.roomSubscription.findFirst.mock.calls) {
            expect(args.where).toMatchObject({id: OLD_ID, workSpaceId: WORKSPACE_ID, deletedAt: null});
            expect(args.where).not.toHaveProperty('room');
        }
    });
});

