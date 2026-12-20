import {test, expect} from '@playwright/test';

// S2a — หน้าของหอถูกลบ (docs/feature/bakery/S2a-remove-dorm-business-code.md Rule E)
// B4 — "/" ไม่ redirect ไปหน้าตั้งค่าแล้ว: เป็นหน้ากรอกออเดอร์ (docs/feature/bakery/B4-order-entry.md)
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

    test('B4: / หลังล็อกอิน (OWNER) = หน้ากรอกออเดอร์ ไม่ redirect', async ({page}) => {
        await page.goto('/');
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByTestId('order-form')).toBeVisible({timeout: 15000});
    });
});
