// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {render, screen, cleanup} from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('@/server/rooms/infrastructure/actions/roomList.action', () => ({roomListAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/billingCycle.action', () => ({billingCycleAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/dashboardAttentionRead.action', () => ({
    dashboardAttentionReadAction: vi.fn(),
}));

// K9-3 — banner อ่าน context ของ DashboardShell (ไม่มีใน test นี้) — แทนด้วยตัวแทนเพื่อตรวจแค่ว่าหน้าวางไว้
vi.mock('@/components/dashboard/payment-info-banner', () => ({
    PaymentInfoBanner: () => <div data-testid="payment-info-banner-slot"/>,
}));

import DashboardPage from './page';
import {roomListAction} from '@/server/rooms/infrastructure/actions/roomList.action';
import {billingCycleAction} from '@/server/billing/infrastructure/actions/billingCycle.action';
import {dashboardAttentionReadAction} from '@/server/billing/infrastructure/actions/dashboardAttentionRead.action';

const serverError = {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'} as const;

describe('DashboardPage — needs attention section', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(roomListAction).mockResolvedValue({data: [], total: 0} as never);
        vi.mocked(billingCycleAction).mockResolvedValue(serverError as never);
    });
    afterEach(cleanup);

    it('shows the attention items returned by the action', async () => {
        vi.mocked(dashboardAttentionReadAction).mockResolvedValueOnce([{type: 'METER_MISSING', count: 2}]);

        render(await DashboardPage());

        expect(screen.getByText('ยังไม่ได้จดมิเตอร์ 2 ห้อง')).toBeInTheDocument();
    });

    it('Rule I: renders the dashboard without the section when the attention action fails', async () => {
        vi.mocked(dashboardAttentionReadAction).mockResolvedValueOnce(serverError as never);

        render(await DashboardPage());

        expect(screen.getByText('แดชบอร์ด')).toBeInTheDocument();
        expect(screen.queryByText('ต้องดำเนินการ')).not.toBeInTheDocument();
    });
});

describe('DashboardPage — payment info banner (K9-3)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(roomListAction).mockResolvedValue({data: [], total: 0} as never);
        vi.mocked(billingCycleAction).mockResolvedValue(serverError as never);
        vi.mocked(dashboardAttentionReadAction).mockResolvedValue([]);
    });
    afterEach(cleanup);

    it('places the payment info banner on the dashboard (it decides visibility from the live checklist)', async () => {
        render(await DashboardPage());

        expect(screen.getByTestId('payment-info-banner-slot')).toBeInTheDocument();
    });
});
