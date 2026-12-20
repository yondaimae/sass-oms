// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render as rtlRender, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import type {ReactElement} from 'react';
import SettingsLayout from './layout';
import {DashboardProfileProvider} from '@/components/dashboard/dashboard-profile-context';

// layout นี้อยู่ใต้ shell ของ (dashboard) ที่มี DashboardProfileProvider เสมอ — checklist อ่าน permission จาก context (B1)
const render = (ui: ReactElement) =>
    rtlRender(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={null} permissions={['view_setting']}>
            {ui}
        </DashboardProfileProvider>,
    );

vi.mock('@/server/billing/infrastructure/actions/onboardingChecklistRead.action', () => ({
    onboardingChecklistReadAction: vi.fn(),
}));

// K17 — WorkspaceManageLink ย้ายไป OnboardingShell แล้ว (โหมดปกติใช้เมนู "พื้นที่ทำงาน" ใน Sidebar) — mock ไว้
// เพื่อตรวจว่า layout ไม่ render มันอีก ดู docs/feature/settings/k17-payment-methods-mobile.md ข้อ 4
vi.mock('@/components/settings/workspace-manage-link', () => ({
    WorkspaceManageLink: () => <div data-testid="workspace-manage-link"/>,
}));

import {onboardingChecklistReadAction} from '@/server/billing/infrastructure/actions/onboardingChecklistRead.action';

const completeChecklist = {
    hasWorkSpaceProfile: true,
    hasProduct: true,
    hasPackType: true,
    hasPaymentMethod: true,
    hasActivePaymentMethod: true,
};

const FORCED_TITLE = 'ตั้งค่าร้านให้ครบก่อนเริ่มใช้งาน';

describe('SettingsLayout', () => {
    it('renders only children when the checklist is complete (no forced checklist chrome)', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(completeChecklist);

        const element = await SettingsLayout({children: <div data-testid="child">child</div>});
        render(element);

        expect(screen.getByTestId('child')).toBeInTheDocument();
        expect(screen.queryByText(FORCED_TITLE)).not.toBeInTheDocument();
    });

    it('renders the forced checklist alongside children when the checklist is incomplete', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasWorkSpaceProfile: false});

        const element = await SettingsLayout({children: <div data-testid="child">child</div>});
        render(element);

        expect(screen.getByTestId('child')).toBeInTheDocument();
        expect(screen.getByText(FORCED_TITLE)).toBeInTheDocument();
    });

    it.each([
        ['complete', completeChecklist],
        ['incomplete', {...completeChecklist, hasWorkSpaceProfile: false}],
    ])('Rule G: does not render the workspace link inside settings pages (checklist %s)', async (_, checklist) => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(checklist);

        const element = await SettingsLayout({children: <div data-testid="child">child</div>});
        render(element);

        expect(screen.queryByTestId('workspace-manage-link')).not.toBeInTheDocument();
    });

    it('renders only children (fail-open) when the checklist read errors', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({
            success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom',
        });

        const element = await SettingsLayout({children: <div data-testid="child">child</div>});
        render(element);

        expect(screen.getByTestId('child')).toBeInTheDocument();
        expect(screen.queryByText(FORCED_TITLE)).not.toBeInTheDocument();
    });
});
