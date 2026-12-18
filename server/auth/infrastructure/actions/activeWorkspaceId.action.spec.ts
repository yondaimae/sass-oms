import {describe, it, expect, vi, beforeEach} from 'vitest';

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

import {activeWorkspaceIdAction} from './activeWorkspaceId.action';

// ดู docs/fix/workspace/multi-tab-workspace-guard.md
describe('activeWorkspaceIdAction', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the workspace that saves would go to right now (cookie + fallback, no permission needed)', async () => {
        getAuthorizedActionContext.mockResolvedValueOnce({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-2', actorId: 'p-1'});
        expect(await activeWorkspaceIdAction()).toEqual({workSpaceId: 'ws-2'});
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String));
    });

    it('returns an error response when the user is not signed in', async () => {
        getAuthorizedActionContext.mockRejectedValueOnce(new Error('unauthorized'));
        expect(await activeWorkspaceIdAction()).toMatchObject({success: false});
    });
});
