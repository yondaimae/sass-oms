import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {BillingRoomNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {AdjustmentUpdateOrchestrator} from './adjustmentUpdate.orchestrator';
import {IAdjustmentRepository} from '@/server/billing/domain/repositories/adjustment.repository';
import {AdjustmentNotFoundError, AdjustmentPeriodOverlapError} from '@/server/billing/domain/errors/billing.error';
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

const makeGuard = (): AdjustmentEditableGuardService => {
    const guard = {
        assertCreatable: vi.fn(),
        assertUpdatable: vi.fn(),
        assertDeletable: vi.fn(),
        findLockedUntilMonth: vi.fn().mockResolvedValue(null),
    };
    return guard as unknown as AdjustmentEditableGuardService;
};

const EXISTING = AdjustmentEntity.create({
    id: 'adj-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 500, type: 'DISCOUNT',
    startMonth: '2026-01', endMonth: '9999-12',
});

const COMMAND: AdjustmentCommand = {
    id: 'adj-1',
    roomId: 'room-1',
    workSpaceId: 'ws-1',
    name: 'ส่วนลดค่าห้องพิเศษ',
    amount: 600,
    type: 'DISCOUNT',
    startMonth: '2026-01',
    endMonth: '9999-12',
};

describe('AdjustmentUpdateOrchestrator', () => {
    let repo: IAdjustmentRepository;
    let orchestrator: AdjustmentUpdateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        vi.mocked(repo.findById).mockResolvedValue(EXISTING);
        orchestrator = new AdjustmentUpdateOrchestrator(repo, makeGuard(), makeBillingRoomRepo());
    });

    it('throws AdjustmentNotFoundError when the row does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(AdjustmentNotFoundError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('throws AdjustmentPeriodOverlapError when another row already uses the name/period', async () => {
        vi.mocked(repo.findOverlapping).mockResolvedValueOnce(AdjustmentEntity.create({
            id: 'other-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 500, type: 'DISCOUNT',
            startMonth: '2026-01', endMonth: '9999-12',
        }));

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(AdjustmentPeriodOverlapError);
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('excludes itself (id) from the duplicate-name/period check', async () => {
        vi.mocked(repo.findOverlapping).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(AdjustmentEntity.create({
            id: 'adj-2', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 600, type: 'DISCOUNT',
            startMonth: '2026-01', endMonth: '9999-12',
        }));

        await orchestrator.execute(COMMAND);

        expect(repo.findOverlapping).toHaveBeenCalledWith('ส่วนลดค่าห้องพิเศษ', 'room-1', 'ws-1', '2026-01', '9999-12', 'adj-1');
    });

    it('proceeds to update when there is no overlap', async () => {
        vi.mocked(repo.findOverlapping).mockResolvedValueOnce(null);
        vi.mocked(repo.update).mockResolvedValueOnce(AdjustmentEntity.create({
            id: 'adj-2', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลดค่าห้องพิเศษ', amount: 600, type: 'DISCOUNT',
            startMonth: '2026-01', endMonth: '9999-12',
        }));

        const result = await orchestrator.execute(COMMAND);

        expect(result.id).toBe('adj-2');
    });

    // phase 5b — ห้องเช็คที่ orchestrator ผ่าน RoomPublicService แทนการอ่าน client.room ใน repository
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    it('Rule D: rejects a room that is not a live room of the workspace with BillingRoomNotFoundError', async () => {
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const guarded = new AdjustmentUpdateOrchestrator(repo, makeGuard(), roomRepo);

        await expect(guarded.execute(COMMAND)).rejects.toBeInstanceOf(BillingRoomNotFoundError);
        expect(repo.update).not.toHaveBeenCalled();
    });
});
