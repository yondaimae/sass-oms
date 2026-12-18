import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomFindOccupiedOrchestrator} from './roomFindOccupied.orchestrator';
import {IRoomRepository} from '@/server/rooms/domain/repositories/room.repository';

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

describe('RoomFindOccupiedOrchestrator', () => {
    let repo: IRoomRepository;
    let orchestrator: RoomFindOccupiedOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RoomFindOccupiedOrchestrator(repo);
    });

    it('delegates to repository.findOccupiedByIds with the same arguments', async () => {
        vi.mocked(repo.findOccupiedByIds).mockResolvedValueOnce([]);
        await orchestrator.execute(['room-1'], 'ws-1');
        expect(repo.findOccupiedByIds).toHaveBeenCalledWith(['room-1'], 'ws-1');
    });

    it('returns whatever the repository returns', async () => {
        const rooms = [{name: 'A101', baseRent: 3000, roomTypeId: 1, status: 'OCCUPIED' as const}];
        vi.mocked(repo.findOccupiedByIds).mockResolvedValueOnce(rooms);
        const result = await orchestrator.execute([], 'ws-1');
        expect(result).toBe(rooms);
    });
});
