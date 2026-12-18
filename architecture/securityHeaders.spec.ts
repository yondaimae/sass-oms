import {describe, it, expect} from 'vitest';

// B2 — security headers ส่งกับทุก response ดู docs/fix/security/b1-b3-hardening.md
type HeaderRule = { source: string; headers: { key: string; value: string }[] };

const headersOnEveryPath = async () => {
    const {default: config} = await import('../next.config.mjs');
    const rules: HeaderRule[] = typeof config.headers === 'function' ? await config.headers() : [];
    const everyPath = rules.filter((rule) => rule.source === '/:path*');
    return new Map(everyPath.flatMap((rule) => rule.headers).map(({key, value}) => [key.toLowerCase(), value]));
};

describe('security headers', () => {
    it('Rule E: sends HSTS, nosniff, frame denial, referrer policy and permissions policy on every path', async () => {
        const headers = await headersOnEveryPath();
        expect(headers.get('strict-transport-security')).toMatch(/max-age=31536000/);
        // S2 — ครอบ sub-domain ของ dorm.codenormal.com ด้วย ดู docs/fix/security/audit-small-items.md
        expect(headers.get('strict-transport-security')).toMatch(/;\s*includeSubDomains\b/);
        expect(headers.get('x-content-type-options')).toBe('nosniff');
        expect(headers.get('x-frame-options')).toBe('DENY');
        expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
        expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
        const permissions = headers.get('permissions-policy') ?? '';
        for (const feature of ['camera', 'microphone', 'geolocation', 'payment']) {
            expect(permissions, feature).toContain(`${feature}=()`);
        }
    });

    it('Rule E: does not block Web Share or clipboard, which the app uses', async () => {
        const permissions = (await headersOnEveryPath()).get('permissions-policy') ?? '';
        expect(permissions).not.toMatch(/web-share|clipboard/);
    });
});
