import {prisma} from "@/server/share/libs/prisma";
import {assertOrderCleanupTarget} from "./orderCleanupGuard";

// B4 — ล้างออเดอร์ (+ แถวขนม/แพ็ก — Cascade) ของ workspace บัญชี E2E ก่อนเริ่มและหลังจบ e2e กรอกออเดอร์
// ล้มกลางทาง = ล้างตอนเริ่มรอบถัดไป · ผ่าน guard ก่อนเสมอ (assertOrderCleanupTarget) — ไม่ผ่าน = โยน error ไม่ลบอะไร
// ดู docs/feature/bakery/B4-order-entry.md "ฐานที่ใช้รันเทสต์" · ข้อมูลค้างที่เหลือ: เจ้าของล็อกอินบัญชี E2E แล้วยกเลิก → ลบในแอป
export async function cleanupE2eOrders(): Promise<number> {
    const email = process.env.E2E_EMAIL;
    const profile = email ? await prisma.profile.findUnique({where: {email}, select: {id: true}}) : null;
    const membership = profile
        ? await prisma.membership.findFirst({where: {profileId: profile.id, deletedAt: null}, orderBy: {createdAt: "asc"}, select: {workspaceId: true}})
        : null;
    const workspace = membership
        ? await prisma.workSpaces.findFirst({where: {id: membership.workspaceId}, select: {id: true, name: true, tenantId: true, deletedAt: true}})
        : null;
    const otherMemberCount = workspace && profile
        ? await prisma.membership.count({where: {tenantId: workspace.tenantId, deletedAt: null, profileId: {not: profile.id}}})
        : 0;

    const workSpaceId = assertOrderCleanupTarget({e2eEmail: email, profileFound: profile !== null, workspace, otherMemberCount});
    const result = await prisma.order.deleteMany({where: {workSpaceId}});
    return result.count;
}
