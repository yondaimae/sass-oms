import {redirect} from "next/navigation"
import {permissionListAction} from "@/server/users/infrastructure/actions/permissionList.action"
import {productionSummaryAction} from "@/server/order/infrastructure/actions/productionSummary.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {settingsHomeFor} from "@/components/settings/settingsHome"
import {ProductionPageClient} from "./production-page-client"

// B5 — /production = แท็บ "ทำ" (SSR-first) — docs/feature/bakery/B5-production-tab.md
// อ่านออเดอร์ชุดเดียวกับหน้า / สดทุก request (ไม่ cache) · ?date=YYYY-MM-DD (ผิดรูปแบบ → server ใช้วันนี้ตามเวลาไทย)
// ไม่มี view_production → หน้าตั้งค่าที่ role เปิดได้ (permission อ่านสดจาก DB — ตัดสินการนำทาง ห้าม cache)
export default async function ProductionPage({searchParams}: { searchParams: Promise<{ date?: string | string[] }> }) {
    const permissionResult = await permissionListAction()
    const permissions = isResponseError(permissionResult) ? [] : permissionResult
    if (!permissions.includes("view_production")) {
        redirect(settingsHomeFor(permissions))
        return
    }
    const {date: rawDate} = await searchParams
    const result = await productionSummaryAction({date: typeof rawDate === "string" ? rawDate : undefined})
    if (isResponseError(result)) return <ProductionPageClient summary={null}/>
    return <ProductionPageClient summary={result}/>
}
