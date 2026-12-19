import {prisma} from "@/server/share/libs/prisma";
import {assertResettableReplicasWorkspace, E2E_REPLICAS_WORKSPACE_NAME} from "./replicasWorkspaceGuard";

// ค่าตั้งต้นของ workspace "E2E Replicas" — reset กลับเป็นค่านี้ก่อนทุก spec ใน e2e/prodlike/ ดู docs/feature/ops/prodlike-e2e-release-gate.md
// S2a — ตัดวันตัดรอบบิล/ค่าส่วนกลาง/ห้องออก (docs/feature/bakery/S2a-remove-dorm-business-code.md)
export const REPLICAS_E2E = {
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

// ตั้งค่ากลับเป็นค่าตั้งต้น: ตั้งค่าร้านครบ (ชื่อร้านไม่ใช่ placeholder อยู่แล้ว — guard ยืนยันด้วยชื่อ "E2E Replicas") + ปิด tour
// เรียกผ่าน resolveReplicasWorkspace() เท่านั้น (guard ก่อนแก้เสมอ) — S2a: ไม่แตะตารางของหอ (รอบบิล/ค่าส่วนกลาง/ห้อง) แล้ว
export async function resetReplicasWorkspace(workSpaceId: string): Promise<void> {
    const now = new Date();
    await prisma.workSpaces.update({
        where: {id: workSpaceId},
        data: {description: REPLICAS_E2E.description, setupCompletedAt: now, tourCompletedAt: now},
    });
}
