import {test, expect, Browser, BrowserContext, Page} from '@playwright/test';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {preparePurchaseTenant, restorePurchaseTenant, snapshotPurchaseTenant, TenantSnapshot} from '../support/planPurchase';
import {ensureSellerSetting, findActiveReceipt, restoreSellerSetting, SellerSettingSnapshot} from '../support/planReceipt';
import {beginSlipUploadRun, cleanupSlipUploadRun, SlipUploadRun} from '../support/slipUploads';
import {PLAN_PURCHASE_SLIP_FOLDER, PLATFORM_SLIP_BUCKET} from '@/server/share/constants/storageBuckets';

// APP-18 — ซื้อแผนครบ flow ผ่าน UI ทั้ง 2 ฝั่ง: owner ออกใบ → แนบสลิป → แอดมินปฏิเสธ → แนบใหม่ → แอดมินอนุมัติ
// ต่ออายุแผนเดิมของ tenant E2E (แผน/โควตาไม่เปลี่ยน) แล้ว restore ทุกครั้ง ดู docs/fix/e2e/app18-plan-purchase-e2e.md
// test ในไฟล์นี้ต่อกันเป็นลำดับ (ใบเดียวกันตลอด)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SLIP_FILE = path.join(__dirname, '../fixtures/slip.png');
const ADMIN_AUTH_FILE = path.join(__dirname, '../.auth/admin.json');
const REJECT_REASON = 'E2E ยอดโอนไม่ตรง';
// Rule C + Rule E แนบสลิปรวม 2 ครั้ง — นับเข้า limit อัปโหลดจริงของบัญชี E2E (10/ชม.) จึงต้องคืนทุกรอบ
// ดู docs/fix/billing/plan-purchase-slip-upload.md
const SLIP_UPLOADS_PER_RUN = 2;

// ทุกขั้นเรียก server action หลายตัว + อัปโหลดไฟล์ — DB dev อยู่ไกล (~250ms/round trip) เหมือน billing E2E
const SLOW = {timeout: 30000};
const DAY_MS = 86_400_000;

// toLocaleDateString เดียวกับ formatDate ของหน้าแผน
const thaiDate = (date: Date) => date.toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric'});

// วันที่บนใบสั่งซื้อ/ใบเสร็จ — เวลาไทยตายตัว (formatThaiDate)
const bangkokDate = (date: Date) => date.toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok'});

let snapshot: TenantSnapshot;
let periodEndBefore: Date;
let orderId: string | undefined;
let adminContext: BrowserContext;
let slipRun: SlipUploadRun | undefined;
let sellerSetting: SellerSettingSnapshot | undefined;

