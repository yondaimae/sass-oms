import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const listHandle = vi.fn();
vi.mock('@/server/billing/di/adjustment.container', () => ({
    adjustmentContainer: vi.fn(() => ({adjustmentListUseCase: {handle: listHandle}})),
}));

import {adjustmentListAction} from './adjustmentList.action';

// T4 Rule C — client เลือก workspace เองไม่ได้ ดู docs/fix/security/list-scope-and-membership-fallback.md
describe('adjustmentListAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'actor-1'});
        listHandle.mockResolvedValue({data: [], total: 0});
    });

    it('Rule C: overrides a client-supplied filter.workSpaceId with the session workspace', async () => {
        // จำลอง client ที่ข้าม type มาเอง (ClientListRequest ห้าม workSpaceId ใน filter)
        await adjustmentListAction({skip: 0, take: 10, filter: {workSpaceId: 'ws-other'}} as never);
        expect(listHandle).toHaveBeenCalledWith(
            expect.objectContaining({filter: expect.objectContaining({workSpaceId: 'ws-1'})}),
            expect.any(String),
            expect.anything(),
        );
    });

    it('scopes a request that omits the filter to the session workspace', async () => {
        await adjustmentListAction({skip: 0, take: 10} as never);
        expect(listHandle.mock.calls[0][0].filter.workSpaceId).toBe('ws-1');
    });
});
