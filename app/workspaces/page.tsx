import {redirect} from "next/navigation"
import {permissionListAction} from "@/server/users/infrastructure/actions/permissionList.action"
import {workspaceListAction} from "@/server/tenant/infrastructure/actions/workspaceList.action"
import {tenantSummaryReadAction} from "@/server/tenant/infrastructure/actions/tenantSummaryRead.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {WorkspacesPortal} from "./workspaces-portal"

// Full-takeover route นอก app/(dashboard)/ ตั้งใจ (ไม่มี Sidebar/TopBar) — ดู
// docs/feature/workspaces/workspace-management.md ข้อ 9 สำหรับเหตุผลเต็ม middleware (proxy.ts) ยัง auth-gate
// route นี้อยู่เหมือนเดิมเพราะเป็น default-deny ทั้งเว็บ ไม่ได้ผูกกับ route group ไหนเป็นการเฉพาะ
//
// ตั้งใจ *ไม่* มี onboarding-complete gate แบบ app/(dashboard)/(protected)/layout.tsx — หน้านี้เป็นทางออกไป
// สลับ workspace ต้องเข้าได้เสมอ แม้ workspace ปัจจุบันจะเพิ่งสร้างและยังตั้งค่าไม่ครบ (ไม่งั้นจะติดอยู่ใน
// workspace ที่ยังไม่ setup โดยไม่มีทางสลับออก)
//
// เพราะไม่ได้อยู่ใต้ DashboardProfileProvider (สำหรับ useRequirePermission) จึงเช็ค view_workspace ฝั่ง server
// เองในหน้านี้ และต้อง short-circuit ก่อน fetch/render เนื้อหาเสมอ (กัน "แวบเห็นเนื้อหาก่อนโดนเด้ง")
export default async function WorkspacesPage() {
    const permissionsRes = await permissionListAction()
    const permissions = isResponseError(permissionsRes) ? [] : permissionsRes
    if (!permissions.includes("view_workspace")) {
        redirect("/access-denied")
    }

    const [workspacesRes, tenantRes] = await Promise.all([workspaceListAction(), tenantSummaryReadAction()])
    const initialWorkspaces = isResponseError(workspacesRes) ? [] : workspacesRes.items
    const canCreateMore = isResponseError(workspacesRes) ? true : workspacesRes.canCreateMore

    // fail-open: อ่านสถานะ tenant ไม่ได้ก็แค่ไม่แสดง banner (ดู docs/feature/tenant/expired-notice-banner.md)
    const tenantNotice = isResponseError(tenantRes) ? null : tenantRes.notice

    return (
        <WorkspacesPortal
            initialWorkspaces={initialWorkspaces}
            canCreate={permissions.includes("add_workspace")}
            canCreateMore={canCreateMore}
            canChange={permissions.includes("change_workspace")}
            canDelete={permissions.includes("delete_workspace")}
            tenantNotice={tenantNotice}
            canPurchasePlan={permissions.includes("purchase_plan")}
        />
    )
}
