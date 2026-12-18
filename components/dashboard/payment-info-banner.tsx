"use client"

import Link from "next/link"
import {t} from "i18next"
import {Wallet} from "lucide-react"
import {Button} from "@/components/ui/button"
import {cn} from "@/server/share/libs/helper"
import {MessageKeyMap} from "@/messages"
import {useDashboardProfile} from "./dashboard-profile-context"

// K9-3 — แถบเตือนบนแดชบอร์ดเมื่อหอยังไม่มีช่องทางชำระเงินที่เปิดใช้ (owner decision 5) ไม่บล็อกอะไร ปิดเองไม่ได้ หายเมื่อใส่ช่องทาง
// อ่าน checklist สดที่ app/(dashboard)/layout.tsx อ่านจาก DB ทุก request (ไม่ query เพิ่ม ไม่ cache — 2 replica)
// checklist อ่านไม่ได้ (null) = ไม่แสดง (fail-open) ดู docs/keen/k9-onboarding-skip-payment-plan.md §K9-3
// สีเดียวกับ TONE.amber ของ components/tenant/tenant-notice.tsx
export function PaymentInfoBanner({className}: { className?: string }) {
    const {checklist} = useDashboardProfile()
    if (!checklist || checklist.hasActivePaymentMethod) return null

    return (
        <div
            role="status"
            data-testid="payment-info-banner"
            className={cn(
                "flex flex-col gap-3 rounded-lg border border-l-4 border-amber-300 border-l-amber-500 bg-amber-50 p-4 shadow-sm sm:flex-row sm:items-center",
                "dark:border-amber-500/40 dark:bg-amber-500/10 print:hidden",
                className,
            )}
        >
            <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
                    <Wallet className="h-5 w-5"/>
                </div>
                <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold leading-snug text-amber-800 dark:text-amber-300">
                        {t(MessageKeyMap.content.paymentSetupBannerTitle)}
                    </p>
                    <p className="text-sm leading-relaxed text-amber-900/80 dark:text-amber-100/80">
                        {t(MessageKeyMap.content.paymentSetupBannerMessage)}
                    </p>
                </div>
            </div>
            <Button asChild size="sm" className="shrink-0">
                <Link href="/settings/payment-methods">{t(MessageKeyMap.content.paymentSetupBannerButton)}</Link>
            </Button>
        </div>
    )
}
