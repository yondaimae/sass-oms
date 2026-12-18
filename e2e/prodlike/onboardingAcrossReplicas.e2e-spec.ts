import {test, expect} from '@playwright/test';
import {resetReplicasWorkspace, resolveReplicasWorkspace} from '../support/replicasWorkspace';
import {activeWorkspaceCookie, expectAllReloadsOk, ReloadCheck, RELOAD_MAX, ReplicaTracker, RELOADS, WARM_UP_MAX, WARM_UPS} from '../support/replicas';
import {parkPaymentSetup, restorePaymentSetup} from '../support/paymentSetupSkip';

// Rule R1 — incident 2026-11-19: ขั้น onboarding ที่บันทึกแล้วต้องไม่ย้อนกลับไม่ว่า request ตกที่ replica ไหน (เดิม checklist ถูก cache แยกต่อ
// replica และ updateTag ล้างได้แค่ตัวที่รับ request) ดู docs/feature/ops/prodlike-e2e-release-gate.md
let workSpaceId: string;

test.describe.serial('Onboarding across replicas', () => {
    test.describe.configure({timeout: 180000});

    test.beforeAll(async () => {
        workSpaceId = await resolveReplicasWorkspace();
        // ช่องทางชำระเงินที่ Rule R2 พักไว้ (ถ้ารอบก่อนตายก่อน afterAll) ต้องกลับก่อน — reset ต้องการช่องทางอย่างน้อย 1 อัน
        await restorePaymentSetup(workSpaceId);
        await resetReplicasWorkspace(workSpaceId, {completeOnboarding: false});
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([activeWorkspaceCookie(workSpaceId, baseURL)]);
    });

    test('Rule R1: after adding the last setup step, 10 reloads never show the forced setup checklist again', async ({page}) => {
        // ทั้ง 2 replica เห็น "ยังตั้งค่าไม่ครบ" ก่อน (และ cache ไว้ ถ้ามี cache)
        const warm = new ReplicaTracker('any-document');
        await warm.visitUntilBoth(page, '/meter-record', async () => {
            expect(new URL(page.url()).pathname, 'the workspace starts with the common-expense step missing').toBe('/settings/common-expenses');
        }, {min: WARM_UPS, max: WARM_UP_MAX});
        warm.expectBothReplicas('warm-up');

        await page.getByRole('button', {name: 'หอนี้ไม่เก็บค่าส่วนกลาง'}).click();
        await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible({timeout: 30000});

        const reloads = new ReplicaTracker('final-document');
        const checks: ReloadCheck[] = [];
        await reloads.visitUntilBoth(page, '/meter-record', async ({replica}, reload) => {
            const pathname = new URL(page.url()).pathname;
            checks.push({reload, replica, ok: pathname === '/meter-record', detail: pathname});
        }, {min: RELOADS, max: RELOAD_MAX});
        expectAllReloadsOk('Rule R1', checks);
        reloads.expectBothReplicas('reloads');
    });
});

// Rule R2 — K9-1 "ข้ามไปก่อน": ข้ามขั้นช่องทางชำระเงิน (ขั้นสุดท้ายที่ขาด) แล้วต้องไม่ถูกพากลับหน้าตั้งค่าไม่ว่า request ตกที่ replica ไหน
// เริ่มจากหอ "E2E Replicas" ที่ขั้นอื่นครบ + พักแถวช่องทางชำระเงินไว้ (= ยังไม่เคยมีและยังไม่ได้ข้าม) แล้วคืนตอนจบ
// ดู docs/keen/k9-onboarding-skip-payment-plan.md (K9-1 flag 4 → เพิ่มใน K9-3) — รันด้วย make e2e-prodlike เท่านั้น
test.describe.serial('Onboarding across replicas — skip the payment step', () => {
    test.describe.configure({timeout: 180000});

    test.beforeAll(async () => {
        workSpaceId = await resolveReplicasWorkspace();
        await restorePaymentSetup(workSpaceId);
        await resetReplicasWorkspace(workSpaceId, {completeOnboarding: true});
        await parkPaymentSetup(workSpaceId);
    });

    test.afterAll(async () => {
        await restorePaymentSetup(workSpaceId);
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([activeWorkspaceCookie(workSpaceId, baseURL)]);
    });

    test('Rule R2: after skipping the payment step, 10 reloads never show the setup screen again', async ({page}) => {
        // ทั้ง 2 replica เห็น "ยังไม่มีช่องทางชำระเงิน" ก่อน (และ cache ไว้ ถ้ามี cache)
        const warm = new ReplicaTracker('any-document');
        await warm.visitUntilBoth(page, '/meter-record', async () => {
            expect(new URL(page.url()).pathname, 'the workspace starts with only the payment step missing').toBe('/settings/payment-methods');
        }, {min: WARM_UPS, max: WARM_UP_MAX});
        warm.expectBothReplicas('warm-up');

        await page.getByRole('button', {name: 'ข้ามไปก่อน ใส่ทีหลังได้'}).click();
        // ขั้นสุดท้ายที่ขาด → refresh แล้วเข้าแดชบอร์ด (paymentSetupSkipNext.ts)
        await expect(page.getByRole('heading', {name: 'แดชบอร์ด'})).toBeVisible({timeout: 30000});

        const reloads = new ReplicaTracker('final-document');
        const checks: ReloadCheck[] = [];
        await reloads.visitUntilBoth(page, '/meter-record', async ({replica}, reload) => {
            const pathname = new URL(page.url()).pathname;
            checks.push({reload, replica, ok: pathname === '/meter-record', detail: pathname});
        }, {min: RELOADS, max: RELOAD_MAX});
        expectAllReloadsOk('Rule R2', checks);
        reloads.expectBothReplicas('reloads');
    });
});
