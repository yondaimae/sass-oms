import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomFindExistOrchestrator} from './roomFindExist.orchestrator';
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

describe('RoomFindExistOrchestrator', () => {
    let repo: IRoomRepository;
    let orchestrator: RoomFindExistOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RoomFindExistOrchestrator(repo);
    });

    it('delegates to repository.findExistByIds with the same arguments', async () => {
        vi.mocked(repo.findExistByIds).mockResolvedValueOnce([]);
        await orchestrator.execute(['room-1', 'room-2'], 'ws-1');
        expect(repo.findExistByIds).toHaveBeenCalledWith(['room-1', 'room-2'], 'ws-1');
    });

    it('returns whatever the repository returns', async () => {
        vi.mocked(repo.findExistByIds).mockResolvedValueOnce(['room-1']);
        const result = await orchestrator.execute(['room-1', 'room-2'], 'ws-1');
        expect(result).toEqual(['room-1']);
    });
});
