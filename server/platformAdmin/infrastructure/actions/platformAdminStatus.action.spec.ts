import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));

const resolvePlatformAdminStatus = vi.fn();
vi.mock('@/server/share/libs/adminActionContext', () => ({
    resolvePlatformAdminStatus: (...args: unknown[]) => resolvePlatformAdminStatus(...args),
}));

import {platformAdminStatusAction} from './platformAdminStatus.action';

describe('platformAdminStatusAction', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns {isPlatformAdmin: true} for an admin', async () => {
        resolvePlatformAdminStatus.mockResolvedValueOnce(true);
        expect(await platformAdminStatusAction()).toEqual({isPlatformAdmin: true});
    });

    it('returns {isPlatformAdmin: false} (a normal answer, not an error response) for a regular user', async () => {
        resolvePlatformAdminStatus.mockResolvedValueOnce(false);
        expect(await platformAdminStatusAction()).toEqual({isPlatformAdmin: false});
    });

    it('returns a response error when the lookup fails', async () => {
        resolvePlatformAdminStatus.mockRejectedValueOnce(new Error('db down'));
        expect(await platformAdminStatusAction()).toMatchObject({success: false, statusCode: 500});
    });
});
