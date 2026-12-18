import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {BillingRoomNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionUpdateOrchestrator} from './roomSubscriptionUpdate.orchestrator';
import {IRoomSubscriptionRepository} from '@/server/billing/domain/repositories/roomSubscription.repository';
import {RoomSubscriptionNameExistError, RoomSubscriptionNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionEntity} from '@/server/billing/domain/entities/roomSubscription.entity';
import {RoomSubscriptionCommand} from '@/server/billing/applications/dto/roomSubscription.dto';
import {RoomSubscriptionEditableGuardService} from '@/server/billing/domain/services/roomSubscriptionEditableGuard.service';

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

const makeGuard = (shouldReject = false): RoomSubscriptionEditableGuardService => {
    const guard = {
        isLocked: vi.fn(),
        assertUpdatable: vi.fn().mockImplementation(async () => {
            if (shouldReject) throw new Error('locked');
        }),
        assertDeletable: vi.fn(),
    };
    return guard as unknown as RoomSubscriptionEditableGuardService;
};

const CREATED_AT = new Date('2026-06-01');

const EXISTING = RoomSubscriptionEntity.create({
    id: 'room-sub-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ค่าที่จอดรถ', amount: 200, isActive: true,
    createdAt: CREATED_AT,
});

const COMMAND: RoomSubscriptionCommand = {
    id: 'room-sub-1',
    roomId: 'room-1',
    workSpaceId: 'ws-1',
    name: 'ค่าที่จอดรถ',
    amount: 250,
    isActive: true,
};

describe('RoomSubscriptionUpdateOrchestrator', () => {
    let repo: IRoomSubscriptionRepository;
    let orchestrator: RoomSubscriptionUpdateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        vi.mocked(repo.findById).mockResolvedValue(EXISTING);
        orchestrator = new RoomSubscriptionUpdateOrchestrator(repo, makeGuard(), makeBillingRoomRepo());
    });

    it('throws RoomSubscriptionNotFoundError when the row does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(RoomSubscriptionNotFoundError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('checks assertUpdatable with the existing createdAt before checking the name/updating', async () => {
        const guard = makeGuard();
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(EXISTING);
        orchestrator = new RoomSubscriptionUpdateOrchestrator(repo, guard, makeBillingRoomRepo());

        await orchestrator.execute(COMMAND);

        expect(guard.assertUpdatable).toHaveBeenCalledWith('ws-1', CREATED_AT);
    });

    it('propagates the guard rejection and does not update when already invoiced', async () => {
        orchestrator = new RoomSubscriptionUpdateOrchestrator(repo, makeGuard(true), makeBillingRoomRepo());
        await expect(orchestrator.execute(COMMAND)).rejects.toThrow('locked');
        expect(repo.findByName).not.toHaveBeenCalled();
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('throws RoomSubscriptionNameExistError when another row already uses the name', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(RoomSubscriptionEntity.create({
            id: 'other-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ค่าที่จอดรถ', amount: 200, isActive: true,
        }));

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(RoomSubscriptionNameExistError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('excludes itself (id) from the duplicate-name check', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(RoomSubscriptionEntity.create({
            id: 'room-sub-2', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ค่าที่จอดรถ', amount: 250, isActive: true,
        }));

        await orchestrator.execute(COMMAND);

        expect(repo.findByName).toHaveBeenCalledWith('ค่าที่จอดรถ', 'room-1', 'ws-1', 'room-sub-1');
    });

    it('proceeds to update when not locked and the name is free', async () => {
        vi.mocked(repo.findByName).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(RoomSubscriptionEntity.create({
            id: 'room-sub-2', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ค่าที่จอดรถ', amount: 250, isActive: true,
        }));

        const result = await orchestrator.execute(COMMAND);

        expect(result?.id).toBe('room-sub-2');
    });

    // phase 5b — ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แทนการอ่าน client.room ใน repository
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    it('Rule D: rejects a room that is not a live room of the workspace with BillingRoomNotFoundError', async () => {
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const guarded = new RoomSubscriptionUpdateOrchestrator(repo, makeGuard(), roomRepo);

        await expect(guarded.execute(COMMAND)).rejects.toBeInstanceOf(BillingRoomNotFoundError);
        expect(repo.update).not.toHaveBeenCalled();
    });
});
