import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));
const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));
const handle = vi.fn();
vi.mock('@/server/tenant/di/workSpace.container', () => ({workSpaceContainer: vi.fn(() => ({workSpaceListUseCase: {handle}}))}));

import {workspaceListAction} from './workspaceList.action';

// "หอพักของฉัน" ต้องเป็น membership ของคนที่ login จริง ดู docs/fix/users/add-member-from-other-tenant.md
describe('workspaceListAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'actor-1'});
        handle.mockResolvedValue({items: [], canCreateMore: true});
    });

    it('lists the workspaces of the signed-in actor', async () => {
        await workspaceListAction();
        expect(handle.mock.calls[0][0]).toEqual({workSpaceId: 'ws-1', actorProfileId: 'actor-1'});
    });

    it('still requires view_workspace (now granted to every role)', async () => {
        await workspaceListAction();
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), 'view_workspace');
    });
});
