"use client"

import {redirect} from "next/navigation"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"

// เรียกใน component body ตรงๆ (ไม่ใช่ใน useEffect) — permissions resolve มาจาก server ก่อน render แล้ว
// (app/(dashboard)/layout.tsx) จึงไม่มี "แวบเห็นเนื้อหาก่อนโดนเด้ง" ดู
// docs/feature/users/route-permission-guard.md
export function useRequirePermission(key: string): void {
    const {hasPermission} = useDashboardProfile()
    if (!hasPermission(key)) {
        redirect('/access-denied')
    }
}
