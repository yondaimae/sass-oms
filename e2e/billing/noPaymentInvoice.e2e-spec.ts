import path from 'path';
import {test, expect, Locator, Page} from '@playwright/test';
import {BILLING_E2E, BillingRoomName, resetBillingWorkspace, resolveBillingWorkspace} from '../support/billingWorkspace';
import {markPaymentSetupSkipped, parkPaymentSetup, restorePaymentSetup} from '../support/paymentSetupSkip';

// K9-2 — หอที่ข้ามขั้นช่องทางชำระเงิน: สร้าง/เผยแพร่/พิมพ์บิลได้ตามปกติ, ผู้เช่าเห็นกล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" แทน QR,
// เจ้าของเห็นกล่องเส้นประ + ลิงก์ไปใส่ช่องทาง ดู docs/keen/k9-onboarding-skip-payment-plan.md
// K9-3 — เจ้าของเห็นแถบเตือนบนแดชบอร์ด + แถบเหลืองหน้าออกบิล + บรรทัดเตือนในกล่องเผยแพร่ทั้งหมด และทั้งหมดหายเมื่อมีช่องทางกลับมา
const NO_PAYMENT_WARNING = 'ยังไม่ได้ใส่ช่องทางชำระเงิน — ใบแจ้งหนี้จะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง';
const ROOMS = Object.keys(BILLING_E2E.rooms) as BillingRoomName[];
const SLOW = {timeout: 30000};
const baht = (value: number) => `${value.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2})} บาท`;

let workSpaceId: string;

