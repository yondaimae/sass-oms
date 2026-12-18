import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomListOrchestrator} from './roomList.orchestrator';
import {IRoomRepository} from '@/server/rooms/domain/repositories/room.repository';
import {RoomEntity} from '@/server/rooms/domain/entities/room.entity';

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

const makeListCommand = () => ({skip: 0, take: 50, filter: {workSpaceId: 'ws-1'}});

describe('RoomListOrchestrator', () => {
    let repo: IRoomRepository;
    let orchestrator: RoomListOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RoomListOrchestrator(repo);
    });

    it('returns an empty list when repository.list returns a falsy value', async () => {
        vi.mocked(repo.list).mockResolvedValueOnce(null as unknown as { data: RoomEntity[]; total: number });
        const result = await orchestrator.execute(makeListCommand());
        expect(result).toEqual({data: [], total: 0});
    });

    it('maps each room entity to the response shape', async () => {
        const createdAt = new Date('2025-01-01');
        const updatedAt = new Date('2025-01-02');
        const persisted = new RoomEntity({
            id: 'room-1',
            name: 'A101',
            baseRent: 3000,
            workSpaceId: 'ws-1',
            roomTypeId: 2,
            status: 'OCCUPIED',
            createdAt,
            updatedAt,
        });
        vi.mocked(repo.list).mockResolvedValueOnce({data: [persisted], total: 1});

        const result = await orchestrator.execute(makeListCommand());

        expect(result.data).toEqual([{
            id: 'room-1',
            name: 'A101',
            baseRent: 3000,
            status: 'OCCUPIED',
            workspaceId: 'ws-1',
            roomTypeId: 2,
            createdAt,
            updatedAt,
        }]);
    });

    it('returns the total from the repository response', async () => {
        vi.mocked(repo.list).mockResolvedValueOnce({data: [], total: 42});
        const result = await orchestrator.execute(makeListCommand());
        expect(result.total).toBe(42);
    });

    it('passes the command through to repository.list unchanged', async () => {
        vi.mocked(repo.list).mockResolvedValueOnce({data: [], total: 0});
        const command = makeListCommand();
        await orchestrator.execute(command);
        expect(repo.list).toHaveBeenCalledWith(command);
    });
});
