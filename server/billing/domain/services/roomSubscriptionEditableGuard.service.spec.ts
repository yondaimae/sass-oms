import {describe, it, expect, vi, afterEach} from 'vitest';
import {RoomSubscriptionEditableGuardService} from './roomSubscriptionEditableGuard.service';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {RoomSubscriptionBillingCycleLockedError} from '@/server/billing/domain/errors/billing.error';

const makeRepo = (lockedUntilMonth: string | null): IBillingCycleRepository => ({
    findPreviousCycle: vi.fn(),
    findByMonth: vi.fn(),
    fetchGenerationData: vi.fn(),
    persistGeneration: vi.fn(),
    findOrCreateForMonth: vi.fn(),
    appendInvoicesToCycle: vi.fn(),
    replaceDraftInvoices: vi.fn(),
    list: vi.fn(),
    detail: vi.fn(),
    softDelete: vi.fn(),
    publish: vi.fn(),
    markAllWithStatus: vi.fn(),
    updateBillingCycle: vi.fn(),
    existsPaidCycle: vi.fn(),
    findLatestCycleMonthInPeriod: vi.fn().mockResolvedValue(lockedUntilMonth),
    isMonthLocked: vi.fn(),
    existsAnyBillingCycle: vi.fn(),
    findCycleStatus: vi.fn(),
    findCycleInfoByInvoiceId: vi.fn(),
});

describe('RoomSubscriptionEditableGuardService', () => {
    const CREATED_AT = new Date('2026-06-15');

    describe('isLocked', () => {
        it('returns false when no billing cycle covers the period since createdAt', async () => {
            const guard = new RoomSubscriptionEditableGuardService(makeRepo(null));
            await expect(guard.isLocked('ws-1', CREATED_AT)).resolves.toBe(false);
        });

        it('returns true when a billing cycle already covers a month since createdAt', async () => {
            const guard = new RoomSubscriptionEditableGuardService(makeRepo('2026-06'));
            await expect(guard.isLocked('ws-1', CREATED_AT)).resolves.toBe(true);
        });

        it('queries findLatestCycleMonthInPeriod with an open-ended range starting at createdAt month', async () => {
            const repo = makeRepo(null);
            const guard = new RoomSubscriptionEditableGuardService(repo);
            await guard.isLocked('ws-1', CREATED_AT);
            expect(repo.findLatestCycleMonthInPeriod).toHaveBeenCalledWith('ws-1', '2026-06', '9999-12');
        });
    });

    describe('assertUpdatable', () => {
        it('resolves when not locked', async () => {
            const guard = new RoomSubscriptionEditableGuardService(makeRepo(null));
            await expect(guard.assertUpdatable('ws-1', CREATED_AT)).resolves.toBeUndefined();
        });

        it('throws when a billing cycle already covers the period', async () => {
            const guard = new RoomSubscriptionEditableGuardService(makeRepo('2026-06'));
            await expect(guard.assertUpdatable('ws-1', CREATED_AT)).rejects.toBeInstanceOf(RoomSubscriptionBillingCycleLockedError);
        });
    });

    describe('assertDeletable', () => {
        it('resolves when not locked', async () => {
            const guard = new RoomSubscriptionEditableGuardService(makeRepo(null));
            await expect(guard.assertDeletable('ws-1', CREATED_AT)).resolves.toBeUndefined();
        });

        it('throws when a billing cycle already covers the period', async () => {
            const guard = new RoomSubscriptionEditableGuardService(makeRepo('2026-06'));
            await expect(guard.assertDeletable('ws-1', CREATED_AT)).rejects.toBeInstanceOf(RoomSubscriptionBillingCycleLockedError);
        });
    });

    describe('NODE_ENV=development bypass', () => {
        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('skips the billing cycle lookup and treats everything as unlocked', async () => {
            vi.stubEnv('NODE_ENV', 'development');
            const repo = makeRepo('2026-06');
            const guard = new RoomSubscriptionEditableGuardService(repo);

            await expect(guard.isLocked('ws-1', CREATED_AT)).resolves.toBe(false);
            await expect(guard.assertUpdatable('ws-1', CREATED_AT)).resolves.toBeUndefined();
            await expect(guard.assertDeletable('ws-1', CREATED_AT)).resolves.toBeUndefined();
            expect(repo.findLatestCycleMonthInPeriod).not.toHaveBeenCalled();
        });
    });
});
