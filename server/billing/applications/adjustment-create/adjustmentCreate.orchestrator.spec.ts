import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {BillingRoomNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {AdjustmentCreateOrchestrator} from './adjustmentCreate.orchestrator';
import {IAdjustmentRepository} from '@/server/billing/domain/repositories/adjustment.repository';
import {AdjustmentPeriodOverlapError} from '@/server/billing/domain/errors/billing.error';
import {AdjustmentEntity} from '@/server/billing/domain/entities/adjustment.entity';
import {AdjustmentCommand} from '@/server/billing/applications/dto/adjustment.dto';
import {AdjustmentEditableGuardService} from '@/server/billing/domain/services/adjustmentEditableGuard.service';

const makeRepo = (): IAdjustmentRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    findOverlapping: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    reviseCorrection: vi.fn(),
    createForInvoice: vi.fn(),
    deactivateSource: vi.fn(),
});

const makeGuard = (shouldReject = false): AdjustmentEditableGuardService => {
    const guard = {
        assertCreatable: vi.fn().mockImplementation(async () => {
            if (shouldReject) throw new Error('locked');
        }),
        assertUpdatable: vi.fn(),
        assertDeletable: vi.fn(),
        findLockedUntilMonth: vi.fn().mockResolvedValue(null),
    };
    return guard as unknown as AdjustmentEditableGuardService;
};

const COMMAND: AdjustmentCommand = {
    roomId: 'room-1',
    workSpaceId: 'ws-1',
    name: 'ส่วนลดค่าห้องพิเศษ',
    amount: 500,
    type: 'DISCOUNT',
    startMonth: '2026-01',
    endMonth: '9999-12',
};

describe('AdjustmentCreateOrchestrator', () => {
    let repo: IAdjustmentRepository;
    let orchestrator: AdjustmentCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new AdjustmentCreateOrchestrator(repo, makeGuard(), makeBillingRoomRepo());
    });

    it('throws AdjustmentPeriodOverlapError when the name/period overlaps an existing row in the room', async () => {
        vi.mocked(repo.findOverlapping).mockResolvedValueOnce(AdjustmentEntity.create({
            id: 'existing-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 500, type: 'DISCOUNT',
            startMonth: '2026-01', endMonth: '9999-12',
        }));

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(AdjustmentPeriodOverlapError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('scopes the overlap check to the same room, workspace, name and period', async () => {
        vi.mocked(repo.findOverlapping).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(AdjustmentEntity.create({
            id: 'adj-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 500, type: 'DISCOUNT',
            startMonth: '2026-01', endMonth: '9999-12',
        }));

        await orchestrator.execute(COMMAND);

        expect(repo.findOverlapping).toHaveBeenCalledWith('ส่วนลดค่าห้องพิเศษ', 'room-1', 'ws-1', '2026-01', '9999-12');
    });

    it('creates with isActive:true, reason=REASON_INITIAL and referenceId=null when there is no overlap', async () => {
        vi.mocked(repo.findOverlapping).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(AdjustmentEntity.create({
            id: 'adj-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 500, type: 'DISCOUNT',
            startMonth: '2026-01', endMonth: '9999-12',
        }));

        const result = await orchestrator.execute(COMMAND);

        expect(result.id).toBe('adj-1');
        const createdEntity = vi.mocked(repo.create).mock.calls[0][0];
        expect(createdEntity.toJSON()).toMatchObject({isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null});
    });

    it('propagates the guard rejection when the period is already locked by an existing billing cycle', async () => {
        orchestrator = new AdjustmentCreateOrchestrator(repo, makeGuard(true), makeBillingRoomRepo());
        await expect(orchestrator.execute(COMMAND)).rejects.toThrow('locked');
        expect(repo.create).not.toHaveBeenCalled();
    });

    // Rule A — client กำหนด lineage ของ adjustment ใหม่เองไม่ได้ (docs/fix/billing/adjustment-previous-id-unvalidated.md)
    it('creates a new adjustment with no lineage even if the client sends previousId', async () => {
        vi.mocked(repo.findOverlapping).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(AdjustmentEntity.create({
            id: 'adj-2', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 500, type: 'DISCOUNT',
            startMonth: '2026-07', endMonth: '9999-12',
        }));

        await orchestrator.execute({...COMMAND, previousId: 'adj-of-another-workspace'} as AdjustmentCommand);

        const createdEntity = vi.mocked(repo.create).mock.calls[0][0];
        expect(createdEntity.toJSON()).toMatchObject({referenceId: null});
    });

    it('defaults referenceId to null when previousId is not provided (normal create)', async () => {
        vi.mocked(repo.findOverlapping).mockResolvedValueOnce(null);
        vi.mocked(repo.create).mockResolvedValueOnce(AdjustmentEntity.create({
            id: 'adj-2', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 500, type: 'DISCOUNT',
            startMonth: '2026-01', endMonth: '9999-12',
        }));

        await orchestrator.execute(COMMAND);

        const createdEntity = vi.mocked(repo.create).mock.calls[0][0];
        expect(createdEntity.toJSON()).toMatchObject({referenceId: null});
    });

    // phase 5b — ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แทนการอ่าน client.room ใน repository
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    it('Rule D: rejects a room that is not a live room of the workspace with BillingRoomNotFoundError', async () => {
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const guarded = new AdjustmentCreateOrchestrator(repo, makeGuard(), roomRepo);

        await expect(guarded.execute(COMMAND)).rejects.toBeInstanceOf(BillingRoomNotFoundError);
        expect(repo.create).not.toHaveBeenCalled();
    });
});
