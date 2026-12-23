import {test, expect, Page} from '@playwright/test';
import {cleanupE2eOrders} from '../support/orderCleanup';
import {todayInShopTimeZone} from '@/server/order/domain/services/orderDate.service';
import {E2E_PACK_TYPE_NAME, E2E_PRESET_NAME, E2E_PRODUCT_NAME} from '../../prisma/e2eWorkspace.constants';

// B6 — แท็บ "แพ็ก" + "เสร็จแล้ว" (docs/feature/bakery/B6-packing-tab.md) — ฐาน cloud · workspace "E2E Shop" เท่านั้น
// flow: กรอกออเดอร์ → แท็บ "ทำ" ยอดถูก → แก้จำนวน/วันส่ง → "ทำ" และ "แพ็ก" เปลี่ยนตาม → เสร็จแล้ว → หายจากทั้ง 3 หน้า · เลยกำหนดขึ้นแดง
// ชื่อลูกค้าขึ้นต้น "E2E-" · ต้องมี prisma/seed-e2e-workspace.ts + phase seed B6 · warm `pnpm dev` ก่อนรัน (เขียนแล้ว — เจ้าของเป็นคนรัน)
const run = Date.now().toString(36);
const addDays = (iso: string, days: number) => {
    const date = new Date(`${iso}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};
const today = todayInShopTimeZone();
const dueDay = addDays(today, 11);

const orderCard = (page: Page, name: string) => page.getByTestId('order-card').filter({hasText: name});
const packingCard = (page: Page, name: string) => page.getByTestId('packing-card').filter({hasText: name});
// B7 — แท็บ "ทำ" เป็นตารางสัปดาห์: แถววันที่มีค้าง = ปุ่ม (มี aria-expanded) · วันที่ไม่มีค้างอาจถูกรวมกับวันว่างข้างเคียง
const pendingDayRow = (page: Page, day: string) => page.locator(`[data-testid="production-day-${day}"][aria-expanded]`);
const dayDetail = (page: Page, day: string) => page.getByTestId(`production-detail-${day}`);

test.describe('แท็บ "แพ็ก" (B6)', () => {
    test.beforeAll(async () => {
        await cleanupE2eOrders();
    });

    test.afterAll(async () => {
        await cleanupE2eOrders();
    });

    test('สร้างออเดอร์ (สูตร + เดี่ยว) → "ทำ" ยอดถูก → แก้จำนวน/วันส่ง → "ทำ" "แพ็ก" ตาม → เสร็จแล้ว → หายจากทั้ง 3 หน้า', async ({page}) => {
        const name = `E2E-${run}-PK`;
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        const form = page.getByTestId('order-form');
        await form.locator('input[name="customerName"]').fill(name);
        await form.locator('input[name="dueOn"]').fill(dueDay);
        await form.locator('select[name="presetPick"]').selectOption({label: E2E_PRESET_NAME});
        await form.locator('input[name="presetQuantity"]').fill('1');
        await form.getByRole('button', {name: 'เติมจากสูตร'}).click();
        await form.getByRole('button', {name: 'เพิ่มแถว'}).click();
        const single = form.getByTestId('order-item-row').last();
        await single.locator('select[name$="productId"]').selectOption({label: E2E_PRODUCT_NAME});
        await single.locator('input[name$="ballCount"]').fill('5');
        await form.getByLabel(E2E_PACK_TYPE_NAME).fill('1');
        await form.locator('input[name="itemsAmount"]').fill('300');
        await form.locator('input[name="shippingAmount"]').fill('40');
        await form.getByRole('button', {name: 'บันทึกออเดอร์'}).click();
        await expect(orderCard(page, name)).toBeVisible({timeout: 15000});

        // "ทำ" — ยอดของวันส่งนั้นรวมสูตร + เดี่ยวของแป้งเดียวกัน
        await page.goto(`/production?date=${dueDay}`);
        await expect(pendingDayRow(page, dueDay)).toHaveCount(1);
        await expect(dayDetail(page, dueDay)).toContainText(E2E_PRODUCT_NAME); // ?date= ที่มีค้างเปิดตั้งต้น
        const totalBefore = await pendingDayRow(page, dueDay).getByTestId('production-row-total').textContent();

        // "แพ็ก" — แยกบล็อกสูตร / เดี่ยว + สรุป (ยอดเงิน 340)
        await page.goto('/packing');
        const card = packingCard(page, name);
        await expect(card).toBeVisible({timeout: 15000});
        await expect(card.getByTestId('packing-presets')).toContainText(E2E_PRESET_NAME);
        await expect(card.getByTestId('packing-singles')).toContainText('5 ลูก');
        await expect(card.getByTestId('packing-summary')).toContainText('340');
        await expect(card.getByTestId('packing-overdue')).toHaveCount(0);

        // แก้จำนวนแถวเดี่ยว + ย้ายวันส่งที่หน้า / → "ทำ" และ "แพ็ก" เปลี่ยนตามทันที
        const newDue = addDays(today, 12);
        await page.goto('/');
        await orderCard(page, name).getByRole('button', {name: 'แก้'}).click();
        await expect(form.locator('input[name="customerName"]')).toHaveValue(name);
        await form.locator('input[name="dueOn"]').fill(newDue);
        await form.getByTestId('order-item-row').last().locator('input[name$="ballCount"]').fill('9');
        await form.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
        await expect(orderCard(page, name)).toContainText('วันส่ง', {timeout: 15000});

        await page.goto(`/production?date=${dueDay}`);
        await expect(pendingDayRow(page, dueDay)).toHaveCount(0);
        await page.goto(`/production?date=${newDue}`);
        await expect(pendingDayRow(page, newDue).getByTestId('production-row-total')).not.toHaveText(totalBefore ?? '');
        await page.goto('/packing');
        await expect(packingCard(page, name).getByTestId('packing-singles')).toContainText('9 ลูก');

        // เสร็จแล้ว → dialog ยืนยัน (ชื่อลูกค้า + ออกจาก 3 หน้า + ย้อนเป็นค้างได้ที่ /) → หายจากทั้ง 3 หน้า
        await packingCard(page, name).getByRole('button', {name: 'เสร็จแล้ว'}).click();
        const dialog = page.getByRole('alertdialog');
        await expect(dialog).toContainText(name);
        await expect(dialog).toContainText('ย้อนกลับเป็นค้างได้ที่หน้ากรอกออเดอร์');
        await dialog.getByRole('button', {name: 'เสร็จแล้ว'}).click();
        await expect(packingCard(page, name)).toHaveCount(0, {timeout: 15000});
        await page.goto('/');
        await expect(orderCard(page, name)).toHaveCount(0);
        // B7 รอบ 6 — เสร็จแล้ว: ไม่มีแถวค้างของวันนั้น เหลือแถวบาง "✓ เสร็จแล้ว x แพ็ก" (แสดงอย่างเดียว ไม่นับในยอด)
        await page.goto(`/production?date=${newDue}`);
        await expect(pendingDayRow(page, newDue)).toHaveCount(0);
        await expect(page.getByTestId(`production-day-${newDue}`)).toContainText('เสร็จแล้ว');

        // B6b — เห็นที่ตัวกรอง "เสร็จแล้ว" (อ่านอย่างเดียว) → ย้อนเป็นค้าง (dialog) → กลับมาทั้ง 3 หน้า ยอด "ทำ" กลับมา
        await page.goto('/?status=DONE');
        const doneCard = orderCard(page, name);
        await expect(doneCard).toBeVisible({timeout: 15000});
        await expect(doneCard.getByTestId('order-card-done-on')).toBeVisible();
        await expect(doneCard.getByRole('button', {name: 'แก้'})).toHaveCount(0);
        await expect(doneCard.getByRole('button', {name: 'ยกเลิก'})).toHaveCount(0);
        await expect(doneCard.getByRole('button', {name: 'ลบ'})).toHaveCount(0);
        await doneCard.getByRole('button', {name: 'ย้อนเป็นค้าง'}).click();
        const reopenDialog = page.getByRole('alertdialog');
        await expect(reopenDialog).toContainText(name);
        await reopenDialog.getByRole('button', {name: 'ย้อนเป็นค้าง'}).click();
        await expect(orderCard(page, name)).toHaveCount(0, {timeout: 15000});
        await page.goto('/');
        await expect(orderCard(page, name)).toBeVisible({timeout: 15000});
        await page.goto(`/production?date=${newDue}`);
        await expect(pendingDayRow(page, newDue)).toHaveCount(1);
        await expect(dayDetail(page, newDue)).toContainText(E2E_PRODUCT_NAME);
        await page.goto('/packing');
        await expect(packingCard(page, name).getByTestId('packing-singles')).toContainText('9 ลูก');
    });

    test('ออเดอร์วันส่งเมื่อวานที่ยังค้าง → การ์ดแพ็กขึ้นแดง "เลยกำหนด"', async ({page}) => {
        const name = `E2E-${run}-OD`;
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        const form = page.getByTestId('order-form');
        await form.locator('input[name="customerName"]').fill(name);
        await form.locator('input[name="orderedOn"]').fill(addDays(today, -3));
        await form.locator('input[name="dueOn"]').fill(addDays(today, -1));
        const row = form.getByTestId('order-item-row').last();
        await row.locator('select[name$="productId"]').selectOption({label: E2E_PRODUCT_NAME});
        await row.locator('input[name$="ballCount"]').fill('4');
        await form.getByLabel(E2E_PACK_TYPE_NAME).fill('1');
        await form.locator('input[name="itemsAmount"]').fill('100');
        await form.locator('input[name="shippingAmount"]').fill('0');
        await form.getByRole('button', {name: 'บันทึกออเดอร์'}).click();
        await expect(orderCard(page, name)).toBeVisible({timeout: 15000});
        await page.goto('/packing');
        await expect(packingCard(page, name).getByTestId('packing-overdue')).toBeVisible({timeout: 15000});
    });

    test('ลบแถวสุดท้ายของสูตรในฟอร์ม / → การ์ดสูตรหายไปด้วย (ไม่เหลือ "สูตร × n · 0 ลูก")', async ({page}) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        const form = page.getByTestId('order-form');
        await form.locator('select[name="presetPick"]').selectOption({label: E2E_PRESET_NAME});
        await form.locator('input[name="presetQuantity"]').fill('2');
        await form.getByRole('button', {name: 'เติมจากสูตร'}).click();
        await expect(form.getByTestId('order-preset-card')).toHaveCount(1);
        const presetRows = form.getByTestId('order-preset-card').getByTestId('order-item-row');
        while (await presetRows.count() > 0) {
            await presetRows.first().getByRole('button', {name: 'ลบแถว'}).click();
        }
        await expect(form.getByTestId('order-preset-card')).toHaveCount(0);
    });
});
