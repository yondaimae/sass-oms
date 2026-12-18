import {describe, it, expect, vi, beforeEach} from 'vitest';

// R4 — เดือนเริ่มต้นของหน้าจดมิเตอร์และหน้าบิล ดู docs/fix/billing/record-and-bill-after-cutoff.md
vi.mock('server-only', () => ({}));
vi.mock('@/server/billing/infrastructure/actions/billingCycleFindByPeriod.action', () => ({billingCycleFindByPeriodAction: vi.fn()}));

import {billingCycleFindByPeriodAction} from '@/server/billing/infrastructure/actions/billingCycleFindByPeriod.action';
import {loadDefaultCycle} from './loadDefaultCycle';

const NOV_1 = new Date('2026-11-01T12:00:00+07:00');
const cycle = {id: 'cycle-oct', status: 'PUBLISHED', invoices: []};
const fail = {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'x'};

describe('loadDefaultCycle', () => {
    beforeEach(() => vi.clearAllMocks());

    it('opens October on 1 Nov when October has no cycle', async () => {
        vi.mocked(billingCycleFindByPeriodAction).mockResolvedValueOnce(null as never);
        await expect(loadDefaultCycle(25, NOV_1)).resolves.toEqual({cycleMonth: 10, cycleYear: 2026});
        expect(billingCycleFindByPeriodAction).toHaveBeenCalledWith({month: 10, year: 2026});
    });

    it('opens November on 1 Nov when October is already billed', async () => {
        vi.mocked(billingCycleFindByPeriodAction).mockResolvedValueOnce(cycle as never);
        await expect(loadDefaultCycle(25, NOV_1)).resolves.toEqual({cycleMonth: 11, cycleYear: 2026});
    });

    it('opens November on 25 Nov without reading last month', async () => {
        await expect(loadDefaultCycle(25, new Date('2026-11-25T12:00:00+07:00'))).resolves.toEqual({cycleMonth: 11, cycleYear: 2026});
        expect(billingCycleFindByPeriodAction).not.toHaveBeenCalled();
    });

    it('falls back to the current month when the cycle read fails', async () => {
        vi.mocked(billingCycleFindByPeriodAction).mockResolvedValueOnce(fail as never);
        await expect(loadDefaultCycle(25, NOV_1)).resolves.toEqual({cycleMonth: 11, cycleYear: 2026});
    });
});
