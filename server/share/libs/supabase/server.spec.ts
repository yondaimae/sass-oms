import {describe, it, expect, vi, beforeEach} from 'vitest';

// F2 wiring — client ฝั่ง server (server action / RSC) เขียน cookie session ตามนโยบายเดียวกับ proxy
// ดู docs/fix/security/session-cookie-axios-token-log.md
type SetAll = (cookies: { name: string; value: string; options: object }[]) => void;
let captured: { cookieOptions?: object; setAll?: SetAll } = {};

vi.mock('@/server/share/dto/env.dto', () => ({
    envDto: {NEXT_PUBLIC_SUPABASE_URL: 'https://supabase.test', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'key'},
}));
vi.mock('@supabase/ssr', () => ({
    createServerClient: (_url: string, _key: string, options: { cookieOptions?: object; cookies: { setAll: SetAll } }) => {
        captured = {cookieOptions: options.cookieOptions, setAll: options.cookies.setAll};
        return {};
    },
}));

import {getSupabaseServer} from './server';

const cookieStore = () => ({getAll: vi.fn(() => []), set: vi.fn()});

describe('getSupabaseServer', () => {
    beforeEach(() => {
        captured = {};
    });

    it('passes the session cookie options to createServerClient', async () => {
        await getSupabaseServer(cookieStore() as never);
        expect(captured.cookieOptions).toMatchObject({httpOnly: true, sameSite: 'lax', path: '/'});
    });

    it('writes refreshed cookies to the cookie store with the session policy applied', async () => {
        const store = cookieStore();
        await getSupabaseServer(store as never);

        captured.setAll!([
            {name: 'sb-ref-auth-token', value: 'fresh', options: {httpOnly: false, maxAge: 400 * 24 * 60 * 60}},
            {name: 'sb-ref-auth-token.1', value: '', options: {maxAge: 0}},
        ]);

        expect(store.set).toHaveBeenCalledWith('sb-ref-auth-token', 'fresh', expect.objectContaining({httpOnly: true, maxAge: 30 * 24 * 60 * 60}));
        expect(store.set).toHaveBeenCalledWith('sb-ref-auth-token.1', '', expect.objectContaining({maxAge: 0}));
    });
});
