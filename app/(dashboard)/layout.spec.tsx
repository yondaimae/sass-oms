// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import DashboardLayout from './layout';

vi.mock('next/navigation', () => ({redirect: vi.fn((url: string) => { throw new Error(`REDIRECT:${url}`); })}));
vi.mock('@/server/users/infrastructure/actions/profileRead.action', () => ({
    profileReadAction: vi.fn(),
}));
vi.mock('@/server/tenant/infrastructure/actions/workSpaceProfileRead.action', () => ({
    workSpaceProfileReadAction: vi.fn(),
}));
vi.mock('@/server/billing/infrastructure/actions/onboardingChecklistRead.action', () => ({
    onboardingChecklistReadAction: vi.fn(),
}));
vi.mock('@/server/tenant/infrastructure/actions/menuList.action', () => ({
    menuListAction: vi.fn(),
}));
vi.mock('@/server/users/infrastructure/actions/permissionList.action', () => ({
    permissionListAction: vi.fn(),
}));
vi.mock('@/server/tenant/infrastructure/actions/tenantSummaryRead.action', () => ({
    tenantSummaryReadAction: vi.fn(),
}));
// guard จริงเรียก server action — ในที่นี้ตรวจแค่ว่า layout ส่ง id ของ workspace ที่ render ให้ guard ทั้ง 2 shell
vi.mock('@/components/dashboard/workspace-tab-guard', () => ({
    WorkspaceTabGuard: ({workSpaceId}: { workSpaceId: string }) => <div data-testid="workspace-tab-guard" data-workspace-id={workSpaceId}/>,
}));
// redirect จริงใช้ useRouter — ในที่นี้ตรวจแค่ว่า layout ส่งสถานะตั้งค่าครบ/ไม่ครบให้ (docs/fix/billing/billing-report-and-setup-ux.md)
vi.mock('@/components/settings/onboarding-complete-redirect', () => ({
    OnboardingCompleteRedirect: ({isSetupComplete, completeHref}: { isSetupComplete: boolean; completeHref: string }) =>
        <div data-testid="onboarding-complete-redirect" data-complete={String(isSetupComplete)} data-href={completeHref}/>,
}));
vi.mock('@/components/dashboard/dashboard-shell', () => ({
    DashboardShell: ({children, tenantNotice, workSpace, appVersion}: {children: React.ReactNode; tenantNotice: unknown; workSpace: unknown; appVersion?: string}) => (
        <div data-testid="dashboard-shell" data-tenant-notice={JSON.stringify(tenantNotice)} data-workspace={JSON.stringify(workSpace)}
             data-app-version={appVersion}>{children}</div>
    ),
}));
vi.mock('@/components/settings/onboarding-shell', () => ({
    OnboardingShell: ({children, tenantNotice}: {children: React.ReactNode; tenantNotice: unknown}) => (
        <div data-testid="onboarding-shell" data-tenant-notice={JSON.stringify(tenantNotice)}>{children}</div>
    ),
}));

import {profileReadAction} from '@/server/users/infrastructure/actions/profileRead.action';
import {workSpaceProfileReadAction} from '@/server/tenant/infrastructure/actions/workSpaceProfileRead.action';
import {onboardingChecklistReadAction} from '@/server/billing/infrastructure/actions/onboardingChecklistRead.action';
import {menuListAction} from '@/server/tenant/infrastructure/actions/menuList.action';
import {permissionListAction} from '@/server/users/infrastructure/actions/permissionList.action';
import {tenantSummaryReadAction} from '@/server/tenant/infrastructure/actions/tenantSummaryRead.action';

const profile = {
    firstName: 'A', lastName: 'B', email: 'a@b.com', phone: null,
    avatarUrl: null, avatarPath: null, avatarBucket: null,
};
const workSpace = {
    id: 'ws-1', name: 'WS', description: 'ใกล้มหาวิทยาลัย', logoUrl: null, logoPath: null, logoBucket: null,
    address: null, mobile: null, phone: null, setupCompletedAt: null,
};
const completeChecklist = {
    hasWorkSpaceProfile: true, hasProduct: true, hasPackType: true, hasPaymentMethod: true,
    hasActivePaymentMethod: true,
};

