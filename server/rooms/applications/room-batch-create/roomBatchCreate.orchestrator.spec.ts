import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ROOM_BATCH_LIMIT, RoomBatchCreateOrchestrator} from './roomBatchCreate.orchestrator';
import {IRoomRepository} from '@/server/rooms/domain/repositories/room.repository';
import {ITenantLimitRepository} from '@/server/rooms/domain/contracts/tenantLimit.repository';
import {RoomBatchGenerateService} from '@/server/rooms/domain/services/roomBatchGenerate.service';
import {RoomEntity} from '@/server/rooms/domain/entities/room.entity';
import {
    RoomBatchAfterSetupError,
    RoomBatchLimitExceededError,
    RoomBatchNameExistError,
    RoomBatchUnassignedError,
    RoomBatchUnknownRoomNumberError,
    RoomLimitExceededError,
    RoomPlanExpiredError,
} from '@/server/rooms/domain/errors/rooms.error';
import {RoomBatchCreateCommand} from '@/server/rooms/applications/dto/room.dto';

const makeRepo = (): IRoomRepository => ({
    create: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findByName: vi.fn(),
    findExistByNames: vi.fn(),
    findExistById: vi.fn(),
    findExistByIds: vi.fn(),
    findLiveIdsByWorkSpaceId: vi.fn(),
    findLiveRents: vi.fn(),
    findNamesByIds: vi.fn(),
    findOccupiedByIds: vi.fn(),
    existsByWorkSpaceId: vi.fn(),
    countByTenantId: vi.fn(),
    createMany: vi.fn(),
});

const makeTenantLimitRepo = (): ITenantLimitRepository => ({
    checkCanCreateRoom: vi.fn(),
});

const baseCommand: RoomBatchCreateCommand = {
    workSpaceId: 'ws-1',
    tenantId: 'tenant-1',
    excludedLocalSeqNumbers: [],
    includeBuildingName: true,
    includeFloorNumber: true,
    buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 2, excludedLocalSeqNumbers: []}]}],
    priceTiers: [{baseRent: 3000, roomNumbers: ['A101', 'A102']}],
    occupiedRoomNumbers: [],
};

