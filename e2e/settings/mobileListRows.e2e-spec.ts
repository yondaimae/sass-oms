import {test, expect, Page} from '@playwright/test';

// K16 — บนจอมือถือ แถวในรายการต้องมองเห็นได้ครบเท่าที่ระบบนับ ดู docs/fix/ui/mobile-list-rows-hidden.md
// อ่านอย่างเดียว: ใช้ workspace หลักของบัญชี E2E (ช่องทางชำระเงินที่ prisma/seed-e2e-workspace.ts seed ไว้) ไม่สร้าง/ลบแถว
// S2a — workspace "E2E Billing" + รายการของหอ (ค่าส่วนกลาง, /billing, /rooms) ถูกลบ (docs/feature/bakery/S2a-remove-dorm-business-code.md)
const PHONE = {width: 375, height: 812};
const DESKTOP = {width: 1280, height: 800};
const SLOW = {timeout: 30000};

// "แสดง N จาก …" ใต้รายการ = จำนวนแถวที่ระบบนับว่ามี
async function footerCount(page: Page, pattern: RegExp): Promise<number> {
    const footer = page.getByText(pattern);
    await expect(footer).toBeVisible(SLOW);
    const count = Number((await footer.textContent())?.match(pattern)?.[1]);
    expect(count).toBeGreaterThan(0);
    return count;
}

async function expectEveryRowVisible(page: Page, count: number) {
    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(count);
    for (let i = 0; i < count; i++) {
        await expect(rows.nth(i)).toBeVisible();
    }
}

test.describe('Mobile list rows (375px)', () => {
    test.use({viewport: PHONE});

    // K17 — บนมือถือช่องทางชำระเงินเป็นการ์ด (ตารางเป็นของ desktop) และหน้าต้องไม่เลื่อนแนวนอน
    test('Rule A: on a 375px screen every payment method the footer counts is a visible card', async ({page}) => {
        await page.goto('/settings/payment-methods');
        const count = await footerCount(page, /แสดง (\d+) จาก 2 ช่องทางสูงสุด/);
        const cards = page.getByTestId('payment-method-card');
        await expect(cards).toHaveCount(count);
        for (let i = 0; i < count; i++) {
            await expect(cards.nth(i)).toBeVisible();
        }
        await expect(page.locator('table')).toBeHidden();
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scrollWidth).toBeLessThanOrEqual(PHONE.width);
    });

    test('Rule B: on a 375px screen the card menu opens with edit and delete', async ({page}) => {
        await page.goto('/settings/payment-methods');
        await footerCount(page, /แสดง (\d+) จาก 2 ช่องทางสูงสุด/);
        const menuButton = page.getByTestId('payment-method-card').first().getByRole('button', {name: 'Open menu'});
        await menuButton.scrollIntoViewIfNeeded();
        await menuButton.click();
        await expect(page.getByRole('menuitem', {name: 'แก้ไข'})).toBeVisible();
        await expect(page.getByRole('menuitem', {name: 'ลบ'})).toBeVisible();
        await page.keyboard.press('Escape');
    });
});

test.describe('Desktop list rows (1280px)', () => {
    test.use({viewport: DESKTOP});

    test('Rule C: on a desktop screen the payment method row still shows in the table', async ({page}) => {
        await page.goto('/settings/payment-methods');
        const count = await footerCount(page, /แสดง (\d+) จาก 2 ช่องทางสูงสุด/);
        await expectEveryRowVisible(page, count);
    });
});
