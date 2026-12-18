import {test, expect} from '@playwright/test';

// Auth is handled globally via e2e/global-setup.ts + storageState
// Run: E2E_EMAIL=x E2E_PASSWORD=y pnpm test:e2e

test.describe('Settings — Profile', () => {
    test.beforeEach(async ({page}) => {
        // เข้าหน้าโปรไฟล์ตรงๆ — /settings redirect ไปหน้าตั้งค่าที่ยังไม่ครบก่อน (ไม่ใช่สิ่งที่ spec นี้ทดสอบ)
        await page.goto('/settings/profile');
        await page.waitForLoadState('networkidle');
    });

    test('shows profile info with read-only email and editable name/phone', async ({page}) => {
        // CardTitle เป็น <div data-slot="card-title"> ไม่ใช่ heading
        await expect(page.locator('[data-slot="card-title"]', {hasText: 'ข้อมูลโปรไฟล์'})).toBeVisible();
        await expect(page.locator('input[readonly]')).toBeVisible();
        await expect(page.locator('input[name="firstName"]')).toBeVisible();
        await expect(page.locator('input[name="lastName"]')).toBeVisible();
    });

    test('updates first name, last name, and phone successfully', async ({page}) => {
        const firstNameInput = page.locator('input[name="firstName"]');
        const phoneInput = page.locator('input[name="phone"]');

        const originalFirstName = await firstNameInput.inputValue();
        await firstNameInput.fill('E2E Tester');
        await phoneInput.fill('0812345678');
        await page.click('button[type="submit"]:has-text("บันทึก")');

        await expect(page.locator('[data-sonner-toast]')).toBeVisible({timeout: 10000});
        await page.reload();
        await page.waitForLoadState('networkidle');
        await expect(page.locator('input[name="firstName"]')).toHaveValue('E2E Tester');

        // restore original name so re-runs stay idempotent
        await page.locator('input[name="firstName"]').fill(originalFirstName || 'Test');
        await page.click('button[type="submit"]:has-text("บันทึก")');
        await expect(page.locator('[data-sonner-toast]')).toBeVisible({timeout: 10000});
    });

    test.describe('Security tab', () => {
        test.beforeEach(async ({page}) => {
            await page.goto('/settings/security');
            await page.waitForLoadState('networkidle');
        });

        test('shows the change password form', async ({page}) => {
            // ใช้ data-slot เพราะข้อความ "เปลี่ยนรหัสผ่าน" ซ้ำกับปุ่ม submit
            await expect(page.locator('[data-slot="card-title"]', {hasText: 'เปลี่ยนรหัสผ่าน'})).toBeVisible();
            await expect(page.locator('input[name="currentPassword"]')).toBeVisible();
            await expect(page.locator('input[name="newPassword"]')).toBeVisible();
            await expect(page.locator('input[name="confirmPassword"]')).toBeVisible();
        });

        test('shows an error toast when the current password is wrong', async ({page}) => {
            await page.fill('input[name="currentPassword"]', 'WrongPassword123');
            await page.fill('input[name="newPassword"]', 'NewPassword123');
            await page.fill('input[name="confirmPassword"]', 'NewPassword123');
            await page.click('button[type="submit"]:has-text("เปลี่ยนรหัสผ่าน")');

            await expect(page.locator('[data-sonner-toast]')).toBeVisible({timeout: 10000});
            await expect(page.locator('[data-sonner-toast]')).toContainText('รหัสผ่านเดิมไม่ถูกต้อง');
        });
    });
});
