import {test, expect} from '@playwright/test';
import {E2E_SECOND_WORKSPACE_NAME} from '../../prisma/e2eWorkspace.constants';

// สลับหอพักใน tab หนึ่ง → tab ที่ยังเปิดหอพักเดิมต้องถูกบล็อกจนกว่าจะโหลดใหม่ (cookie active_workspace_id ใช้ร่วมกันทุก tab)
// ใช้ workspace "E2E Second Shop" (prisma/seed-e2e-workspace.ts) เป็นร้านที่ 2 — context ของ test นี้ทิ้งหลังจบ ไม่กระทบ storageState ที่ test อื่นใช้
// B4 — หลังสลับ แอป push('/') = หน้ากรอกออเดอร์ (ร้านที่ตั้งค่ายังไม่ครบถูกพาไปหน้าตั้งค่า) — รอให้ถึงหน้าจริง (ไม่ใช่ /access-denied หรือ /signin)
const landedOnShopPage = (url: URL) => url.pathname === '/' || url.pathname.startsWith('/settings');
// ดู docs/fix/workspace/multi-tab-workspace-guard.md
test('a tab still showing the old workspace is blocked after another tab switches', async ({context}) => {
    test.setTimeout(120000);
    const tab1 = await context.newPage();
    await tab1.goto('/');
    await tab1.waitForLoadState('networkidle');
    await expect(tab1.getByRole('alertdialog')).toHaveCount(0);

    const tab2 = await context.newPage();
    await tab2.goto('/workspaces');
    await tab2.waitForLoadState('networkidle');
    const secondShopCard = tab2.locator('div', {hasText: E2E_SECOND_WORKSPACE_NAME}).filter({has: tab2.getByRole('button', {name: /สลับไปที่นี่/})}).last();
    await secondShopCard.getByRole('button', {name: /สลับไปที่นี่/}).click();
    await tab2.waitForURL(landedOnShopPage, {timeout: 30000});

    await tab1.bringToFront();
    const dialog = tab1.getByRole('alertdialog');
    await expect(dialog).toBeVisible({timeout: 15000});
    await expect(dialog).toContainText('สลับร้านจากอีกแท็บแล้ว');

    await dialog.getByRole('button', {name: /โหลดหน้าใหม่/}).click();
    await tab1.waitForLoadState('networkidle');
    await expect(tab1.getByRole('alertdialog')).toHaveCount(0, {timeout: 15000});
    await expect(tab1.getByText(E2E_SECOND_WORKSPACE_NAME).first()).toBeVisible({timeout: 15000});
});

// หน้า /workspaces อยู่นอก dashboard layout — ต้องถูกบล็อกเหมือนกัน และ tab ที่สลับเองต้องไม่บล็อกตัวเอง
test('a tab left on the workspaces page is blocked too, while the switching tab is not', async ({context}) => {
    test.setTimeout(120000);
    const tab1 = await context.newPage();
    await tab1.goto('/workspaces');
    await tab1.waitForLoadState('networkidle');

    const tab2 = await context.newPage();
    await tab2.goto('/workspaces');
    await tab2.waitForLoadState('networkidle');
    const secondShopCard = tab2.locator('div', {hasText: E2E_SECOND_WORKSPACE_NAME}).filter({has: tab2.getByRole('button', {name: /สลับไปที่นี่/})}).last();
    await secondShopCard.getByRole('button', {name: /สลับไปที่นี่/}).click();
    await tab2.waitForURL(landedOnShopPage, {timeout: 30000});
    await expect(tab2.getByRole('alertdialog')).toHaveCount(0);

    await tab1.bringToFront();
    await expect(tab1.getByRole('alertdialog')).toContainText('สลับร้านจากอีกแท็บแล้ว', {timeout: 15000});
});
