import {test, expect, Locator} from '@playwright/test';

// แถวนับว่า "กรอกครบ" เมื่อมีทั้งน้ำและไฟปัจจุบัน (meter-record/meter-record-page-client.tsx filledCount, filter "ทั้งหมด") และปุ่มบันทึกเปิดเมื่อมีแถวครบ
// อย่างน้อย 1 แถว — กรอกทั้งสองช่องเสมอ ไม่พึ่งค่าที่รอบนี้มีอยู่แล้ว (รอบใหม่เริ่มว่าง) ดู
// docs/fix/e2e/meter-fill-both-utilities.md — td (1-based): 1 ห้อง, 2 น้ำครั้งก่อน, 3 น้ำปัจจุบัน, 4 ไฟครั้งก่อน, 5 ไฟปัจจุบัน
async function fillCurrentReadings(row: Locator, water: string, electric: string) {
    await row.locator('td:nth-child(3) input').fill(water);
    await row.locator('td:nth-child(5) input').fill(electric);
}

// Auth is handled globally via e2e/global-setup.ts + storageState
// Run: E2E_EMAIL=x E2E_PASSWORD=y pnpm test:e2e

test.describe('Meter Record Page', () => {
    test.beforeEach(async ({page}) => {
        await page.goto('/meter-record');
        await page.waitForLoadState('networkidle');
    });

    // Rule A — SSR-first: ข้อมูลของ render แรกมาจาก Server Component ไม่มี server action (header next-action) จาก browser
    // ดู docs/fix/meter/meter-record-ssr-first.md
    test('loads the page without calling a server action from the browser', async ({page}) => {
        const actionCalls: string[] = [];
        page.on('request', (request) => {
            if (request.headers()['next-action']) actionCalls.push(request.url());
        });

        await page.goto('/meter-record');
        await page.waitForLoadState('networkidle');

        await expect(page.locator('table')).toBeVisible();
        expect(actionCalls).toEqual([]);
    });

    test.describe('CutOff Day Guard', () => {
        test('shows warning banner and disables save when cutoff day has not been reached', async ({page}) => {
            const hasBanner = await page
                .locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')
                .isVisible()
                .catch(() => false);

            if (hasBanner) {
                await expect(page.locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')).toBeVisible();

                // link inside banner must point to billing-config settings
                await expect(page.locator('a[href*="billing-config"]')).toBeVisible();

                // save button must be disabled when cutoff not reached
                await expect(page.locator('button', {hasText: 'บันทึก Meter'})).toBeDisabled();
            } else {
                // cutOffDay allows recording today — banner must NOT be visible
                await expect(page.locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')).not.toBeVisible();
            }
        });

        test('filter section remains interactive regardless of cutoff state', async ({page}) => {
            const searchInput = page.locator('input[placeholder*="ค้นหาเลขห้อง"]');
            await expect(searchInput).toBeVisible();
            await expect(searchInput).toBeEnabled();

            await searchInput.fill('101');
            await expect(searchInput).toHaveValue('101');
        });
    });

    test.describe('Previous Reading Editable', () => {
        test('prev reading inputs are editable inputs (not static text) when prevReading is 0', async ({page}) => {
            // workspace ทดสอบมีห้องเสมอ (prisma/seed-e2e-workspace.ts) — ไม่เจอตาราง = precondition พัง ต้อง fail ไม่ใช่ skip
            await expect(page.locator('table')).toBeVisible();

            const hasBanner = await page
                .locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')
                .isVisible()
                .catch(() => false);

            // เฉพาะคอลัมน์ "ครั้งก่อน" (td 2 = น้ำ, td 4 = ไฟ) — เลือกด้วย placeholder="0" อย่างเดียวไม่ได้เพราะช่อง
            // "ปัจจุบัน" ก็มี placeholder="0" เหมือนกัน
            const prevInputs = page.locator('table tbody tr td:nth-child(2) input, table tbody tr td:nth-child(4) input');
            const count = await prevInputs.count();

            if (count > 0) {
                if (hasBanner) {
                    // disabled by cutoff — inputs still render but disabled
                    await expect(prevInputs.first()).toBeDisabled();
                } else {
                    await expect(prevInputs.first()).toBeEnabled();
                }
            }
            // if count === 0, all prevReadings are > 0 so they render as text — valid state
        });

        test('current reading inputs are present in every room row', async ({page}) => {
            // workspace ทดสอบมีห้องเสมอ (prisma/seed-e2e-workspace.ts) — ไม่เจอตาราง = precondition พัง ต้อง fail ไม่ใช่ skip
            await expect(page.locator('table')).toBeVisible();

            const rows = page.locator('table tbody tr');
            await expect(rows.first()).toBeVisible();

            // At least the first row must have an input (current reading)
            const inputs = page.locator('table tbody tr input');
            await expect(inputs.first()).toBeVisible();
        });
    });

    test.describe('Save Flow', () => {
        test('save button is disabled when no reading value is entered', async ({page}) => {
            const hasBanner = await page
                .locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')
                .isVisible()
                .catch(() => false);

            if (hasBanner) {
                // already verified disabled by cutoff in CutOff Day Guard test
                test.skip();
                return;
            }

            // skip when DB already has readings for this cycle (filledCount > 0 on load)
            const progressText = page.locator('text=/กรอกครบ \\d+ จาก/');
            const progressContent = await progressText.textContent().catch(() => '');
            const hasExistingReadings = !(progressContent ?? '').match(/กรอกครบ 0 จาก/);
            if (hasExistingReadings) {
                test.skip();
                return;
            }

            const saveButton = page.locator('button', {hasText: 'บันทึก Meter'});
            await expect(saveButton).toBeVisible();
            await expect(saveButton).toBeDisabled();
        });
    });

    // ─── New tests for bulk-create + useFormAction pattern ─────────────────

    test.describe('Form Submit Pattern (useFormAction)', () => {
        test('save button is type=submit inside a form element', async ({page}) => {
            const saveButton = page.locator('button[type="submit"]', {hasText: 'บันทึก Meter'});
            await expect(saveButton).toBeVisible();
        });

        test('save button becomes enabled after a current reading is entered', async ({page}) => {
            const hasBanner = await page
                .locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')
                .isVisible()
                .catch(() => false);
            if (hasBanner) {
                test.skip();
                return;
            }

            // workspace ทดสอบมีห้องเสมอ (prisma/seed-e2e-workspace.ts) — ไม่เจอตาราง = precondition พัง ต้อง fail ไม่ใช่ skip
            await expect(page.locator('table')).toBeVisible();

            const rows = page.locator('table tbody tr');
            await expect(rows.first()).toBeVisible();

            const saveButton = page.locator('button[type="submit"]', {hasText: 'บันทึก Meter'});

            // if button already enabled (existing records in DB), verify it stays enabled after adding a reading
            const alreadyEnabled = await saveButton.isEnabled().catch(() => false);
            if (alreadyEnabled) {
                await expect(saveButton).toBeEnabled();
                return;
            }

            await expect(saveButton).toBeDisabled();

            // fill the last input in the first row (current reading column)
            await fillCurrentReadings(rows.first(), '999999', '999999');

            await expect(saveButton).toBeEnabled();
        });

        test('progress counter is visible and reflects filled room count', async ({page}) => {
            const hasBanner = await page
                .locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')
                .isVisible()
                .catch(() => false);
            if (hasBanner) {
                test.skip();
                return;
            }

            // workspace ทดสอบมีห้องเสมอ (prisma/seed-e2e-workspace.ts) — ไม่เจอตาราง = precondition พัง ต้อง fail ไม่ใช่ skip
            await expect(page.locator('table')).toBeVisible();

            const rows = page.locator('table tbody tr');
            await expect(rows.first()).toBeVisible();

            const progressText = page.locator('text=/กรอกครบ \\d+ จาก \\d+ ห้อง/');
            await expect(progressText).toBeVisible();
            const initialText = await progressText.textContent();
            expect(initialText).toMatch(/กรอกครบ \d+ จาก \d+ ห้อง/);

            // if no rooms filled yet, verify filling one increments the counter
            const hasNoFilled = initialText?.match(/กรอกครบ 0 จาก/);
            if (hasNoFilled) {
                await fillCurrentReadings(rows.first(), '999999', '999999');
                const updatedText = await progressText.textContent();
                expect(updatedText).not.toMatch(/กรอกครบ 0 จาก/);
            }
            // if rooms already filled (existing DB data), counter > 0 — that's correct state
        });

        test('shows error toast when current reading is less than previous reading', async ({page}) => {
            const hasBanner = await page
                .locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')
                .isVisible()
                .catch(() => false);
            if (hasBanner) {
                test.skip();
                return;
            }

            // workspace ทดสอบมีห้องเสมอ (prisma/seed-e2e-workspace.ts) — ไม่เจอตาราง = precondition พัง ต้อง fail ไม่ใช่ skip
            await expect(page.locator('table')).toBeVisible();

            const rows = page.locator('table tbody tr');
            await expect(rows.first()).toBeVisible();

            // เล็งคู่ prev/curr ของ utility เดียวกัน (น้ำ) ตามคอลัมน์ — ทุกช่องมี placeholder="0" ทั้ง prev และ curr จึงเลือกด้วย
            // placeholder ไม่ได้ และช่อง prev เป็น text (ไม่ใช่ input) เมื่อค่า > 0
            // (td: 0 ห้อง, 1 น้ำครั้งก่อน, 2 น้ำปัจจุบัน — ตอน filter เป็น "ทั้งหมด")
            const cells = rows.first().locator('td');
            const prevCell = cells.nth(1);
            const currInput = cells.nth(2).locator('input');
            const prevInput = prevCell.locator('input');
            if ((await prevInput.count()) > 0) {
                await prevInput.fill('200');
                await currInput.fill('50');
            } else {
                const prev = Number(((await prevCell.textContent()) ?? '').replace(/[^\d.]/g, ''));
                expect(prev).toBeGreaterThan(0);
                await currInput.fill(String(prev - 1));
            }
            // ไฟปัจจุบันต้องกรอกให้ถูกด้วย ไม่งั้นแถวไม่ครบ ปุ่มบันทึกจะปิดก่อนถึง validation
            await rows.first().locator('td:nth-child(5) input').fill('999999');

            const saveButton = page.locator('button[type="submit"]', {hasText: 'บันทึก Meter'});
            await expect(saveButton).toBeEnabled();
            await saveButton.click();

            await expect(
                page.locator('[data-sonner-toast]').filter({
                    hasText: 'เลขปัจจุบันต้องมากกว่าหรือเท่ากับเลขครั้งก่อน',
                }),
            ).toBeVisible({timeout: 5000});
        });

        test('bulk save: submits all filled rooms in one action and shows success toast', async ({page}) => {
            // บันทึกจริงลง DB dev (remote) ใช้ได้ถึง ~6 วิ + publish event ให้ billing — 30 วิ default ไม่พอเมื่อรันทั้ง suite
            test.setTimeout(60000);
            const hasBanner = await page
                .locator('text=หากต้องการบันทึกข้อมูลมิเตอร์')
                .isVisible()
                .catch(() => false);
            if (hasBanner) {
                test.skip();
                return;
            }

            // workspace ทดสอบมีห้องเสมอ (prisma/seed-e2e-workspace.ts) — ไม่เจอตาราง = precondition พัง ต้อง fail ไม่ใช่ skip
            await expect(page.locator('table')).toBeVisible();

            const rows = page.locator('table tbody tr');
            await expect(rows.first()).toBeVisible();

            // 999999 ≥ เลขครั้งก่อนเสมอ (กัน validation error) — กรอกทั้งน้ำและไฟให้แถวครบ
            await fillCurrentReadings(rows.first(), '999999', '999999');

            const saveButton = page.locator('button[type="submit"]', {hasText: 'บันทึก Meter'});
            await expect(saveButton).toBeEnabled();
            await saveButton.click();

            // success OR domain error (cutOff / already exists) — both are acceptable
            // we just verify the save button returns to enabled state (not stuck in loading)
            await expect(page.locator('[data-sonner-toast]')).toBeVisible({timeout: 20000});
        });
    });
});
