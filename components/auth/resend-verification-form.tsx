"use client"

import * as React from "react"
import {Loader2, MailCheck} from "lucide-react"
import {toast} from "sonner"
import {t} from "i18next"

import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {MessageKeyMap} from "@/messages"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {verificationEmailResendAction} from "@/server/auth/infrastructure/actions/verificationEmailResend.action"

// C1 — ส่งอีเมลยืนยันการสมัครอีกครั้ง ใช้ในหน้าเช็คอีเมล, ลิงก์ยืนยันหมดอายุ และ sign-in ก่อนยืนยัน
// ข้อความสำเร็จเป็นกลางเสมอ (ไม่บอกว่ามีบัญชีหรือยืนยันแล้ว) ดู docs/feature/auth/email-confirmation-and-trial-block.md
export function ResendVerificationForm({defaultEmail = ""}: { defaultEmail?: string }) {
    const [email, setEmail] = React.useState(defaultEmail)
    const [isSending, setIsSending] = React.useState(false)

    const handleResend = async (event: React.FormEvent) => {
        event.preventDefault()
        if (!email || isSending) return
        setIsSending(true)
        try {
            const res = await verificationEmailResendAction({email})
            if (isResponseError(res)) {
                toast.error(t(res.message))
                return
            }
            toast.success(t(MessageKeyMap.success.verificationEmailResent))
        } catch {
            toast.error(t(MessageKeyMap.error.common))
        } finally {
            setIsSending(false)
        }
    }

    return (
        <form onSubmit={handleResend} className="space-y-3">
            {!defaultEmail && (
                <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="อีเมลที่ใช้สมัคร"
                    autoComplete="email"
                    required
                />
            )}
            <Button type="submit" variant="outline" className="w-full" disabled={isSending || !email}>
                {isSending ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <MailCheck className="mr-2 h-4 w-4"/>}
                ส่งอีเมลยืนยันอีกครั้ง
            </Button>
        </form>
    )
}
