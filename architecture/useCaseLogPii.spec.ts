import {describe, it, expect, vi, beforeAll, afterAll} from 'vitest';
import {randomBytes} from 'crypto';
import {fingerprintSecretForLog, hashEmailForLog} from '@/server/share/libs/crypto/logHash';
import {SignInEmailUseCase} from '@/server/auth/applications/signin-email/signInEmail.usecase';
import {SignupEmailUseCase} from '@/server/auth/applications/sigup-email/signupEmail.usecase';
import {ForgotPasswordUseCase} from '@/server/auth/applications/forgot-password/forgotPassword.usecase';
import {PasswordChangeUseCase} from '@/server/auth/applications/password-change/passwordChange.usecase';
import {AccountCreateUseCase} from '@/server/auth/applications/account-create/accountCreate.usecase';
import {AccountInviteEmailUseCase} from '@/server/auth/applications/account-invite-email/accountInviteEmail.usecase';
import {ProfileCreateUseCase} from '@/server/users/applications/profile-create/profileCreate.usecase';
import {ProfileFindByEmailUseCase} from '@/server/users/applications/profile-find-by-email/profileFindByEmail.usecase';
import {VerifyEmailUseCase} from '@/server/auth/applications/verify-email/verifyEmail.usecase';
import {PaymentMethodCreateUseCase} from '@/server/billing/applications/payment-method-create/paymentMethodCreate.usecase';
import {PaymentMethodUpdateUseCase} from '@/server/billing/applications/payment-method-update/paymentMethodUpdate.usecase';
import {PaymentMethodDeleteUseCase} from '@/server/billing/applications/payment-method-delete/paymentMethodDelete.usecase';
import {WorkSpaceProfileUpdateUseCase} from '@/server/tenant/applications/workspace-profile-update/workSpaceProfileUpdate.usecase';
import {WorkSpaceUpdateUseCase} from '@/server/tenant/applications/workspace-update/workSpaceUpdate.usecase';

// Rule C — use case ใช้ id ที่มีก่อนเสมอ ไม่มี id ใช้ hash ของอีเมล และไม่มีอีเมล/ชื่อ plaintext ใน log ทั้งตอนสำเร็จและล้มเหลว
// ดู docs/fix/logger/pii-in-logs.md
const EMAIL = 'Owner@Example.com';
const AUDIT = {ip: '127.0.0.1', userAgent: 'test', actorId: 'actor-1'};
type Case = {
    name: string;
    run: (logger: unknown, fail: boolean) => Promise<unknown>;
    entityId: { success?: string | 'hash'; failure?: string | 'hash' };
};

const orchestrator = (result: unknown, fail: boolean) => ({execute: vi.fn(fail ? () => Promise.reject(new Error('boom')) : () => Promise.resolve(result))});
const uow = (result: unknown, fail: boolean) => ({create: () => ({runInTransaction: fail ? () => Promise.reject(new Error('boom')) : () => Promise.resolve(result)})});

