// @vitest-environment jsdom
import {beforeEach, describe, expect, it, vi} from 'vitest';
import WorkspacesPage from './page';

vi.mock('./workspaces-portal', () => ({
    WorkspacesPortal: () => null,
}));
vi.mock('next/navigation', () => ({redirect: vi.fn((url: string) => { throw new Error(`REDIRECT:${url}`); })}));
vi.mock('@/server/users/infrastructure/actions/permissionList.action', () => ({permissionListAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/workspaceList.action', () => ({workspaceListAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantSummaryRead.action', () => ({tenantSummaryReadAction: vi.fn()}));

import {permissionListAction} from '@/server/users/infrastructure/actions/permissionList.action';
import {workspaceListAction} from '@/server/tenant/infrastructure/actions/workspaceList.action';
import {tenantSummaryReadAction} from '@/server/tenant/infrastructure/actions/tenantSummaryRead.action';

const error = {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'};

beforeEach(() => {
    vi.mocked(tenantSummaryReadAction).mockClear();
    vi.mocked(permissionListAction).mockResolvedValue(['view_workspace', 'purchase_plan'] as any);
    vi.mocked(workspaceListAction).mockResolvedValue({items: [], canCreateMore: true} as any);
    vi.mocked(tenantSummaryReadAction).mockResolvedValue({notice: {type: 'EXPIRED'}} as any);
});

describe('WorkspacesPage', () => {
    it('Rule A: passes the tenant notice and purchase permission to the portal', async () => {
        const element = await WorkspacesPage();
        expect(element.props).toMatchObject({tenantNotice: {type: 'EXPIRED'}, canPurchasePlan: true});
    });

    it('Rule D: canPurchasePlan is false without the purchase_plan permission', async () => {
        vi.mocked(permissionListAction).mockResolvedValue(['view_workspace'] as any);
        const element = await WorkspacesPage();
        expect(element.props).toMatchObject({canPurchasePlan: false});
    });

    it('Rule E: renders with no notice (fail-open) when the tenant summary read errors', async () => {
        vi.mocked(tenantSummaryReadAction).mockResolvedValue(error as any);
        const element = await WorkspacesPage();
        expect(element.props).toMatchObject({tenantNotice: null});
    });

    it('still redirects without view_workspace before fetching any tenant data', async () => {
        vi.mocked(permissionListAction).mockResolvedValue([] as any);
        await expect(WorkspacesPage()).rejects.toThrow('REDIRECT:/access-denied');
        expect(tenantSummaryReadAction).not.toHaveBeenCalled();
    });
});
