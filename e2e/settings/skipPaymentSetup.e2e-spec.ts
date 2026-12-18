import {test, expect, Page} from '@playwright/test';
import {BILLING_E2E, BillingRoomName, resetBillingWorkspace, resolveBillingWorkspace} from '../support/billingWorkspace';
import {parkPaymentSetup, restorePaymentSetup} from '../support/paymentSetupSkip';

// K9-1 — sign up → skip → first bill visible: หอที่ยังไม่เคยใส่ช่องทางชำระเงินข้ามขั้นนั้นได้ แล้วจดมิเตอร์และสร้างบิลแรกได้
// เริ่มจาก workspace "E2E Billing" ที่ขั้นอื่นครบแล้ว (สมัครจริงต้องยืนยันอีเมล) ดู docs/keen/k9-onboarding-skip-payment-plan.md
const ROOMS = Object.keys(BILLING_E2E.rooms) as BillingRoomName[];
const SLOW = {timeout: 30000};
const baht = (value: number) => `${value.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2})} บาท`;

let workSpaceId: string;

test.describe.serial('Skip payment setup', () => {
    test.describe.configure({timeout: 120000});

    test.beforeAll(async () => {
        workSpaceId = await resolveBillingWorkspace();
        await restorePaymentSetup(workSpaceId);
        await resetBillingWorkspace(workSpaceId);
        await parkPaymentSetup(workSpaceId);
    });

    test.afterAll(async () => {
        await restorePaymentSetup(workSpaceId);
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([{name: 'active_workspace_id', value: workSpaceId, url: baseURL ?? 'http://localhost:3000'}]);
    });

    test('Rule A1: the payment step offers "skip for now" and skipping finishes setup', async ({page}) => {
        await page.goto('/');
        await expect(page).toHaveURL(/\/settings\/payment-methods$/, SLOW);
        await expect(page.getByText(/เราไม่ได้ดึงเงินจากบัญชีนี้/)).toBeVisible(SLOW);

        await page.getByRole('button', {name: 'ข้ามไปก่อน ใส่ทีหลังได้'}).click();

        await expect(page).toHaveURL(/\/$/, SLOW);
        await expect(page.getByRole('heading', {name: 'แดชบอร์ด'})).toBeVisible(SLOW);
    });

    test('Rule A1: a fresh page load does not send the dorm back into setup', async ({page}) => {
        await page.goto('/meter-record');
        await expect(page).toHaveURL(/\/meter-record$/, SLOW);
        await page.goto('/settings');
        await expect(page).toHaveURL(/\/settings\/profile$/, SLOW);
    });

    test('Rule A4: with no payment method, meter readings can be saved and the first bill generated', async ({page}) => {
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
        for (const room of ROOMS) {
            await expect(page.locator('table tbody tr', {hasText: room})).toContainText(baht(BILLING_E2E.rooms[room].total), SLOW);
        }
    });
});

async function openBilling(page: Page) {
    await page.goto('/billing');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('table tbody tr', {hasText: 'E2E-B1'})).toBeVisible(SLOW);
}
