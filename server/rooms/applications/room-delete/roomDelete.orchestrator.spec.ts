import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomDeleteOrchestrator} from './roomDelete.orchestrator';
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

describe('RoomDeleteOrchestrator', () => {
    let repo: IRoomRepository;
    let orchestrator: RoomDeleteOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RoomDeleteOrchestrator(repo);
    });

    it('throws when softDelete returns null', async () => {
        vi.mocked(repo.softDelete).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('room-1', 'ws-1')).rejects.toThrow('Failed to delete room');
    });

    it('resolves without error when softDelete succeeds', async () => {
        vi.mocked(repo.softDelete).mockResolvedValueOnce(
            RoomEntity.create({id: 'room-1', name: 'A101', baseRent: 3000, roomTypeId: 0, status: 'VACANT'}),
        );
        await expect(orchestrator.execute('room-1', 'ws-1')).resolves.toBeUndefined();
    });

    it('calls softDelete with the given room id and workSpaceId', async () => {
        vi.mocked(repo.softDelete).mockResolvedValueOnce(
            RoomEntity.create({id: 'room-1', name: 'A101', baseRent: 3000, roomTypeId: 0, status: 'VACANT'}),
        );
        await orchestrator.execute('room-1', 'ws-1');
        expect(repo.softDelete).toHaveBeenCalledWith('room-1', 'ws-1');
    });
});