test.describe.serial('Plan purchase (APP-18)', () => {
    test.describe.configure({timeout: 120000});
    test.skip(!process.env.E2E_ADMIN_EMAIL || !process.env.E2E_ADMIN_PASSWORD,
        'ตั้ง E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD ใน .env (บัญชีที่รัน prisma/seed-platform-admin.ts แล้ว) เพื่อรัน E2E ซื้อแผน');

    test.beforeAll(async ({browser}: { browser: Browser }) => {
        if (!fs.existsSync(ADMIN_AUTH_FILE)) throw new Error(`missing ${ADMIN_AUTH_FILE} — global-setup did not log in the admin`);
        // โควตาไม่พอ = หยุดตรงนี้พร้อมเวลาที่รันได้ ก่อนแตะ tenant (ไม่ไปล้มเป็น timeout กลาง spec)
        slipRun = await beginSlipUploadRun({bucket: PLATFORM_SLIP_BUCKET, folder: PLAN_PURCHASE_SLIP_FOLDER, maxUploads: SLIP_UPLOADS_PER_RUN});
        snapshot = await snapshotPurchaseTenant();
        periodEndBefore = await preparePurchaseTenant(snapshot);
        sellerSetting = await ensureSellerSetting();
        adminContext = await browser.newContext({storageState: ADMIN_AUTH_FILE});
    });

    test.afterAll(async () => {
        await adminContext?.close();
        try {
            if (snapshot) await restorePurchaseTenant(snapshot, orderId ? [orderId] : []);
            if (sellerSetting) await restoreSellerSetting(sellerSetting);
        } finally {
            // คืนโควตา: ลบเฉพาะสลิป/แถวที่รอบนี้อัปโหลด (scoped ด้วยบัญชี + id ที่ไม่มีก่อนรอบ) ดู slipUploadCleanup.ts
            if (slipRun) await cleanupSlipUploadRun(slipRun);
        }
    });

    test('Rule A: owner confirms the renewal price and lands on a new order awaiting payment', async ({page}) => {
        await page.goto('/settings/plan');
        const card = planCard(page, snapshot.planId);
        await card.getByRole('button', {name: 'ต่ออายุแผนนี้'}).click();

        const dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('heading', {name: /ต่ออายุแผน/})).toBeVisible();
        const amountDue = (await dialog.getByTestId('amount-due').textContent())?.trim() ?? '';
        await dialog.getByRole('button', {name: /ยืนยันและออกใบสั่งซื้อ/}).click();

        await page.waitForURL(/\/settings\/plan\/orders\/[^/]+$/, SLOW);
        orderId = new URL(page.url()).pathname.split('/').pop();
        await expect(page.getByTestId('order-no')).toContainText(/PO\d{6,}/);
        await expect(page.getByTestId('order-status')).toHaveText('รอชำระ');
        // ยอดในใบ = ยอดที่ยืนยัน (ล็อกตอนออกใบ)
        expect(amountDue).toContain((await page.getByTestId('order-total').textContent())!.replace(' บาท', '').trim());
    });

    test('Rule B: the plan page blocks a second order while one is open', async ({page}) => {
        await page.goto('/settings/plan');
        await expect(page.getByTestId('plan-purchase-notice')).toHaveAttribute('data-status', 'AWAITING_PAYMENT');
        await expect(planCard(page, snapshot.planId).getByRole('button', {name: 'มีใบสั่งซื้อรอชำระ'})).toBeDisabled();
    });

    test('Rule C: attaching a slip sends the order to review and shows the slip', async ({page}) => {
        await attachSlip(page);
        await expect(page.getByTestId('order-slip').getByRole('img')).toBeVisible(SLOW);
    });

    test('Rule D: admin rejects with a reason and the order returns to awaiting payment', async ({page}) => {
        const admin = await adminContext.newPage();
        await admin.goto('/admin/plan-purchases?status=PENDING');
        const row = admin.getByTestId(`purchase-${orderId}`);
        await row.getByRole('button', {name: 'ไม่อนุมัติ'}).click();
        await admin.getByRole('dialog').getByRole('textbox').fill(REJECT_REASON);
        await admin.getByRole('button', {name: 'ยืนยันไม่อนุมัติ'}).click();
        await expect(row).toBeHidden(SLOW);
        await admin.close();

        await page.goto(`/settings/plan/orders/${orderId}`);
        await expect(page.getByTestId('order-status')).toHaveText('รอชำระ');
        await expect(page.getByTestId('order-reject-reason')).toContainText(REJECT_REASON);
    });

    test('Rule E: owner re-attaches and admin approves; the plan is renewed from the old end date', async ({page}) => {
        await attachSlip(page);

        const admin = await adminContext.newPage();
        await admin.goto('/admin/plan-purchases?status=PENDING');
        await admin.getByTestId(`purchase-${orderId}`).getByRole('button', {name: 'อนุมัติ', exact: true}).click();
        await admin.getByRole('button', {name: 'ยืนยันอนุมัติ'}).click();
        await expect(admin.getByTestId(`purchase-${orderId}`)).toBeHidden(SLOW);
        await admin.close();

        await page.goto(`/settings/plan/orders/${orderId}`);
        await expect(page.getByTestId('order-status')).toHaveText('อนุมัติแล้ว');
        await expect(page.getByTestId('order-slip').getByRole('img')).toBeVisible(SLOW);
        await expect(page.getByTestId('order-total-label')).toHaveText('ยอดชำระแล้ว');
        await expect(page.getByTestId('order-period')).toHaveText(`${bangkokDate(periodEndBefore)} – ${bangkokDate(new Date(periodEndBefore.getTime() + snapshot.planPeriodDays * DAY_MS))}`);
        await expect(page.getByTestId('order-payment')).toContainText('โอนเงินผ่านธนาคาร');

        // ต่ออายุ = ต่อท้ายวันสิ้นสุดเดิม (computeNextPeriodEnd) ด้วยรอบของแผน
        await page.goto('/settings/plan');
        await expect(page.getByText(`ใช้งานได้ถึง ${thaiDate(new Date(periodEndBefore.getTime() + snapshot.planPeriodDays * DAY_MS))}`)).toBeVisible();
    });

    // ใบเสร็จรับเงิน — ออกในธุรกรรมอนุมัติ เลขที่ = แถวใน DB รายละเอียดตรงกับใบสั่งซื้อ docs/feature/tenant/plan-purchase-receipt.md
    test('Receipt: the approved order links to a receipt whose number and details match the database', async ({page}) => {
        const receipt = await findActiveReceipt(orderId!);
        expect(receipt, 'approval should have issued exactly one active receipt').not.toBeNull();
        expect(receipt!.receiptNo).toMatch(/^RC\d{6,}$/);

        await page.goto(`/settings/plan/orders/${orderId}`);
        await page.getByRole('link', {name: 'ดูใบเสร็จรับเงิน'}).click();
        await expect(page).toHaveURL(new RegExp(`/settings/plan/orders/${orderId}/receipt$`));

        await expect(page.getByRole('heading', {name: 'ใบเสร็จรับเงิน'})).toBeVisible(SLOW);
        await expect(page.getByTestId('receipt-no')).toContainText(receipt!.receiptNo);
        await expect(page.getByTestId('receipt-seller')).toContainText(receipt!.sellerBrandName);
        await expect(page.getByTestId('receipt-seller')).toContainText(receipt!.sellerLegalName!);
        await expect(page.getByTestId('receipt-buyer')).toContainText(receipt!.buyerDormName);
        await expect(page.getByTestId('receipt-order-ref')).toContainText(receipt!.orderNo);
        await expect(page.getByTestId('receipt-item')).toContainText(receipt!.planName);
        await expect(page.getByTestId('receipt-item')).toContainText(`${bangkokDate(receipt!.periodStart)} – ${bangkokDate(receipt!.periodEnd)}`);
        await expect(page.getByTestId('receipt-total')).toHaveText(receipt!.amount.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2}));
        await expect(page.getByTestId('receipt-payment')).toContainText('โอนเงินผ่านธนาคาร');
        // Rule F — ไม่มีคำว่า บริษัท / ใบกำกับภาษี / ภาษี / VAT บนใบเสร็จและใบสั่งซื้อ
        await expect(page.getByTestId('receipt-sheet')).not.toContainText(/บริษัท|ใบกำกับภาษี|ภาษี|VAT/);
        await page.goto(`/settings/plan/orders/${orderId}`);
        await expect(page.locator('main')).not.toContainText(/บริษัท|ใบกำกับภาษี|ภาษี|VAT/);
    });
});

