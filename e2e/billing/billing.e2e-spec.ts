import {test, expect, Page, Locator} from '@playwright/test';
import path from 'path';
import {fileURLToPath} from 'url';
import {BILLING_E2E, BillingRoomName, resetBillingWorkspace, resolveBillingWorkspace} from '../support/billingWorkspace';

// B7 — happy path ของเงิน: จดมิเตอร์ → สร้าง Invoice → เผยแพร่ทั้งหมด → ยืนยันชำระรายห้อง ดู docs/fix/e2e/b7-billing-e2e.md
// รันใน workspace "E2E Billing" แยกจาก E2E อื่น และ reset ทุกครั้งก่อนรัน (ทุกรันเริ่มจาก "ยังไม่มีรอบบิล") — test ในไฟล์นี้ต่อกันเป็นลำดับ
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SLIP_FILE = path.join(__dirname, '../fixtures/slip.png');
const ROOMS = Object.keys(BILLING_E2E.rooms) as BillingRoomName[];

// toLocaleString("th-TH") เดียวกับ formatCurrency ของหน้า billing
const baht = (value: number) => `${value.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2})} บาท`;

// ทุกขั้นเรียก server action หลายตัวต่อกัน (สร้าง/เผยแพร่/ยืนยันชำระ แล้ว refetch รอบบิล) — DB dev อยู่ไกล (~250ms/round trip)
// เกิน default 30s/5s ของ Playwright ได้ จึงขยายเฉพาะไฟล์นี้
const SLOW = {timeout: 30000};

let workSpaceId: string;

