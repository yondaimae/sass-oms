import {test, expect, Page, Locator} from '@playwright/test';
import {prisma} from '@/server/share/libs/prisma';
import {BILLING_E2E, resetBillingWorkspace, resolveBillingWorkspace} from '../support/billingWorkspace';

// แก้เลขมิเตอร์ที่กรอกผิด → ยอดบิลถูก บน stack แบบ prod (2 replica หลัง Caddy) — docs/fix/meter/meter-reading-correction.md "E2E (prod-like)"
// ใช้ workspace "E2E Billing" + reset เดิม (project prodlike ไม่รัน billing.e2e-spec.ts) ห้อง E2E-B1 เท่านั้น
// เดือน N = เดือนก่อน, N+1 = เดือนนี้ (cutoff วันที่ 1 → เปิดทั้งคู่) — test ต่อกันเป็นลำดับ
const ROOM = 'E2E-B1';
const {rent, waterRate, electricRate, commonExpense} = BILLING_E2E;
const SLOW = {timeout: 30000};
const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const THAI_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

// เดือนตามเวลาไทย (เดียวกับ currentCycle ของแอป)
const bangkokNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
const NEXT = {month: bangkokNow.getUTCMonth() + 1, year: bangkokNow.getUTCFullYear()};
const N = NEXT.month === 1 ? {month: 12, year: NEXT.year - 1} : {month: NEXT.month - 1, year: NEXT.year};

// ยอดตามสูตร rent + น้ำ + ไฟ + ส่วนกลาง
const total = (waterUnits: number, electricUnits: number) => rent + waterUnits * waterRate + electricUnits * electricRate + commonExpense;
const baht = (value: number) => `${value.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2})} บาท`;

let workSpaceId: string;
let roomId: string;
let startedAt: Date;

// td (1-based): 1 ห้อง, 2 น้ำครั้งก่อน, 3 น้ำปัจจุบัน, 4 ไฟครั้งก่อน, 5 ไฟปัจจุบัน
const meterRow = (page: Page) => page.locator('table tbody tr', {hasText: ROOM});
const cell = (page: Page, td: number) => meterRow(page).locator(`td:nth-child(${td})`);

async function openMeter(page: Page, cycle: { month: number; year: number }) {
    await page.goto(`/meter-record?month=${cycle.month}&year=${cycle.year}`);
    await page.waitForLoadState('networkidle');
    await expect(meterRow(page)).toBeVisible(SLOW);
}

async function saveMeter(page: Page) {
    await page.locator('button[type="submit"]', {hasText: 'บันทึก Meter'}).click();
    await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible(SLOW);
}

const billingRow = (page: Page) => page.locator('table tbody tr', {hasText: ROOM});

async function openBilling(page: Page, cycle: { month: number; year: number }) {
    await page.goto('/billing');
    await page.waitForLoadState('networkidle');
    if (cycle.month !== NEXT.month || cycle.year !== NEXT.year) {
        await page.getByRole('button', {name: `${THAI_MONTHS[NEXT.month - 1]} ${NEXT.year}`}).click();
        if (cycle.year !== NEXT.year) await page.getByRole('button', {name: 'ปีก่อนหน้า'}).click();
        await page.getByRole('button', {name: THAI_SHORT[cycle.month - 1], exact: true}).click();
    }
    await expect(billingRow(page)).toBeVisible(SLOW);
}

async function actionsMenu(page: Page): Promise<Locator> {
    await billingRow(page).getByRole('button', {name: 'Actions'}).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    return menu;
}

async function generateInvoice(page: Page, expectedTotal: number) {
    await page.getByRole('checkbox', {name: `เลือกห้อง ${ROOM}`}).click();
    await page.getByRole('button', {name: /สร้าง Invoice \(1 ห้อง\)/}).click();
    await expect(page.locator('[data-sonner-toast]', {hasText: 'สร้าง Invoice สำเร็จ'})).toBeVisible(SLOW);
    await expect(billingRow(page)).toContainText(baht(expectedTotal), SLOW);
}

// แก้เลขไฟปัจจุบันผ่าน "แก้ไขบิล" — คืน dialog ไว้ตรวจผล
async function editElectricCurrent(page: Page, value: string) {
    await (await actionsMenu(page)).getByRole('menuitem', {name: 'แก้ไขบิล'}).click();
    const dialog = page.getByRole('dialog');
    const electric = dialog.getByText('ค่าไฟฟ้า', {exact: true}).first().locator('xpath=..');
    await electric.locator('input').nth(1).fill(value);
    await dialog.getByPlaceholder('เช่น มิเตอร์อ่านผิด แก้ไขให้ตรงจริง').fill('E2E จดเลขไฟผิด');
    await dialog.getByRole('button', {name: 'บันทึกการแก้ไข'}).click();
    return dialog;
}

type AuditRow = { before: unknown; after: unknown };
const auditRows = (action: string) => prisma.auditLog.findMany({
    where: {action, createdAt: {gte: startedAt}},
    select: {before: true, after: true},
    orderBy: {createdAt: 'asc'},
}) as Promise<AuditRow[]>;
const entries = (value: unknown) => (Array.isArray(value) ? value : []) as Record<string, unknown>[];

