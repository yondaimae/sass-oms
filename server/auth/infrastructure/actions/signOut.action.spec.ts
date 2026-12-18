import {describe, it, expect, vi, beforeEach} from 'vitest';

const {cookieStore, supabaseServer, getAuthorizedActionContext, signOutHandle, authContainer} = vi.hoisted(() => ({
    cookieStore: {delete: vi.fn()},
    supabaseServer: {marker: 'supabase'},
    getAuthorizedActionContext: vi.fn(),
    signOutHandle: vi.fn(),
    authContainer: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({cookies: vi.fn(async () => cookieStore)}));
vi.mock('@/server/share/libs/requestMeta', () => ({
    getRequestMeta: vi.fn().mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua'}),
}));
vi.mock('@/server/share/libs/supabase/server', () => ({getSupabaseServer: vi.fn(async () => supabaseServer)}));
// authorize ของ action ทั่วไป — sign-out ต้องไม่เรียก (ผู้ใช้ที่ไม่เหลือหอพัก authorize ไม่ผ่านเสมอ)
vi.mock('@/server/share/libs/actionContext', () => ({getAuthorizedActionContext}));

vi.mock('@/server/auth/di/auth.container', () => ({authContainer}));

import {signOutAction} from './signOut.action';
import {ACTIVE_WORKSPACE_COOKIE_NAME} from '@/server/share/libs/activeWorkspaceCookie';

// docs/fix/auth/removed-member-signin.md — ทางออกของหน้า /no-workspace
describe('signOutAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        authContainer.mockReturnValue({signOutUseCase: {handle: signOutHandle}});
    });

    it('Rule E: signs out a signed-in user who has no workspace left (no membership check)', async () => {
        await signOutAction();

        expect(getAuthorizedActionContext).not.toHaveBeenCalled();
        expect(authContainer).toHaveBeenCalledWith(supabaseServer);
        expect(signOutHandle).toHaveBeenCalledWith(expect.any(String), {ip: '1.1.1.1', userAgent: 'ua'});
    });

    it('clears the active workspace cookie after signing out', async () => {
        await signOutAction();
        expect(cookieStore.delete).toHaveBeenCalledWith(ACTIVE_WORKSPACE_COOKIE_NAME);
    });

    it('returns the error and keeps the cookie when sign out fails', async () => {
        signOutHandle.mockRejectedValueOnce(new Error('boom'));
        const res = await signOutAction();
        expect(res).toMatchObject({success: false});
        expect(cookieStore.delete).not.toHaveBeenCalled();
    });
});
