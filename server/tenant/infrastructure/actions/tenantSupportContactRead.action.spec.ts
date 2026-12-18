import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const readHandle = vi.fn();
vi.mock('@/server/tenant/di/tenant.container', () => ({
    tenantContainer: vi.fn(() => ({tenantSupportContactReadUseCase: {handle: readHandle}})),
}));

import {tenantSupportContactReadAction} from './tenantSupportContactRead.action';

const CTX = {ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'staff-1'};

describe('tenantSupportContactReadAction', () => {
    beforeEach(() => vi.clearAllMocks());

    it('needs a signed-in user but no specific permission (any role may ask support)', async () => {
        getAuthorizedActionContext.mockResolvedValueOnce(CTX);
        readHandle.mockResolvedValueOnce({lineOaUrl: 'https://lin.ee/x'});

        expect(await tenantSupportContactReadAction()).toEqual({lineOaUrl: 'https://lin.ee/x'});
        expect(getAuthorizedActionContext).toHaveBeenCalledWith(expect.any(String));
        expect(readHandle).toHaveBeenCalledWith(expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'staff-1'});
    });
});
