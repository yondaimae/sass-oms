import {describe, it, expect, vi} from 'vitest';
import {AuthError, SupabaseClient} from '@supabase/supabase-js';
import {AuthSupabaseRepository} from './auth.supabase.repository';
import {EmailNotConfirmedError} from '@/server/auth/domain/errors/auth.error';

// C1 — docs/feature/auth/email-confirmation-and-trial-block.md
const authError = (code: string) => new AuthError('supabase says no', 400, code);

const make = () => {
    const server = {
        auth: {signInWithPassword: vi.fn(), verifyOtp: vi.fn(), resend: vi.fn(), signOut: vi.fn()},
    };
    const admin = {
        auth: {signUp: vi.fn(), admin: {createUser: vi.fn(), getUserById: vi.fn()}},
    };
    // client ชั่วคราวของ revokeAllSessions — ต้องไม่ใช่ supabaseServer (ไม่ตั้ง cookie ให้ browser ที่รีเซ็ต)
    const isolated = {
        auth: {signInWithPassword: vi.fn(), signOut: vi.fn()},
    };
    const createIsolatedClient = vi.fn(() => isolated as unknown as SupabaseClient);
    const repo = new AuthSupabaseRepository(server as unknown as SupabaseClient, admin as unknown as SupabaseClient, createIsolatedClient);
    return {server, admin, isolated, createIsolatedClient, repo};
};

describe('AuthSupabaseRepository', () => {
    it('Rule A: reports an unconfirmed email as its own error, not as a wrong password', async () => {
        const {server, repo} = make();
        server.auth.signInWithPassword.mockResolvedValueOnce({data: {user: null}, error: authError('email_not_confirmed')});
        await expect(repo.signInByEmail('a@example.com', 'pw')).rejects.toBeInstanceOf(EmailNotConfirmedError);
    });

    it('still returns null for wrong credentials', async () => {
        const {server, repo} = make();
        server.auth.signInWithPassword.mockResolvedValueOnce({data: {user: null}, error: authError('invalid_credentials')});
        expect(await repo.signInByEmail('a@example.com', 'pw')).toBeNull();
    });

    it('returns the user id and email after a verified token', async () => {
        const {server, repo} = make();
        server.auth.verifyOtp.mockResolvedValueOnce({data: {user: {id: 'u-1', email: 'a@example.com'}}, error: null});
        expect(await repo.verifyEmail('hash')).toEqual({id: 'u-1', email: 'a@example.com'});
        expect(server.auth.verifyOtp).toHaveBeenCalledWith({token_hash: 'hash', type: 'email'});
    });

    it('Rule C: resends the sign-up confirmation email and swallows Supabase refusals', async () => {
        const {server, repo} = make();
        server.auth.resend.mockResolvedValueOnce({data: {}, error: authError('email_address_invalid')});
        await expect(repo.resendSignupEmail('a@example.com')).resolves.toBeUndefined();
        expect(server.auth.resend).toHaveBeenCalledWith({type: 'signup', email: 'a@example.com'});
    });

    it('Rule D: creates an invited account already confirmed, without the sign-up email', async () => {
        const {admin, repo} = make();
        admin.auth.admin.createUser.mockResolvedValueOnce({data: {user: {id: 'u-2'}}, error: null});
        expect(await repo.createConfirmedUser('staff@example.com')).toEqual({id: 'u-2'});
        const args = admin.auth.admin.createUser.mock.calls[0][0];
        expect(args).toMatchObject({email: 'staff@example.com', email_confirm: true});
        expect(args.password).toEqual(expect.any(String));
        expect(admin.auth.signUp).not.toHaveBeenCalled();
    });

    // docs/fix/auth/password-change-revoke-sessions.md
    it('signOutOtherSessions() keeps the current session and revokes the rest', async () => {
        const {server, repo} = make();
        server.auth.signOut.mockResolvedValueOnce({error: null});
        expect(await repo.signOutOtherSessions()).toBe(true);
        expect(server.auth.signOut).toHaveBeenCalledWith({scope: 'others'});
    });

    it('signOutOtherSessions() reports a Supabase refusal as false', async () => {
        const {server, repo} = make();
        server.auth.signOut.mockResolvedValueOnce({error: authError('session_not_found')});
        expect(await repo.signOutOtherSessions()).toBe(false);
    });

    it('revokeAllSessions() signs in on an isolated client with the new password, then signs out globally', async () => {
        const {server, admin, isolated, repo} = make();
        admin.auth.admin.getUserById.mockResolvedValueOnce({data: {user: {id: 'u-1', email: 'a@example.com'}}, error: null});
        isolated.auth.signInWithPassword.mockResolvedValueOnce({data: {user: {id: 'u-1'}, session: {}}, error: null});
        isolated.auth.signOut.mockResolvedValueOnce({error: null});

        expect(await repo.revokeAllSessions('u-1', 'newPassword1')).toBe(true);

        expect(admin.auth.admin.getUserById).toHaveBeenCalledWith('u-1');
        expect(isolated.auth.signInWithPassword).toHaveBeenCalledWith({email: 'a@example.com', password: 'newPassword1'});
        expect(isolated.auth.signOut).toHaveBeenCalledWith({scope: 'global'});
        expect(server.auth.signInWithPassword).not.toHaveBeenCalled();
        expect(server.auth.signOut).not.toHaveBeenCalled();
    });

    // ยังไม่ยืนยันอีเมล = sign in ไม่ได้มาตั้งแต่ต้น จึงไม่มี session ให้ revoke — ไม่ใช่ความล้มเหลว
    it('revokeAllSessions() treats an unconfirmed email as nothing to revoke', async () => {
        const {admin, isolated, repo} = make();
        admin.auth.admin.getUserById.mockResolvedValueOnce({data: {user: {id: 'u-1', email: 'a@example.com'}}, error: null});
        isolated.auth.signInWithPassword.mockResolvedValueOnce({data: {user: null, session: null}, error: authError('email_not_confirmed')});

        expect(await repo.revokeAllSessions('u-1', 'newPassword1')).toBe(true);
        expect(isolated.auth.signOut).not.toHaveBeenCalled();
    });

    it.each([
        ['the user lookup fails', 'lookup'],
        ['the sign-in fails', 'signIn'],
        ['the global sign-out fails', 'signOut'],
    ])('revokeAllSessions() returns false when %s', async (_label, failAt) => {
        const {admin, isolated, repo} = make();
        admin.auth.admin.getUserById.mockResolvedValueOnce(failAt === 'lookup'
            ? {data: {user: null}, error: authError('user_not_found')}
            : {data: {user: {id: 'u-1', email: 'a@example.com'}}, error: null});
        isolated.auth.signInWithPassword.mockResolvedValueOnce(failAt === 'signIn'
            ? {data: {user: null, session: null}, error: authError('invalid_credentials')}
            : {data: {user: {id: 'u-1'}, session: {}}, error: null});
        isolated.auth.signOut.mockResolvedValueOnce({error: failAt === 'signOut' ? authError('unexpected_failure') : null});

        expect(await repo.revokeAllSessions('u-1', 'newPassword1')).toBe(false);
    });
});
