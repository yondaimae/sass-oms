import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {signOutRequest} from './signOutRequest';

// client เรียก route handler ออกจากระบบด้วย fetch — ไม่มี RSC re-render ของหน้าเดิม แล้ว useSignOut ค่อยโหลด /signin ทั้งหน้า
describe('signOutRequest', () => {
    const fetchMock = vi.fn();
    beforeEach(() => {
        fetchMock.mockReset();
        vi.stubGlobal('fetch', fetchMock);
    });
    afterEach(() => vi.unstubAllGlobals());

    it('POSTs to the sign-out endpoint and resolves on success', async () => {
        fetchMock.mockResolvedValue(new Response('{}', {status: 200}));
        await expect(signOutRequest('/api/auth/sign-out')()).resolves.toBeUndefined();
        expect(fetchMock).toHaveBeenCalledWith('/api/auth/sign-out', expect.objectContaining({method: 'POST', cache: 'no-store'}));
    });

    it('returns the server error so the page stays and shows it', async () => {
        const error = {success: false, code: 'error.auth.signOut', statusCode: 500, message: 'error.auth.signOut'};
        fetchMock.mockResolvedValue(new Response(JSON.stringify(error), {status: 500}));
        await expect(signOutRequest('/api/auth/sign-out')()).resolves.toEqual(error);
    });

    it('treats a redirect to sign-in (session already gone) as signed out', async () => {
        const res = new Response('<html></html>', {status: 200});
        Object.defineProperty(res, 'redirected', {value: true});
        fetchMock.mockResolvedValue(res);
        await expect(signOutRequest('/api/auth/sign-out')()).resolves.toBeUndefined();
    });
});
