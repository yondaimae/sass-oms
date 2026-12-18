import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomPrismaRepository} from './room.prisma.repository';
import {Prisma, PrismaClient, Room} from '@/server/share/libs/prisma';
import {RoomEntity} from '@/server/rooms/domain/entities/room.entity';
import {RoomBatchNameExistError, RoomNameExistError} from '@/server/rooms/domain/errors/rooms.error';

const makeDecimal = (value: number) => new Prisma.Decimal(value);

const makePrisma = () =>
    ({
        room: {
            findFirst: vi.fn(),
            update: vi.fn(),
            create: vi.fn(),
            count: vi.fn(),
            createManyAndReturn: vi.fn(),
            findMany: vi.fn(),
        },
        $transaction: vi.fn(),
    }) as unknown as PrismaClient;

const WORKSPACE_ID = 'ws-1';
const TENANT_ID = 'tenant-1';
const OTHER_WORKSPACE_ID = 'ws-2';
const ROOM_ID = 'room-1';

const mockExisting: Room = {
    id: ROOM_ID,
    name: 'A101',
    baseRent: makeDecimal(3000),
    workSpaceId: WORKSPACE_ID,
    tenantId: TENANT_ID,
    roomTypeId: 0,
    status: 'VACANT' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
};

describe('RoomPrismaRepository.update', () => {
    let prisma: PrismaClient;
    let repo: RoomPrismaRepository;

    beforeEach(() => {
        prisma = makePrisma();
        repo = new RoomPrismaRepository(prisma);
    });

    it('returns null without writing when the room does not belong to workSpaceId (cross-tenant guard)', async () => {
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(null);

        const room = RoomEntity.create({
            id: ROOM_ID, name: 'A101', baseRent: 3500, workSpaceId: OTHER_WORKSPACE_ID, roomTypeId: 0, status: 'VACANT',
        });
        const result = await repo.update(room);

        expect(result).toBeNull();
        expect(prisma.room.update).not.toHaveBeenCalled();
    });

    it('scopes the ownership check by id and workSpaceId together', async () => {
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(null);

        const room = RoomEntity.create({
            id: ROOM_ID, name: 'A101', baseRent: 3500, workSpaceId: OTHER_WORKSPACE_ID, roomTypeId: 0, status: 'VACANT',
        });
        await repo.update(room);

        expect(prisma.room.findFirst).toHaveBeenCalledWith({
            where: {id: ROOM_ID, workSpaceId: OTHER_WORKSPACE_ID, deletedAt: null},
        });
    });

    it('updates when the room belongs to the given workSpaceId', async () => {
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(mockExisting);
        vi.mocked(prisma.room.update).mockResolvedValueOnce({...mockExisting, name: 'A102'});

        const room = RoomEntity.create({
            id: ROOM_ID, name: 'A102', baseRent: 3000, workSpaceId: WORKSPACE_ID, roomTypeId: 0, status: 'VACANT',
        });
        const result = await repo.update(room);

        expect(result?.name).toBe('A102');
        expect(prisma.room.update).toHaveBeenCalledWith(expect.objectContaining({where: {id: ROOM_ID}}));
    });
});

describe('RoomPrismaRepository.softDelete', () => {
    let prisma: PrismaClient;
    let repo: RoomPrismaRepository;

    beforeEach(() => {
        prisma = makePrisma();
        repo = new RoomPrismaRepository(prisma);
    });

    it('returns null without writing when the room does not belong to workSpaceId (cross-tenant guard)', async () => {
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(null);

        const result = await repo.softDelete(ROOM_ID, OTHER_WORKSPACE_ID);

        expect(result).toBeNull();
        expect(prisma.room.update).not.toHaveBeenCalled();
    });

    it('scopes the ownership check by id and workSpaceId together', async () => {
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(null);

        await repo.softDelete(ROOM_ID, OTHER_WORKSPACE_ID);

        expect(prisma.room.findFirst).toHaveBeenCalledWith({
            where: {id: ROOM_ID, workSpaceId: OTHER_WORKSPACE_ID, deletedAt: null},
        });
    });

    it('soft deletes when the room belongs to the given workSpaceId', async () => {
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(mockExisting);
        vi.mocked(prisma.room.update).mockResolvedValueOnce({...mockExisting, deletedAt: new Date()});

        const result = await repo.softDelete(ROOM_ID, WORKSPACE_ID);

        expect(result).not.toBeNull();
        expect(prisma.room.update).toHaveBeenCalledWith({
            where: {id: ROOM_ID},
            data: {deletedAt: expect.any(Date)},
        });
    });
});

