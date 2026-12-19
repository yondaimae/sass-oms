import {test, expect} from '@playwright/test';
import {resetReplicasWorkspace, resolveReplicasWorkspace} from '../support/replicasWorkspace';
import {activeWorkspaceCookie, expectAllReloadsOk, ReloadCheck, RELOAD_MAX, ReplicaTracker, RELOADS, WARM_UP_MAX, WARM_UPS} from '../support/replicas';

// Rule R1 — incident 2026-11-19: การตัดสินว่า "ตั้งค่าครบแล้ว" (checklist ที่คุมการพาไปหน้าตั้งค่า) ต้องตรงกันไม่ว่า request ตกที่ replica ไหน
// (เดิม checklist ถูก cache แยกต่อ replica และ updateTag ล้างได้แค่ตัวที่รับ request) ดู docs/feature/ops/prodlike-e2e-release-gate.md
//
// S2a (docs/feature/bakery/S2a-remove-dorm-business-code.md) — ขั้นของหอ (ค่าส่วนกลาง/ห้อง/รอบบิล) และกล่อง "ข้ามไปก่อน" (R2 เดิม) ถูกลบ
// ขั้นบังคับที่เหลือมีแค่ข้อมูลร้าน ซึ่งตัดสินจากชื่อร้าน — แต่ guard ของ workspace นี้ยืนยันตัวตนด้วยชื่อ "E2E Replicas" จึงสลับเป็น
// "ยังไม่ครบ" ไม่ได้ ตอนนี้จึงตรวจฝั่ง "ครบแล้ว" บนทั้ง 2 replica ส่วนการเปลี่ยน "ไม่ครบ → ครบ" ข้าม replica กลับมาเมื่อ B2 มีขั้นบังคับ
// ที่สลับได้ (สินค้า) — ค่าใหม่ของข้อมูลร้านข้าม replica ตรวจที่ workspaceProfileAcrossReplicas.e2e-spec.ts
let workSpaceId: string;

test.describe.serial('Onboarding across replicas', () => {
    test.describe.configure({timeout: 180000});

    test.beforeAll(async () => {
        workSpaceId = await resolveReplicasWorkspace();
        await resetReplicasWorkspace(workSpaceId);
    });

    test.beforeEach(async ({context, baseURL}) => {
        await context.addCookies([activeWorkspaceCookie(workSpaceId, baseURL)]);
    });

    test('Rule R1: a shop whose setup is complete is never sent back to the setup screen on either replica (10 reloads)', async ({page}) => {
        const warm = new ReplicaTracker('any-document');
        await warm.visitUntilBoth(page, '/users', async () => {
            expect(new URL(page.url()).pathname, 'the shop starts with setup complete').toBe('/users');
        }, {min: WARM_UPS, max: WARM_UP_MAX});
        warm.expectBothReplicas('warm-up');

        const reloads = new ReplicaTracker('final-document');
        const checks: ReloadCheck[] = [];
        await reloads.visitUntilBoth(page, '/users', async ({replica}, reload) => {
            const pathname = new URL(page.url()).pathname;
            checks.push({reload, replica, ok: pathname === '/users', detail: pathname});
        }, {min: RELOADS, max: RELOAD_MAX});
        expectAllReloadsOk('Rule R1', checks);
        reloads.expectBothReplicas('reloads');
    });
});
