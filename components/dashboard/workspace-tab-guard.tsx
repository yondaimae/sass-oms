"use client"

import * as React from "react"
import {RefreshCw} from "lucide-react"

import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {Button} from "@/components/ui/button"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {activeWorkspaceIdAction} from "@/server/auth/infrastructure/actions/activeWorkspaceId.action"
import {subscribeActiveWorkspace} from "./activeWorkspaceChannel"

// workspace ที่ active เก็บใน cookie ตัวเดียวที่ทุก tab ใช้ร่วมกัน และทุก server action อ่านจาก cookie นั้น — tab ที่ยังแสดง workspace เดิมหลังอีก
// tab สลับไปแล้ว ถ้าบันทึกจะลง workspace ใหม่ทั้งที่หน้าจอบอกอีกอัน จึงบล็อกหน้าจนกว่าจะโหลดใหม่
// รู้ได้ 2 ทาง: message จาก tab ที่สลับ (ทันที) และถาม server ตอน tab กลับมาเห็น/ได้ focus (สำรอง) — ตรวจไม่สำเร็จ = ไม่บล็อก
// ดู docs/fix/workspace/multi-tab-workspace-guard.md
export function WorkspaceTabGuard({workSpaceId}: { workSpaceId: string }) {
    const [stale, setStale] = React.useState(false)
    const checking = React.useRef(false)

    React.useEffect(() => {
        const unsubscribe = subscribeActiveWorkspace((activeId) => {
            if (activeId !== workSpaceId) setStale(true)
        })

        const check = async () => {
            if (checking.current) return
            checking.current = true
            try {
                const res = await activeWorkspaceIdAction()
                if (!isResponseError(res) && res.workSpaceId !== workSpaceId) setStale(true)
            } catch {
                // network สะดุด — ไม่ล็อกผู้ใช้ รอบหน้าค่อยตรวจใหม่
            } finally {
                checking.current = false
            }
        }
        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') void check()
        }

        document.addEventListener('visibilitychange', onVisibilityChange)
        window.addEventListener('focus', check)
        return () => {
            unsubscribe()
            document.removeEventListener('visibilitychange', onVisibilityChange)
            window.removeEventListener('focus', check)
        }
    }, [workSpaceId])

    return (
        // controlled + ไม่รับ onOpenChange → Esc/คลิกนอกปิดไม่ได้ — ทางออกเดียวคือโหลดหน้าใหม่
        <AlertDialog open={stale}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>สลับหอพักจากอีกแท็บแล้ว</AlertDialogTitle>
                    <AlertDialogDescription>
                        คุณเปลี่ยนไปใช้หอพักอื่นในอีกแท็บหนึ่ง ข้อมูลในหน้านี้เป็นของหอพักเดิม
                        กรุณาโหลดหน้าใหม่ก่อนทำงานต่อ เพื่อไม่ให้บันทึกข้อมูลผิดหอพัก
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <Button onClick={() => window.location.reload()}>
                        <RefreshCw className="mr-2 h-4 w-4"/>
                        โหลดหน้าใหม่
                    </Button>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
