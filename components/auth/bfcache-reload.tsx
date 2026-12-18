"use client"

import {useEffect} from "react"

// browser บางตัว (เช่น Safari บางรุ่น) ยัง restore หน้า no-store จาก back/forward cache — โหลดใหม่ให้ server + proxy ตัดสินว่ายัง login อยู่ไหม
// (ไม่มี session = /signin) กันคนถัดไปบนเครื่องที่ใช้ร่วมกันกด Back แล้วเห็นข้อมูลของคนก่อน
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
export function BfcacheReload() {
    useEffect(() => {
        const onPageShow = (event: PageTransitionEvent) => {
            if (event.persisted) window.location.reload()
        }
        window.addEventListener("pageshow", onPageShow)
        return () => window.removeEventListener("pageshow", onPageShow)
    }, [])

    return null
}
