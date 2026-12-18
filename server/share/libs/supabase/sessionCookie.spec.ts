import {describe, it, expect, vi, afterEach} from 'vitest';
import {applySessionCookiePolicy, SESSION_COOKIE_MAX_AGE_SECONDS, sessionCookieOptions} from './sessionCookie';

// F2 — cookie session ของ Supabase (เก็บ refresh token) ต้องอ่านจาก JavaScript ไม่ได้ และไม่อยู่ในเครื่องนาน 400 วัน
// ดู docs/fix/security/session-cookie-axios-token-log.md
const THIRTY_DAYS = 30 * 24 * 60 * 60;
const LIBRARY_DEFAULT_MAX_AGE = 400 * 24 * 60 * 60;

describe('session cookie policy', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('Rule A: every session cookie the app writes is HttpOnly, SameSite=Lax and scoped to /', () => {
        expect(applySessionCookiePolicy({maxAge: LIBRARY_DEFAULT_MAX_AGE})).toMatchObject({httpOnly: true, sameSite: 'lax', path: '/'});
        expect(sessionCookieOptions()).toMatchObject({httpOnly: true, sameSite: 'lax', path: '/'});
    });

    it('Rule A: overrides library defaults even when the library passes httpOnly: false', () => {
        const out = applySessionCookiePolicy({httpOnly: false, sameSite: 'none', path: '/other', maxAge: LIBRARY_DEFAULT_MAX_AGE});
        expect(out).toMatchObject({httpOnly: true, sameSite: 'lax', path: '/'});
    });

    it('Rule B: marks session cookies Secure in production', () => {
        vi.stubEnv('NODE_ENV', 'production');
        expect(applySessionCookiePolicy({maxAge: LIBRARY_DEFAULT_MAX_AGE}).secure).toBe(true);
        expect(sessionCookieOptions().secure).toBe(true);
    });

    it('Rule B: leaves Secure off outside production so http://localhost and LAN dev sign-in keep working', () => {
        for (const env of ['development', 'test']) {
            vi.stubEnv('NODE_ENV', env);
            expect(applySessionCookiePolicy({secure: true, maxAge: LIBRARY_DEFAULT_MAX_AGE}).secure, env).toBe(false);
            expect(sessionCookieOptions().secure, env).toBe(false);
        }
    });

    it('Rule C: caps the 400-day library lifetime to 30 days', () => {
        expect(SESSION_COOKIE_MAX_AGE_SECONDS).toBe(THIRTY_DAYS);
        expect(applySessionCookiePolicy({maxAge: LIBRARY_DEFAULT_MAX_AGE}).maxAge).toBe(THIRTY_DAYS);
    });

    it('Rule C: a cookie written without maxAge also gets 30 days', () => {
        expect(applySessionCookiePolicy({}).maxAge).toBe(THIRTY_DAYS);
        expect(applySessionCookiePolicy(undefined).maxAge).toBe(THIRTY_DAYS);
    });

    it('Rule D: keeps maxAge 0 on removal so sign-out (including /no-workspace) still clears the session', () => {
        const out = applySessionCookiePolicy({maxAge: 0});
        expect(out.maxAge).toBe(0);
        expect(out).toMatchObject({httpOnly: true, path: '/'});
    });
});
