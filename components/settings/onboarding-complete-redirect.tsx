'use client'

import {useEffect, useRef} from "react"
import {usePathname, useRouter} from "next/navigation"
import {toast} from "sonner"

// ดูจาก checklist ที่ layout ส่งมา เปลี่ยนจากยังไม่ครบ → ครบ เมื่อไรก็พาไปหน้าถัดไปทันที; ต้องวางตำแหน่งเดียวกันทั้งสอง branch
// ของ layout ไม่งั้น ref หายตอนสลับ chrome ดู docs/fix/billing/billing-report-and-setup-ux.md
// S2a L2 — ปลายทาง (completeHref) คือหน้าตั้งค่าที่ role เปิดได้ตามกติกาเดียวกับ /settings (settingsHomeFor) ไม่ใช่ "/" ที่เด้งกลับหน้าเดิม
// B2 มติข้อ 4 — ครบตอนอยู่หน้า /settings/* อยู่แล้ว (เช่นเพิ่งเพิ่มแป้งแรก ต้องเพิ่มไส้ต่อ) → แสดงข้อความแล้วอยู่หน้าเดิม · layout สลับ chrome เอง
export function OnboardingCompleteRedirect({isSetupComplete, completeHref}: { isSetupComplete: boolean; completeHref: string }) {
    const router = useRouter()
    const pathname = usePathname()
    const wasSetupComplete = useRef(isSetupComplete)

    useEffect(() => {
        if (!wasSetupComplete.current && isSetupComplete) {
            toast.success("ตั้งค่าร้านครบแล้ว พร้อมใช้งาน")
            if (!pathname?.startsWith("/settings/")) router.replace(completeHref)
        }
        wasSetupComplete.current = isSetupComplete
    }, [isSetupComplete, completeHref, router, pathname])

    return null
}
