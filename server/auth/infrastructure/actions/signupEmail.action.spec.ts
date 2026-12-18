import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({cookies: vi.fn().mockResolvedValue({})}));
vi.mock('@/server/share/libs/requestMeta', () => ({
    getRequestMeta: vi.fn().mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua'}),
}));
vi.mock('@/server/share/libs/supabase/server', () => ({getSupabaseServer: vi.fn().mockResolvedValue({})}));

const calls: string[] = [];
const setAuditContext = vi.fn(() => calls.push('setAuditContext'));
vi.mock('@/server/share/libs/withTrace', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/server/share/libs/withTrace')>()),
    setAuditContext: (...args: unknown[]) => setAuditContext(...(args as [])),
}));

const signupHandle = vi.fn(async () => {
    calls.push('signup');
    return {id: 'u1', fullName: 'A B'};
});
vi.mock('@/server/auth/di/auth.container', () => ({
    authContainer: vi.fn(() => ({signupEmailUseCase: {handle: signupHandle}})),
}));

import {signupEmailAction} from './signupEmail.action';

const COMMAND = {email: 'a@x.com', password: 'Password123!', confirmPassword: 'Password123!', firstName: 'A', lastName: 'B'};

// C2 Rule D — Public Service ของ tenant/workspace/profile อ่าน ip/userAgent จาก ALS ตอน signup
// ดู docs/fix/architecture/auth-cross-domain-public-services.md
describe('signupEmailAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        calls.length = 0;
    });

    it('Rule D: puts ip and user agent into the audit context before provisioning', async () => {
        await signupEmailAction(COMMAND as never);

        expect(setAuditContext).toHaveBeenCalledWith({ip: '1.1.1.1', userAgent: 'ua'});
        expect(calls).toEqual(['setAuditContext', 'signup']);
    });

    // APP-19 — docs/feature/launch/phase1-sales-launch.md § 6
    it('Rule B: confirmPassword is never passed to the signup use case', async () => {
        await signupEmailAction(COMMAND as never);

        const [command] = signupHandle.mock.calls[0] as unknown as [Record<string, unknown>];
        expect(command).not.toHaveProperty('confirmPassword');
        expect(command).toEqual({email: 'a@x.com', password: 'Password123!', firstName: 'A', lastName: 'B'});
    });

    it('Rule A: rejects mismatched passwords before reaching the use case', async () => {
        const res = await signupEmailAction({...COMMAND, confirmPassword: 'Different123!'} as never);

        expect(res).toMatchObject({success: false, code: 'VALIDATION_ERROR'});
        expect(signupHandle).not.toHaveBeenCalled();
    });
});
