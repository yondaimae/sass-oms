import {describe, it, expect, vi, afterEach} from 'vitest';
import {SpecialChargeEditableGuardService} from './specialChargeEditableGuard.service';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {SpecialChargeBillingCycleLockedError} from '@/server/billing/domain/errors/billing.error';

const makeRepo = (locked: boolean): IBillingCycleRepository => ({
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
    findLatestCycleMonthInPeriod: vi.fn(),
    isMonthLocked: vi.fn().mockResolvedValue(locked),
    existsAnyBillingCycle: vi.fn(),
    findCycleStatus: vi.fn(),
    findCycleInfoByInvoiceId: vi.fn(),
});

describe('SpecialChargeEditableGuardService', () => {
    const OCCURRED_AT = new Date('2026-06-15');

    // ล็อกกับ generation ต้องใช้เดือนเดียวกัน (เดือนปฏิทินของวันที่ ตามเวลาของ server — คู่กับ calendarMonthPeriod)
    // docs/fix/billing/draft-removals-and-charge-month.md Rule B
    it('Rule B-1: a charge dated after the cut-off day is locked when its calendar month is billed', async () => {
        const repo = makeRepo(true);
        const guard = new SpecialChargeEditableGuardService(repo);

        await expect(guard.isLocked('ws-1', new Date(2026, 8, 28, 12))).resolves.toBe(true);
        expect(repo.isMonthLocked).toHaveBeenCalledWith('ws-1', 9, 2026);
    });

    it('Rule B-2: a charge in a month with only drafts is not locked', async () => {
        const repo = makeRepo(false);
        const guard = new SpecialChargeEditableGuardService(repo);

        await expect(guard.isLocked('ws-1', new Date(2026, 9, 1, 12))).resolves.toBe(false);
        expect(repo.isMonthLocked).toHaveBeenCalledWith('ws-1', 10, 2026);
    });

    describe('isLocked', () => {
        it('returns false when the month of occurredAt is not billed', async () => {
            const guard = new SpecialChargeEditableGuardService(makeRepo(false));
            await expect(guard.isLocked('ws-1', OCCURRED_AT)).resolves.toBe(false);
        });

        it('returns true when the month of occurredAt is billed', async () => {
            const guard = new SpecialChargeEditableGuardService(makeRepo(true));
            await expect(guard.isLocked('ws-1', OCCURRED_AT)).resolves.toBe(true);
        });
    });

    describe('assertCreatable', () => {
        it('resolves when occurredAt is in a month not billed yet', async () => {
            const guard = new SpecialChargeEditableGuardService(makeRepo(false));
            await expect(guard.assertCreatable('ws-1', OCCURRED_AT)).resolves.toBeUndefined();
        });

        it('throws when occurredAt is in a month already billed', async () => {
            const guard = new SpecialChargeEditableGuardService(makeRepo(true));
            await expect(guard.assertCreatable('ws-1', OCCURRED_AT)).rejects.toBeInstanceOf(SpecialChargeBillingCycleLockedError);
        });
    });

    describe('assertUpdatable — whole-record freeze (no partial edit)', () => {
        it('resolves when occurredAt is in a month not billed yet', async () => {
            const guard = new SpecialChargeEditableGuardService(makeRepo(false));
            await expect(guard.assertUpdatable('ws-1', OCCURRED_AT)).resolves.toBeUndefined();
        });

        it('throws when occurredAt is in a month already billed (freezes everything, including isPaid)', async () => {
            const guard = new SpecialChargeEditableGuardService(makeRepo(true));
            await expect(guard.assertUpdatable('ws-1', OCCURRED_AT)).rejects.toBeInstanceOf(SpecialChargeBillingCycleLockedError);
        });
    });

    describe('assertDeletable', () => {
        it('resolves when occurredAt is in a month not billed yet', async () => {
            const guard = new SpecialChargeEditableGuardService(makeRepo(false));
            await expect(guard.assertDeletable('ws-1', OCCURRED_AT)).resolves.toBeUndefined();
        });

        it('throws when occurredAt is in a month already billed', async () => {
            const guard = new SpecialChargeEditableGuardService(makeRepo(true));
            await expect(guard.assertDeletable('ws-1', OCCURRED_AT)).rejects.toBeInstanceOf(SpecialChargeBillingCycleLockedError);
        });
    });

    describe('NODE_ENV=development bypass', () => {
        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('skips the billing cycle lookup and treats everything as unlocked', async () => {
            vi.stubEnv('NODE_ENV', 'development');
            const repo = makeRepo(true);
            const guard = new SpecialChargeEditableGuardService(repo);

            await expect(guard.isLocked('ws-1', OCCURRED_AT)).resolves.toBe(false);
            await expect(guard.assertCreatable('ws-1', OCCURRED_AT)).resolves.toBeUndefined();
            await expect(guard.assertUpdatable('ws-1', OCCURRED_AT)).resolves.toBeUndefined();
            await expect(guard.assertDeletable('ws-1', OCCURRED_AT)).resolves.toBeUndefined();
            expect(repo.isMonthLocked).not.toHaveBeenCalled();
        });
    });
});
