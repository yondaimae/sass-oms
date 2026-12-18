import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {NextRequest} from 'next/server';

// characterization test — ล็อกกติกา redirect ของ proxy ก่อนอัปเกรด Next 16.2 → 16.3 (มี advisory proxy bypass)
// ดู docs/fix/deps/a1-security-upgrades.md
let currentUser: { id: string } | null = null;
let refreshedCookies: { name: string; value: string; options?: object }[] = [];
let capturedCookieOptions: object | undefined;
vi.mock('@/server/share/dto/env.dto', () => ({
    envDto: {NEXT_PUBLIC_SUPABASE_URL: 'https://supabase.test', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'key'},
}));
vi.mock('@supabase/ssr', () => ({
    createServerClient: (_url: string, _key: string, options: { cookieOptions?: object; cookies: { setAll: (c: unknown, h?: unknown) => void } }) => {
        capturedCookieOptions = options.cookieOptions;
        return {
            auth: {
                getUser: async () => {
                    if (refreshedCookies.length) options.cookies.setAll(refreshedCookies, {});
                    return {data: {user: currentUser}};
                },
            },
        };
    },
}));

import {updateSession} from './proxy';

const request = (path: string) => new NextRequest(new URL(path, 'https://dorm.test'));
const redirectTarget = (response: Response) => {
    const location = response.headers.get('location');
    return location ? new URL(location).pathname : null;
};

