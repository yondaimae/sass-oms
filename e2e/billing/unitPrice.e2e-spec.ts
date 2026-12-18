import {test, expect, Page, Locator} from '@playwright/test';
import path from 'path';
import {BILLING_E2E, BillingRoomName, resetBillingWorkspace, resolveBillingWorkspace} from '../support/billingWorkspace';

// อัตรา 4 ตำแหน่ง: บิลแสดง 4.7048 (ไม่ใช่ 4.70) และแก้เลขหลังเผยแพร่ต้องคิดด้วย 4.7048 — เดิม MeterReading เก็บราคา 2 ตำแหน่ง
// correction จึงคิด 412 × 4.70 = 1,936.40 แทน 1,938.38 ดู docs/fix/billing/unit-price-four-decimals.md
// workspace "E2E Billing" เดียวกับ billing/rateChange (workers: 1 รันทีละไฟล์) reset ก่อนรันเสมอ
const ELECTRIC_RATE = 4.7048;
const WRONG_ELECTRIC = 400;
const CORRECT_ELECTRIC = 412;
const CORRECT_ELECTRIC_AMOUNT = 1938.38; // round(412 × 4.7048, 2)

const ROOMS = Object.keys(BILLING_E2E.rooms) as BillingRoomName[];
const baht = (value: number) => `${value.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2})} บาท`;
const SLOW = {timeout: 30000};

let workSpaceId: string;

