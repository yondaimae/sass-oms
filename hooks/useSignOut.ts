"use client"

import {useState} from "react"
import {toast} from "sonner"
import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {ResponseError} from "@/server/share/dto/share.dto"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {SIGNED_OUT_URL} from "@/server/share/libs/signedOut"

// ออกจากระบบแล้วโหลดหน้าใหม่ทั้งหน้า (ไม่ใช่ router.push) — ทิ้ง Router Cache ของ Next ที่ถือข้อมูลหน้าเดิม (ชื่อผู้เช่า/บิล/บัญชี) ไม่ให้
// คนถัดไปบนเครื่องที่ใช้ร่วมกันกด Back แล้วเห็น; replace = หน้าที่มีข้อมูลไม่เหลือใน history
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
export function useSignOut(action: () => Promise<void | ResponseError>) {
    const [isSigningOut, setIsSigningOut] = useState(false)

    const signOut = async () => {
        setIsSigningOut(true)
        try {
            const res = await action()
            // ออกไม่สำเร็จ = session ยังอยู่ — แจ้ง error แล้วอยู่หน้าเดิม
            if (isResponseError(res)) {
                toast.error(t(res.message))
                setIsSigningOut(false)
                return
            }
            window.location.replace(SIGNED_OUT_URL)
        } catch {
            toast.error(t(MessageKeyMap.error.common))
            setIsSigningOut(false)
        }
    }

    return {isSigningOut, signOut}
}
