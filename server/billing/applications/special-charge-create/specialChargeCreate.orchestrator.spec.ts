import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {BillingRoomNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {SpecialChargeCreateOrchestrator} from './specialChargeCreate.orchestrator';
import {ISpecialChargeRepository} from '@/server/billing/domain/repositories/specialCharge.repository';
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
        assertCreatable: vi.fn().mockImplementation(async () => {
            if (shouldReject) throw new Error('locked');
        }),
        assertUpdatable: vi.fn(),
        assertDeletable: vi.fn(),
    };
    return guard as unknown as SpecialChargeEditableGuardService;
};

const COMMAND: SpecialChargeCommand = {
    roomId: 'room-1',
    workSpaceId: 'ws-1',
    description: 'ค่าทำกุญแจหาย',
    amount: 300,
    isPaid: false,
    occurredAt: new Date('2026-06-15'),
};

describe('SpecialChargeCreateOrchestrator', () => {
    let repo: ISpecialChargeRepository;
    let orchestrator: SpecialChargeCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new SpecialChargeCreateOrchestrator(repo, makeGuard(), makeBillingRoomRepo());
    });

    it('checks assertCreatable with the given occurredAt before creating', async () => {
        vi.mocked(repo.create).mockResolvedValueOnce(SpecialChargeEntity.create({
            id: 'charge-1', roomId: 'room-1', workSpaceId: 'ws-1', description: 'ค่าทำกุญแจหาย', amount: 300, isPaid: false,
        }));
        const guard = makeGuard();
        orchestrator = new SpecialChargeCreateOrchestrator(repo, guard, makeBillingRoomRepo());

        await orchestrator.execute(COMMAND);

        expect(guard.assertCreatable).toHaveBeenCalledWith('ws-1', COMMAND.occurredAt);
    });

    it('defaults occurredAt to now() for the guard check when not provided', async () => {
        vi.mocked(repo.create).mockResolvedValueOnce(SpecialChargeEntity.create({
            id: 'charge-1', roomId: 'room-1', workSpaceId: 'ws-1', description: 'ค่าทำกุญแจหาย', amount: 300, isPaid: false,
        }));
        const guard = makeGuard();
        orchestrator = new SpecialChargeCreateOrchestrator(repo, guard, makeBillingRoomRepo());

        await orchestrator.execute({...COMMAND, occurredAt: undefined});

        expect(guard.assertCreatable).toHaveBeenCalledWith('ws-1', expect.any(Date));
    });

    it('creates with isActive:true, reason=REASON_INITIAL and referenceId=null', async () => {
        vi.mocked(repo.create).mockResolvedValueOnce(SpecialChargeEntity.create({
            id: 'charge-1', roomId: 'room-1', workSpaceId: 'ws-1', description: 'ค่าทำกุญแจหาย', amount: 300, isPaid: false,
        }));

        const result = await orchestrator.execute(COMMAND);

        expect(result.id).toBe('charge-1');
        const createdEntity = vi.mocked(repo.create).mock.calls[0][0];
        expect(createdEntity.toJSON()).toMatchObject({isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null});
    });

    it('propagates the guard rejection when occurredAt is already locked by an existing billing cycle', async () => {
        orchestrator = new SpecialChargeCreateOrchestrator(repo, makeGuard(true), makeBillingRoomRepo());
        await expect(orchestrator.execute(COMMAND)).rejects.toThrow('locked');
        expect(repo.create).not.toHaveBeenCalled();
    });

    // phase 5b — ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แทนการอ่าน client.room ใน repository
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    it('Rule D: rejects a room that is not a live room of the workspace with BillingRoomNotFoundError', async () => {
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const guarded = new SpecialChargeCreateOrchestrator(repo, makeGuard(), roomRepo);

        await expect(guarded.execute(COMMAND)).rejects.toBeInstanceOf(BillingRoomNotFoundError);
        expect(repo.create).not.toHaveBeenCalled();
    });
});
