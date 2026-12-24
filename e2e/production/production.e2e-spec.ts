import {test, expect, Page} from '@playwright/test';
import {cleanupE2eOrders} from '../support/orderCleanup';
import {todayInShopTimeZone, weekStartMonday} from '@/server/order/domain/services/orderDate.service';
import {rangeLabel} from '@/components/production/production-date';
import {E2E_PACK_TYPE_NAME, E2E_PRODUCT_NAME} from '../../prisma/e2eWorkspace.constants';

// B5/B7 — แท็บ "ทำ" คำนวณจากออเดอร์ชุดเดียวกับหน้า / (docs/feature/bakery/B5-production-tab.md) — ฐาน cloud · workspace "E2E Shop" เท่านั้น
// ชื่อลูกค้าขึ้นต้น "E2E-" · ล้างออเดอร์ของ E2E Shop ก่อน/หลัง (guard ของ B4) · ต้องมี prisma/seed-e2e-workspace.ts · warm `pnpm dev` ก่อนรัน
const run = Date.now().toString(36);
const addDays = (iso: string, days: number) => {
    const date = new Date(`${iso}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};
const today = todayInShopTimeZone();
// B7 รอบ 6 — หน้าต่าง = สัปดาห์จันทร์–อาทิตย์: ใช้สัปดาห์อนาคตไกล (จันทร์ของ today+14) · dueDay = อังคาร
// ย้ายวันส่ง +1/+2 วัน (พุธ/พฤหัส) ไม่หลุดสัปดาห์ ไม่ว่าเทสต์รันวันไหน · สัปดาห์นี้ไม่มีวันนี้ จึงไม่มีแถบค้างจากสัปดาห์ก่อน
const windowFrom = weekStartMonday(addDays(today, 14));
const dueDay = addDays(windowFrom, 1);

const card = (page: Page, name: string) => page.getByTestId('order-card').filter({hasText: name});
const dayRow = (page: Page, day: string) => page.getByTestId(`production-day-${day}`);
const dayDetail = (page: Page, day: string) => page.getByTestId(`production-detail-${day}`);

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

test.describe('แท็บ "ทำ" (B5/B7 — ตารางสัปดาห์จันทร์–อาทิตย์)', () => {
    // hydration error = fail (ต้นเหตุเดิม: ชื่อวันจาก ICU ของ Node กับ Chrome ต่างกัน)
    let hydrationErrors: string[] = [];
    test.beforeEach(({page}) => {
        hydrationErrors = [];
        const collect = (message: string) => {
            if (/hydrat/i.test(message)) hydrationErrors.push(message);
        };
        page.on('console', (msg) => msg.type() === 'error' && collect(msg.text()));
        page.on('pageerror', (error) => collect(error.message));
    });
    test.afterEach(() => {
        expect(hydrationErrors).toEqual([]);
    });

    // ล้างก่อนทุกเคส — เคสก่อนหน้าทิ้งออเดอร์ไว้ในหน้าต่างเดียวกัน (เช่น B ที่ dueDay+1) จะทำให้ยอดของเคสถัดไปเพี้ยน
    test.beforeEach(async () => {
        await cleanupE2eOrders();
    });

    test.afterAll(async () => {
        await cleanupE2eOrders();
    });

    test('กรอกออเดอร์ 2 ใบวันส่งเดียวกัน → ยอดของวันถูก → แก้จำนวนที่หน้า / → ยอดเปลี่ยน → ย้ายวันส่ง → ยอดย้ายแถว → ยกเลิก → วันนั้นว่าง', async ({page}) => {
        const nameA = `E2E-${run}-PA`;
        const nameB = `E2E-${run}-PB`;
        const next = addDays(dueDay, 1);
        await createOrder(page, nameA, 10, {dueOn: dueDay});
        await createOrder(page, nameB, 5, {dueOn: dueDay});

        // ?date= ที่มีออเดอร์ → แถวนั้นเปิดตั้งต้น เห็นแป้งและยอดรวมของแป้ง
        await page.goto(`/production?date=${dueDay}`);
        await expect(dayRow(page, dueDay)).toContainText('2 แพ็ก');
        await expect(dayRow(page, dueDay).getByTestId('production-row-total')).toHaveText('15');
        await expect(dayDetail(page, dueDay)).toBeVisible();
        await expect(dayDetail(page, dueDay)).toContainText(E2E_PRODUCT_NAME);
        await expect(dayDetail(page, dueDay)).toContainText('15 ลูก');

        // แก้จำนวนของ A ที่หน้า / → แท็บ "ทำ" เปลี่ยนตาม (ออเดอร์ชุดเดียวกัน)
        await page.goto('/');
        await card(page, nameA).getByRole('button', {name: 'แก้'}).click();
        const form = page.getByTestId('order-form');
        await expect(form.locator('input[name="customerName"]')).toHaveValue(nameA);
        await form.getByTestId('order-item-row').first().locator('input[name$="ballCount"]').fill('12');
        await form.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
        await expect(card(page, nameA)).toContainText('12', {timeout: 15000});
        await page.goto(`/production?date=${dueDay}`);
        await expect(dayRow(page, dueDay).getByTestId('production-row-total')).toHaveText('17');
        await expect(dayDetail(page, dueDay)).toContainText('17 ลูก');

        // ย้ายวันส่งของ B → ยอดย้ายไปแถวของวันใหม่
        await page.goto('/');
        await card(page, nameB).getByRole('button', {name: 'แก้'}).click();
        await form.locator('input[name="dueOn"]').fill(next);
        await form.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
        await expect(card(page, nameB)).toBeVisible({timeout: 15000});
        await page.goto(`/production?date=${dueDay}`);
        await expect(dayRow(page, dueDay).getByTestId('production-row-total')).toHaveText('12');
        await expect(dayRow(page, next).getByTestId('production-row-total')).toHaveText('5');
        await dayRow(page, next).click(); // กางแถววันถัดไป (ไม่ navigate — URL เดิม)
        await expect(page).toHaveURL(new RegExp(`date=${dueDay}`));
        await expect(dayDetail(page, next)).toContainText('5 ลูก');

        // ยกเลิก A → แถวของวันนั้นกลายเป็น "ว่าง" (ไม่ใช่ปุ่ม)
        await page.goto('/');
        await card(page, nameA).getByRole('button', {name: 'ยกเลิก'}).click();
        await page.getByRole('alertdialog').getByRole('button', {name: 'ยกเลิกออเดอร์'}).click();
        await expect(card(page, nameA)).toHaveCount(0, {timeout: 15000});
        // B7 รอบ 4/6 — dueDay (อังคาร) ว่างแล้วติดกับจันทร์ที่ว่าง → รวมเป็นแถวเดียว (ไม่ใช่ปุ่ม) · E2E Shop ถูกล้างก่อนรัน
        await page.goto(`/production?date=${dueDay}`);
        const mergedEmpty = page.getByTestId(`production-empty-${windowFrom}_${dueDay}`);
        await expect(mergedEmpty).toContainText('ว่าง 2 วัน');
        await expect(mergedEmpty).not.toHaveAttribute('aria-expanded');
        await expect(dayRow(page, dueDay)).toHaveCount(0);
    });

    test('ออเดอร์ค้างวันส่งเมื่อวาน → เป็นแถวเลยกำหนดในตาราง (หรือแถบค้างจากสัปดาห์ก่อน ถ้าวันนี้เป็นวันจันทร์) · สัปดาห์อื่นไม่มีแถบ', async ({page}) => {
        const name = `E2E-${run}-LATE`;
        const yesterday = addDays(today, -1);
        await createOrder(page, name, 7, {orderedOn: addDays(today, -2), dueOn: yesterday});
        await page.goto('/production');
        const overdue = page.getByTestId('production-overdue');
        if (weekStartMonday(today) === today) {
            // วันนี้เป็นวันจันทร์ → เมื่อวาน (อาทิตย์) อยู่สัปดาห์ก่อน → แถบแดงเหนือตาราง
            await expect(overdue).toBeVisible();
            await expect(overdue).toContainText(E2E_PRODUCT_NAME);
            await expect(overdue).toContainText('มีออเดอร์ค้างจากสัปดาห์ก่อน 1 ออเดอร์');
            await expect(overdue).toContainText('รวม 7 ลูก');
            // วันอื่นในสัปดาห์เดียวกันก็ยังเห็นแถบ
            await page.goto(`/production?date=${addDays(today, 3)}`);
            await expect(page.getByTestId('production-overdue')).toBeVisible();
        } else {
            // เมื่อวานอยู่ในสัปดาห์นี้ → แถวของตาราง (ป้าย "เลยกำหนด") ไม่ใช่แถบ (ไม่นับซ้ำ)
            await expect(overdue).toHaveCount(0);
            await expect(dayRow(page, yesterday)).toContainText('เลยกำหนด');
            await expect(dayRow(page, yesterday).getByTestId('production-row-total')).toHaveText('7');
        }
        // สัปดาห์อื่น → ไม่มีแถบ
        await page.goto(`/production?date=${dueDay}`);
        await expect(page.getByTestId('production-overdue')).toHaveCount(0);
    });

    // B7 — ตาราง 7 วัน: ยอดรายวัน/รวม 7 วันถูก · กางหลายแถวได้ · ย้ายวันส่งแล้วสองแถวเปลี่ยนตาม (ยืนยันยอดเฉพาะหน้าต่างของ dueDay)
    test('ตาราง 7 วัน: ยอดรายวัน/รวม 7 วัน → กางหลายแถวโดยไม่ navigate → ย้ายวันส่งแล้วสองแถวเปลี่ยนตาม', async ({page}) => {
        const next = addDays(dueDay, 1);
        const moved = addDays(dueDay, 2);
        const nameA = `E2E-${run}-WA`;
        const nameB = `E2E-${run}-WB`;
        const nameC = `E2E-${run}-WC`;
        await createOrder(page, nameA, 10, {dueOn: dueDay});
        await createOrder(page, nameB, 5, {dueOn: dueDay});
        await createOrder(page, nameC, 4, {dueOn: next});

        await page.goto(`/production?date=${dueDay}`);
        // B7 รอบ 5 — คอลัมน์แป้งมาจาก Product ของร้าน: seed ของ E2E Shop มีแป้งเดียว ("E2E แป้ง") → ปกติไม่มีหัวคอลัมน์แป้ง
        // ไม่เพิ่มแป้งในฐานที่ใช้ร่วม — ถ้าร้านมี 2–3 แป้งจริง หัวต้องมีแป้งของ seed ด้วย
        const doughHeaders = page.getByTestId('production-dough-header');
        const doughHeaderCount = await doughHeaders.count();
        expect([0, 2, 3]).toContain(doughHeaderCount);
        if (doughHeaderCount > 0) await expect(doughHeaders.filter({hasText: E2E_PRODUCT_NAME})).toHaveCount(1);

        // วันทำงาน = อังคาร (dueDay), พุธ (next) · จันทร์ว่างเดี่ยว · พฤหัส–อาทิตย์ว่างติดกันรวมเป็นแถวเดียว
        await expect(dayRow(page, windowFrom)).toContainText('ว่าง');
        await expect(page.getByTestId(`production-empty-${addDays(next, 1)}_${addDays(windowFrom, 6)}`)).toContainText('ว่าง 4 วัน');
        await expect(dayRow(page, dueDay)).toHaveAttribute('aria-expanded', 'true');
        await expect(dayRow(page, dueDay).getByTestId('production-row-total')).toHaveText('15');
        await expect(dayRow(page, dueDay)).toContainText('2 แพ็ก');
        await expect(dayRow(page, next).getByTestId('production-row-total')).toHaveText('4');
        await expect(dayRow(page, next)).toHaveAttribute('aria-expanded', 'false');
        const weekRow = page.getByTestId('production-week-row');
        await expect(weekRow.getByTestId('production-row-total')).toHaveText('19');
        await expect(weekRow).toContainText('3 แพ็ก');

        // กางวันถัดไปและรวม 7 วัน — แถวที่เปิดอยู่ไม่ปิด · ไม่ navigate
        await dayRow(page, next).click();
        await weekRow.click();
        await expect(dayDetail(page, dueDay)).toBeVisible();
        await expect(dayDetail(page, next)).toContainText('4 ลูก');
        await expect(page.getByTestId('production-week-detail')).toContainText('19 ลูก');
        await expect(page).toHaveURL(new RegExp(`date=${dueDay}$`));

        // ย้ายวันส่งของ B (dueDay → dueDay+2) → สองแถวเปลี่ยนตามทันที · รวม 7 วันเท่าเดิม
        await page.goto('/');
        await card(page, nameB).getByRole('button', {name: 'แก้'}).click();
        const form = page.getByTestId('order-form');
        await form.locator('input[name="dueOn"]').fill(moved);
        await form.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
        await expect(card(page, nameB)).toBeVisible({timeout: 15000});
        await page.goto(`/production?date=${dueDay}`);
        await expect(dayRow(page, dueDay).getByTestId('production-row-total')).toHaveText('10');
        await expect(dayRow(page, dueDay)).toContainText('1 แพ็ก');
        await expect(dayRow(page, moved).getByTestId('production-row-total')).toHaveText('5');
        await expect(page.getByTestId('production-week-row').getByTestId('production-row-total')).toHaveText('19');
    });

    // B8 — คำนวณยอดตามช่วงวันส่ง (docs/feature/bakery/B8-production-range.md) · ใช้สัปดาห์อนาคตไกลเดียวกับเคสอื่น (E2E Shop ถูกล้างก่อนรัน)
    test('คำนวณยอดตามช่วง: 2 ออเดอร์ต่างวัน → รวมถูก → แคบช่วงเหลือวันเดียว → นับใบเดียว', async ({page}) => {
        const next = addDays(dueDay, 1);
        await createOrder(page, `E2E-${run}-RA`, 10, {dueOn: dueDay});
        await createOrder(page, `E2E-${run}-RB`, 6, {dueOn: next});

        await page.goto('/production');
        const calculator = page.getByTestId('production-range');
        await calculator.getByLabel('วันส่งเริ่มต้น').fill(dueDay);
        await calculator.getByLabel('วันส่งสิ้นสุด').fill(next);
        await calculator.getByRole('button', {name: 'คำนวณ'}).click();
        await expect(page.getByTestId('production-range-total')).toHaveText('16', {timeout: 15000});
        await expect(page.getByTestId('production-range-sub')).toContainText('2 ออเดอร์');
        await expect(page.getByTestId('production-range-result')).toContainText(E2E_PRODUCT_NAME);

        // แคบช่วงเหลือวันส่งของ B วันเดียว → นับเฉพาะ B
        await calculator.getByLabel('วันส่งเริ่มต้น').fill(next);
        await calculator.getByRole('button', {name: 'คำนวณ'}).click();
        await expect(page.getByTestId('production-range-total')).toHaveText('6', {timeout: 15000});
        await expect(page.getByTestId('production-range-sub')).toContainText('1 ออเดอร์');
    });

    test('หน้าต่างเริ่มต้น = สัปดาห์นี้ จันทร์–อาทิตย์ · ‹ › เลื่อนทีละสัปดาห์ · ปุ่ม "วันนี้" โผล่เมื่อไม่ใช่สัปดาห์นี้', async ({page}) => {
        const monday = weekStartMonday(today);
        await page.goto('/production');
        // วันนี้เป็นแถวของตัวเองเสมอ (ไม่ถูกรวม) · ช่วงวันที่ = จันทร์..อาทิตย์ (แถวอื่นอาจถูกรวมเมื่อว่าง จึงไม่นับจำนวนแถว)
        await expect(dayRow(page, today)).toContainText('วันนี้');
        await expect(page.getByTestId('production-range')).toHaveText(rangeLabel(monday, addDays(monday, 6)));
        await expect(page.getByRole('link', {name: 'วันนี้', exact: true})).toHaveCount(0);
        await page.getByRole('link', {name: 'สัปดาห์ถัดไป'}).click();
        await expect(page).toHaveURL(new RegExp(`date=${addDays(monday, 7)}`));
        await expect(page.getByTestId('production-range')).toHaveText(rangeLabel(addDays(monday, 7), addDays(monday, 13)));
        await expect(page.getByRole('link', {name: 'วันนี้', exact: true})).toBeVisible();
        await page.getByRole('link', {name: 'สัปดาห์ก่อน'}).click();
        await expect(page.locator(`[data-testid="production-day-${today}"]`)).toBeVisible();
        await expect(page.getByRole('link', {name: 'วันนี้', exact: true})).toHaveCount(0);
    });
});
