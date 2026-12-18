'use client'

import {useRequirePermission} from "@/hooks/useRequirePermission"

// ครอบทั้ง /billing, /billing/report, /billing/audit-log — ต่างจาก Rooms/Meter ที่มีแค่หน้าเดียวเลยเรียก
// useRequirePermission ใน page.tsx ตรงๆ ได้ Billing menu group มี 3 หน้าที่ต้องการ permission เดียวกัน
// (view_billing) จึง guard รวมที่ layout แทนการเรียกซ้ำ 3 ที่ — ดู
// docs/feature/billing/dynamic-menu-and-permission.md
export default function BillingLayout({children}: { children: React.ReactNode }) {
    useRequirePermission('view_billing')
    return <>{children}</>
}
