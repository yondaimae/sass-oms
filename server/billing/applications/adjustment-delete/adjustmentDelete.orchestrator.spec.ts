import {describe, it, expect, vi, beforeEach} from 'vitest';
import {AdjustmentDeleteOrchestrator} from './adjustmentDelete.orchestrator';
import {IAdjustmentRepository} from '@/server/billing/domain/repositories/adjustment.repository';
import {AdjustmentEntity} from '@/server/billing/domain/entities/adjustment.entity';
import {AdjustmentNotFoundError} from '@/server/billing/domain/errors/billing.error';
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

const EXISTING = AdjustmentEntity.create({
    id: 'adj-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ส่วนลด', amount: 500, type: 'DISCOUNT',
    startMonth: '2026-01', endMonth: '9999-12',
});

const makeGuard = (shouldReject = false): AdjustmentEditableGuardService => {
    const guard = {
        assertCreatable: vi.fn(),
        assertUpdatable: vi.fn(),
        assertDeletable: vi.fn().mockImplementation(async () => {
            if (shouldReject) throw new Error('locked');
        }),
        findLockedUntilMonth: vi.fn(),
    };
    return guard as unknown as AdjustmentEditableGuardService;
};

describe('AdjustmentDeleteOrchestrator', () => {
    let repo: IAdjustmentRepository;

    beforeEach(() => {
        repo = makeRepo();
        vi.mocked(repo.findById).mockResolvedValue(EXISTING);
    });

    it('throws AdjustmentNotFoundError when the row does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        const orchestrator = new AdjustmentDeleteOrchestrator(repo, makeGuard());
        await expect(orchestrator.execute('adj-1', 'ws-1')).rejects.toBeInstanceOf(AdjustmentNotFoundError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('checks assertDeletable with the existing row period before deleting', async () => {
        const guard = makeGuard();
        vi.mocked(repo.softDelete).mockResolvedValueOnce(EXISTING);
        const orchestrator = new AdjustmentDeleteOrchestrator(repo, guard);
        await orchestrator.execute('adj-1', 'ws-1');
        expect(guard.assertDeletable).toHaveBeenCalledWith('ws-1', '2026-01', '9999-12');
    });

    it('propagates the guard rejection and does not delete when the period is locked', async () => {
        const orchestrator = new AdjustmentDeleteOrchestrator(repo, makeGuard(true));
        await expect(orchestrator.execute('adj-1', 'ws-1')).rejects.toThrow('locked');
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('returns the deleted entity on success', async () => {
        vi.mocked(repo.softDelete).mockResolvedValueOnce(EXISTING);
        const orchestrator = new AdjustmentDeleteOrchestrator(repo, makeGuard());
        const result = await orchestrator.execute('adj-1', 'ws-1');
        expect(result).toBe(EXISTING);
    });
});