const CASES: Case[] = [
    {name: 'SignInEmailUseCase', entityId: {success: 'hash', failure: 'hash'},
        run: (l, f) => new SignInEmailUseCase(orchestrator(undefined, f) as never, l as never).handle({email: EMAIL, password: 'pw'} as never, 't', AUDIT)},
    {name: 'SignupEmailUseCase', entityId: {success: 'user-1', failure: 'hash'},
        run: (l, f) => new SignupEmailUseCase(uow({id: 'user-1'}, f) as never, (() => ({})) as never, l as never)
            .handle({email: EMAIL, password: 'pw', firstName: 'Somchai', lastName: 'Jaidee'} as never, 't', AUDIT)},
    {name: 'ForgotPasswordUseCase', entityId: {success: 'hash', failure: 'hash'},
        run: (l, f) => new ForgotPasswordUseCase(orchestrator(undefined, f) as never, l as never).handle({email: EMAIL} as never, 't', AUDIT)},
    {name: 'PasswordChangeUseCase', entityId: {success: 'actor-1', failure: 'actor-1'},
        run: (l, f) => new PasswordChangeUseCase(orchestrator(undefined, f) as never, l as never)
            .handle({email: EMAIL, currentPassword: 'a', newPassword: 'b'} as never, 't', AUDIT)},
    {name: 'AccountCreateUseCase', entityId: {success: 'user-1'},
        run: (l, f) => new AccountCreateUseCase(orchestrator({id: 'user-1'}, f) as never, l as never).handle({email: EMAIL} as never, 't', AUDIT)},
    {name: 'AccountInviteEmailUseCase', entityId: {success: 'user-1', failure: 'user-1'},
        run: (l, f) => new AccountInviteEmailUseCase(orchestrator(undefined, f) as never, l as never).handle({userId: 'user-1', email: EMAIL} as never, 't', AUDIT)},
    {name: 'ProfileCreateUseCase', entityId: {success: 'p-1'},
        run: (l, f) => new ProfileCreateUseCase(orchestrator({id: 'p-1', fullName: 'Somchai Jaidee'}, f) as never, l as never)
            .handle({id: 'p-1', email: EMAIL, firstName: 'Somchai', lastName: 'Jaidee'} as never, 't', AUDIT)},
    {name: 'ProfileFindByEmailUseCase', entityId: {},
        run: (l, f) => new ProfileFindByEmailUseCase(orchestrator({id: 'p-1'}, f) as never, l as never).handle({email: EMAIL} as never, 't', AUDIT)},
];

const capture = async (c: Case, fail: boolean) => {
    const logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()};
    await c.run(logger, fail).catch(() => undefined);
    const calls = [...logger.info.mock.calls, ...logger.debug.mock.calls, ...logger.error.mock.calls, ...logger.warn.mock.calls];
    const audit = [...logger.info.mock.calls, ...logger.debug.mock.calls].map(([, payload]) => payload).find((p) => p?.audit);
    return {text: JSON.stringify(calls), entityId: audit?.entityId};
};

describe('use case logs never carry personal data', () => {
    const original = process.env.PROFILE_PII_ENCRYPTION_KEY;
    beforeAll(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    });
    afterAll(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = original;
    });

    for (const fail of [false, true]) {
        const outcome = fail ? 'failure' : 'success';
        it.each(CASES)(`Rule C: $name logs the account by id or email hash on ${outcome}, never the email or name`, async (c) => {
            const {text, entityId} = await capture(c, fail);

            for (const plain of [EMAIL, EMAIL.toLowerCase(), 'Somchai', 'Jaidee']) expect(text).not.toContain(plain);
            const expected = c.entityId[outcome];
            if (expected) expect(entityId).toBe(expected === 'hash' ? hashEmailForLog(EMAIL) : expected);
        });
    }

    it('Rule C: sign-in logs the same email hash on success and failure, so attempts on one account line up', async () => {
        const signIn = CASES[0];
        expect((await capture(signIn, false)).entityId).toBe((await capture(signIn, true)).entityId);
    });
});

// Rule E (F6) — token ยืนยันอีเมลใช้ยืนยันแทนเจ้าของได้ ห้ามลง log ทุก transport (AuditLog, ErrorLog, stdout) ทั้ง input/entityId/replay
// ดู docs/fix/security/session-cookie-axios-token-log.md
describe('verify-email logs never carry the raw token', () => {
    const TOKEN = 'pkce_9f2c1e7a5b3d4f6e8a0c2e4f6a8b0c2e';
    const original = process.env.PROFILE_PII_ENCRYPTION_KEY;
    beforeAll(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    });
    afterAll(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = original;
    });

    const run = async (token: string, fail: boolean) => {
        const logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()};
        await new VerifyEmailUseCase(orchestrator('user-1', fail) as never, logger as never).handle(token, 't', AUDIT).catch(() => undefined);
        const calls = [...logger.info.mock.calls, ...logger.debug.mock.calls, ...logger.error.mock.calls, ...logger.warn.mock.calls];
        const audit = [...logger.info.mock.calls, ...logger.debug.mock.calls].map(([, payload]) => payload).find((p) => p?.audit);
        return {text: JSON.stringify(calls), entityId: audit?.entityId, calls: calls.length};
    };

    it.each([false, true])('Rule E: verify-email never writes the raw token to any log call (failure: %s)', async (fail) => {
        const {text, calls} = await run(TOKEN, fail);
        expect(calls).toBeGreaterThan(0);
        expect(text).not.toContain(TOKEN);
        expect(text).not.toContain(TOKEN.slice(5, 21));
    });

    it('Rule E: success logs the account by user id; failure logs a token fingerprint, not the token', async () => {
        expect((await run(TOKEN, false)).entityId).toBe('user-1');
        expect((await run(TOKEN, true)).entityId).toBe(fingerprintSecretForLog(TOKEN));
    });

    it('Rule E: repeated failures on the same link share one fingerprint, a different link gets another', async () => {
        const first = (await run(TOKEN, true)).entityId;
        expect((await run(TOKEN, true)).entityId).toBe(first);
        expect((await run(`${TOKEN}x`, true)).entityId).not.toBe(first);
    });
});

