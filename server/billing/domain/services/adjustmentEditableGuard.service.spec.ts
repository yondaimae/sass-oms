import {describe, it, expect, vi, afterEach} from 'vitest';
import {AdjustmentEditableGuardService} from './adjustmentEditableGuard.service';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {AdjustmentBillingCycleLockedError} from '@/server/billing/domain/errors/billing.error';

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

describe('AdjustmentEditableGuardService', () => {
    describe('assertCreatable', () => {
        it('resolves when no month in the period has been invoiced yet', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo(null));
            await expect(guard.assertCreatable('ws-1', '2026-01', '9999-12')).resolves.toBeUndefined();
        });

        it('throws when any month in the period is already invoiced', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo('2026-03'));
            await expect(guard.assertCreatable('ws-1', '2026-01', '9999-12')).rejects.toBeInstanceOf(AdjustmentBillingCycleLockedError);
        });
    });

    describe('assertUpdatable — split-aware partial lock', () => {
        const current = {startMonth: '2026-01', endMonth: '2026-06', name: 'ส่วนลด', amount: 500, type: 'DISCOUNT'};

        it('allows any change when no month in the current period has been invoiced yet', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo(null));
            await expect(guard.assertUpdatable('ws-1', current, {
                startMonth: '2026-02', endMonth: '2026-05', name: 'ส่วนลดใหม่', amount: 999, type: 'SURCHARGE',
            })).resolves.toBeUndefined();
        });

        it('allows shrinking endMonth down to the locked boundary without changing name/amount/type/startMonth', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo('2026-03'));
            await expect(guard.assertUpdatable('ws-1', current, {
                ...current, endMonth: '2026-03',
            })).resolves.toBeUndefined();
        });

        it('throws when shrinking endMonth below the locked boundary (would erase already-invoiced coverage)', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo('2026-03'));
            await expect(guard.assertUpdatable('ws-1', current, {
                ...current, endMonth: '2026-02',
            })).rejects.toBeInstanceOf(AdjustmentBillingCycleLockedError);
        });

        it('throws when changing amount while a month in the period is already invoiced', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo('2026-03'));
            await expect(guard.assertUpdatable('ws-1', current, {
                ...current, amount: 600,
            })).rejects.toBeInstanceOf(AdjustmentBillingCycleLockedError);
        });

        it('throws when changing startMonth while a month in the period is already invoiced', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo('2026-03'));
            await expect(guard.assertUpdatable('ws-1', current, {
                ...current, startMonth: '2026-02',
            })).rejects.toBeInstanceOf(AdjustmentBillingCycleLockedError);
        });
    });

    describe('assertDeletable', () => {
        it('resolves when no month in the period has been invoiced yet', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo(null));
            await expect(guard.assertDeletable('ws-1', '2026-01', '9999-12')).resolves.toBeUndefined();
        });

        it('throws when any month in the period is already invoiced', async () => {
            const guard = new AdjustmentEditableGuardService(makeRepo('2026-03'));
            await expect(guard.assertDeletable('ws-1', '2026-01', '9999-12')).rejects.toBeInstanceOf(AdjustmentBillingCycleLockedError);
        });
    });

    describe('NODE_ENV=development bypass', () => {
        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('skips the billing cycle lookup and treats everything as unlocked', async () => {
            vi.stubEnv('NODE_ENV', 'development');
            const repo = makeRepo('2026-03');
            const guard = new AdjustmentEditableGuardService(repo);

            await expect(guard.assertCreatable('ws-1', '2026-01', '9999-12')).resolves.toBeUndefined();
            await expect(guard.assertDeletable('ws-1', '2026-01', '9999-12')).resolves.toBeUndefined();
            expect(repo.findLatestCycleMonthInPeriod).not.toHaveBeenCalled();
        });
    });
});