const activeSummary = {
    planId: 'p1', planName: 'Basic', status: 'ACTIVE', effectiveStatus: 'ACTIVE',
    trialEndsAt: null, currentPeriodEnd: null, notice: null,
};

const setupMocks = (
    checklistResult: unknown,
    menuResult: unknown = [],
    permissionResult: unknown = [],
    tenantResult: unknown = activeSummary,
) => {
    vi.mocked(tenantSummaryReadAction).mockResolvedValueOnce(tenantResult as any);
    vi.mocked(profileReadAction).mockResolvedValueOnce(profile as any);
    vi.mocked(workSpaceProfileReadAction).mockResolvedValueOnce(workSpace as any);
    vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(checklistResult as any);
    vi.mocked(menuListAction).mockResolvedValueOnce(menuResult as any);
    vi.mocked(permissionListAction).mockResolvedValueOnce(permissionResult as any);
};

describe('DashboardLayout', () => {
    // docs/fix/auth/removed-member-signin.md — ถูกลบออกจากหอพักทั้งหมดระหว่างที่ login อยู่
    describe('no workspace left', () => {
        const memberShipNotFound = {success: false, code: 'error.auth.memberShipNotFound', statusCode: 401, message: 'error.auth.memberShipNotFound'};

        it('sends a signed-in user with no workspace to the no-workspace page', async () => {
            setupMocks(completeChecklist);
            vi.mocked(profileReadAction).mockReset().mockResolvedValueOnce(memberShipNotFound as any);
            await expect(DashboardLayout({children: <div/>})).rejects.toThrow('REDIRECT:/no-workspace');
        });

        it('also redirects when only the workspace read reports the missing membership', async () => {
            setupMocks(completeChecklist);
            vi.mocked(workSpaceProfileReadAction).mockReset().mockResolvedValueOnce(memberShipNotFound as any);
            await expect(DashboardLayout({children: <div/>})).rejects.toThrow('REDIRECT:/no-workspace');
        });

        it('keeps the generic error page for other load errors', async () => {
            setupMocks(completeChecklist);
            vi.mocked(profileReadAction).mockReset().mockResolvedValueOnce({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'} as any);
            const element = await DashboardLayout({children: <div/>});
            render(element);
            expect(screen.getByText('เกิดข้อผิดพลาดในการโหลดข้อมูล')).toBeInTheDocument();
        });
    });

    it('renders DashboardShell (with sidebar/topbar) when the checklist is complete', async () => {
        setupMocks(completeChecklist);
        const element = await DashboardLayout({children: <div data-testid="child"/>});
        render(element);
        expect(screen.getByTestId('dashboard-shell')).toBeInTheDocument();
        expect(screen.queryByTestId('onboarding-shell')).not.toBeInTheDocument();
    });

    it('passes the running app version to DashboardShell (dev when the build has none)', async () => {
        setupMocks(completeChecklist);
        vi.stubEnv('APP_VERSION', '0.7.0');
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('dashboard-shell')).toHaveAttribute('data-app-version', 'v0.7.0');
        vi.unstubAllEnvs();
    });

    it('renders the chrome-free OnboardingShell when the checklist is incomplete', async () => {
        setupMocks({...completeChecklist, hasWorkSpaceProfile: false});
        const element = await DashboardLayout({children: <div data-testid="child"/>});
        render(element);
        expect(screen.getByTestId('onboarding-shell')).toBeInTheDocument();
        expect(screen.queryByTestId('dashboard-shell')).not.toBeInTheDocument();
    });

    it('renders DashboardShell (fail-open) when the checklist read errors', async () => {
        setupMocks({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});
        const element = await DashboardLayout({children: <div data-testid="child"/>});
        render(element);
        expect(screen.getByTestId('dashboard-shell')).toBeInTheDocument();
        expect(screen.queryByTestId('onboarding-shell')).not.toBeInTheDocument();
    });

    it('renders DashboardShell (fail-open, empty menu) when the menu list read errors', async () => {
        setupMocks(completeChecklist, {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});
        const element = await DashboardLayout({children: <div data-testid="child"/>});
        render(element);
        expect(screen.getByTestId('dashboard-shell')).toBeInTheDocument();
    });

    it('renders DashboardShell (fail-open, empty permissions) when the permission list read errors', async () => {
        setupMocks(completeChecklist, [], {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});
        const element = await DashboardLayout({children: <div data-testid="child"/>});
        render(element);
        expect(screen.getByTestId('dashboard-shell')).toBeInTheDocument();
    });

    it('Rule A: passes an EXPIRED tenant notice to DashboardShell', async () => {
        setupMocks(completeChecklist, [], [], {...activeSummary, effectiveStatus: 'EXPIRED', notice: {type: 'EXPIRED'}});
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('dashboard-shell')).toHaveAttribute('data-tenant-notice', JSON.stringify({type: 'EXPIRED'}));
    });

    it('Rule A: passes the tenant notice to OnboardingShell too', async () => {
        setupMocks({...completeChecklist, hasWorkSpaceProfile: false}, [], [], {...activeSummary, notice: {type: 'TRIAL_ENDING', daysLeft: 2}});
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('onboarding-shell')).toHaveAttribute('data-tenant-notice', JSON.stringify({type: 'TRIAL_ENDING', daysLeft: 2}));
    });

    it('Rule B: passes a null notice for a healthy tenant', async () => {
        setupMocks(completeChecklist);
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('dashboard-shell')).toHaveAttribute('data-tenant-notice', 'null');
    });

    it('Rule E: renders DashboardShell with no notice (fail-open) when the tenant summary read errors', async () => {
        setupMocks(completeChecklist, [], [], {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('dashboard-shell')).toHaveAttribute('data-tenant-notice', 'null');
    });

    // ดู docs/fix/tenant/workspace-description-in-settings.md
    it('passes the workspace description into the dashboard profile so settings can show it', async () => {
        setupMocks(completeChecklist);
        render(await DashboardLayout({children: <div/>}));
        const passed = JSON.parse(screen.getByTestId('dashboard-shell').getAttribute('data-workspace') as string);
        expect(passed.description).toBe('ใกล้มหาวิทยาลัย');
    });

    // ดู docs/fix/workspace/multi-tab-workspace-guard.md
    it('guards the dashboard against a workspace switch in another tab, with the id of the workspace it rendered', async () => {
        setupMocks(completeChecklist);
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('workspace-tab-guard')).toHaveAttribute('data-workspace-id', 'ws-1');
    });

    it('guards the onboarding screens too', async () => {
        setupMocks({...completeChecklist, hasWorkSpaceProfile: false});
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('workspace-tab-guard')).toHaveAttribute('data-workspace-id', 'ws-1');
    });

    it('tells the setup redirect that setup is incomplete on the onboarding screens', async () => {
        setupMocks({...completeChecklist, hasWorkSpaceProfile: false});
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('onboarding-complete-redirect')).toHaveAttribute('data-complete', 'false');
    });

    it('tells the setup redirect that setup is complete on the dashboard', async () => {
        setupMocks(completeChecklist);
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('onboarding-complete-redirect')).toHaveAttribute('data-complete', 'true');
    });

    // S2a L2 — ปลายทางหลังตั้งค่าครบใช้กติกาเดียวกับ /settings (M1) จาก permission ที่ layout อ่านสดมา
    it('sends a role with view_setting to the shop information page after setup completes', async () => {
        setupMocks({...completeChecklist, hasWorkSpaceProfile: false}, [], ['view_setting']);
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('onboarding-complete-redirect')).toHaveAttribute('data-href', '/settings/information');
    });

    it('sends a role without view_setting to the profile page after setup completes', async () => {
        setupMocks({...completeChecklist, hasWorkSpaceProfile: false}, [], ['view_user']);
        render(await DashboardLayout({children: <div/>}));
        expect(screen.getByTestId('onboarding-complete-redirect')).toHaveAttribute('data-href', '/settings/profile');
    });
});
