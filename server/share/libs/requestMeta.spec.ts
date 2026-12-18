import {describe, it, expect, vi, beforeEach} from 'vitest';

let requestHeaders = new Headers();
vi.mock('next/headers', () => ({headers: vi.fn(async () => requestHeaders)}));

import {getRequestMeta} from './requestMeta';

// IP ที่ rate limit/audit ใช้ต้องเป็นของผู้ใช้จริง และ client ปลอมไม่ได้ — X-Real-IP ตั้งโดย Caddy (prod, จาก CF-Connecting-IP) หรือ
// Vercel (staging) เท่านั้น ดู docs/fix/security/real-client-ip-behind-cloudflare.md
describe('getRequestMeta()', () => {
    beforeEach(() => {
        requestHeaders = new Headers();
    });

    it('Rule A: uses X-Real-IP as the client ip', async () => {
        requestHeaders.set('x-real-ip', '203.0.113.7');

        expect((await getRequestMeta()).ip).toBe('203.0.113.7');
    });

    it('Rule B: ignores a client-supplied X-Forwarded-For when X-Real-IP is present', async () => {
        requestHeaders.set('x-forwarded-for', '1.2.3.4, 198.51.100.9');
        requestHeaders.set('x-real-ip', '203.0.113.7');

        expect((await getRequestMeta()).ip).toBe('203.0.113.7');
    });

    it('Rule B: ignores X-Forwarded-For entirely when X-Real-IP is absent', async () => {
        requestHeaders.set('x-forwarded-for', '1.2.3.4');

        expect((await getRequestMeta()).ip).toBeUndefined();
    });

    it.each(['', '   '])('Rule C: returns undefined ip when X-Real-IP is blank (%j)', async (value) => {
        requestHeaders.set('x-real-ip', value);

        expect((await getRequestMeta()).ip).toBeUndefined();
    });

    it('Rule C: returns undefined ip when no ip header is present', async () => {
        expect((await getRequestMeta()).ip).toBeUndefined();
    });

    it('passes the user agent through', async () => {
        requestHeaders.set('user-agent', 'Mozilla/5.0');

        expect((await getRequestMeta()).userAgent).toBe('Mozilla/5.0');
    });
});