// Rule I (F5) — field ที่เข้ารหัสใน DB (บัญชี/PromptPay/QR/ที่อยู่/เบอร์ของหอ) ห้ามมีสำเนา plaintext ใน log ทั้ง input/after/before/replay
// ดู docs/fix/security/encrypt-remaining-pii-f5.md
describe('payment method and workspace logs never carry account or contact data', () => {
    const PAYMENT = {
        id: 'pm-1', workSpaceId: 'ws-1', type: 'BANK_TRANSFER', label: 'Owner bank', bankName: 'KBank',
        accountName: 'Somchai Jaidee', accountNumber: '123-4-56789-0', promptPayId: '0898765432',
        qrPayload: '00020101021129370016A000000677010111011300668123456785802TH530376463045D82',
    };
    const CONTACT = {id: 'ws-1', name: 'Dorm', address: '99/1 Soi Sukhumvit 3', mobile: '0891234567', phone: '021234567'};
    const SECRETS = ['Somchai', '56789', '0898765432', '6681234567', 'Sukhumvit', '0891234567', '021234567'];
    const entity = (data: object) => ({...data, toJSON: () => ({...data})});

    const RUNS: { name: string; run: (logger: unknown, fail: boolean) => Promise<unknown> }[] = [
        {name: 'PaymentMethodCreateUseCase', run: (l, f) => new PaymentMethodCreateUseCase(orchestrator(entity(PAYMENT), f) as never, l as never).handle(PAYMENT as never, 't', AUDIT)},
        {name: 'PaymentMethodUpdateUseCase', run: (l, f) => new PaymentMethodUpdateUseCase(orchestrator(entity(PAYMENT), f) as never, l as never).handle(PAYMENT as never, 't', AUDIT)},
        {name: 'PaymentMethodDeleteUseCase', run: (l, f) => new PaymentMethodDeleteUseCase(orchestrator(entity(PAYMENT), f) as never, l as never).handle('pm-1', 'ws-1', 't', AUDIT)},
        {name: 'WorkSpaceProfileUpdateUseCase', run: (l, f) => new WorkSpaceProfileUpdateUseCase(orchestrator(entity(CONTACT), f) as never, l as never).handle(CONTACT as never, 't', AUDIT)},
        {name: 'WorkSpaceUpdateUseCase', run: (l, f) => new WorkSpaceUpdateUseCase(orchestrator(undefined, f) as never, l as never).handle(CONTACT as never, 't', AUDIT)},
    ];

    for (const fail of [false, true]) {
        it.each(RUNS)(`Rule I: $name never logs account, PromptPay, QR or contact values (failure: ${fail})`, async (c) => {
            const logger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()};
            await c.run(logger, fail).catch(() => undefined);
            const calls = [...logger.info.mock.calls, ...logger.debug.mock.calls, ...logger.error.mock.calls, ...logger.warn.mock.calls];
            expect(calls.length).toBeGreaterThan(0);
            const text = JSON.stringify(calls);
            for (const secret of SECRETS) expect(text).not.toContain(secret);
        });
    }
});
