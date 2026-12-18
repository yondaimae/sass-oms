// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import {WorkspacesPortal} from './workspaces-portal';
import {workspaceSwitchAction} from '@/server/auth/infrastructure/actions/workspaceSwitch.action';
import {announceActiveWorkspace} from '@/components/dashboard/activeWorkspaceChannel';
import {toast} from 'sonner';

vi.mock('next/navigation', () => ({
    useRouter: () => ({push: vi.fn(), refresh: vi.fn()}),
    usePathname: () => '/workspaces',
}));
vi.mock('@/server/tenant/infrastructure/actions/workspaceDelete.action', () => ({workspaceDeleteAction: vi.fn()}));
vi.mock('@/hooks/signOutRequest', () => ({signOutUser: vi.fn()}));
vi.mock('@/server/auth/infrastructure/actions/workspaceSwitch.action', () => ({workspaceSwitchAction: vi.fn()}));
vi.mock('@/components/workspace/manageForm', () => ({default: () => <div/>}));
vi.mock('@/components/dashboard/activeWorkspaceChannel', () => ({announceActiveWorkspace: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));
vi.mock('i18next', () => ({t: (key: string) => `t:${key}`}));
// guard จริงเรียก server action (import server-only) — ตรวจแค่ id ที่ portal ส่งให้
vi.mock('@/components/dashboard/workspace-tab-guard', () => ({
    WorkspaceTabGuard: ({workSpaceId}: { workSpaceId: string }) => <div data-testid="tab-guard" data-workspace-id={workSpaceId}/>,
}));

afterEach(cleanup);

const renderPortal = (props: Partial<React.ComponentProps<typeof WorkspacesPortal>> = {}) =>
    render(
        <WorkspacesPortal
            initialWorkspaces={[]}
            canCreate={false}
            canCreateMore={false}
            canChange={false}
            canDelete={false}
            tenantNotice={null}
            canPurchasePlan={false}
            {...props}
        />,
    );

describe('WorkspacesPortal tenant notice', () => {
    it('Rule A: shows the expired notice on the full-takeover workspaces route', () => {
        renderPortal({tenantNotice: {type: 'EXPIRED'}});
        expect(screen.getByTestId('tenant-notice')).toHaveAttribute('data-notice-type', 'EXPIRED');
    });

    it('Rule G: shows the trial-ending warning', () => {
        renderPortal({tenantNotice: {type: 'TRIAL_ENDING', daysLeft: 3}});
        expect(screen.getByTestId('tenant-notice')).toHaveTextContent('เหลืออีก 3 วัน');
    });

    it('Rule B: shows no notice when there is none', () => {
        renderPortal();
        expect(screen.queryByTestId('tenant-notice')).not.toBeInTheDocument();
    });

    it('Rule D: shows the plan link only when canPurchasePlan is true', () => {
        renderPortal({tenantNotice: {type: 'EXPIRED'}, canPurchasePlan: true});
        expect(screen.getByRole('link', {name: /ต่ออายุแผน/})).toHaveAttribute('href', '/settings/plan');
    });
});

// ดู docs/fix/workspace/multi-tab-workspace-guard.md
describe('WorkspacesPortal switching', () => {
    const workspaces = [
        {id: 'ws-1', name: 'หอ A', createdAt: new Date('2026-01-01'), isActive: true, otherTenant: false},
        {id: 'ws-2', name: 'หอ B', createdAt: new Date('2026-01-02'), isActive: false, otherTenant: false},
    ];

    it('Rule F: announces the new workspace to other tabs after a successful switch', async () => {
        vi.mocked(workspaceSwitchAction).mockResolvedValueOnce(undefined);
        renderPortal({initialWorkspaces: workspaces});
        fireEvent.click(screen.getByRole('button', {name: /สลับไปที่นี่/}));
        await waitFor(() => expect(announceActiveWorkspace).toHaveBeenCalledWith('ws-2'));
    });

    // G6 — docs/fix/security/g6-unexpected-error-message.md
    it('translates the error message when a switch fails', async () => {
        vi.mocked(workspaceSwitchAction).mockResolvedValueOnce({success: false, code: 'error.auth.memberShipNotFound', statusCode: 401, message: 'error.auth.memberShipNotFound'});
        renderPortal({initialWorkspaces: workspaces});
        fireEvent.click(screen.getByRole('button', {name: /สลับไปที่นี่/}));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('t:error.auth.memberShipNotFound'));
    });

    it('Rule F: does not announce when the switch fails', async () => {
        vi.mocked(announceActiveWorkspace).mockClear();
        vi.mocked(workspaceSwitchAction).mockResolvedValueOnce({success: false, code: 'X', statusCode: 403, message: 'no'});
        renderPortal({initialWorkspaces: workspaces});
        fireEvent.click(screen.getByRole('button', {name: /สลับไปที่นี่/}));
        await waitFor(() => expect(workspaceSwitchAction).toHaveBeenCalled());
        expect(announceActiveWorkspace).not.toHaveBeenCalled();
    });
});

