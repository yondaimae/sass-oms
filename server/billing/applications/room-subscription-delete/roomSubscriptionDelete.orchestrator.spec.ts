import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomSubscriptionDeleteOrchestrator} from './roomSubscriptionDelete.orchestrator';
import {IRoomSubscriptionRepository} from '@/server/billing/domain/repositories/roomSubscription.repository';
import {RoomSubscriptionNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionEntity} from '@/server/billing/domain/entities/roomSubscription.entity';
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
        assertUpdatable: vi.fn(),
        assertDeletable: vi.fn().mockImplementation(async () => {
            if (shouldReject) throw new Error('locked');
        }),
    };
    return guard as unknown as RoomSubscriptionEditableGuardService;
};

const CREATED_AT = new Date('2026-06-01');

const EXISTING = RoomSubscriptionEntity.create({
    id: 'room-sub-1', roomId: 'room-1', workSpaceId: 'ws-1', name: 'ค่าที่จอดรถ', amount: 200, isActive: true,
    createdAt: CREATED_AT,
});

describe('RoomSubscriptionDeleteOrchestrator', () => {
    let repo: IRoomSubscriptionRepository;

    beforeEach(() => {
        repo = makeRepo();
        vi.mocked(repo.findById).mockResolvedValue(EXISTING);
    });

    it('throws RoomSubscriptionNotFoundError when the row does not exist', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        const orchestrator = new RoomSubscriptionDeleteOrchestrator(repo, makeGuard());
        await expect(orchestrator.execute('room-sub-1', 'ws-1')).rejects.toBeInstanceOf(RoomSubscriptionNotFoundError);
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('checks assertDeletable with the existing createdAt before deleting', async () => {
        const guard = makeGuard();
        vi.mocked(repo.softDelete).mockResolvedValueOnce(EXISTING);
        const orchestrator = new RoomSubscriptionDeleteOrchestrator(repo, guard);
        await orchestrator.execute('room-sub-1', 'ws-1');
        expect(guard.assertDeletable).toHaveBeenCalledWith('ws-1', CREATED_AT);
    });

    it('propagates the guard rejection and does not delete when already invoiced', async () => {
        const orchestrator = new RoomSubscriptionDeleteOrchestrator(repo, makeGuard(true));
        await expect(orchestrator.execute('room-sub-1', 'ws-1')).rejects.toThrow('locked');
        expect(repo.softDelete).not.toHaveBeenCalled();
    });

    it('returns the deleted entity on success', async () => {
        vi.mocked(repo.softDelete).mockResolvedValueOnce(EXISTING);
        const orchestrator = new RoomSubscriptionDeleteOrchestrator(repo, makeGuard());
        const result = await orchestrator.execute('room-sub-1', 'ws-1');
        expect(result).toBe(EXISTING);
    });
});
