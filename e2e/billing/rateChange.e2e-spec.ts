import {test, expect, Page, Locator} from '@playwright/test';
import {BILLING_E2E, BillingRoomName, resetBillingWorkspace, resolveBillingWorkspace} from '../support/billingWorkspace';

// เปลี่ยนอัตราค่าน้ำกลางเดือน → บิลร่างเก่าเผยแพร่/แชร์ไม่ได้ → สร้างบิลร่างใหม่ → เผยแพร่ → แชร์ได้; อีกรอบเลือกเดือนถัดไป → บิลไม่เปลี่ยน
// ดู docs/fix/billing/rate-change-flow.md — workspace "E2E Billing" เดียวกับ billing.e2e-spec.ts (workers: 1 รันทีละไฟล์) reset ก่อนรันเสมอ
const ROOMS = Object.keys(BILLING_E2E.rooms) as BillingRoomName[];
const NEW_WATER_RATE = 15;
const LATER_WATER_RATE = 25;

// ยอดเมื่อค่าน้ำเป็น rate — ค่าเช่า + น้ำ + ไฟ + ค่าส่วนกลาง
const totalAt = (room: BillingRoomName, waterRate: number) => {
    const {water, electric} = BILLING_E2E.rooms[room];
    return BILLING_E2E.rent + water * waterRate + electric * BILLING_E2E.electricRate + BILLING_E2E.commonExpense;
};

const baht = (value: number) => `${value.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2})} บาท`;
const SLOW = {timeout: 30000};

let workSpaceId: string;

test.describe.serial('Rate change mid-month', () => {
    test.describe.configure({timeout: 120000});

    test.beforeAll(async () => {
        workSpaceId = await resolveBillingWorkspace();
        await resetBillingWorkspace(workSpaceId);
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([{name: 'active_workspace_id', value: workSpaceId, url: baseURL ?? 'http://localhost:3000'}]);
    });

    test('setup: records readings and creates draft bills at the old rate', async ({page}) => {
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
            await expect(roomRow(page, room)).toContainText(baht(totalAt(room, BILLING_E2E.waterRate)), SLOW);
        }
    });

    test('Rule A/C: changing the water rate asks for the start month; the latest reading month reprices its readings', async ({page}) => {
        await changeWaterRate(page, NEW_WATER_RATE, 'เดือนล่าสุดที่จดมิเตอร์');
    });

    test('Rule E/F: the stale drafts cannot be published or shared, only previewed', async ({page}) => {
        await openBilling(page);
        await expect(page.getByText('บิลร่างนี้ใช้ข้อมูลเก่า')).toBeVisible(SLOW);
        await expect(page.getByRole('button', {name: 'เผยแพร่ทั้งหมด'})).toBeDisabled();

        const menu = await actionsMenu(page, 'E2E-B1');
        await expect(menu.getByRole('menuitem', {name: /เผยแพร่บิล/})).toHaveAttribute('data-disabled');
        await expect(menu).toContainText('ดูตัวอย่างบิล');
        await expect(menu).not.toContainText('แชร์ใบแจ้งหนี้');
        await expect(menu).not.toContainText('พิมพ์ใบแจ้งหนี้');
        await page.keyboard.press('Escape');
    });

    test('Rule H: "สร้างบิลร่างใหม่" recreates the drafts at the new rate', async ({page}) => {
        await openBilling(page);
        await page.getByRole('button', {name: 'สร้างบิลร่างใหม่'}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'สร้างบิลร่างใหม่ 2 ห้อง'})).toBeVisible(SLOW);

        for (const room of ROOMS) {
            await expect(roomRow(page, room)).toContainText(baht(totalAt(room, NEW_WATER_RATE)), SLOW);
        }
        await expect(page.getByText('บิลร่างนี้ใช้ข้อมูลเก่า')).toHaveCount(0);
    });

    test('Rule F: once published, the bills can be shared and printed', async ({page}) => {
        await openBilling(page);
        await page.getByRole('button', {name: 'เผยแพร่ทั้งหมด'}).click();
        await page.getByRole('dialog').getByRole('button', {name: 'เผยแพร่', exact: true}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'อัปเดตสถานะสำเร็จ'})).toBeVisible(SLOW);

        const menu = await actionsMenu(page, 'E2E-B1');
        await expect(menu).toContainText('แชร์ใบแจ้งหนี้');
        await expect(menu).toContainText('พิมพ์ใบแจ้งหนี้');
        await page.keyboard.press('Escape');
    });

    test('Rule B: a rate starting next month leaves this month\'s bills and readings unchanged', async ({page}) => {
        await changeWaterRate(page, LATER_WATER_RATE, 'เดือนถัดไป');

        await openBilling(page);
        await expect(page.getByText('บิลร่างนี้ใช้ข้อมูลเก่า')).toHaveCount(0);
        for (const room of ROOMS) {
            await expect(roomRow(page, room)).toContainText(baht(totalAt(room, NEW_WATER_RATE)), SLOW);
        }
    });
});

async function changeWaterRate(page: Page, unitPrice: number, choice: 'เดือนล่าสุดที่จดมิเตอร์' | 'เดือนถัดไป') {
    await page.goto('/settings/utility-rates');
    await page.waitForLoadState('networkidle');
    const row = page.locator('table tbody tr', {hasText: 'น้ำประปา'});
    await row.getByRole('button', {name: 'Open menu'}).click();
    await page.getByRole('menuitem', {name: 'แก้ไข'}).click();

    await page.getByLabel('ราคาต่อหน่วย (฿)').fill(String(unitPrice));
    await page.getByRole('button', {name: 'บันทึก'}).click();

    await expect(page.getByText('อัตราใหม่นี้เริ่มใช้เดือนไหน?')).toBeVisible(SLOW);
    await page.getByRole('button', {name: new RegExp(choice)}).click();
    await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible(SLOW);
}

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
