import {redirect} from "next/navigation"
import {permissionListAction} from "@/server/users/infrastructure/actions/permissionList.action"
import {orderPageAction} from "@/server/order/infrastructure/actions/orderPage.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {settingsHomeFor} from "@/components/settings/settingsHome"
import {OrderPageClient} from "./order-page-client"

// B4 — "/" = แท็บ 1 กรอกออเดอร์ (SSR-first) — docs/feature/bakery/B4-order-entry.md · แทน redirect ไปหน้าตั้งค่าของ S2a
// ไม่มี view_order (เช่น OPERATOR ที่เจ้าของยังไม่เปิดสิทธิ์) → หน้าตั้งค่าที่ role เปิดได้ (ไม่ติด access-denied)
// permission อ่านสดจาก DB ทุก request (ตัดสินการนำทาง — ห้าม cache) · ?status=CANCELLED = ตัวกรอง "ยกเลิกแล้ว" · ?status=DONE = "เสร็จแล้ว" (B6b)
// platform admin ไม่มาถึงหน้านี้ (ProtectedLayout redirect ไป /admin ก่อน)
const EMPTY = {orders: [], options: {products: [], packTypes: [], presets: []}, today: ""}

export default async function DashboardPage({searchParams}: { searchParams: Promise<{ status?: string | string[] }> }) {
    const permissionResult = await permissionListAction()
    const permissions = isResponseError(permissionResult) ? [] : permissionResult
    if (!permissions.includes("view_order")) {
        redirect(settingsHomeFor(permissions))
        return
    }
    const {status: rawStatus} = await searchParams
    const status = rawStatus === "CANCELLED" || rawStatus === "DONE" ? rawStatus : "PENDING"
    const result = await orderPageAction({status})
    if (isResponseError(result)) return <OrderPageClient status={status} initialData={EMPTY} loadFailed/>
    return <OrderPageClient status={status} initialData={result}/>
}
