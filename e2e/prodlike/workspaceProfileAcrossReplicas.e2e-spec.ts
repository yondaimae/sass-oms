import {test, expect} from '@playwright/test';
import {REPLICAS_E2E, resetReplicasWorkspace, resolveReplicasWorkspace} from '../support/replicasWorkspace';
import {activeWorkspaceCookie, expectAllReloadsOk, ReloadCheck, RELOAD_MAX, ReplicaTracker, RELOADS, WARM_UP_MAX, WARM_UPS} from '../support/replicas';

// Rule R2 — incident 2026-11-19: ข้อมูลหอพักที่บันทึกแล้วต้องแสดงค่าใหม่ทุก replica (เดิมอีก replica แสดงค่าเก่าในฟอร์ม — กดบันทึกซ้ำ = ทับค่าใหม่)
// ใช้ช่องรายละเอียด ไม่ใช่ชื่อ — ชื่อ workspace คือสิ่งที่ guard ของ reset ใช้ยืนยันตัวตน ดู docs/feature/ops/prodlike-e2e-release-gate.md
const DESCRIPTION = 'textarea[name="description"]';
let workSpaceId: string;

test.describe.serial('Dorm information across replicas', () => {
    test.describe.configure({timeout: 180000});

    test.beforeAll(async () => {
        workSpaceId = await resolveReplicasWorkspace();
        await resetReplicasWorkspace(workSpaceId, {completeOnboarding: true});
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([activeWorkspaceCookie(workSpaceId, baseURL)]);
    });

    test('Rule R2: after saving a new dorm description, 10 reloads of ข้อมูลหอพัก always show the new value', async ({page}) => {
        const warm = new ReplicaTracker('any-document');
        await warm.visitUntilBoth(page, '/settings/information', async () => {
            await expect(page.locator(DESCRIPTION)).toHaveValue(REPLICAS_E2E.description);
        }, {min: WARM_UPS, max: WARM_UP_MAX});
        warm.expectBothReplicas('warm-up');

        const updated = `E2E Replicas — ${Date.now()}`;
        await page.locator(DESCRIPTION).fill(updated);
        await page.locator('form button[type="submit"]').click();
        await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible({timeout: 30000});

        const reloads = new ReplicaTracker('final-document');
        const checks: ReloadCheck[] = [];
        await reloads.visitUntilBoth(page, '/settings/information', async ({replica}, reload) => {
            const value = await page.locator(DESCRIPTION).inputValue();
            checks.push({reload, replica, ok: value === updated, detail: value === updated ? 'new value' : `"${value}"`});
        }, {min: RELOADS, max: RELOAD_MAX});
        expectAllReloadsOk('Rule R2', checks);
        reloads.expectBothReplicas('reloads');
    });
});
