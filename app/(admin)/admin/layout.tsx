import {notFound} from "next/navigation"
import {AdminShell} from "@/components/admin/admin-shell"
import {platformAdminCheckAction} from "@/server/platformAdmin/infrastructure/actions/platformAdminCheck.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {readAppVersion} from "@/server/share/libs/appVersion"

// layout แยกจาก (dashboard) ตั้งใจ — admin ไม่สังกัด workspace จึงไม่ใช้ DashboardShell/เมนู/permission ของ tenant
// (ดู docs/feature/tenant/plan-purchase-admin-confirmation.md) ผู้ที่ไม่ใช่ platform admin ได้ 404 ไม่เผยว่ามีหน้านี้อยู่
export default async function AdminLayout({children}: { children: React.ReactNode }) {
    const check = await platformAdminCheckAction()
    if (isResponseError(check)) {
        notFound()
    }
    return <AdminShell appVersion={readAppVersion()}>{children}</AdminShell>
}
