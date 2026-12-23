import {test, expect, Page} from '@playwright/test';
import {cleanupE2eOrders} from '../support/orderCleanup';
import {todayInShopTimeZone} from '@/server/order/domain/services/orderDate.service';
import {E2E_PACK_TYPE_NAME, E2E_PRESET_NAME, E2E_PRODUCT_NAME} from '../../prisma/e2eWorkspace.constants';

// B4 — แท็บ 1 กรอกออเดอร์ (docs/feature/bakery/B4-order-entry.md) — ฐาน cloud ตัวเดียวกับร้าน · เฉพาะ workspace ของบัญชี E2E
// ทุกชื่อลูกค้าขึ้นต้น "E2E-" · ล้างออเดอร์ของ workspace E2E (hard delete ผ่าน guard) ก่อนเริ่มและหลังจบ
// ต้องมี: prisma/seed-e2e-workspace.ts (แป้ง/แพ็ก/สูตร "E2E …") · warm `pnpm dev` ก่อนรัน
const run = Date.now().toString(36);
const nameA = `E2E-${run}-A`;
const nameB = `E2E-${run}-B`;

const addDays = (iso: string, days: number) => {
    const date = new Date(`${iso}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};
const today = todayInShopTimeZone();

const card = (page: Page, name: string) => page.getByTestId('order-card').filter({hasText: name});
const pendingNames = async (page: Page) => (await page.getByTestId('order-card-name').allTextContents()).filter((text) => text.startsWith(`E2E-${run}`));
const toast = (page: Page) => page.locator('[data-sonner-toast]').last();

test.describe('กรอกออเดอร์ (B4)', () => {
    test.beforeAll(async () => {
        await cleanupE2eOrders();
    });

    test.afterAll(async () => {
        await cleanupE2eOrders();
    });

    test('กรอกออเดอร์จากสูตร × 2 → แก้จำนวน 1 แถว → บันทึก → ขึ้นในรายการค้างพร้อมยอดรวมถูก → แก้วันส่ง → ลำดับในรายการเปลี่ยน → ยกเลิก → หายจากรายการค้าง → ตัวกรองยกเลิกแล้ว → ลบ → หายถาวร', async ({page}) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        const form = page.getByTestId('order-form');
        await expect(form).toBeVisible();
        await expect(form.locator('input[name="orderedOn"]')).toHaveValue(today);

        // ออเดอร์ A — จากสูตร × 2 แล้วแก้จำนวน
        await form.locator('input[name="customerName"]').fill(nameA);
        await form.locator('select[name="channel"]').selectOption('LINE');
        await form.locator('input[name="dueOn"]').fill(addDays(today, 5));
        await form.locator('select[name="presetPick"]').selectOption({label: E2E_PRESET_NAME});
        await form.locator('input[name="presetQuantity"]').fill('2');
        await form.getByRole('button', {name: 'เติมจากสูตร'}).click();
        const rows = form.getByTestId('order-item-row');
        // B4b — เติมจากสูตร = การ์ดสูตร (ชื่อ × จำนวน · ยอดลูก) + แถวของสูตรอยู่ในการ์ดนั้น
        await expect(rows).toHaveCount(1);
        await expect(form.getByTestId('order-preset-card')).toContainText(`${E2E_PRESET_NAME} × 2`);
        await expect(form.getByTestId('order-preset-card')).toContainText('20 ลูก');
        await expect(rows.first().locator('input[name$="ballCount"]')).toHaveValue('20');
        await expect(form.getByLabel(E2E_PACK_TYPE_NAME)).toHaveValue('2');
        await rows.first().locator('input[name$="ballCount"]').fill('18');
        await expect(form.getByTestId('order-ball-summary')).toContainText('18');
        // แถวสั่งเดี่ยวคู่เดียวกับแถวสูตร (E2E แป้ง) ไม่รวมกัน — ยอดสูตร 18 + เดี่ยว 5 = 23
        await form.getByRole('button', {name: 'เพิ่มแถว'}).click();
        const singleRow = rows.last();
        await singleRow.locator('select[name$="productId"]').selectOption({label: E2E_PRODUCT_NAME});
        await singleRow.locator('input[name$="ballCount"]').fill('5');
        await expect(rows).toHaveCount(2);
        await expect(form.getByTestId('order-ball-summary')).toContainText('ลูกจากสูตร 18 ลูก · ลูกสั่งเดี่ยว 5 ลูก');
        await expect(form.getByTestId('order-ball-summary')).toContainText('รวม 23 ลูก');
        await form.locator('input[name="itemsAmount"]').fill('300');
        await form.locator('input[name="shippingAmount"]').fill('40');
        await expect(form.getByTestId('order-total')).toContainText('340');
        await form.getByRole('button', {name: 'บันทึกออเดอร์'}).click();
        await expect(toast(page)).toBeVisible({timeout: 15000});
        await expect(card(page, nameA)).toBeVisible({timeout: 15000});
        await expect(card(page, nameA)).toContainText('340');
        // B4b — การ์ดแยกบล็อกสูตร / สั่งเดี่ยว · ยังมียอดรวมลูกของลูกค้า (23)
        await expect(card(page, nameA).getByTestId('order-card-presets')).toContainText(`${E2E_PRESET_NAME} × 2`);
        await expect(card(page, nameA).getByTestId('order-card-presets')).toContainText('18 ลูก');
        await expect(card(page, nameA).getByTestId('order-card-singles')).toContainText('5 ลูก');
        await expect(card(page, nameA)).toContainText('23 ลูก');

        // ออเดอร์ B — กรอกแถวเอง วันส่งใกล้กว่า A → อยู่ก่อน A
        await form.locator('input[name="customerName"]').fill(nameB);
        await form.locator('input[name="dueOn"]').fill(addDays(today, 3));
        await form.getByRole('button', {name: 'เพิ่มแถว'}).click();
        const rowB = form.getByTestId('order-item-row').last();
        await rowB.locator('select[name$="productId"]').selectOption({label: E2E_PRODUCT_NAME});
        await rowB.locator('input[name$="ballCount"]').fill('10');
        await form.getByLabel(E2E_PACK_TYPE_NAME).fill('1');
        await form.locator('input[name="itemsAmount"]').fill('150');
        await form.locator('input[name="shippingAmount"]').fill('0');
        await form.getByRole('button', {name: 'บันทึกออเดอร์'}).click();
        await expect(card(page, nameB)).toBeVisible({timeout: 15000});
        await expect(card(page, nameB).getByTestId('order-card-presets')).toHaveCount(0); // สั่งเดี่ยวล้วน ไม่มีบล็อกสูตร
        await expect.poll(() => pendingNames(page)).toEqual([nameB, nameA]);

        // แก้วันส่งของ A ให้ใกล้สุด → ลำดับเปลี่ยน
        await card(page, nameA).getByRole('button', {name: 'แก้'}).click();
        await expect(form.locator('input[name="customerName"]')).toHaveValue(nameA);
        await form.locator('input[name="dueOn"]').fill(addDays(today, 1));
        await form.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
        await expect.poll(() => pendingNames(page), {timeout: 15000}).toEqual([nameA, nameB]);

        // ยกเลิก A → หายจากรายการค้าง
        await card(page, nameA).getByRole('button', {name: 'ยกเลิก'}).click();
        await page.getByRole('alertdialog').getByRole('button', {name: 'ยกเลิกออเดอร์'}).click();
        await expect(card(page, nameA)).toHaveCount(0, {timeout: 15000});
        await expect(card(page, nameB)).toBeVisible();

        // ตัวกรอง "ยกเลิกแล้ว" → ลบ → หายถาวร
        await page.getByRole('link', {name: 'ยกเลิกแล้ว'}).click();
        await expect(card(page, nameA)).toBeVisible({timeout: 15000});
        await card(page, nameA).getByRole('button', {name: 'ลบ'}).click();
        await page.getByRole('alertdialog').getByRole('button', {name: 'ลบถาวร'}).click();
        await expect(card(page, nameA)).toHaveCount(0, {timeout: 15000});
        await page.reload();
        await expect(card(page, nameA)).toHaveCount(0);
    });
});
