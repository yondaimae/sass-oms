import {describe, it, expect, vi, beforeEach} from 'vitest';

// R4 — หน้าบิลเปิดที่เดือนเริ่มต้นเดียวกับหน้าจดมิเตอร์ ดู docs/fix/billing/record-and-bill-after-cutoff.md
vi.mock('server-only', () => ({}));
vi.mock('@/server/billing/infrastructure/actions/billingStaticDataRead.action', () => ({billingStaticDataReadAction: vi.fn()}));
vi.mock('../loadDefaultCycle', () => ({loadDefaultCycle: vi.fn()}));
vi.mock('./components/BillingPageClient', () => ({BillingPageClient: () => null}));

import {billingStaticDataReadAction} from '@/server/billing/infrastructure/actions/billingStaticDataRead.action';
import {loadDefaultCycle} from '../loadDefaultCycle';
import BillingGeneratePage from './page';

const fail = {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'x'};

describe('BillingGeneratePage (server)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(loadDefaultCycle).mockResolvedValue({cycleMonth: 10, cycleYear: 2026});
    });

    it('passes the default month for the configured cut-off day to the client', async () => {
        vi.mocked(billingStaticDataReadAction).mockResolvedValueOnce({billingConfig: {cutOffDay: 25, invoiceOrientation: 'PORTRAIT'}} as never);

        const element = await BillingGeneratePage();

        expect(loadDefaultCycle).toHaveBeenCalledWith(25, expect.any(Date));
        expect(element.props).toMatchObject({initialCycleMonth: 10, initialCycleYear: 2026});
    });

    it('uses cut-off 0 (current month) when the static data read fails', async () => {
        vi.mocked(billingStaticDataReadAction).mockResolvedValueOnce(fail as never);

        await BillingGeneratePage();

        expect(loadDefaultCycle).toHaveBeenCalledWith(0, expect.any(Date));
    });
});
