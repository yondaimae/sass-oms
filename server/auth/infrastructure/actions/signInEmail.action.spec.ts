import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({cookies: vi.fn().mockResolvedValue({})}));
vi.mock('@/server/share/libs/requestMeta', () => ({
    getRequestMeta: vi.fn().mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua'}),
}));
vi.mock('@/server/share/libs/supabase/server', () => ({getSupabaseServer: vi.fn().mockResolvedValue({})}));

const signInHandle = vi.fn();
const verifyHandle = vi.fn();
vi.mock('@/server/auth/di/auth.container', () => ({
    authContainer: vi.fn(() => ({signInEmailUseCase: {handle: signInHandle}, verifyEmailUseCase: {handle: verifyHandle}})),
}));

import {signInEmailAction} from './signInEmail.action';
import {verifyEmailAction} from './verifyEmail.action';

// API hardening #4 — use case ได้ค่าที่ผ่าน schema แล้ว (ตัด key ที่ไม่รู้จักทิ้ง) ไม่ใช่ input ดิบของ client
describe('public auth actions pass the validated input', () => {
    beforeEach(() => vi.clearAllMocks());

    it('sign-in hands the use case only the parsed fields — unknown keys from the client are dropped', async () => {
        await signInEmailAction({email: 'a@x.com', password: 'secret', role: 'SUPER_ADMIN'} as never);

        expect(signInHandle).toHaveBeenCalledWith({email: 'a@x.com', password: 'secret'}, expect.any(String), {ip: '1.1.1.1', userAgent: 'ua'});
    });

    it('sign-in rejects a missing password before reaching the use case', async () => {
        const res = await signInEmailAction({email: 'a@x.com', password: ''});

        expect(res).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
        expect(signInHandle).not.toHaveBeenCalled();
    });

    it('verify-email rejects a non-string token before reaching the use case', async () => {
        const res = await verifyEmailAction({token: 'x'} as never);

        expect(res).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
        expect(verifyHandle).not.toHaveBeenCalled();
    });

    it('verify-email passes the validated token to the use case', async () => {
        await verifyEmailAction('token-1');
        expect(verifyHandle).toHaveBeenCalledWith('token-1', expect.any(String), {ip: '1.1.1.1', userAgent: 'ua'});
    });
});
