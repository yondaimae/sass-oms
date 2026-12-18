"use client"

import Link from "next/link"
import {usePathname} from "next/navigation"
import {ArrowUpRight, Building2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {cn} from "@/server/share/libs/helper"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"

// ทางลัดไปหน้าจัดการพื้นที่ทำงาน (full-takeover /workspaces นอก dashboard chrome) — วางที่ OnboardingShell เท่านั้น
// เพราะตอน workspace ยังตั้งค่าไม่ครบไม่มี Sidebar จึงไม่มีทางอื่นกลับไปสลับ workspace; ตั้งค่าครบแล้วใช้เมนู
// "พื้นที่ทำงาน" ที่ปักบน Sidebar แทน (K17 ย้ายออกจาก settings layout — docs/feature/settings/k17-payment-methods-mobile.md ข้อ 4)
// แสดงเฉพาะคนที่มี view_workspace — ฝั่ง UI เป็นแค่ UX polish หน้า /workspaces เช็คสิทธิ์ซ้ำฝั่ง server อยู่แล้ว —
// ไม่แสดงในหน้าใบสั่งซื้อ (APP-18) เพราะเป็นเอกสาร ไม่ใช่หน้าตั้งค่า
export function WorkspaceManageLink({className}: { className?: string }) {
    const {hasPermission} = useDashboardProfile()
    const pathname = usePathname()
    if (!hasPermission("view_workspace") || pathname.startsWith("/settings/plan/orders")) return null

    return (
        <div className={cn("flex", className)}>
            <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
                <Link href="/workspaces">
                    <Building2 className="mr-2 h-4 w-4"/>
                    จัดการพื้นที่ทำงานทั้งหมด
                    <ArrowUpRight className="ml-2 h-4 w-4 opacity-70"/>
                </Link>
            </Button>
        </div>
    )
}
