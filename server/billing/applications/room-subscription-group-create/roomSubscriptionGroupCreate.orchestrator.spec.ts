import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {BillingRoomNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionGroupCreateOrchestrator} from './roomSubscriptionGroupCreate.orchestrator';
import {IRoomSubscriptionRepository} from '@/server/billing/domain/repositories/roomSubscription.repository';
import {RoomSubscriptionNameExistError} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionEntity} from '@/server/billing/domain/entities/roomSubscription.entity';
import {RoomSubscriptionGroupCommand} from '@/server/billing/applications/dto/roomSubscription.dto';

const makeRepo = (): IRoomSubscriptionRepository => ({
    create: vi.fn(),
    createMany: vi.fn(),
    findById: vi.fn(),
    findByName: vi.fn(),
    findByNameAcrossRooms: vi.fn(),
    findExistingNamesAcrossRooms: vi.fn().mockResolvedValue([]),
    findCurrentActive: vi.fn(),
    softDeleteMany: vi.fn(),
    replaceMany: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    reviseCorrection: vi.fn(),
    createForInvoice: vi.fn(),
    deactivateSource: vi.fn(),
});

const COMMAND: RoomSubscriptionGroupCommand = {
    name: 'ค่าอินเทอร์เน็ต',
    workSpaceId: 'ws-1',
    amount: 300,
    isActive: true,
    roomIds: ['room-1', 'room-2', 'room-3'],
};

const entityFor = (roomId: string, id: string) => RoomSubscriptionEntity.create({
    id, roomId, workSpaceId: 'ws-1', name: 'ค่าอินเทอร์เน็ต', amount: 300, isActive: true,
});

describe('RoomSubscriptionGroupCreateOrchestrator', () => {
    let repo: IRoomSubscriptionRepository;
    let orchestrator: RoomSubscriptionGroupCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RoomSubscriptionGroupCreateOrchestrator(repo, makeBillingRoomRepo());
    });

    it('Rule 2: creates one row per selected room, all with the same name/amount/isActive, via one atomic createMany call', async () => {
        vi.mocked(repo.findExistingNamesAcrossRooms).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockResolvedValueOnce([
            entityFor('room-1', 'sub-1'),
            entityFor('room-2', 'sub-2'),
            entityFor('room-3', 'sub-3'),
        ]);

        const result = await orchestrator.execute(COMMAND);

        expect(result).toHaveLength(3);
        expect(repo.createMany).toHaveBeenCalledTimes(1);
        const entities = vi.mocked(repo.createMany).mock.calls[0][0];
        for (const entity of entities) {
            expect(entity.toJSON()).toMatchObject({
                name: 'ค่าอินเทอร์เน็ต', amount: 300, isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null,
            });
        }
        expect(entities.map((entity) => entity.toJSON().roomId)).toEqual(['room-1', 'room-2', 'room-3']);
    });

    it('Rule 3: rejects the whole batch and creates nothing when any selected room already has this name', async () => {
        vi.mocked(repo.findExistingNamesAcrossRooms).mockResolvedValueOnce(['room-2']);

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(RoomSubscriptionNameExistError);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('throws when createMany reports a room no longer exists', async () => {
        vi.mocked(repo.findExistingNamesAcrossRooms).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockResolvedValueOnce(null);

        await expect(orchestrator.execute(COMMAND)).rejects.toThrow('Failed to create room subscription');
    });

    it('checks the duplicate-name collision for every selected room in one batched call', async () => {
        vi.mocked(repo.findExistingNamesAcrossRooms).mockResolvedValueOnce([]);
        vi.mocked(repo.createMany).mockResolvedValueOnce([
            entityFor('room-1', 'sub-1'),
            entityFor('room-2', 'sub-2'),
            entityFor('room-3', 'sub-3'),
        ]);

        await orchestrator.execute(COMMAND);

        expect(repo.findExistingNamesAcrossRooms).toHaveBeenCalledTimes(1);
        expect(repo.findExistingNamesAcrossRooms).toHaveBeenCalledWith('ค่าอินเทอร์เน็ต', ['room-1', 'room-2', 'room-3'], 'ws-1');
    });

    // phase 5b — ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แทนการอ่าน client.room ใน repository
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    it('Rule D: rejects a room that is not a live room of the workspace with BillingRoomNotFoundError', async () => {
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const guarded = new RoomSubscriptionGroupCreateOrchestrator(repo, roomRepo);

        await expect(guarded.execute(COMMAND)).rejects.toBeInstanceOf(BillingRoomNotFoundError);
        expect(repo.createMany).not.toHaveBeenCalled();
    });
});
