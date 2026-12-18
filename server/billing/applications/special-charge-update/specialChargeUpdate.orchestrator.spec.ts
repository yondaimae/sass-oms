import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {BillingRoomNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {SpecialChargeUpdateOrchestrator} from './specialChargeUpdate.orchestrator';
import {ISpecialChargeRepository} from '@/server/billing/domain/repositories/specialCharge.repository';
import {SpecialChargeNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {SpecialChargeEntity} from '@/server/billing/domain/entities/specialCharge.entity';
import {SpecialChargeCommand} from '@/server/billing/applications/dto/specialCharge.dto';
import {SpecialChargeEditableGuardService} from '@/server/billing/domain/services/specialChargeEditableGuard.service';

const makeRepo = (): ISpecialChargeRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    reviseCorrection: vi.fn(),
    createForInvoice: vi.fn(),
    deactivateSource: vi.fn(),
});

const makeGuard = (shouldReject = false): SpecialChargeEditableGuardService => {
    const guard = {
        isLocked: vi.fn(),
        assertCreatable: vi.fn(),
        assertUpdatable: vi.fn().mockImplementation(async () => {
            if (shouldReject) throw new Error('locked');
        }),
        assertDeletable: vi.fn(),
    };
    return guard as unknown as SpecialChargeEditableGuardService;
};

const OCCURRED_AT = new Date('2026-06-15');

const EXISTING = SpecialChargeEntity.create({
    id: 'charge-1', roomId: 'room-1', workSpaceId: 'ws-1', description: 'ค่าทำกุญแจหาย', amount: 300, isPaid: false,
    occurredAt: OCCURRED_AT,
});

const COMMAND: SpecialChargeCommand = {
    id: 'charge-1',
    roomId: 'room-1',
    workSpaceId: 'ws-1',
    description: 'ค่าทำกุญแจหาย (แก้ไข)',
    amount: 350,
    isPaid: false,
};

describe('SpecialChargeUpdateOrchestrator', () => {
    let repo: ISpecialChargeRepository;
    let orchestrator: SpecialChargeUpdateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        vi.mocked(repo.findById).mockResolvedValue(EXISTING);
        orchestrator = new SpecialChargeUpdateOrchestrator(repo, makeGuard(), makeBillingRoomRepo());
    });

    it('throws SpecialChargeNotFoundError when the row does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(SpecialChargeNotFoundError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('checks assertUpdatable with the existing occurredAt before updating', async () => {
        const guard = makeGuard();
        vi.mocked(repo.update).mockResolvedValueOnce(EXISTING);
        orchestrator = new SpecialChargeUpdateOrchestrator(repo, guard, makeBillingRoomRepo());

        await orchestrator.execute(COMMAND);

        expect(guard.assertUpdatable).toHaveBeenCalledWith('ws-1', OCCURRED_AT);
    });

    it('propagates the guard rejection and does not update when already invoiced', async () => {
        orchestrator = new SpecialChargeUpdateOrchestrator(repo, makeGuard(true), makeBillingRoomRepo());
        await expect(orchestrator.execute(COMMAND)).rejects.toThrow('locked');
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('returns the updated entity on success', async () => {
        vi.mocked(repo.update).mockResolvedValueOnce(EXISTING);
        const result = await orchestrator.execute(COMMAND);
        expect(result).toBe(EXISTING);
    });

    // phase 5b — ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แทนการอ่าน client.room ใน repository
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    it('Rule D: rejects a room that is not a live room of the workspace with BillingRoomNotFoundError', async () => {
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const guarded = new SpecialChargeUpdateOrchestrator(repo, makeGuard(), roomRepo);

        await expect(guarded.execute(COMMAND)).rejects.toBeInstanceOf(BillingRoomNotFoundError);
        expect(repo.update).not.toHaveBeenCalled();
    });
});