describe('RoomBatchCreateOrchestrator', () => {
    let repo: IRoomRepository;
    let tenantLimitRepo: ITenantLimitRepository;
    let orchestrator: RoomBatchCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        tenantLimitRepo = makeTenantLimitRepo();
        orchestrator = new RoomBatchCreateOrchestrator(repo, new RoomBatchGenerateService(), tenantLimitRepo);
        vi.mocked(repo.countByTenantId).mockResolvedValue(0);
        vi.mocked(tenantLimitRepo.checkCanCreateRoom).mockResolvedValue({allowed: true});
        vi.mocked(repo.existsByWorkSpaceId).mockResolvedValue(false);
    });

    // APP-20 — วิซาร์ดสร้างหลายห้องใช้ได้เฉพาะหอที่ยังไม่มีห้อง (D4, docs/feature/launch/phase1-sales-launch.md § 5)
    it('Rule A (APP-20): rejects batch create when the workspace already has a live room', async () => {
        vi.mocked(repo.existsByWorkSpaceId).mockResolvedValueOnce(true);

        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(RoomBatchAfterSetupError);
        expect(repo.existsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(tenantLimitRepo.checkCanCreateRoom).not.toHaveBeenCalled();
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule B (APP-20): allows batch create for a workspace with no rooms, even when the tenant has rooms in another workspace', async () => {
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(12);
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockImplementationOnce(async (rooms: RoomEntity[]) => rooms);

        await expect(orchestrator.execute(baseCommand)).resolves.toEqual({count: 2});
        expect(repo.existsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
    });

    it('Rule G: throws RoomLimitExceededError and never touches the repository when the tenant limit check reports PLAN_LIMIT_EXCEEDED for the total requested count', async () => {
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(5);
        vi.mocked(tenantLimitRepo.checkCanCreateRoom).mockResolvedValueOnce({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});

        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(RoomLimitExceededError);
        expect(tenantLimitRepo.checkCanCreateRoom).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 5, requestedCount: 2});
        expect(repo.findExistByNames).not.toHaveBeenCalled();
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule G: throws RoomPlanExpiredError when the tenant limit check reports TENANT_EXPIRED', async () => {
        vi.mocked(tenantLimitRepo.checkCanCreateRoom).mockResolvedValueOnce({allowed: false, reason: 'TENANT_EXPIRED'});

        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(RoomPlanExpiredError);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule G/B: checks the tenant limit with rooms counted across every workspace under the same tenant, using the sum of all floor roomCounts as requestedCount', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockImplementationOnce(async (rooms) => rooms);

        await orchestrator.execute(baseCommand);

        expect(repo.countByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(tenantLimitRepo.checkCanCreateRoom).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 2});
    });

    it('Rule A: throws RoomBatchNameExistError when a generated name already exists in the workspace, without writing anything', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce(['A101']);

        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(RoomBatchNameExistError);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule B: throws RoomBatchUnassignedError when a generated room is not covered by any price tier', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        const command: RoomBatchCreateCommand = {
            ...baseCommand,
            priceTiers: [{baseRent: 3000, roomNumbers: ['A101']}], // A102 missing
        };

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(RoomBatchUnassignedError);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule B: throws RoomBatchUnassignedError when a generated room is claimed by two price tiers', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        const command: RoomBatchCreateCommand = {
            ...baseCommand,
            priceTiers: [
                {baseRent: 3000, roomNumbers: ['A101', 'A102']},
                {baseRent: 4000, roomNumbers: ['A102']},
            ],
        };

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(RoomBatchUnassignedError);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule C: throws RoomBatchUnknownRoomNumberError when a price tier references a room number that was never generated', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        const command: RoomBatchCreateCommand = {
            ...baseCommand,
            priceTiers: [{baseRent: 3000, roomNumbers: ['A101', 'A102', 'A999']}],
        };

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(RoomBatchUnknownRoomNumberError);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule E: throws RoomBatchLimitExceededError when total requested rooms exceed the cap, before generating or touching the repository', async () => {
        const command: RoomBatchCreateCommand = {
            ...baseCommand,
            buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: ROOM_BATCH_LIMIT + 1, excludedLocalSeqNumbers: []}]}],
            priceTiers: [{baseRent: 3000, roomNumbers: []}],
        };

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(RoomBatchLimitExceededError);
        expect(repo.findExistByNames).not.toHaveBeenCalled();
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule G: creates every generated room atomically with the correct baseRent per price tier on the happy path', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockImplementationOnce(async (rooms) => rooms);

        const result = await orchestrator.execute(baseCommand);

        expect(repo.createMany).toHaveBeenCalledTimes(1);
        const createdRooms = vi.mocked(repo.createMany).mock.calls[0][0] as RoomEntity[];
        expect(createdRooms).toHaveLength(2);
        expect(createdRooms.every((r) => r.baseRent === 3000)).toBe(true);
        expect(createdRooms.map((r) => r.name)).toEqual(['A101', 'A102']);
        expect(createdRooms.every((r) => r.workSpaceId === 'ws-1')).toBe(true);
        expect(result.count).toBe(2);
    });

    it('Rule H: assigns VACANT to every room when occupiedRoomNumbers is omitted (backward compatible)', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockImplementationOnce(async (rooms) => rooms);

        await orchestrator.execute(baseCommand);

        const createdRooms = vi.mocked(repo.createMany).mock.calls[0][0] as RoomEntity[];
        expect(createdRooms.every((r) => r.status === 'VACANT')).toBe(true);
    });

    it('Rule I: assigns OCCUPIED only to rooms listed in occupiedRoomNumbers, VACANT to the rest', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockImplementationOnce(async (rooms) => rooms);
        const command: RoomBatchCreateCommand = {
            ...baseCommand,
            occupiedRoomNumbers: ['A102'],
        };

        await orchestrator.execute(command);

        const createdRooms = vi.mocked(repo.createMany).mock.calls[0][0] as RoomEntity[];
        const byName = new Map(createdRooms.map((r) => [r.name, r.status]));
        expect(byName.get('A101')).toBe('VACANT');
        expect(byName.get('A102')).toBe('OCCUPIED');
    });

    it('Rule J: throws RoomBatchUnknownRoomNumberError when occupiedRoomNumbers references a room that was not generated', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        const command: RoomBatchCreateCommand = {
            ...baseCommand,
            occupiedRoomNumbers: ['A999'],
        };

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(RoomBatchUnknownRoomNumberError);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule K (per-floor exclusion): passes floor-level excludedLocalSeqNumbers through to the generate service, and still counts totalRequested from roomCount rather than from the skipped numbers', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockImplementationOnce(async (rooms) => rooms);
        const command: RoomBatchCreateCommand = {
            ...baseCommand,
            buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 2, excludedLocalSeqNumbers: [2]}]}],
            priceTiers: [{baseRent: 3000, roomNumbers: ['A101', 'A103']}], // A102 ถูกข้าม → A103 ชดเชย
        };

        const result = await orchestrator.execute(command);

        expect(result).toEqual({count: 2});
        expect(tenantLimitRepo.checkCanCreateRoom).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 2});
        const createdRooms = vi.mocked(repo.createMany).mock.calls[0][0] as RoomEntity[];
        expect(createdRooms.map((r) => r.name)).toEqual(['A101', 'A103']);
    });

    // phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
    it('Rule A: checks the plan limit against the tenant-wide count of the command tenant', async () => {
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(5);
        vi.mocked(tenantLimitRepo.checkCanCreateRoom).mockResolvedValueOnce({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});

        await expect(orchestrator.execute(baseCommand)).rejects.toBeInstanceOf(RoomLimitExceededError);

        expect(repo.countByTenantId).toHaveBeenCalledWith('tenant-1');
    });

    it('Rule B: stores the tenantId of the command on every generated room', async () => {
        vi.mocked(repo.findExistByNames).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockImplementationOnce(async (entities) => entities);

        await orchestrator.execute(baseCommand);

        const created = vi.mocked(repo.createMany).mock.calls[0][0];
        expect(created.length).toBeGreaterThan(0);
        expect(created.every((room) => room.toJSON().tenantId === 'tenant-1')).toBe(true);
    });
});