// หอพักของเจ้าอื่นที่ถูกเพิ่มเป็นสมาชิก — สลับได้อย่างเดียว ดู docs/fix/users/add-member-from-other-tenant.md
describe('WorkspacesPortal other-tenant workspaces', () => {
    const workspaces = [
        {id: 'ws-1', name: 'หอ A', createdAt: new Date('2026-01-01'), isActive: true, otherTenant: false},
        {id: 'ws-x', name: 'หอเพื่อน', createdAt: new Date('2026-01-03'), isActive: false, otherTenant: true},
    ];

    it('Rule H: lists dorms of other owners in their own group with a switch button', async () => {
        vi.mocked(workspaceSwitchAction).mockResolvedValueOnce(undefined);
        renderPortal({initialWorkspaces: workspaces});
        const group = screen.getByTestId('other-tenant-workspaces');
        expect(group).toHaveTextContent('หอพักอื่นที่คุณเป็นสมาชิก');
        expect(group).toHaveTextContent('หอเพื่อน');
        fireEvent.click(within(group).getByRole('button', {name: /สลับไปที่นี่/}));
        await waitFor(() => expect(workspaceSwitchAction).toHaveBeenCalledWith({workspaceId: 'ws-x'}));
    });

    it('Rule H: never offers edit or delete on another owner\'s dorm', () => {
        renderPortal({initialWorkspaces: workspaces, canChange: true, canDelete: true});
        const group = screen.getByTestId('other-tenant-workspaces');
        expect(within(group).queryByRole('button', {name: /แก้ไข/})).not.toBeInTheDocument();
        expect(within(group).queryByRole('button', {name: /ลบ/})).not.toBeInTheDocument();
    });

    it('Rule H: shows no other-owner group when there is none', () => {
        renderPortal({initialWorkspaces: [workspaces[0]]});
        expect(screen.queryByTestId('other-tenant-workspaces')).not.toBeInTheDocument();
        expect(screen.getByText('หอ A')).toBeInTheDocument();
    });
});

// หน้า /workspaces อยู่นอก dashboard layout จึงต้องมี guard ของตัวเอง ดู docs/fix/workspace/multi-tab-workspace-guard.md
describe('WorkspacesPortal multi-tab guard', () => {
    const workspaces = [
        {id: 'ws-1', name: 'หอ A', createdAt: new Date('2026-01-01'), isActive: true, otherTenant: false},
        {id: 'ws-2', name: 'หอ B', createdAt: new Date('2026-01-02'), isActive: false, otherTenant: false},
    ];

    it('Rule G: guards the page against a switch in another tab, keyed to the dorm shown as active', () => {
        renderPortal({initialWorkspaces: workspaces});
        expect(screen.getByTestId('tab-guard')).toHaveAttribute('data-workspace-id', 'ws-1');
    });

    it('Rule G: does not block itself when this tab switches (the guard follows the dorm being switched to)', async () => {
        vi.mocked(workspaceSwitchAction).mockReturnValueOnce(new Promise(() => undefined));
        renderPortal({initialWorkspaces: workspaces});
        fireEvent.click(screen.getByRole('button', {name: /สลับไปที่นี่/}));
        await waitFor(() => expect(screen.getByTestId('tab-guard')).toHaveAttribute('data-workspace-id', 'ws-2'));
    });

    it('Rule G: renders no guard when no dorm is shown as active', () => {
        renderPortal({initialWorkspaces: [workspaces[1]]});
        expect(screen.queryByTestId('tab-guard')).not.toBeInTheDocument();
    });
});
