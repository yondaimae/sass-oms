import {test, expect, Response} from '@playwright/test';
import {REPLICAS_E2E, resetReplicasWorkspace, resolveReplicasWorkspace} from '../support/replicasWorkspace';
import {activeWorkspaceCookie, expectAllReloadsOk, ReloadCheck, RELOAD_MAX, ReplicaTracker, RELOADS, WARM_UP_MAX, WARM_UPS} from '../support/replicas';
import {defaultCycle, isCycleOpen} from '@/server/share/libs/billingMonth';

// Rule R3 — incident 2026-11-19: วันตัดรอบใหม่ต้องมีผลกับหน้าจดมิเตอร์ทุก replica (เดิม billing config ถูก cache แยกต่อ replica)
// ดู docs/feature/ops/prodlike-e2e-release-gate.md
//
// ค่าที่ server ส่งให้หน้า (cutOffDay, เดือนเริ่มต้น) อ่านจาก RSC payload ของ HTML — วันตัดรอบใช้ได้แค่ 25–31 ส่วนใหญ่ของเดือน (วันที่ 1–24)
// ทุกค่าให้ banner/เดือนเริ่มต้นเหมือนกัน หน้าจอจึงแยกค่าเก่า/ใหม่ไม่ได้ทุกวัน — banner/เดือนตรวจว่าตรงกับกติกาเดียวกับแอปเสมอ
const NEW_CUT_OFF_DAY = 28;
const BANNER = 'text=ยังไม่ถึงวันที่กำหนดสำหรับการบันทึกข้อมูลมิเตอร์';
let workSpaceId: string;

// props ของ MeterRecordPageClient ใน flight data (`\"cycleMonth\":10,\"cycleYear\":2026,\"meterRecords\"…`)
async function renderedProps(response: Response) {
    const html = await response.text();
    const cycle = html.match(/cycleMonth\\?":(\d+),\\?"cycleYear\\?":(\d+),\\?"meterRecords/);
    const cutOff = html.match(/cutOffDay\\?":(\d+),\\?"billingCycle/);
    if (!cycle || !cutOff) throw new Error('could not find the meter page props in the server-rendered HTML');
    return {cycleMonth: Number(cycle[1]), cycleYear: Number(cycle[2]), cutOffDay: Number(cutOff[1])};
}

test.describe.serial('Cut-off day across replicas', () => {
    test.describe.configure({timeout: 180000});

    test.beforeAll(async () => {
        workSpaceId = await resolveReplicasWorkspace();
        await resetReplicasWorkspace(workSpaceId, {completeOnboarding: true});
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([activeWorkspaceCookie(workSpaceId, baseURL)]);
    });

    test('Rule R3: after changing the cut-off day, 10 reloads of /meter-record always show the matching banner and default month', async ({page}) => {
        const warm = new ReplicaTracker('any-document');
        await warm.visitUntilBoth(page, '/meter-record', async ({response}) => {
            expect((await renderedProps(response)).cutOffDay).toBe(REPLICAS_E2E.cutOffDay);
        }, {min: WARM_UPS, max: WARM_UP_MAX});
        warm.expectBothReplicas('warm-up');

        await page.goto('/settings/billing-config', {waitUntil: 'networkidle'});
        await page.locator('table').getByRole('button', {name: 'แก้ไข'}).click();
        await page.getByPlaceholder('เช่น 25').fill(String(NEW_CUT_OFF_DAY));
        await page.getByRole('dialog').locator('button[type="submit"]').click();
        await expect(page.locator('[data-sonner-toast][data-type="success"]')).toBeVisible({timeout: 30000});

        // workspace นี้ไม่มีรอบบิล → เดือนเริ่มต้น = defaultCycle(…, previousHasCycle=false) — กติกาเดียวกับ loadDefaultCycle
        const reloads = new ReplicaTracker('final-document');
        const checks: ReloadCheck[] = [];
        await reloads.visitUntilBoth(page, '/meter-record', async ({response, replica}, reload) => {
            const now = new Date();
            const expected = defaultCycle(NEW_CUT_OFF_DAY, now, false);
            const props = await renderedProps(response);
            const bannerShown = await page.locator(BANNER).isVisible();
            const bannerExpected = !isCycleOpen(NEW_CUT_OFF_DAY, expected.cycleMonth, expected.cycleYear, now);
            const ok = props.cutOffDay === NEW_CUT_OFF_DAY && props.cycleMonth === expected.cycleMonth
                && props.cycleYear === expected.cycleYear && bannerShown === bannerExpected;
            checks.push({
                reload, replica, ok,
                detail: `cutOffDay ${props.cutOffDay}, month ${props.cycleMonth}/${props.cycleYear}, banner ${bannerShown ? 'shown' : 'hidden'}`,
            });
        }, {min: RELOADS, max: RELOAD_MAX});
        expectAllReloadsOk('Rule R3', checks);
        reloads.expectBothReplicas('reloads');
    });
});