test.describe.serial('Billing happy path', () => {
    test.describe.configure({timeout: 120000});

    test.beforeAll(async () => {
        workSpaceId = await resolveBillingWorkspace();
        await resetBillingWorkspace(workSpaceId);
    });

    // สลับ workspace ด้วย cookie เดียวกับ workspace switcher — getAuthorizedActionContext() อ่าน active_workspace_id
    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([{name: 'active_workspace_id', value: workSpaceId, url: baseURL ?? 'http://localhost:3000'}]);
    });

    test('records water and electric readings for both rooms', async ({page}) => {
        await page.goto('/meter-record');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')).not.toBeVisible();

        // td (1-based): 1 ห้อง, 2 น้ำครั้งก่อน, 3 น้ำปัจจุบัน, 4 ไฟครั้งก่อน, 5 ไฟปัจจุบัน — รอบแรกเลขครั้งก่อนเป็นช่องกรอก
        for (const room of ROOMS) {
            const row = page.locator('table tbody tr', {hasText: room});
            await row.locator('td:nth-child(2) input').fill('0');
            await row.locator('td:nth-child(3) input').fill(String(BILLING_E2E.rooms[room].water));
            await row.locator('td:nth-child(4) input').fill('0');
            await row.locator('td:nth-child(5) input').fill(String(BILLING_E2E.rooms[room].electric));
        }
        await expect(page.locator('text=/กรอกครบ 2 จาก 2 ห้อง/')).toBeVisible();

        await page.locator('button[type="submit"]', {hasText: 'บันทึก Meter'}).click();
        await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible(SLOW);
    });

    test('Rule A: invoice total is rent + water + electric + common expense for each room', async ({page}) => {
        await openBilling(page);
        await expect(page.locator('text=ยังไม่มีรอบบิลสำหรับเดือนนี้')).toBeVisible();

        await page.getByRole('checkbox', {name: 'เลือกทั้งหมด'}).click();
        await page.getByRole('button', {name: /สร้าง Invoice \(2 ห้อง\)/}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'สร้าง Invoice สำเร็จ'})).toBeVisible(SLOW);

        for (const room of ROOMS) {
            await expect(roomRow(page, room)).toContainText(baht(BILLING_E2E.rooms[room].total), SLOW);
        }

        // ใบแจ้งหนี้ที่ผู้เช่าเห็น (preview) ต้องยอดเดียวกับรายการ
        await roomRow(page, 'E2E-B1').getByRole('button', {name: 'ดูบิล'}).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toContainText('ยอดรวมทั้งหมด');
        await expect(dialog).toContainText(baht(BILLING_E2E.rooms['E2E-B1'].total));
        await page.keyboard.press('Escape');
    });

    test('Rule B: a billed room can no longer be selected and the generate bar disappears', async ({page}) => {
        await openBilling(page);
        for (const room of ROOMS) {
            await expect(page.getByRole('checkbox', {name: `เลือกห้อง ${room}`})).toBeDisabled();
        }
        await expect(page.getByRole('checkbox', {name: 'เลือกทั้งหมด'})).toBeDisabled();
        await expect(page.getByRole('button', {name: /สร้าง Invoice/})).toHaveCount(0);
    });

    // ลบบิลร่างแล้วสร้างใหม่ — docs/fix/billing/draft-bill-delete-and-recreate.md (จบที่สถานะเดิม: รอบร่างมีบิล 2 ห้อง)
    test('Draft delete: a deleted draft invoice makes the room billable again with the same total', async ({page}) => {
        await openBilling(page);
        await (await actionsMenu(page, 'E2E-B1')).getByRole('menuitem', {name: 'ลบบิลร่าง'}).click();
        await page.getByRole('dialog').getByRole('button', {name: 'ลบ', exact: true}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'ลบบิลร่างแล้ว'})).toBeVisible(SLOW);

        await expect(page.getByRole('checkbox', {name: 'เลือกห้อง E2E-B1'})).toBeEnabled(SLOW);
        await expect(page.getByRole('checkbox', {name: 'เลือกห้อง E2E-B2'})).toBeDisabled();

        await page.getByRole('checkbox', {name: 'เลือกห้อง E2E-B1'}).click();
        await page.getByRole('button', {name: /สร้าง Invoice \(1 ห้อง\)/}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'สร้าง Invoice สำเร็จ'})).toBeVisible(SLOW);
        await expect(roomRow(page, 'E2E-B1')).toContainText(baht(BILLING_E2E.rooms['E2E-B1'].total), SLOW);
    });

    test('Draft delete: deleting the draft cycle returns to "no cycle" and the cycle can be generated again', async ({page}) => {
        await openBilling(page);
        await page.getByRole('button', {name: 'ลบรอบบิลร่าง'}).click();
        await page.getByRole('dialog').getByRole('button', {name: 'ลบ', exact: true}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'ลบรอบบิลร่างแล้ว'})).toBeVisible(SLOW);
        await expect(page.locator('text=ยังไม่มีรอบบิลสำหรับเดือนนี้')).toBeVisible(SLOW);

        await page.getByRole('checkbox', {name: 'เลือกทั้งหมด'}).click();
        await page.getByRole('button', {name: /สร้าง Invoice \(2 ห้อง\)/}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'สร้าง Invoice สำเร็จ'})).toBeVisible(SLOW);
        for (const room of ROOMS) {
            await expect(roomRow(page, room)).toContainText(baht(BILLING_E2E.rooms[room].total), SLOW);
        }
    });

    test('Rule C: payment can only be confirmed after the invoice is published', async ({page}) => {
        await openBilling(page);
        await expect(await actionsMenu(page, 'E2E-B1')).not.toContainText('ยืนยันการชำระเงิน');
        await page.keyboard.press('Escape');

        await page.getByRole('button', {name: 'เผยแพร่ทั้งหมด'}).click();
        await page.getByRole('dialog').getByRole('button', {name: 'เผยแพร่', exact: true}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'อัปเดตสถานะสำเร็จ'})).toBeVisible(SLOW);

        for (const room of ROOMS) {
            await expect(roomRow(page, room)).toContainText('ส่งบิลแล้ว', SLOW);
        }
        await expect(await actionsMenu(page, 'E2E-B1')).toContainText('ยืนยันการชำระเงิน');
        await page.keyboard.press('Escape');
    });

    test('Rule D: a paid invoice shows as paid and can no longer be edited', async ({page}) => {
        await openBilling(page);
        await (await actionsMenu(page, 'E2E-B1')).getByRole('menuitem', {name: 'ยืนยันการชำระเงิน'}).click();

        const dialog = page.getByRole('dialog');
        await expect(dialog.locator('input[type="number"]')).toHaveValue(String(BILLING_E2E.rooms['E2E-B1'].total));
        await dialog.locator('input[type="file"]').setInputFiles(SLIP_FILE);
        // ยอดไม่ครบยืนยันไม่ได้ — docs/fix/billing/confirm-payment-full-amount.md Rule A/G
        await dialog.locator('input[type="number"]').fill(String(BILLING_E2E.rooms['E2E-B1'].total - 1));
        await dialog.getByRole('button', {name: 'ยืนยันการชำระเงิน'}).click();
        await expect(dialog).toContainText('น้อยกว่ายอดบิล');
        await expect(roomRow(page, 'E2E-B1')).not.toContainText('ชำระแล้ว');
        await dialog.locator('input[type="number"]').fill(String(BILLING_E2E.rooms['E2E-B1'].total));
        await dialog.getByRole('button', {name: 'ยืนยันการชำระเงิน'}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'ยืนยันการชำระเงินสำเร็จ'})).toBeVisible(SLOW);

        await expect(roomRow(page, 'E2E-B1')).toContainText('ชำระแล้ว', SLOW);
        const menu = await actionsMenu(page, 'E2E-B1');
        await expect(menu).toContainText('แทนที่สลิป');
        await expect(menu).not.toContainText('แก้ไขบิล');
        await expect(menu).not.toContainText('ยืนยันการชำระเงิน');
        await page.keyboard.press('Escape');
    });

    test('Rule E: paying one room leaves the other room published', async ({page}) => {
        await openBilling(page);
        await expect(roomRow(page, 'E2E-B2')).toContainText('ส่งบิลแล้ว', SLOW);
        await expect(roomRow(page, 'E2E-B2')).not.toContainText('ชำระแล้ว', SLOW);
        await expect(page.getByRole('button', {name: 'ยืนยันชำระแล้วทั้งหมด'})).toBeVisible();
    });

    // ใบแจ้งหนี้ผู้เช่า — docs/feature/billing/tenant-print-invoice.md Rule A/B (B1 ชำระแล้ว, B2 ส่งบิลแล้ว จาก Rule D/E)
    test('Print: "พิมพ์ใบแจ้งหนี้ทั้งหมด" prints unpaid invoices by default and stamps paid ones when included', async ({page}) => {
        await page.addInitScript(() => {
            window.print = () => {
                (window as unknown as { __printed: number }).__printed = ((window as unknown as { __printed?: number }).__printed ?? 0) + 1;
            };
        });
        await openBilling(page);
        const sheet = page.getByTestId('tenant-print-sheet');
        const printedRooms = () => sheet.getByTestId('tenant-invoice-room').allTextContents();

        await page.getByRole('button', {name: 'พิมพ์ใบแจ้งหนี้ทั้งหมด'}).click();
        let dialog = page.getByRole('dialog');
        await expect(dialog).toContainText('1 ใบ');
        await dialog.getByRole('button', {name: 'พิมพ์', exact: true}).click();
        await expect.poll(() => page.evaluate(() => (window as unknown as { __printed?: number }).__printed ?? 0)).toBe(1);
        expect(await printedRooms()).toEqual(['E2E-B2']);
        await expect(sheet.getByTestId('tenant-invoice-total')).toContainText(baht(BILLING_E2E.rooms['E2E-B2'].total));

        await page.getByRole('button', {name: 'พิมพ์ใบแจ้งหนี้ทั้งหมด'}).click();
        dialog = page.getByRole('dialog');
        await dialog.getByRole('checkbox', {name: 'รวมที่ชำระแล้ว'}).click();
        await expect(dialog).toContainText('2 ใบ');
        await dialog.getByRole('button', {name: 'พิมพ์', exact: true}).click();
        await expect.poll(() => page.evaluate(() => (window as unknown as { __printed?: number }).__printed ?? 0)).toBe(2);
        await expect.poll(printedRooms).toEqual(['E2E-B1', 'E2E-B2']);
        const paid = sheet.getByTestId('tenant-invoice').filter({hasText: 'E2E-B1'});
        await expect(paid.getByTestId('tenant-invoice-paid-stamp')).toBeAttached();
        await expect(paid.locator('svg[height="256"]')).toHaveCount(0);
        await expect(sheet.getByTestId('tenant-print-page')).toHaveCount(1);
        await expect(sheet.getByTestId('tenant-cut-line')).toHaveCount(1);

        if (process.env.E2E_SCREENSHOT_DIR) {
            await page.emulateMedia({media: 'print'});
            await sheet.screenshot({path: path.join(process.env.E2E_SCREENSHOT_DIR, 'tenant-print-sheet.png')});
        }
    });

    test('Rule F: statuses and totals survive a page reload', async ({page}) => {
        await openBilling(page);
        await page.reload();
        await page.waitForLoadState('networkidle');
        await expect(roomRow(page, 'E2E-B1')).toContainText('ชำระแล้ว', SLOW);
        await expect(roomRow(page, 'E2E-B2')).toContainText('ส่งบิลแล้ว', SLOW);
        for (const room of ROOMS) {
            await expect(roomRow(page, room)).toContainText(baht(BILLING_E2E.rooms[room].total), SLOW);
        }
    });
});

async function openBilling(page: Page) {
    await page.goto('/billing');
    await page.waitForLoadState('networkidle');
    // รอให้ skeleton ของรอบบิลหายก่อน (เดือนปัจจุบันเป็นค่าเริ่มต้นของตัวกรอง)
    await expect(roomRow(page, 'E2E-B1')).toBeVisible(SLOW);
}

// ตาราง desktop (การ์ดมือถือ sm:hidden ซ่อนอยู่)
function roomRow(page: Page, room: BillingRoomName): Locator {
    return page.locator('table tbody tr', {hasText: room});
}

async function actionsMenu(page: Page, room: BillingRoomName): Promise<Locator> {
    await roomRow(page, room).getByRole('button', {name: 'Actions'}).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    return menu;
}
