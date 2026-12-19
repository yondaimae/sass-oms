'use client'

import {useEffect, useRef} from "react"
import {useRouter} from "next/navigation"
import {toast} from "sonner"

// ดูจาก checklist ที่ layout ส่งมา เปลี่ยนจากยังไม่ครบ → ครบ เมื่อไรก็พาไปหน้าถัดไปทันที; ต้องวางตำแหน่งเดียวกันทั้งสอง branch
// ของ layout ไม่งั้น ref หายตอนสลับ chrome ดู docs/fix/billing/billing-report-and-setup-ux.md
// S2a L2 — ปลายทาง (completeHref) คือหน้าตั้งค่าที่ role เปิดได้ตามกติกาเดียวกับ /settings (settingsHomeFor) ไม่ใช่ "/" ที่เด้งกลับหน้าเดิม
export function OnboardingCompleteRedirect({isSetupComplete, completeHref}: { isSetupComplete: boolean; completeHref: string }) {
    const router = useRouter()
    const wasSetupComplete = useRef(isSetupComplete)

    useEffect(() => {
        if (!wasSetupComplete.current && isSetupComplete) {
            toast.success("ตั้งค่าหอพักครบแล้ว พร้อมใช้งาน")
            router.replace(completeHref)
        }
        wasSetupComplete.current = isSetupComplete
    }, [isSetupComplete, completeHref, router])

    return null
}
