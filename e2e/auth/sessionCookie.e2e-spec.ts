import {test, expect} from '@playwright/test';

// F2 — cookie session ของ Supabase อ่านจาก JavaScript ไม่ได้ และอยู่ในเครื่องไม่เกิน 30 วัน
// ใช้ session จาก global-setup — ไม่ sign out ที่นี่ (sign-out เป็น scope global จะ revoke session ที่ spec อื่นใช้ร่วม)
// ดู docs/fix/security/session-cookie-axios-token-log.md
const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;
const isSessionCookie = (name: string) => /^sb-.+-auth-token(\.\d+)?$/.test(name);

test.describe('Supabase session cookie', () => {
    test('the signed-in session cookie is HttpOnly, SameSite=Lax and expires within 30 days', async ({page, context}) => {
        await page.goto('/');
        await expect(page).not.toHaveURL(/\/signin/);

        const cookies = (await context.cookies()).filter((c) => isSessionCookie(c.name));
        expect(cookies.length).toBeGreaterThan(0);
        const nowSeconds = Date.now() / 1000;
        for (const cookie of cookies) {
            expect(cookie.httpOnly, cookie.name).toBe(true);
            expect(cookie.sameSite, cookie.name).toBe('Lax');
            expect(cookie.path, cookie.name).toBe('/');
            expect(cookie.expires - nowSeconds, cookie.name).toBeLessThanOrEqual(THIRTY_DAYS_SECONDS + 60);
        }

        // HttpOnly จริง — script ในหน้าอ่าน cookie session ไม่เห็น
        const visibleToScript = await page.evaluate(() => document.cookie);
        expect(visibleToScript).not.toMatch(/sb-.+-auth-token/);
    });

    // S2a — /rooms ถูกลบ ใช้หน้าข้อมูลร้านแทน
    test('reloading a protected page keeps the user signed in', async ({page}) => {
        await page.goto('/settings/information');
        await expect(page).toHaveURL(/\/settings\/information/);
        await page.reload();
        await expect(page).toHaveURL(/\/settings\/information/);
    });
});
