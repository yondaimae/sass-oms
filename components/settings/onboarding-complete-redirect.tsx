'use client'

import {useEffect, useRef} from "react"
import {useRouter} from "next/navigation"
import {toast} from "sonner"

// ขั้นสุดท้ายของการตั้งค่าเป็นขั้นไหนก็ได้ (6 หน้า) — ดูจาก checklist ที่ layout ส่งมา เปลี่ยนจากยังไม่ครบ → ครบ เมื่อไร
// ก็พาไป Dashboard ทันที; ต้องวางตำแหน่งเดียวกันทั้งสอง branch ของ layout ไม่งั้น ref หายตอนสลับ chrome
// ดู docs/fix/billing/billing-report-and-setup-ux.md
export function OnboardingCompleteRedirect({isSetupComplete}: { isSetupComplete: boolean }) {
    const router = useRouter()
    const wasSetupComplete = useRef(isSetupComplete)

    useEffect(() => {
        if (!wasSetupComplete.current && isSetupComplete) {
            toast.success("ตั้งค่าหอพักครบแล้ว พร้อมใช้งาน")
            router.replace("/")
        }
        wasSetupComplete.current = isSetupComplete
    }, [isSetupComplete, router])

    return null
}
