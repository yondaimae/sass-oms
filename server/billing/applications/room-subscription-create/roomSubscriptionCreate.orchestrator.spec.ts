import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {BillingRoomNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionCreateOrchestrator} from './roomSubscriptionCreate.orchestrator';
import {IRoomSubscriptionRepository} from '@/server/billing/domain/repositories/roomSubscription.repository';
import {RoomSubscriptionNameExistError} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionEntity} from '@/server/billing/domain/entities/roomSubscription.entity';
import {RoomSubscriptionCommand} from '@/server/billing/applications/dto/roomSubscription.dto';

const makeRepo = (): IRoomSubscriptionRepository => ({
    create: vi.fn(),
    createMany: vi.fn(),
    findById: vi.fn(),
    findByName: vi.fn(),
    findByNameAcrossRooms: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    reviseCorrection: vi.fn(),
    createForInvoice: vi.fn(),
    deactivateSource: vi.fn(),
    findExistingNamesAcrossRooms: vi.fn(),
    findCurrentActive: vi.fn(),
    softDeleteMany: vi.fn(),
    replaceMany: vi.fn(),
});

const COMMAND: RoomSubscriptionCommand = {
    roomId: 'room-1',
    workSpaceId: 'ws-1',
    name: 'ค่าที่จอดรถ',
    amount: 200,
    isActive: true,
};

describe('RoomSubscriptionCreateOrchestrator', () => {
    let repo: IRoomSubscriptionRepository;
    let orchestrator: RoomSubscriptionCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new RoomSubscriptionCreateOrchestrator(repo, makeBillingRoomRepo());
    });

    it('throws RoomSubscriptionNameExistError when the name is already used in the room', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(RoomSubscriptionEntity.create({
            id: 'existing-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ค่าที่จอดรถ', amount: 200, isActive: true,
        }));

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(RoomSubscriptionNameExistError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('creates with reason=REASON_INITIAL and referenceId=null when the name is free', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(RoomSubscriptionEntity.create({
            id: 'room-sub-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ค่าที่จอดรถ', amount: 200, isActive: true,
        }));

        const result = await orchestrator.execute(COMMAND);

        expect(result?.id).toBe('room-sub-1');
        const createdEntity = vi.mocked(repo.create).mock.calls[0][0];
        expect(createdEntity.toJSON()).toMatchObject({reason: 'บันทึกประจำเดือน', referenceId: null});
    });

    it('scopes the duplicate-name check to the same room and workspace', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(RoomSubscriptionEntity.create({
            id: 'room-sub-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ค่าที่จอดรถ', amount: 200, isActive: true,
        }));

        await orchestrator.execute(COMMAND);

        expect(repo.findByName).toHaveBeenCalledWith('ค่าที่จอดรถ', 'room-1', 'ws-1');
    });

    // phase 5b — ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แทนการอ่าน client.room ใน repository
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    it('Rule D: rejects a room that is not a live room of the workspace with BillingRoomNotFoundError', async () => {
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const guarded = new RoomSubscriptionCreateOrchestrator(repo, roomRepo);

        await expect(guarded.execute(COMMAND)).rejects.toBeInstanceOf(BillingRoomNotFoundError);
        expect(repo.create).not.toHaveBeenCalled();
    });
});
