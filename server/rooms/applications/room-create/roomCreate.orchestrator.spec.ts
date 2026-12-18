import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomCreateOrchestrator} from './roomCreate.orchestrator';
import {IRoomRepository} from '@/server/rooms/domain/repositories/room.repository';
import {ITenantLimitRepository} from '@/server/rooms/domain/contracts/tenantLimit.repository';
import {RoomEntity} from '@/server/rooms/domain/entities/room.entity';
import {RoomLimitExceededError, RoomNameExistError, RoomPlanExpiredError, RoomSaveError} from '@/server/rooms/domain/errors/rooms.error';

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

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    name: 'A101',
    baseRent: 3000,
    workSpaceId: 'ws-1',
    tenantId: 'tenant-1',
    roomTypeId: 0,
    status: 'VACANT' as const,
    ...overrides,
});

describe('RoomCreateOrchestrator', () => {
    let repo: IRoomRepository;
    let tenantLimitRepo: ITenantLimitRepository;
    let orchestrator: RoomCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        tenantLimitRepo = makeTenantLimitRepo();
        orchestrator = new RoomCreateOrchestrator(repo, tenantLimitRepo);
        vi.mocked(repo.countByTenantId).mockResolvedValue(0);
        vi.mocked(tenantLimitRepo.checkCanCreateRoom).mockResolvedValue({allowed: true});
    });

    it('throws RoomLimitExceededError when the tenant limit check reports PLAN_LIMIT_EXCEEDED, without creating', async () => {
        vi.mocked(tenantLimitRepo.checkCanCreateRoom).mockResolvedValueOnce({allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'});
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(RoomLimitExceededError);
        expect(repo.findByName).not.toHaveBeenCalled();
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('throws RoomPlanExpiredError when the tenant limit check reports TENANT_EXPIRED, without creating', async () => {
        vi.mocked(tenantLimitRepo.checkCanCreateRoom).mockResolvedValueOnce({allowed: false, reason: 'TENANT_EXPIRED'});
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(RoomPlanExpiredError);
        expect(repo.findByName).not.toHaveBeenCalled();
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule A: counts rooms across every workspace under the same tenant, not just the target workspace, before checking name uniqueness', async () => {
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(4);
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(RoomEntity.create({id: 'room-1', name: 'A101', baseRent: 3000, roomTypeId: 0, status: 'VACANT'}));

        await orchestrator.execute(makeCommand({workSpaceId: 'ws-1'}));

        expect(repo.countByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(tenantLimitRepo.checkCanCreateRoom).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 4, requestedCount: 1});
    });

    it('throws RoomNameExistError when name is already taken', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(RoomEntity.create({
            name: 'A101', baseRent: 1000, roomTypeId: 0, status: 'VACANT',
        }));
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(RoomNameExistError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('checks name uniqueness scoped to the command workSpaceId', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(RoomEntity.create({id: 'room-1', name: 'A101', baseRent: 3000, roomTypeId: 0, status: 'VACANT'}));
        await orchestrator.execute(makeCommand({name: 'A101', workSpaceId: 'ws-1'}));
        expect(repo.findByName).toHaveBeenCalledWith('A101', 'ws-1');
    });

    it('throws RoomSaveError when repository.create returns null', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(RoomSaveError);
    });

    it('returns the new room id on success', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        const entity = RoomEntity.create({id: 'room-1', name: 'A101', baseRent: 3000, roomTypeId: 0, status: 'VACANT'});
        vi.mocked(repo.create).mockResolvedValueOnce(entity);
        const id = await orchestrator.execute(makeCommand());
        expect(id).toBe('room-1');
    });

    // phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
    it('Rule A: checks the plan limit against the tenant-wide count of the command tenant', async () => {
        vi.mocked(repo.countByTenantId).mockResolvedValueOnce(4);
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand());

        expect(repo.countByTenantId).toHaveBeenCalledWith('tenant-1');
        expect(tenantLimitRepo.checkCanCreateRoom).toHaveBeenCalledWith({workSpaceId: 'ws-1', currentCount: 4, requestedCount: 1});
    });

    it('Rule B: stores the tenantId of the command on the new room', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand());

        expect(vi.mocked(repo.create).mock.calls[0][0].toJSON().tenantId).toBe('tenant-1');
    });
});
