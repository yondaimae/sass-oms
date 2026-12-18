"use client"

import * as React from "react"
import {useRouter} from "next/navigation"
import {CheckCircle2, Loader2, XCircle} from "lucide-react"
import {toast} from "sonner"
import {t} from "i18next"

import {Button} from "@/components/ui/button"
import {MessageKeyMap} from "@/messages"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {verifyEmailAction} from "@/server/auth/infrastructure/actions/verifyEmail.action"
import {ResendVerificationForm} from "@/components/auth/resend-verification-form"

// C1 — ยืนยันเฉพาะเมื่อผู้ใช้กดปุ่ม: ระบบสแกนอีเมลขององค์กร/ผู้ให้บริการเปิดลิงก์ล่วงหน้า ถ้ายืนยันตอนโหลดหน้า token แบบใช้ครั้งเดียวจะถูกใช้
// ก่อนผู้ใช้เปิดจริง — ยืนยันสำเร็จ verifyOtp ตั้ง session แล้ว เข้า dashboard ได้ทันที
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
export function VerifyEmailClient({token}: { token: string }) {
    const router = useRouter()
    const [state, setState] = React.useState<'idle' | 'verifying' | 'failed'>('idle')
    const [errorMessage, setErrorMessage] = React.useState("")
    const inFlight = React.useRef(false)

    const handleVerify = async () => {
        if (inFlight.current) return
        inFlight.current = true
        setState('verifying')
        try {
            const res = await verifyEmailAction(token)
            if (isResponseError(res)) {
                setErrorMessage(t(res.message))
                setState('failed')
                return
            }
            toast.success(t(MessageKeyMap.success.verifyEmail))
            router.push('/')
        } catch {
            setErrorMessage(t(MessageKeyMap.error.common))
            setState('failed')
        } finally {
            inFlight.current = false
        }
    }

    if (state === 'failed') {
        return (
            <div className="space-y-4">
                <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0"/>
                    <span>{errorMessage}</span>
                </div>
                <ResendVerificationForm/>
            </div>
        )
    }

    return (
        <Button className="w-full" onClick={handleVerify} disabled={state === 'verifying'}>
            {state === 'verifying'
                ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                : <CheckCircle2 className="mr-2 h-4 w-4"/>}
            ยืนยันอีเมล
        </Button>
    )
}