test.describe.serial('Meter reading correction', () => {
    test.describe.configure({timeout: 120000});

    test.beforeAll(async () => {
        startedAt = new Date();
        workSpaceId = await resolveBillingWorkspace();
        await resetBillingWorkspace(workSpaceId);
        roomId = (await prisma.room.findFirstOrThrow({where: {workSpaceId, name: ROOM, deletedAt: null}, select: {id: true}})).id;
    });

    test.afterAll(() => prisma.$disconnect());

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([{name: 'active_workspace_id', value: workSpaceId, url: baseURL ?? 'https://localhost'}]);
    });

    test('case 1: a wrong starting reading is fixed before billing and the bill is right', async ({page}) => {
        await openMeter(page, N);
        await cell(page, 2).locator('input').fill('0');
        await cell(page, 3).locator('input').fill('10');
        await cell(page, 4).locator('input').fill('10'); // ผิด — เลขจริงตอนเริ่มคือ 0
        await cell(page, 5).locator('input').fill('50');
        await saveMeter(page);

        // โหลดใหม่ (อาจได้อีก replica) — เลขตั้งต้นยังแก้ได้เพราะห้องยังไม่ออกบิล
        await page.reload();
        await page.waitForLoadState('networkidle');
        const electricPrev = cell(page, 4).locator('input');
        await expect(electricPrev).toBeEditable(SLOW);
        await expect(electricPrev).toHaveValue('10');
        await electricPrev.fill('0');
        await saveMeter(page);

        await openBilling(page, N);
        await generateInvoice(page, total(10, 50)); // 3,700
    });

    test('case 3: next month takes last month\'s reading as its locked previous reading', async ({page}) => {
        await openMeter(page, NEXT);
        await expect(cell(page, 4).locator('input')).toHaveCount(0);
        await expect(cell(page, 4)).toContainText('50');
        await cell(page, 3).locator('input').fill('15');
        await cell(page, 5).locator('input').fill('90');
        await saveMeter(page);
    });

    test('case 2: a wrong current reading on a published bill is fixed with Edit Invoice and next month follows', async ({page}) => {
        await openBilling(page, N);
        await (await actionsMenu(page)).getByRole('menuitem', {name: 'เผยแพร่บิล'}).click();
        await expect(page.locator('[data-sonner-toast]', {hasText: 'เผยแพร่บิลสำเร็จ'})).toBeVisible(SLOW);
        await expect(billingRow(page)).toContainText('ส่งบิลแล้ว', SLOW);

        await editElectricCurrent(page, '60');
        await expect(page.locator('[data-sonner-toast]', {hasText: 'แก้ไขบิลสำเร็จ'})).toBeVisible(SLOW);
        await expect(billingRow(page)).toContainText(baht(total(10, 60)), SLOW); // 3,780

        // เลขครั้งก่อนของเดือนถัดไป (ยังไม่ออกบิล) เลื่อนตาม
        await openMeter(page, NEXT);
        await expect(cell(page, 4)).toContainText('60', SLOW);
    });

    test('case 5: the reading is locked once next month has a bill (even a draft)', async ({page}) => {
        await openBilling(page, NEXT);
        await generateInvoice(page, total(15 - 10, 90 - 60)); // 3,440 — จากเลขครั้งก่อนที่เลื่อนแล้ว

        await openBilling(page, N);
        const dialog = await editElectricCurrent(page, '55');
        await expect(page.locator('[data-sonner-toast]', {hasText: 'เดือนถัดไปของห้องนี้ออกบิลแล้ว'})).toBeVisible(SLOW);
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await openBilling(page, N);
        await expect(billingRow(page)).toContainText(baht(total(10, 60)), SLOW);

        // หน้า Meter บอกทางแก้ของห้องที่มีบิลร่าง
        await openMeter(page, NEXT);
        await expect(page.getByTestId('meter-draft-bill-notice')).toContainText(ROOM);
    });

    test('case 6: every correction is in the audit log with old and new readings and amounts', async () => {
        await expect.poll(async () => {
            const rows = await auditRows('MeterRecordCreate');
            return rows.some((row) => {
                const before = entries(row.before).find((e) => e.roomId === roomId && e.type === 'ELECTRIC' && e.cycleMonth === N.month);
                const after = entries(row.after).find((e) => e.roomId === roomId && e.type === 'ELECTRIC' && e.cycleMonth === N.month);
                return before?.prevReading === 10 && after?.prevReading === 0 && after?.totalAmount === 50 * electricRate;
            });
        }, SLOW).toBe(true);

        await expect.poll(async () => {
            const rows = await auditRows('MeterRecordReviseCorrection');
            return rows.some((row) => {
                const before = entries(row.before);
                const after = entries(row.after);
                const edited = before.find((e) => e.cascade === false)?.currReading === 50 && after.find((e) => e.cascade === false)?.currReading === 60;
                const moved = before.find((e) => e.cascade === true)?.prevReading === 50
                    && after.find((e) => e.cascade === true && e.cycleMonth === NEXT.month)?.prevReading === 60;
                return edited && moved;
            });
        }, SLOW).toBe(true);
    });
});
