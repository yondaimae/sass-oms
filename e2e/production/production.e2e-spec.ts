import {test, expect, Page} from '@playwright/test';
import {cleanupE2eOrders} from '../support/orderCleanup';
import {todayInShopTimeZone} from '@/server/order/domain/services/orderDate.service';
import {E2E_PACK_TYPE_NAME, E2E_PRODUCT_NAME} from '../../prisma/e2eWorkspace.constants';

// B5 — แท็บ "ทำ" คำนวณจากออเดอร์ชุดเดียวกับหน้า / (docs/feature/bakery/B5-production-tab.md) — ฐาน cloud · workspace "E2E Shop" เท่านั้น
// ชื่อลูกค้าขึ้นต้น "E2E-" · ล้างออเดอร์ของ E2E Shop ก่อน/หลัง (guard ของ B4) · ต้องมี prisma/seed-e2e-workspace.ts · warm `pnpm dev` ก่อนรัน
const run = Date.now().toString(36);
const addDays = (iso: string, days: number) => {
    const date = new Date(`${iso}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};
const today = todayInShopTimeZone();
const dueDay = addDays(today, 9);

const card = (page: Page, name: string) => page.getByTestId('order-card').filter({hasText: name});
const productionRow = (page: Page) => page.getByTestId('production-row').filter({hasText: E2E_PRODUCT_NAME});

async function createOrder(page: Page, name: string, balls: number, dates: { orderedOn?: string; dueOn: string }) {
    await page.goto('/');
    const form = page.getByTestId('order-form');
    await form.locator('input[name="customerName"]').fill(name);
    if (dates.orderedOn) await form.locator('input[name="orderedOn"]').fill(dates.orderedOn);
    await form.locator('input[name="dueOn"]').fill(dates.dueOn);
    const row = form.getByTestId('order-item-row').last();
    await row.locator('select[name$="productId"]').selectOption({label: E2E_PRODUCT_NAME});
    await row.locator('input[name$="ballCount"]').fill(String(balls));
    await form.getByLabel(E2E_PACK_TYPE_NAME).fill('1');
    await form.locator('input[name="itemsAmount"]').fill('100');
    await form.locator('input[name="shippingAmount"]').fill('0');
    await form.getByRole('button', {name: 'บันทึกออเดอร์'}).click();
    await expect(card(page, name)).toBeVisible({timeout: 15000});
}

test.describe('แท็บ "ทำ" (B5)', () => {
    test.beforeAll(async () => {
        await cleanupE2eOrders();
    });

    test.afterAll(async () => {
        await cleanupE2eOrders();
    });

    test('กรอกออเดอร์ 2 ใบวันส่งเดียวกัน → ยอดรวมถูก → แก้จำนวนที่หน้า / → ยอดเปลี่ยน → ย้ายวันส่ง → ยอดย้ายวัน → ยกเลิก → ยอดลด', async ({page}) => {
        const nameA = `E2E-${run}-PA`;
        const nameB = `E2E-${run}-PB`;
        await createOrder(page, nameA, 10, {dueOn: dueDay});
        await createOrder(page, nameB, 5, {dueOn: dueDay});

        await page.goto(`/production?date=${dueDay}`);
        await expect(productionRow(page)).toContainText('รวม 15 ลูก');
        await expect(page.getByTestId('production-total')).toHaveText('รวมทั้งวัน 15 ลูก · 2 ออเดอร์');

        // แก้จำนวนของ A ที่หน้า / → แท็บ "ทำ" เปลี่ยนตาม (ออเดอร์ชุดเดียวกัน)
        await page.goto('/');
        await card(page, nameA).getByRole('button', {name: 'แก้'}).click();
        const form = page.getByTestId('order-form');
        await expect(form.locator('input[name="customerName"]')).toHaveValue(nameA);
        await form.getByTestId('order-item-row').first().locator('input[name$="ballCount"]').fill('12');
        await form.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
        await expect(card(page, nameA)).toContainText('12', {timeout: 15000});
        await page.goto(`/production?date=${dueDay}`);
        await expect(productionRow(page)).toContainText('รวม 17 ลูก');

        // ย้ายวันส่งของ B → ยอดย้ายไปวันใหม่
        await page.goto('/');
        await card(page, nameB).getByRole('button', {name: 'แก้'}).click();
        await form.locator('input[name="dueOn"]').fill(addDays(dueDay, 1));
        await form.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
        await expect(card(page, nameB)).toBeVisible({timeout: 15000});
        await page.goto(`/production?date=${dueDay}`);
        await expect(productionRow(page)).toContainText('รวม 12 ลูก');
        await page.getByRole('link', {name: /วันถัดไป/}).click();
        await expect(page).toHaveURL(new RegExp(`date=${addDays(dueDay, 1)}`));
        await expect(productionRow(page)).toContainText('รวม 5 ลูก');

        // ยกเลิก A → หายจากยอดของวัน
        await page.goto('/');
        await card(page, nameA).getByRole('button', {name: 'ยกเลิก'}).click();
        await page.getByRole('alertdialog').getByRole('button', {name: 'ยกเลิกออเดอร์'}).click();
        await expect(card(page, nameA)).toHaveCount(0, {timeout: 15000});
        await page.goto(`/production?date=${dueDay}`);
        await expect(productionRow(page)).toHaveCount(0);
        await expect(page.getByText('ไม่มีออเดอร์ส่งวันที่เลือก')).toBeVisible();
    });

    test('ออเดอร์ค้างวันส่งเมื่อวาน → แท็บ "ทำ" วันนี้ขึ้นแถบแดงเลยกำหนด', async ({page}) => {
        const name = `E2E-${run}-LATE`;
        await createOrder(page, name, 7, {orderedOn: addDays(today, -2), dueOn: addDays(today, -1)});
        await page.goto('/production');
        const overdue = page.getByTestId('production-overdue');
        await expect(overdue).toBeVisible();
        await expect(overdue).toContainText(E2E_PRODUCT_NAME);
        await expect(overdue).toContainText('มีออเดอร์เลยกำหนด 1 ใบ');
        await expect(overdue).toContainText('รวม 7 ลูก');
        // ดูวันอื่น → ไม่มีแถบแดง
        await page.goto(`/production?date=${dueDay}`);
        await expect(page.getByTestId('production-overdue')).toHaveCount(0);
    });
});
