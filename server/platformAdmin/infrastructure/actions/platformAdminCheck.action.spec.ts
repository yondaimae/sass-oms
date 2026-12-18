import {describe, it, expect, vi, beforeEach} from 'vitest';
import {NotPlatformAdminError} from '@/server/platformAdmin/domain/errors/platformAdmin.error';

vi.mock('server-only', () => ({}));

const getPlatformAdminContext = vi.fn();
vi.mock('@/server/share/libs/adminActionContext', () => ({
    getPlatformAdminContext: (...args: unknown[]) => getPlatformAdminContext(...args),
}));

import {platformAdminCheckAction} from './platformAdminCheck.action';

describe('platformAdminCheckAction', () => {
    beforeEach(() => vi.clearAllMocks());

    it('resolves ok for a platform admin', async () => {
        getPlatformAdminContext.mockResolvedValueOnce({actorId: 'admin-1'});
        expect(await platformAdminCheckAction()).toEqual({ok: true});
    });

    it('Rule G: returns a 403 response error (does not throw) for anyone else', async () => {
        getPlatformAdminContext.mockRejectedValueOnce(new NotPlatformAdminError());
        expect(await platformAdminCheckAction()).toMatchObject({success: false, statusCode: 403, code: 'error.platformAdmin.forbidden'});
    });
});
