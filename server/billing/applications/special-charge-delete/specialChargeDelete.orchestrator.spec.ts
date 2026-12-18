import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SpecialChargeDeleteOrchestrator} from './specialChargeDelete.orchestrator';
import {ISpecialChargeRepository} from '@/server/billing/domain/repositories/specialCharge.repository';
import {SpecialChargeNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {SpecialChargeEntity} from '@/server/billing/domain/entities/specialCharge.entity';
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
        assertUpdatable: vi.fn(),
        assertDeletable: vi.fn().mockImplementation(async () => {
            if (shouldReject) throw new Error('locked');
        }),
    };
    return guard as unknown as SpecialChargeEditableGuardService;
};

const OCCURRED_AT = new Date('2026-06-15');

const EXISTING = SpecialChargeEntity.create({
    id: 'charge-1', roomId: 'room-1', workSpaceId: 'ws-1', description: 'ค่าทำกุญแจหาย', amount: 300, isPaid: false,
    occurredAt: OCCURRED_AT,
});

describe('SpecialChargeDeleteOrchestrator', () => {
    let repo: ISpecialChargeRepository;

    beforeEach(() => {
        repo = makeRepo();
        vi.mocked(repo.findById).mockResolvedValue(EXISTING);
    });

    it('throws SpecialChargeNotFoundError when the row does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        const orchestrator = new SpecialChargeDeleteOrchestrator(repo, makeGuard());
        await expect(orchestrator.execute('charge-1', 'ws-1')).rejects.toBeInstanceOf(SpecialChargeNotFoundError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('checks assertDeletable with the existing occurredAt before deleting', async () => {
        const guard = makeGuard();
        vi.mocked(repo.softDelete).mockResolvedValueOnce(EXISTING);
        const orchestrator = new SpecialChargeDeleteOrchestrator(repo, guard);
        await orchestrator.execute('charge-1', 'ws-1');
        expect(guard.assertDeletable).toHaveBeenCalledWith('ws-1', OCCURRED_AT);
    });

    it('propagates the guard rejection and does not delete when already invoiced', async () => {
        const orchestrator = new SpecialChargeDeleteOrchestrator(repo, makeGuard(true));
        await expect(orchestrator.execute('charge-1', 'ws-1')).rejects.toThrow('locked');
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('returns the deleted entity on success', async () => {
        vi.mocked(repo.softDelete).mockResolvedValueOnce(EXISTING);
        const orchestrator = new SpecialChargeDeleteOrchestrator(repo, makeGuard());
        const result = await orchestrator.execute('charge-1', 'ws-1');
        expect(result).toBe(EXISTING);
    });
});
