import {describe, it, expect, vi} from 'vitest';
import {signOutRoute} from './signOutRoute';

// ออกจากระบบผ่าน route handler (ไม่ใช่ server action) — server action ที่ลบ cookie ทำให้ Next re-render หน้าปัจจุบันแบบไม่มี session
// (หน้า not-found / โหลดหอพักไม่ได้) ก่อน client ไป /signin
const post = (origin = 'https://localhost') => new Request('https://localhost/api/auth/sign-out', {
    method: 'POST',
    headers: {origin, host: 'localhost'},
});

describe('signOutRoute', () => {
    it('signs out and answers 200 with no-store', async () => {
        const action = vi.fn().mockResolvedValue(undefined);
        const res = await signOutRoute(action)(post());
        expect(action).toHaveBeenCalledTimes(1);
        expect(res.status).toBe(200);
        expect(res.headers.get('cache-control')).toBe('no-store');
    });

    it('returns the action error with its status so the page can show it', async () => {
        const error = {success: false, code: 'error.auth.signOut', statusCode: 500, message: 'error.auth.signOut', traceId: 't1'};
        const res = await signOutRoute(vi.fn().mockResolvedValue(error))(post());
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual(error);
    });

    it('refuses a cross-site request without signing out', async () => {
        const action = vi.fn();
        const res = await signOutRoute(action)(post('https://evil.example'));
        expect(res.status).toBe(403);
        expect(action).not.toHaveBeenCalled();
    });
});