describe('RoomPrismaRepository.existsByWorkSpaceId', () => {
    it('returns true when the workspace has at least one non-deleted room', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.count).mockResolvedValueOnce(3);
        const repo = new RoomPrismaRepository(prisma);

        const result = await repo.existsByWorkSpaceId(WORKSPACE_ID);

        expect(result).toBe(true);
        expect(prisma.room.count).toHaveBeenCalledWith({where: {workSpaceId: WORKSPACE_ID, deletedAt: null}});
    });

    it('returns false when the workspace has zero rooms', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.count).mockResolvedValueOnce(0);
        const repo = new RoomPrismaRepository(prisma);

        const result = await repo.existsByWorkSpaceId(WORKSPACE_ID);

        expect(result).toBe(false);
    });
});

describe('RoomPrismaRepository.createMany', () => {
    it('creates every room in a single createManyAndReturn call and returns them as entities', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.createManyAndReturn).mockResolvedValueOnce([
            {...mockExisting, id: 'room-1', name: 'A101'},
            {...mockExisting, id: 'room-2', name: 'A102'},
        ] as any);
        const repo = new RoomPrismaRepository(prisma);

        const rooms = [
            RoomEntity.create({name: 'A101', baseRent: 3000, workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID, roomTypeId: 0, status: 'VACANT'}),
            RoomEntity.create({name: 'A102', baseRent: 3000, workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID, roomTypeId: 0, status: 'VACANT'}),
        ];
        const result = await repo.createMany(rooms);

        expect(result).toHaveLength(2);
        expect(result.map((r) => r.name)).toEqual(['A101', 'A102']);
        expect(result.map((r) => r.id)).toEqual(['room-1', 'room-2']);
        expect(prisma.room.createManyAndReturn).toHaveBeenCalledTimes(1);
        expect(prisma.room.createManyAndReturn).toHaveBeenCalledWith({
            data: [
                {id: undefined, name: 'A101', roomTypeId: 0, baseRent: 3000, status: 'VACANT', workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID},
                {id: undefined, name: 'A102', roomTypeId: 0, baseRent: 3000, status: 'VACANT', workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID},
            ],
        });
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });
});

// phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
describe('RoomPrismaRepository — tenant scope', () => {
    it('Rule A: counts rooms of every workspace of the tenant and nothing from other tenants', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.count).mockResolvedValueOnce(7);

        const count = await new RoomPrismaRepository(prisma).countByTenantId(TENANT_ID);

        expect(count).toBe(7);
        expect(prisma.room.count).toHaveBeenCalledWith({where: {tenantId: TENANT_ID, deletedAt: null}});
    });

    it('Rule B: stores the tenantId and a plain workSpaceId when creating a room (no relation to workspaces)', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.create).mockResolvedValueOnce(mockExisting);

        await new RoomPrismaRepository(prisma).create(RoomEntity.create({
            name: 'A101', baseRent: 3000, workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID, roomTypeId: 0, status: 'VACANT',
        }));

        const data = vi.mocked(prisma.room.create).mock.calls[0][0].data as Record<string, unknown>;
        expect(data).toMatchObject({workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID});
        expect(data).not.toHaveProperty('workspace');
    });

    it('never changes the tenant or uses a workspace relation when updating a room', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(mockExisting);
        vi.mocked(prisma.room.update).mockResolvedValueOnce(mockExisting);

        await new RoomPrismaRepository(prisma).update(RoomEntity.create({
            id: ROOM_ID, name: 'A102', baseRent: 3000, workSpaceId: WORKSPACE_ID, roomTypeId: 0, status: 'VACANT',
        }));

        const data = vi.mocked(prisma.room.update).mock.calls[0][0].data as Record<string, unknown>;
        expect(data).not.toHaveProperty('workspace');
        expect(data).not.toHaveProperty('tenantId');
    });
});

// phase 4 — meter กรองมิเตอร์ของห้องที่ถูกลบผ่าน RoomPublicService แทน join room
// ดู docs/fix/architecture/phase4-meter-boundary.md
describe('RoomPrismaRepository.findLiveIdsByWorkSpaceId', () => {
    it('Rule B: returns the ids of non-deleted rooms of the workspace only', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.findMany).mockResolvedValueOnce([{id: 'room-1'}, {id: 'room-2'}] as never);

        const ids = await new RoomPrismaRepository(prisma).findLiveIdsByWorkSpaceId(WORKSPACE_ID);

        expect(ids).toEqual(['room-1', 'room-2']);
        expect(prisma.room.findMany).toHaveBeenCalledWith({
            where: {workSpaceId: WORKSPACE_ID, deletedAt: null},
            select: {id: true},
        });
    });
});

