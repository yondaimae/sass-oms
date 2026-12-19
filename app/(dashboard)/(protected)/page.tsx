import {redirect} from "next/navigation"

// S2a — แดชบอร์ดหอถูกลบ: "/" พาไปหน้าตั้งค่าชั่วคราว จนกว่า B4 จะมีหน้ากรอกออเดอร์
// (docs/feature/bakery/S2a-remove-dorm-business-code.md) — platform admin ไม่มาถึงหน้านี้ (ProtectedLayout redirect ไป /admin ก่อน)
export default async function DashboardPage() {
    redirect("/settings")
}