test.describe.serial('Unit price with 4 decimals', () => {
    test.describe.configure({timeout: 120000});

    test.beforeAll(async () => {
        workSpaceId = await resolveBillingWorkspace();
        await resetBillingWorkspace(workSpaceId);
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([{name: 'active_workspace_id', value: workSpaceId, url: baseURL ?? 'http://localhost:3000'}]);
    });

    test('setup: sets the electric rate to 4.7048 and shows it as entered', async ({page}) => {
        await page.goto('/settings/utility-rates');
        await page.waitForLoadState('networkidle');
        await expect(page.getByText('ถ้าปัดอัตรา ให้ปัดลง เพื่อไม่ให้เกินอัตราจริงตามประกาศ สคบ.').first()).toBeVisible();
        const row = page.locator('table tbody tr', {hasText: 'ไฟฟ้า'});
        await row.getByRole('button', {name: 'Open menu'}).click();
        await page.getByRole('menuitem', {name: 'แก้ไข'}).click();

        // ยังไม่มีเลขมิเตอร์ (reset แล้ว) — บันทึกได้ทันทีไม่ถามเดือนที่เริ่มใช้
        await page.getByLabel('ราคาต่อหน่วย (฿)').fill(String(ELECTRIC_RATE));
        await page.getByRole('button', {name: 'บันทึก'}).click();
        await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible(SLOW);
        await expect(row).toContainText('฿4.7048', SLOW);
    });

    test('setup: records a wrong electric reading, creates and publishes the bills', async ({page}) => {
        await page.goto('/meter-record');
        await page.waitForLoadState('networkidle');
        for (const room of ROOMS) {
            const electric = room === 'E2E-B1' ? WRONG_ELECTRIC : BILLING_E2E.rooms[room].electric;
            const row = page.locator('table tbody tr', {hasText: room});
            await row.locator('td:nth-child(2) input').fill('0');
            await row.locator('td:nth-child(3) input').fill(String(BILLING_E2E.rooms[room].water));
            await row.locator('td:nth-child(4) input').fill('0');
            await row.locator('td:nth-child(5) input').fill(String(electric));
        }
        await page.locator('button[type="submit"]', {hasText: 'บันทึก Meter'}).click();
        await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible(SLOW);

        await openBilling(page);
        await page.getByRole('checkbox', {name: 'เลือกทั้งหมด'}).click();
        await page.getByRole('button', {name: /สร้าง Invoice \(2 ห้อง\)/}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'สร้าง Invoice สำเร็จ'})).toBeVisible(SLOW);

        await page.getByRole('button', {name: 'เผยแพร่ทั้งหมด'}).click();
        await page.getByRole('dialog').getByRole('button', {name: 'เผยแพร่', exact: true}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'อัปเดตสถานะสำเร็จ'})).toBeVisible(SLOW);
    });

    test('correcting the reading on a published bill charges 412 × 4.7048 = 1,938.38, not 412 × 4.70', async ({page}) => {
        await openBilling(page);
        await (await actionsMenu(page, 'E2E-B1')).getByRole('menuitem', {name: 'แก้ไขบิล'}).click();

        const dialog = page.getByRole('dialog');
        const electric = dialog.locator('div.border-l-4', {hasText: 'ค่าไฟฟ้า'});
        await electric.locator('input').nth(1).fill(String(CORRECT_ELECTRIC));
        await dialog.getByPlaceholder('เช่น มิเตอร์อ่านผิด แก้ไขให้ตรงจริง').fill('มิเตอร์อ่านผิด');
        await dialog.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'แก้ไขบิลสำเร็จ'})).toBeVisible(SLOW);

        await page.keyboard.press('Escape');
        await (await actionsMenu(page, 'E2E-B1')).getByRole('menuitem', {name: 'แชร์ใบแจ้งหนี้'}).click();
        const preview = page.getByRole('dialog');
        await expect(preview.getByText('4.7048 บาท')).toBeVisible(SLOW);
        await expect(preview.getByText(baht(CORRECT_ELECTRIC_AMOUNT))).toBeVisible();
        await expect(preview.getByText(baht(412 * 4.70))).toHaveCount(0);
    });

    // เลขจดใหม่ที่อัตรา 4.7048 — ใบแจ้งหนี้ผู้เช่า (พิมพ์/แชร์) ต้องแสดง 4.7048 และหน่วย × ราคา = ยอด
    // (บิลเก่าที่ราคาบนเลขถูกตัดเหลือ 2 ตำแหน่งก่อน migration ไม่ backfill) ดู docs/fix/billing/invoice-image-print-polish.md Rule A
    test('Rule A: the tenant invoice shows 4.7048 and 412 × 4.7048 = 1,938.38', async ({page}) => {
        await page.addInitScript(() => {
            window.print = () => {
                (window as unknown as { __printed: number }).__printed = 1;
            };
        });
        await openBilling(page);
        await (await actionsMenu(page, 'E2E-B1')).getByRole('menuitem', {name: 'พิมพ์ใบแจ้งหนี้'}).click();
        await expect.poll(() => page.evaluate(() => (window as unknown as { __printed?: number }).__printed ?? 0)).toBe(1);

        const sheet = page.getByTestId('tenant-print-sheet');
        const electric = sheet.getByTestId('tenant-meter-ELECTRIC');
        await expect(electric).toContainText('412');
        await expect(electric).toContainText('4.7048');
        await expect(electric).toContainText('1,938.38');
        await expect(sheet).not.toContainText('1,936.40');

        // รูปตัวอย่างสำหรับรายงาน (ไม่รันใน CI) — ใบพิมพ์ + รูปแชร์จริงจากปุ่ม "ดาวน์โหลดรูป" (PC)
        if (process.env.E2E_SCREENSHOT_DIR) {
            await page.emulateMedia({media: 'print'});
            await sheet.screenshot({path: path.join(process.env.E2E_SCREENSHOT_DIR, 'unit-price-print.png')});
            await page.emulateMedia({media: 'screen'});
            await (await actionsMenu(page, 'E2E-B1')).getByRole('menuitem', {name: 'แชร์ใบแจ้งหนี้'}).click();
            const download = page.getByRole('dialog').getByRole('button', {name: 'ดาวน์โหลดรูป'});
            await expect(download).toBeEnabled(SLOW);
            const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
            await file.saveAs(path.join(process.env.E2E_SCREENSHOT_DIR, 'unit-price-share.png'));
        }
    });
});

async function openBilling(page: Page) {
    await page.goto('/billing');
    await page.waitForLoadState('networkidle');
    await expect(roomRow(page, 'E2E-B1')).toBeVisible(SLOW);
}

function roomRow(page: Page, room: BillingRoomName): Locator {
    return page.locator('table tbody tr', {hasText: room});
}

async function actionsMenu(page: Page, room: BillingRoomName): Promise<Locator> {
    await roomRow(page, room).getByRole('button', {name: 'Actions'}).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    return menu;
}
