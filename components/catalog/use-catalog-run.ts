"use client"

import {useState} from "react"
import {toast} from "sonner"
import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {handleActionResponse} from "@/server/share/libs/handleActionResponse"

// B3 — ปุ่มบนการ์ดแพ็ก/สูตร (เปิด/ปิด · เลื่อน · ลบ): เรียก action แล้วโหลดหน้าใหม่ · toast เฉพาะ error หรือเมื่อส่งข้อความสำเร็จมา
// action reject (เน็ตหลุด) ต้องมีข้อความ — แบบเดียวกับ ProductCard (B2 review M1)
export function useCatalogRun(onChanged: () => void) {
    const [busy, setBusy] = useState(false)
    const run = async (call: () => Promise<unknown>, successMessage?: string) => {
        setBusy(true)
        try {
            const response = await call()
            handleActionResponse(response as never, onChanged, successMessage, undefined, successMessage !== undefined)
        } catch {
            toast.error(t(MessageKeyMap.error.common))
        } finally {
            setBusy(false)
        }
    }
    return {busy, run}
}
