import {describe, it, expect, vi, beforeEach} from 'vitest';
import {DomainError} from '@/server/share/domain/errors/domain.error';

vi.mock('server-only', () => ({}));

class NotPlatformAdminError extends DomainError {
    readonly code = 'error.platformAdmin.forbidden';

    constructor() {
        super('error.platformAdmin.forbidden', 403);
    }
}

const supabaseServer = {auth: {}};
const getPlatformAdminContext = vi.fn();
vi.mock('@/server/share/libs/adminActionContext', () => ({
    getPlatformAdminContext: (...args: unknown[]) => getPlatformAdminContext(...args),
}));

const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));

const signOutHandle = vi.fn();
const authContainer = vi.fn((_client: unknown) => ({signOutUseCase: {handle: signOutHandle}}));
vi.mock('@/server/auth/di/auth.container', () => ({authContainer: (client: unknown) => authContainer(client)}));

import {platformAdminSignOutAction} from './platformAdminSignOut.action';

describe('platformAdminSignOutAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getPlatformAdminContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1', supabaseServer});
    });

    it('signs the admin out using the admin context — never the workspace/membership one (an admin has no membership)', async () => {
        signOutHandle.mockResolvedValueOnce(undefined);

        const res = await platformAdminSignOutAction();

        expect(res).toBeUndefined();
        expect(getAuthorizedActionContext).not.toHaveBeenCalled();
        expect(authContainer).toHaveBeenCalledWith(supabaseServer);
        expect(signOutHandle).toHaveBeenCalledWith(expect.any(String), {ip: '1.1.1.1', userAgent: 'ua', actorId: 'admin-1'});
    });

    it('returns a 403 response error and does not sign anyone out for a non-admin caller', async () => {
        getPlatformAdminContext.mockRejectedValueOnce(new NotPlatformAdminError());
        const res = await platformAdminSignOutAction();
        expect(res).toMatchObject({success: false, statusCode: 403});
        expect(signOutHandle).not.toHaveBeenCalled();
    });
});
