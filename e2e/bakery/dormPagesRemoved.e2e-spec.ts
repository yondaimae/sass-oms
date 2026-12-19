import {test, expect} from '@playwright/test';

// S2a — หน้าของหอถูกลบ และ "/" พาไปหน้าตั้งค่า (docs/feature/bakery/S2a-remove-dorm-business-code.md Rule E)
// ใช้ session จาก global-setup
const REMOVED_PAGES = [
    '/rooms',
    '/meter-record',
    '/billing',
    '/settings/rooms',
    '/settings/utility-rates',
    '/settings/common-expenses',
    '/settings/billing-config',
    '/settings/room-subscription',
    '/settings/adjustment',
    '/settings/special-charge',
];

test.describe('dorm pages removed', () => {
    for (const path of REMOVED_PAGES) {
        test(`Rule E: ${path} ตอบ 404`, async ({page}) => {
            const response = await page.goto(path);
            expect(response?.status()).toBe(404);
        });
    }

    test('Rule E: / หลังล็อกอิน → /settings', async ({page}) => {
        await page.goto('/');
        // /settings พาต่อไป /settings/information (Rule B) — ยืนยันว่าไม่ค้างที่ / และไม่หลุดไปหน้า signin
        await expect(page).toHaveURL(/\/settings(\/information)?$/);
    });
});
