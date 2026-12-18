import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const completeHandle = vi.fn();
vi.mock('@/server/tenant/di/workSpace.container', () => ({
    workSpaceContainer: vi.fn(() => ({workSpaceSetupCompleteUseCase: {handle: completeHandle}})),
}));

import {workSpaceSetupCompleteAction} from './workSpaceSetupComplete.action';

// API hardening #3 — ปิดการตั้งค่าครั้งแรกเป็นการแก้ตั้งค่าของหอ ต้องมีสิทธิ์เดียวกับหน้าตั้งค่า (USER ไม่มี)
describe('workSpaceSetupCompleteAction', () => {
    beforeEach(() => vi.clearAllMocks());

    it('requires the change_setting permission and marks only the active workspace from the session', async () => {
        getAuthorizedActionContext.mockResolvedValueOnce({ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1', workSpaceId: 'ws-1'});

        await workSpaceSetupCompleteAction();

        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String), 'change_setting');
        expect(completeHandle).toHaveBeenCalledWith('ws-1', expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'});
    });

    it('does not mark anything when the caller lacks the permission', async () => {
        getAuthorizedActionContext.mockRejectedValueOnce(Object.assign(new Error('forbidden'), {statusCode: 403}));

        const res = await workSpaceSetupCompleteAction();

        expect(res).toMatchObject({success: false});
        expect(completeHandle).not.toHaveBeenCalled();
    });
});
