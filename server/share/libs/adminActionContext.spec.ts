import {describe, it, expect, vi, beforeEach} from 'vitest';
import {NotPlatformAdminError} from '@/server/platformAdmin/domain/errors/platformAdmin.error';

vi.mock('server-only', () => ({}));

vi.mock('next/headers', () => ({cookies: vi.fn(async () => ({get: vi.fn(), getAll: vi.fn(() => [])}))}));

const getUser = vi.fn();
const supabaseServer = {auth: {getUser}};
vi.mock('@/server/share/libs/supabase/server', () => ({
    getSupabaseServer: vi.fn(async () => supabaseServer),
}));

vi.mock('@/server/share/libs/requestMeta', () => ({
    getRequestMeta: vi.fn(async () => ({ip: '10.0.0.1', userAgent: 'vitest'})),
}));

const platformAdminCheckHandle = vi.fn();
const platformAdminStatusHandle = vi.fn();
vi.mock('@/server/platformAdmin/di/platformAdmin.container', () => ({
    platformAdminContainer: vi.fn(() => ({
        platformAdminCheckUseCase: {handle: platformAdminCheckHandle},
        platformAdminStatusUseCase: {handle: platformAdminStatusHandle},
    })),
}));

const setAuditContext = vi.fn();
vi.mock('@/server/share/libs/traceContext', () => ({setAuditContext: (...args: unknown[]) => setAuditContext(...args)}));

import {getPlatformAdminContext, resolvePlatformAdminStatus} from './adminActionContext';

describe('getPlatformAdminContext()', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('Rule G: resolves the admin actor without touching any workspace or membership', async () => {
        getUser.mockResolvedValueOnce({data: {user: {id: 'admin-1'}}});
        platformAdminCheckHandle.mockResolvedValueOnce(undefined);

        const ctx = await getPlatformAdminContext('trace-1');

        expect(platformAdminCheckHandle).toHaveBeenCalledWith('admin-1', 'trace-1');
        // คืน supabaseServer ด้วยเหมือน getAuthorizedActionContext — action ของ admin ที่ต้องเรียก Supabase ตรง (เช่น sign out) ใช้ต่อได้
        expect(ctx).toEqual({ip: '10.0.0.1', userAgent: 'vitest', actorId: 'admin-1', supabaseServer});
        expect(setAuditContext).toHaveBeenCalledWith({ip: '10.0.0.1', userAgent: 'vitest', actorId: 'admin-1'});
    });

    it('Rule G: propagates the denial when the signed-in user is not a PlatformAdmin', async () => {
        getUser.mockResolvedValueOnce({data: {user: {id: 'owner-1'}}});
        platformAdminCheckHandle.mockRejectedValueOnce(new NotPlatformAdminError());

        await expect(getPlatformAdminContext('trace-1')).rejects.toBeInstanceOf(NotPlatformAdminError);
        expect(setAuditContext).not.toHaveBeenCalled();
    });

    it('denies (does not crash open) when nobody is signed in', async () => {
        getUser.mockResolvedValueOnce({data: {user: null}});

        await expect(getPlatformAdminContext('trace-1')).rejects.toBeInstanceOf(NotPlatformAdminError);
        expect(platformAdminCheckHandle).not.toHaveBeenCalled();
    });
});

describe('resolvePlatformAdminStatus()', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('is true for a signed-in platform admin', async () => {
        getUser.mockResolvedValueOnce({data: {user: {id: 'admin-1'}}});
        platformAdminStatusHandle.mockResolvedValueOnce(true);
        expect(await resolvePlatformAdminStatus('trace-1')).toBe(true);
        expect(platformAdminStatusHandle).toHaveBeenCalledWith('admin-1', 'trace-1');
    });

    it('is false for a signed-in regular user, without throwing and without the throwing check', async () => {
        getUser.mockResolvedValueOnce({data: {user: {id: 'owner-1'}}});
        platformAdminStatusHandle.mockResolvedValueOnce(false);
        expect(await resolvePlatformAdminStatus('trace-1')).toBe(false);
        expect(platformAdminCheckHandle).not.toHaveBeenCalled();
    });

    it('is false when nobody is signed in, without asking the database', async () => {
        getUser.mockResolvedValueOnce({data: {user: null}});
        expect(await resolvePlatformAdminStatus('trace-1')).toBe(false);
        expect(platformAdminStatusHandle).not.toHaveBeenCalled();
    });
});