const planCard = (page: Page, planId: string) =>
    page.locator('[data-slot="card"]', {has: page.getByTestId(`plan-limits-${planId}`)});

async function attachSlip(page: Page) {
    await page.goto(`/settings/plan/orders/${orderId}`);
    // setInputFiles ก่อน React hydrate เสร็จ → onChange ไม่ทำงาน ปุ่มส่งค้าง disabled — แนบซ้ำจนเห็น preview
    // (preview แทนที่ input แล้ว จึงไม่แนบซ้ำหลังสำเร็จ)
    await expect(async () => {
        await page.locator('input[type="file"]').setInputFiles(SLIP_FILE);
        await expect(page.getByRole('img', {name: 'slip preview'})).toBeVisible({timeout: 2000});
    }).toPass(SLOW);
    await page.getByRole('button', {name: 'ส่งสลิป'}).click();
    // ส่งไม่สำเร็จ (เช่น โดน limit อัปโหลด) หน้าแสดง toast error และสถานะไม่เปลี่ยน — ล้มด้วยข้อความนั้นทันที แทนการรอจนหมดเวลาแบบไม่รู้สาเหตุ
    const status = page.getByTestId('order-status');
    const errorToast = page.locator('[data-sonner-toast][data-type="error"]');
    await expect(status.filter({hasText: 'รอตรวจสอบ'}).or(errorToast).first()).toBeVisible(SLOW);
    if (await errorToast.count() > 0) throw new Error(`sending the slip failed: ${(await errorToast.first().textContent())?.trim()}`);
    await expect(status).toHaveText('รอตรวจสอบ');
}