// phase 5b — billing อ่านห้องผ่าน RoomPublicService แทน client.room (docs/fix/architecture/phase5b-billing-room-boundary.md)
describe('RoomPrismaRepository — reads for billing', () => {
    it('Rule C: returns id and base rent of the live rooms of the workspace, any status', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.findMany).mockResolvedValueOnce([{id: 'room-1', baseRent: makeDecimal(3500)}] as never);

        const rooms = await new RoomPrismaRepository(prisma).findLiveRents({workSpaceId: WORKSPACE_ID});

        expect(rooms).toEqual([{id: 'room-1', baseRent: 3500}]);
        expect(prisma.room.findMany).toHaveBeenCalledWith({
            where: {workSpaceId: WORKSPACE_ID, deletedAt: null},
            select: {id: true, baseRent: true},
        });
    });

    it('Rule C: narrows the live rooms to the requested ids', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.findMany).mockResolvedValueOnce([] as never);

        await new RoomPrismaRepository(prisma).findLiveRents({workSpaceId: WORKSPACE_ID, ids: ['room-1']});

        expect(vi.mocked(prisma.room.findMany).mock.calls[0][0]!.where).toEqual({workSpaceId: WORKSPACE_ID, deletedAt: null, id: {in: ['room-1']}});
    });

    it('Rule G: returns names of the requested rooms including deleted ones', async () => {
        const prisma = makePrisma();
        vi.mocked(prisma.room.findMany).mockResolvedValueOnce([{id: 'room-1', name: 'A101'}] as never);

        const names = await new RoomPrismaRepository(prisma).findNamesByIds({ids: ['room-1'], workSpaceId: WORKSPACE_ID});

        expect(names).toEqual([{id: 'room-1', name: 'A101'}]);
        expect(prisma.room.findMany).toHaveBeenCalledWith({
            where: {id: {in: ['room-1']}, workSpaceId: WORKSPACE_ID},
            select: {id: true, name: true},
        });
    });
});

// APP-20 — partial unique index (workSpaceId, name) WHERE deletedAt IS NULL กัน 2 request พร้อมกันที่ check ระดับแอปไม่ครอบ
// ดู docs/feature/launch/phase1-sales-launch.md § 5
describe('RoomPrismaRepository — unique room name violations', () => {
    const uniqueViolation = () => new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {code: 'P2002', clientVersion: 'test'});
    const entity = () => RoomEntity.create({
        name: 'A101', baseRent: 3000, workSpaceId: WORKSPACE_ID, tenantId: TENANT_ID, roomTypeId: 0, status: 'VACANT',
    });
    let prisma: PrismaClient;
    let repo: RoomPrismaRepository;

    beforeEach(() => {
        prisma = makePrisma();
        repo = new RoomPrismaRepository(prisma);
    });

    it('Rule G: maps a unique violation on create to RoomNameExistError', async () => {
        vi.mocked(prisma.room.create).mockRejectedValueOnce(uniqueViolation());

        await expect(repo.create(entity())).rejects.toBeInstanceOf(RoomNameExistError);
    });

    it('Rule G: maps a unique violation on update to RoomNameExistError', async () => {
        vi.mocked(prisma.room.findFirst).mockResolvedValueOnce(mockExisting);
        vi.mocked(prisma.room.update).mockRejectedValueOnce(uniqueViolation());

        await expect(repo.update(RoomEntity.create({...mockExisting, baseRent: 3000}))).rejects.toBeInstanceOf(RoomNameExistError);
    });

    it('Rule G: maps a unique violation on createMany to RoomBatchNameExistError', async () => {
        vi.mocked(prisma.room.createManyAndReturn).mockRejectedValueOnce(uniqueViolation());

        await expect(repo.createMany([entity()])).rejects.toBeInstanceOf(RoomBatchNameExistError);
    });

    it('rethrows any other database error unchanged', async () => {
        const other = new Prisma.PrismaClientKnownRequestError('Foreign key failed', {code: 'P2003', clientVersion: 'test'});
        vi.mocked(prisma.room.create).mockRejectedValueOnce(other);

        await expect(repo.create(entity())).rejects.toBe(other);
    });
});