test.describe.serial('Bills without a payment method', () => {
    test.describe.configure({timeout: 120000});

    test.beforeAll(async () => {
        workSpaceId = await resolveBillingWorkspace();
        await restorePaymentSetup(workSpaceId);
        await resetBillingWorkspace(workSpaceId);
        await parkPaymentSetup(workSpaceId);
        await markPaymentSetupSkipped(workSpaceId);
    });

    test.afterAll(async () => {
        await restorePaymentSetup(workSpaceId);
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([{name: 'active_workspace_id', value: workSpaceId, url: baseURL ?? 'http://localhost:3000'}]);
    });

    test('Rules B1 + P1 (K9-3): the dashboard banner and the /billing amber alert show while there is no active payment method', async ({page}) => {
        await page.goto('/');
        const banner = page.getByTestId('payment-info-banner');
        await expect(banner).toContainText('ยังไม่ได้ใส่ข้อมูลรับเงิน', SLOW);
        await expect(banner.getByRole('link', {name: 'ใส่ข้อมูลรับเงิน'})).toHaveAttribute('href', '/settings/payment-methods');

        await openBilling(page);
        const alert = page.getByTestId('payment-info-alert');
        await expect(alert).toContainText(NO_PAYMENT_WARNING);
        await expect(alert.getByRole('link', {name: 'ใส่ช่องทางชำระเงิน'})).toHaveAttribute('href', '/settings/payment-methods');
    });

    test('Rule O1: bills are generated and the owner bill view shows the dashed placeholder with a settings link', async ({page}) => {
        await page.goto('/meter-record');
        await page.waitForLoadState('networkidle');
        for (const room of ROOMS) {
            const row = page.locator('table tbody tr', {hasText: room});
            await row.locator('td:nth-child(2) input').fill('0');
            await row.locator('td:nth-child(3) input').fill(String(BILLING_E2E.rooms[room].water));
            await row.locator('td:nth-child(4) input').fill('0');
            await row.locator('td:nth-child(5) input').fill(String(BILLING_E2E.rooms[room].electric));
        }
        await page.locator('button[type="submit"]', {hasText: 'บันทึก Meter'}).click();
        await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible(SLOW);

        await openBilling(page);
        await page.getByRole('checkbox', {name: 'เลือกทั้งหมด'}).click();
        await page.getByRole('button', {name: /สร้าง Invoice \(2 ห้อง\)/}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'สร้าง Invoice สำเร็จ'})).toBeVisible(SLOW);
        await expect(roomRow(page, 'E2E-B1')).toContainText(baht(BILLING_E2E.rooms['E2E-B1'].total), SLOW);

        await roomRow(page, 'E2E-B1').getByRole('button', {name: 'ดูบิล'}).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByTestId('owner-payment-placeholder'))
            .toContainText('ยังไม่ได้ใส่ช่องทางชำระเงิน · ใส่แล้ว QR พร้อมเพย์จะแสดงตรงนี้', SLOW);
        await expect(dialog.getByRole('link', {name: 'ใส่ช่องทางชำระเงิน'})).toHaveAttribute('href', '/settings/payment-methods');
        await page.keyboard.press('Escape');
    });

    test('Rule 1 (no blocking) + P2: publish-all shows the warning line and still works without a payment method', async ({page}) => {
        await openBilling(page);
        await page.getByRole('button', {name: 'เผยแพร่ทั้งหมด'}).click();
        // Rule P2 (K9-3) — กล่องยืนยันเดิม + บรรทัดเตือน 1 บรรทัด แล้วเผยแพร่ได้ตามปกติ
        await expect(page.getByRole('dialog').getByTestId('publish-all-no-payment-warning')).toHaveText(NO_PAYMENT_WARNING);
        await page.getByRole('dialog').getByRole('button', {name: 'เผยแพร่', exact: true}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'อัปเดตสถานะสำเร็จ'})).toBeVisible(SLOW);
        for (const room of ROOMS) {
            await expect(roomRow(page, room)).toContainText('ส่งบิลแล้ว', SLOW);
        }
    });

    test('Rules T1 + T3 + T4: the tenant print sheet shows the pay-the-owner box, no QR and no setup wording', async ({page}) => {
        const sheet = await printAll(page);

        await expect(sheet.getByTestId('tenant-invoice')).toHaveCount(2);
        const boxes = sheet.getByTestId('tenant-pay-owner-box');
        await expect(boxes).toHaveCount(2);
        await expect(boxes.first()).toContainText('ชำระเงินกับผู้ดูแลหอโดยตรง');
        await expect(boxes.first()).toContainText('E2E Billing');
        await expect(sheet.locator('svg[height="256"]')).toHaveCount(0);
        for (const ownerWord of ['ใส่ช่องทาง', 'ตั้งค่า', 'ยังไม่ได้ใส่']) {
            await expect(sheet).not.toContainText(ownerWord);
        }
    });

    // K9-2 bug — รูปแชร์จริงจาก html-to-image (ปุ่ม "ดาวน์โหลดรูป" บน PC) ของบิลที่ไม่มีช่องทางชำระเงินสร้างได้
    // E2E_SCREENSHOT_DIR=<dir> เก็บรูปไว้ดูด้วยตาว่ากล่อง "ชำระเงินกับผู้ดูแลหอโดยตรง" ครอบชื่อหอครบ (ไม่รันใน CI)
    test('Rule T1 (share image): the share image of a bill without a payment method is produced', async ({page}) => {
        await openBilling(page);
        await roomRow(page, 'E2E-B1').getByRole('button', {name: 'Actions'}).click();
        await page.getByRole('menu').getByRole('menuitem', {name: 'แชร์ใบแจ้งหนี้'}).click();
        const download = page.getByRole('dialog').getByRole('button', {name: 'ดาวน์โหลดรูป'});
        await expect(download).toBeEnabled(SLOW);

        const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
        expect(file.suggestedFilename()).toBe('invoice-E2E-B1.png');
        if (process.env.E2E_SCREENSHOT_DIR) {
            await file.saveAs(path.join(process.env.E2E_SCREENSHOT_DIR, 'k9-2-no-payment-share.png'));
        }
    });

    test('Rule T5: once a payment method is back, the same bills print the payment details and no box (no new bill needed)', async ({page}) => {
        await restorePaymentSetup(workSpaceId);
        const sheet = await printAll(page);

        await expect(sheet.getByTestId('tenant-pay-owner-box')).toHaveCount(0);
        // ช่องทางของ E2E (BANK_TRANSFER จาก prisma/e2eWorkspace.constants.ts) ไม่ได้ออก QR — ตรวจว่ารายละเอียดการชำระกลับมาแทนกล่อง
        await expect(sheet.getByTestId('tenant-payment-option')).toHaveCount(2);
        await expect(sheet.getByTestId('tenant-payment-option').first()).toContainText('E2E Bank');
    });

    test('Rules B2 + E2 (K9-3): with an active payment method there is no dashboard banner and no /billing alert', async ({page}) => {
        // ช่องทางกลับมาแล้วจาก Rule T5 (restorePaymentSetup)
        await page.goto('/');
        await expect(page.getByRole('heading', {name: 'แดชบอร์ด'})).toBeVisible(SLOW);
        await expect(page.getByTestId('payment-info-banner')).toHaveCount(0);

        await openBilling(page);
        await expect(page.getByTestId('payment-info-alert')).toHaveCount(0);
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

// window.print ถูกแทนด้วยตัวนับ — ใบพิมพ์อยู่ใน DOM (hidden จนกว่าจะเป็น media print) จึงตรวจเนื้อหาได้
async function printAll(page: Page): Promise<Locator> {
    await page.addInitScript(() => {
        window.print = () => {
            (window as unknown as { __printed: number }).__printed = ((window as unknown as { __printed?: number }).__printed ?? 0) + 1;
        };
    });
    await openBilling(page);
    await page.getByRole('button', {name: 'พิมพ์ใบแจ้งหนี้ทั้งหมด'}).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('2 ใบ');
    await dialog.getByRole('button', {name: 'พิมพ์', exact: true}).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __printed?: number }).__printed ?? 0)).toBe(1);
    return page.getByTestId('tenant-print-sheet');
}
