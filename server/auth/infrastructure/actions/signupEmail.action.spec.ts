import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({cookies: vi.fn().mockResolvedValue({})}));
vi.mock('@/server/share/libs/requestMeta', () => ({
    getRequestMeta: vi.fn().mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua'}),
}));
vi.mock('@/server/share/libs/supabase/server', () => ({getSupabaseServer: vi.fn().mockResolvedValue({})}));
// B1 — Bakery ปิด signup (PRODUCT.signupEnabled = false) · test เดิมของ flow สมัครรันโดยเปิด flag (โค้ด platform คงไว้)
const product = vi.hoisted(() => ({PRODUCT: {name: 'Bakery', signupEnabled: true, showPlanUi: false, showWorkspaceSwitcher: false, showHelp: false}}));
vi.mock('@/server/share/config/product', () => product);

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

import {authContainer} from '@/server/auth/di/auth.container';
import {signupEmailAction} from './signupEmail.action';

const COMMAND = {email: 'a@x.com', password: 'Password123!', confirmPassword: 'Password123!', firstName: 'A', lastName: 'B'};

// C2 Rule D — Public Service ของ tenant/workspace/profile อ่าน ip/userAgent จาก ALS ตอน signup
// ดู docs/fix/architecture/auth-cross-domain-public-services.md
describe('signupEmailAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        calls.length = 0;
        product.PRODUCT.signupEnabled = true;
    });

    // B1 Rule B — กันยิง action ตรงตอนปิดการสมัคร (หน้า /signup เป็น 404 แล้ว)
    it('Rule B (B1): signupEmailAction ปฏิเสธ และไม่สร้าง user/tenant เมื่อ signupEnabled = false', async () => {
        product.PRODUCT.signupEnabled = false;

        const res = await signupEmailAction(COMMAND as never);

        expect(res).toMatchObject({success: false, code: 'error.auth.signUpDisabled', statusCode: 403});
        expect(authContainer).not.toHaveBeenCalled();
        expect(signupHandle).not.toHaveBeenCalled();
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
