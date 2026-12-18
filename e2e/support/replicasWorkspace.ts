import {prisma} from "@/server/share/libs/prisma";
import {assertResettableReplicasWorkspace, E2E_REPLICAS_WORKSPACE_NAME} from "./replicasWorkspaceGuard";

// ค่าตั้งต้นของ workspace "E2E Replicas" — reset กลับเป็นค่านี้ก่อนทุก spec ใน e2e/prodlike/ ดู docs/feature/ops/prodlike-e2e-release-gate.md
export const REPLICAS_E2E = {
    cutOffDay: 25,
    description: 'E2E Replicas — reset',
} as const;

// หา workspace "E2E Replicas" ของบัญชี E2E_EMAIL แล้วตรวจ guard — โยน error ถ้าไม่ใช่ workspace ทดสอบที่ตั้งใจไว้
export async function resolveReplicasWorkspace(): Promise<string> {
    const email = process.env.E2E_EMAIL;
    if (!email) throw new Error("E2E_EMAIL must be set in .env");
    const profile = await prisma.profile.findUnique({where: {email}, select: {id: true}});
    if (!profile) throw new Error(`no profile for E2E_EMAIL="${email}"`);

    // workspace หลัก = membership เก่าสุด (ตรงกับ prisma/seed-e2e-workspace.ts และ fallback ของ AuthorizeOrchestrator)
    const mainMembership = await prisma.membership.findFirst({
        where: {profileId: profile.id, deletedAt: null},
        orderBy: {createdAt: "asc"},
        select: {tenantId: true},
    });
    if (!mainMembership) throw new Error(`no active workspace membership for E2E_EMAIL="${email}"`);

    const workspace = await prisma.workSpaces.findFirst({
        where: {tenantId: mainMembership.tenantId, name: E2E_REPLICAS_WORKSPACE_NAME, deletedAt: null},
        orderBy: {createdAt: "asc"},
        select: {id: true, name: true, tenantId: true, deletedAt: true},
    });
    const isMember = workspace
        ? await prisma.membership.count({where: {profileId: profile.id, workspaceId: workspace.id, deletedAt: null}}) > 0
        : false;

    assertResettableReplicasWorkspace({workspace, isMember, mainTenantId: mainMembership.tenantId});
    return workspace!.id;
}

// ตั้งค่ากลับเป็นค่าตั้งต้น: onboarding ครบทุกขั้น ยกเว้นค่าส่วนกลาง (completeOnboarding: false = spec ทำขั้นนั้นเองผ่าน UI)
// เรียกผ่าน resolveReplicasWorkspace() เท่านั้น (guard ก่อนแก้เสมอ)
export async function resetReplicasWorkspace(workSpaceId: string, {completeOnboarding}: { completeOnboarding: boolean }): Promise<void> {
    await prisma.$transaction(async (tx) => {
        // วันตัดรอบแก้ได้เฉพาะตอนยังไม่มีรอบบิล — workspace นี้ไม่ควรมีรอบบิลเลย (ไม่มี spec ไหนออกบิลที่นี่)
        if (await tx.billingCycle.count({where: {workSpaceId}}) > 0) {
            throw new Error(`workspace "${E2E_REPLICAS_WORKSPACE_NAME}" has billing cycles — the cut-off day is locked; clean it up by hand`);
        }
        const missing = [
            ['payment method', await tx.paymentMethod.count({where: {workSpaceId, deletedAt: null}})],
            ['utility setting', await tx.utilitySetting.count({where: {workSpaceId, deletedAt: null}})],
            ['room', await tx.room.count({where: {workSpaceId, deletedAt: null}})],
        ].filter(([, count]) => count === 0).map(([name]) => name);
        if (missing.length > 0) {
            throw new Error(`workspace "${E2E_REPLICAS_WORKSPACE_NAME}" has no ${missing.join(", ")} — run prisma/seed-e2e-workspace.ts`);
        }

        const now = new Date();
        await tx.workSpaces.update({
            where: {id: workSpaceId},
            data: {description: REPLICAS_E2E.description, setupCompletedAt: now, tourCompletedAt: now},
        });
        await tx.billingConfig.upsert({
            where: {workspaceId: workSpaceId},
            create: {workspaceId: workSpaceId, cutoffDay: REPLICAS_E2E.cutOffDay},
            update: {cutoffDay: REPLICAS_E2E.cutOffDay, deletedAt: null},
        });
        // ขั้น "ค่าส่วนกลาง" — ไม่มีรายการ และ notCollected ตาม completeOnboarding (ปุ่ม "หอนี้ไม่เก็บค่าส่วนกลาง" ใช้ได้เมื่อไม่มีรายการเท่านั้น)
        await tx.commonExpense.deleteMany({where: {workSpaceId}});
        await tx.commonExpenseSetting.upsert({
            where: {workSpaceId},
            create: {workSpaceId, notCollected: completeOnboarding},
            update: {notCollected: completeOnboarding},
        });
    }, {timeout: 30000, maxWait: 10000});
}
