import {redirect} from "next/navigation"
import {permissionListAction} from "@/server/users/infrastructure/actions/permissionList.action"
import {packingListAction} from "@/server/order/infrastructure/actions/packingList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {settingsHomeFor} from "@/components/settings/settingsHome"
import {PackingPageClient} from "./packing-page-client"

// B6 — /packing = แท็บ "แพ็ก" (SSR-first) — docs/feature/bakery/B6-packing-tab.md
// อ่านออเดอร์ค้างชุดเดียวกับหน้า / และ /production สดทุก request (ไม่ cache) · ไม่มี view_packing → หน้าตั้งค่าที่ role เปิดได้
// permission อ่านสดจาก DB (ตัดสินการนำทาง/ปุ่ม — ห้าม cache) · change_packing = แสดงปุ่ม "เสร็จแล้ว" (server ตรวจซ้ำที่ action)
export default async function PackingPage() {
    const permissionResult = await permissionListAction()
    const permissions = isResponseError(permissionResult) ? [] : permissionResult
    if (!permissions.includes("view_packing")) {
        redirect(settingsHomeFor(permissions))
        return
    }
    const canChange = permissions.includes("change_packing")
    const result = await packingListAction({})
    if (isResponseError(result)) return <PackingPageClient list={null} canChange={canChange}/>
    return <PackingPageClient list={result} canChange={canChange}/>
}
