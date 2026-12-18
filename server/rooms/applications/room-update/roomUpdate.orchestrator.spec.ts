import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomUpdateOrchestrator} from './roomUpdate.orchestrator';
import {IRoomRepository} from '@/server/rooms/domain/repositories/room.repository';
import {RoomEntity} from '@/server/rooms/domain/entities/room.entity';
import {RoomNameExistError, RoomSaveError} from '@/server/rooms/domain/errors/rooms.error';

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

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    id: 'room-1',
    name: 'A101',
    baseRent: 3000,
    workSpaceId: 'ws-1',
    roomTypeId: 0,
    status: 'VACANT' as const,
    ...overrides,
});

describe('RoomUpdateOrchestrator', () => {
    let repo: IRoomRepository;
    let orchestrator: RoomUpdateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RoomUpdateOrchestrator(repo);
    });

    it('throws RoomNameExistError when another room already has the requested name', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(
            RoomEntity.create({id: 'other-room', name: 'A101', baseRent: 1000, roomTypeId: 0, status: 'VACANT'}),
        );
        await expect(orchestrator.execute(makeCommand({id: 'room-1'}))).rejects.toBeInstanceOf(RoomNameExistError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('allows the update when the name match is the room being updated itself', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(
            RoomEntity.create({id: 'room-1', name: 'A101', baseRent: 1000, roomTypeId: 0, status: 'VACANT'}),
        );
        vi.mocked(repo.update).mockResolvedValueOnce(
            RoomEntity.create({id: 'room-1', name: 'A101', baseRent: 3000, roomTypeId: 0, status: 'VACANT'}),
        );
        await expect(orchestrator.execute(makeCommand({id: 'room-1'}))).resolves.toBe('room-1');
    });

    it('throws RoomSaveError when repository.update returns null', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(RoomSaveError);
    });

    it('returns the updated room id on success', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(
            RoomEntity.create({id: 'room-1', name: 'A101', baseRent: 3000, roomTypeId: 0, status: 'VACANT'}),
        );
        const id = await orchestrator.execute(makeCommand());
        expect(id).toBe('room-1');
    });
});
