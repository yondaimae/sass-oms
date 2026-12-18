import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomExistAnyOrchestrator} from './roomExistAny.orchestrator';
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

describe('RoomExistAnyOrchestrator', () => {
    let repo: IRoomRepository;
    let orchestrator: RoomExistAnyOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RoomExistAnyOrchestrator(repo);
    });

    it('returns true when the workspace has at least one room', async () => {
        vi.mocked(repo.existsByWorkSpaceId).mockResolvedValueOnce(true);
        const result = await orchestrator.execute('ws-1');
        expect(result).toBe(true);
        expect(repo.existsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
    });

    it('returns false when the workspace has zero rooms', async () => {
        vi.mocked(repo.existsByWorkSpaceId).mockResolvedValueOnce(false);
        const result = await orchestrator.execute('ws-1');
        expect(result).toBe(false);
    });
});
