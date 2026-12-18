import {describe, it, expect} from 'vitest';
import config from '@/playwright.prodlike.config';

// release gate (`make e2e-prodlike`) ต้องรันการซื้อแผนด้วย — ลูกค้าจ่ายเงินไม่ได้ = launch blocker และ spec นี้เคยไม่อยู่ใน gate จึงไม่มีใครเห็น
// ตอนมันล้มบน production build ดู docs/fix/billing/plan-purchase-slip-upload.md
const SPEC = 'plan-purchase/planPurchase.e2e-spec.ts';
const SIGN_OUT = 'auth/signOutBack.e2e-spec.ts';

// glob ของ Playwright (relative กับ testDir, `**/` นำหน้าได้) → regex แบบพอใช้กับ pattern ใน config นี้
const globToRegExp = (glob: string) => new RegExp('(^|/)' + glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '(?:.*/)?')
    .replace(/\*\*/g, '.*')
    .replace(/(?<!\.)\*/g, '[^/]*') + '$');

const matches = (testMatch: unknown, file: string) =>
    [testMatch].flat().some((pattern) => typeof pattern === 'string' && globToRegExp(pattern).test(file));

describe('prod-like release gate projects', () => {
    const projects = config.projects ?? [];

    it('runs the plan-purchase spec', () => {
        expect(projects.filter((p) => matches(p.testMatch, SPEC)).map((p) => p.name)).toHaveLength(1);
    });

    it('runs sign-out last — after the plan-purchase project (signing out revokes the shared session)', () => {
        const purchase = projects.find((p) => matches(p.testMatch, SPEC))!;
        const signOut = projects.find((p) => matches(p.testMatch, SIGN_OUT));
        expect(signOut?.dependencies ?? []).toContain(purchase?.name);
    });
});