describe('updateSession (proxy)', () => {
    beforeEach(() => {
        currentUser = null;
        refreshedCookies = [];
    });

    it('Rule B: sends a signed-out visitor of a protected page to /signin', async () => {
        for (const path of ['/', '/rooms', '/billing', '/settings/plan', '/users']) {
            expect(redirectTarget(await updateSession(request(path))), path).toBe('/signin');
        }
    });

    // C1 — หน้ายืนยันอีเมล/เช็คอีเมลเปิดได้โดยไม่ login (docs/feature/auth/email-confirmation-and-trial-block.md)
    it.each(['/signin', '/signup', '/signup/check-email', '/forgot-password', '/reset-password/token-1', '/verify-email/token-1', '/privacy', '/terms'])(
        'Rule B: lets a signed-out visitor open %s',
        async (path) => {
            expect(redirectTarget(await updateSession(request(path)))).toBeNull();
        },
    );

    // B5 — job ตามเวลาไม่มี session; route ตรวจ CRON_SECRET เอง ดู docs/feature/tenant/plan-expiry-reminder-email.md
    it('lets the internal cron job endpoints through without a session, and nothing else under /api', async () => {
        expect(redirectTarget(await updateSession(request('/api/cron/tenant-expiry-reminder')))).toBeNull();
        for (const path of ['/api/cronjob', '/api/other', '/api/cron']) {
            expect(redirectTarget(await updateSession(request(path))), path).toBe('/signin');
        }
    });

    it('Rule B: sends a signed-in user away from /signin to /', async () => {
        currentUser = {id: 'user-1'};
        expect(redirectTarget(await updateSession(request('/signin')))).toBe('/');
    });

    // ผู้ใช้ที่ login อยู่ไม่ควรเข้าหน้าลืม/ตั้งรหัสผ่านใหม่ — เปลี่ยนรหัสผ่านผ่าน /settings/security แทน
    it.each(['/forgot-password', '/reset-password/token-1'])(
        'Rule B: sends a signed-in user away from %s to /',
        async (path) => {
            currentUser = {id: 'user-1'};
            expect(redirectTarget(await updateSession(request(path)))).toBe('/');
        },
    );

    it('Rule B: lets a signed-in user through and keeps the refreshed session cookies', async () => {
        currentUser = {id: 'user-1'};
        refreshedCookies = [{name: 'sb-access-token', value: 'fresh', options: {path: '/'}}];

        const response = await updateSession(request('/rooms'));

        expect(redirectTarget(response)).toBeNull();
        expect(response.cookies.get('sb-access-token')?.value).toBe('fresh');
    });

    // Rule H — เครื่องใช้ร่วมกันในสำนักงานหอ: หน้าแรกหลังออกจากระบบสั่ง browser ล้าง HTTP cache + storage (best-effort ชั้นหนึ่ง)
    // ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
    it('Rule H: tells the browser to clear its cache and storage on the first page after signing out', async () => {
        const response = await updateSession(request('/signin?signedOut=1'));

        expect(redirectTarget(response)).toBeNull();
        expect(response.headers.get('Clear-Site-Data')).toBe('"cache", "storage"');
    });

    it('Rule H: does not clear site data while the user is still signed in (sign-out failed)', async () => {
        currentUser = {id: 'user-1'};

        const response = await updateSession(request('/signin?signedOut=1'));

        expect(redirectTarget(response)).toBe('/');
        expect(response.headers.get('Clear-Site-Data')).toBeNull();
    });

    it('Rule H: a plain visit to /signin does not clear site data', async () => {
        expect((await updateSession(request('/signin'))).headers.get('Clear-Site-Data')).toBeNull();
    });

    // F2 — docs/fix/security/session-cookie-axios-token-log.md
    it('passes the session cookie options to createServerClient', async () => {
        await updateSession(request('/signin'));
        expect(capturedCookieOptions).toMatchObject({httpOnly: true, sameSite: 'lax', path: '/'});
    });

    it('a refreshed session cookie on the response is HttpOnly with a 30-day lifetime', async () => {
        currentUser = {id: 'user-1'};
        refreshedCookies = [{name: 'sb-ref-auth-token', value: 'fresh', options: {path: '/', httpOnly: false, maxAge: 400 * 24 * 60 * 60}}];

        const cookie = (await updateSession(request('/rooms'))).cookies.get('sb-ref-auth-token');

        expect(cookie).toMatchObject({value: 'fresh', httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 60 * 60});
    });

    // Rule R5 — header บอก replica มีเฉพาะ prod-like local (E2E นับว่า reload ถึง web-1 และ web-2 จริง) — ค่าเริ่มต้นปิด และ prod
    // ไม่ตั้ง env นี้ (architecture/prodlikeParity.spec.ts) ไม่เปิดเผยชื่อ container ดู docs/feature/ops/prodlike-e2e-release-gate.md
    describe('Rule R5: replica header (prod-like E2E only)', () => {
        afterEach(() => vi.unstubAllEnvs());

        const responses = async () => {
            const out = [await updateSession(request('/rooms'))]; // redirect to /signin (signed out)
            out.push(await updateSession(request('/signin'))); // pass-through
            currentUser = {id: 'user-1'};
            out.push(await updateSession(request('/rooms'))); // signed-in page
            out.push(await updateSession(request('/signin'))); // redirect to /
            return out;
        };

        it('Rule R5: sends no X-Served-By header when EXPOSE_REPLICA_HEADER is unset (production)', async () => {
            vi.stubEnv('EXPOSE_REPLICA_HEADER', undefined as unknown as string);
            vi.stubEnv('REPLICA_NAME', 'web-1');
            for (const response of await responses()) {
                expect(response.headers.get('X-Served-By')).toBeNull();
            }
        });

        it.each(['0', 'true', 'yes', ''])('Rule R5: stays off for EXPOSE_REPLICA_HEADER=%j — only "1" turns it on', async (value) => {
            vi.stubEnv('EXPOSE_REPLICA_HEADER', value);
            vi.stubEnv('REPLICA_NAME', 'web-1');
            for (const response of await responses()) {
                expect(response.headers.get('X-Served-By')).toBeNull();
            }
        });

        it('Rule R5: names the replica on every response when EXPOSE_REPLICA_HEADER=1', async () => {
            vi.stubEnv('EXPOSE_REPLICA_HEADER', '1');
            vi.stubEnv('REPLICA_NAME', 'web-2');
            for (const response of await responses()) {
                expect(response.headers.get('X-Served-By')).toBe('web-2');
            }
        });
    });
});
