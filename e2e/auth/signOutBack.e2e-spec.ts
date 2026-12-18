import {test, expect, Page} from '@playwright/test';

// เครื่องใช้ร่วมกันในสำนักงานหอ — หลังออกจากระบบ คนถัดไปต้องไม่เห็นข้อมูลของคนก่อนผ่านปุ่ม Back (Router Cache ของ Next / bfcache)
// spec นี้ sign out จริง (scope global = revoke session ที่ spec อื่นใช้ร่วม) จึงอยู่ใน Playwright project `signout` ที่รันหลัง `chromium`
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
// ระหว่างออกจากระบบ หน้าเดิมต้องไม่ถูก render ใหม่แบบไม่มี session (หน้า not-found / โหลดหอพักไม่ได้ / ไม่เหลือหอพัก) ก่อนไป /signin
// เดิม server action ลบ cookie → Next re-render หน้าปัจจุบันใน response เดียวกัน ดู hooks/signOutRequest.ts
const NO_SESSION_PAGE_TEXT = ['ไม่พบหน้าที่คุณต้องการ', 'เกิดข้อผิดพลาดในการโหลดข้อมูล', 'บัญชีนี้ไม่ได้เป็นสมาชิกของหอพักใดแล้ว'];

const watchNoSessionFlash = async (page: Page) => {
    const seen: string[] = [];
    await page.exposeBinding('__reportSignOutFlash', (_source, text: string) => {
        seen.push(text);
    });
    await page.evaluate((texts) => {
        const report = (window as unknown as { __reportSignOutFlash: (text: string) => void }).__reportSignOutFlash;
        new MutationObserver(() => {
            const body = document.body?.innerText ?? '';
            texts.filter((text) => body.includes(text)).forEach(report);
        }).observe(document.documentElement, {childList: true, subtree: true, characterData: true});
    }, NO_SESSION_PAGE_TEXT);
    return seen;
};

const signOut = async (page: Page) => {
    // OnboardingShell มีปุ่มออกจากระบบตรงๆ; DashboardShell อยู่ในเมนูโปรไฟล์ที่มุมขวาบน
    const directButton = page.getByRole('button', {name: 'ออกจากระบบ'});
    if (await directButton.isVisible()) {
        await directButton.click();
    } else {
        await page.locator('header button:has([data-slot="avatar"])').click();
        await page.getByRole('menuitem', {name: 'ออกจากระบบ'}).click();
    }
};

test.describe('Sign out on a shared computer', () => {
    test('Rule F + G: after signing out, Back does not show the previous user’s data', async ({page}) => {
        await page.goto('/');
        await expect(page).not.toHaveURL(/\/signin/);

        const profileResponse = await page.goto('/settings/profile');
        await page.waitForLoadState('networkidle');
        // Rule G — หน้าที่ login แล้วห้ามให้ browser เก็บ: no-store มีทั้ง dev และ production (production ส่งเต็ม
        // `private, no-cache, no-store, max-age=0, must-revalidate` — dev ส่งแค่ `no-store` จึง assert private ไม่ได้ที่นี่ ตรวจด้วย curl บน prod)
        const cacheControl = (await profileResponse?.allHeaders())?.['cache-control'] ?? '';
        expect(cacheControl).toContain('no-store');

        const email = await page.locator('input[readonly]').first().inputValue();
        expect(email).toContain('@');

        // full-page navigation ไป /signin (ไม่ใช่ router.push) — response ของ document นั้นต้องสั่งล้าง cache/storage
        // headers() ของ Playwright ตัด security header ออก — ต้องใช้ allHeaders()
        const signInDocuments: Promise<Record<string, string>>[] = [];
        page.on('response', (res) => {
            if (res.request().isNavigationRequest() && new URL(res.url()).pathname === '/signin') {
                signInDocuments.push(res.allHeaders());
            }
        });
        const flashes = await watchNoSessionFlash(page);
        await signOut(page);
        await expect(page).toHaveURL(/\/signin/);
        expect(flashes, 'sign-out goes straight to /signin without a not-found / workspace error page').toEqual([]);
        await expect(page.getByText(NO_SESSION_PAGE_TEXT[0])).toHaveCount(0);
        const clearSiteData = (await Promise.all(signInDocuments)).map((headers) => headers['clear-site-data'] ?? '');
        expect(clearSiteData, 'sign-out ends with a full-page load of /signin').toContain('"cache", "storage"');

        await page.goBack();
        await page.waitForLoadState('networkidle');

        await expect(page).toHaveURL(/\/signin/);
        await expect(page.getByText(email)).toHaveCount(0);
        await expect(page.locator(`input[value="${email}"]`)).toHaveCount(0);
    });
});
