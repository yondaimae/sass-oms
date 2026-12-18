"use client"

import Link from "next/link"
import {usePathname} from "next/navigation"
import {AlertTriangle, Clock} from "lucide-react"
import {Button} from "@/components/ui/button"
import {cn} from "@/server/share/libs/helper"
import type {TenantNotice as TenantNoticeData} from "@/server/tenant/domain/services/tenantStatusEvaluation.service"

interface TenantNoticeProps {
    notice: TenantNoticeData
    canPurchasePlan: boolean
    className?: string
}

const PLAN_PAGE = "/settings/plan"

// สีแยกตามระดับความรุนแรง: หมดอายุ = แดง (บล็อก mutation แล้ว), ช่วงผ่อนผัน = ส้ม (ใกล้ถูกบล็อก),
// trial/แผนใกล้หมด = เหลืองอำพัน (เตือนล่วงหน้า) — พื้นหลังอ่อน + เส้นขอบซ้ายหนา + วงกลมไอคอนสีเข้ม
// ให้เห็นชัดโดยไม่กลบเนื้อหาหน้า
const TONE = {
    red: {
        box: "border-destructive/30 border-l-destructive bg-destructive/10",
        icon: "bg-destructive text-destructive-foreground",
        title: "text-destructive",
        body: "text-foreground/80",
    },
    orange: {
        box: "border-orange-300 border-l-orange-500 bg-orange-50 dark:border-orange-500/40 dark:bg-orange-500/10",
        icon: "bg-orange-500 text-white",
        title: "text-orange-800 dark:text-orange-300",
        body: "text-orange-900/80 dark:text-orange-100/80",
    },
    amber: {
        box: "border-amber-300 border-l-amber-500 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10",
        icon: "bg-amber-500 text-white",
        title: "text-amber-800 dark:text-amber-300",
        body: "text-amber-900/80 dark:text-amber-100/80",
    },
} as const

// K13 — ยังลบห้อง หอ หรือผู้ใช้ได้หลังหมดอายุ (ลดให้อยู่ในโควตาก่อนซื้อแผน) docs/fix/tenant/k13-renew-over-quota.md
const BLOCKED_HINT = "หลังจากนั้นจะเพิ่ม/แก้ไขข้อมูลไม่ได้ (ยังดูข้อมูลและลบห้อง หอ หรือผู้ใช้ได้)"

function describeNotice(notice: NonNullable<TenantNoticeData>) {
    switch (notice.type) {
        case "EXPIRED":
            return {
                tone: TONE.red, Icon: AlertTriangle, action: "ต่ออายุแผน",
                title: "แผนการใช้งานหมดอายุแล้ว",
                message: "คุณยังดูข้อมูลและลบห้อง หอ หรือผู้ใช้ได้ แต่เพิ่ม/แก้ไขข้อมูลไม่ได้จนกว่าจะต่ออายุแผน",
            }
        case "PAST_DUE":
            return {
                tone: TONE.orange, Icon: AlertTriangle, action: "ต่ออายุแผน",
                title: "แผนการใช้งานสิ้นสุดแล้ว",
                message: `อยู่ในช่วงผ่อนผัน ใช้งานได้ต่ออีก ${notice.graceDaysLeft} วัน ${BLOCKED_HINT}`,
            }
        case "PLAN_ENDING":
            return {
                tone: TONE.amber, Icon: Clock, action: "ต่ออายุแผน",
                title: "แผนการใช้งานใกล้สิ้นสุด",
                message: `แผนการใช้งานจะสิ้นสุดในอีก ${notice.daysLeft} วัน ต่ออายุก่อนเพื่อไม่ให้การใช้งานสะดุด`,
            }
        case "TRIAL_ENDING":
            return {
                tone: TONE.amber, Icon: Clock, action: "เลือกแผนการใช้งาน",
                title: "ช่วงทดลองใช้งานใกล้หมดอายุ",
                message: `ทดลองใช้งานเหลืออีก ${notice.daysLeft} วัน ${BLOCKED_HINT}`,
            }
    }
}

// banner แจ้งสถานะแผนของ tenant — หมดอายุแล้ว (mutation ถูก app-wide gate บล็อก), ช่วงผ่อนผัน, และใกล้หมดอายุ
// ดู docs/feature/tenant/expired-notice-banner.md และ docs/feature/tenant/paid-plan-expiry.md
export function TenantNotice({notice, canPurchasePlan, className}: TenantNoticeProps) {
    const pathname = usePathname()
    if (!notice) return null

    const {tone, Icon, action, title, message} = describeNotice(notice)
    const showPlanLink = canPurchasePlan && pathname !== PLAN_PAGE
    const isExpired = notice.type === "EXPIRED"

    return (
        <div data-testid="tenant-notice" data-notice-type={notice.type} className={cn("print:hidden", className)}>
            <div
                role="alert"
                className={cn(
                    "flex flex-col gap-3 rounded-lg border border-l-4 p-4 shadow-sm sm:flex-row sm:items-center",
                    tone.box,
                )}
            >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", tone.icon)}>
                        <Icon className="h-5 w-5"/>
                    </div>
                    <div className="min-w-0 space-y-0.5">
                        <p className={cn("font-semibold leading-snug", tone.title)}>{title}</p>
                        <p className={cn("text-sm leading-relaxed", tone.body)}>{message}</p>
                        {!canPurchasePlan && (
                            <p className={cn("text-sm font-medium", tone.title)}>
                                กรุณาติดต่อเจ้าของหอพักเพื่อ{action}
                            </p>
                        )}
                    </div>
                </div>
                {showPlanLink && (
                    <Button asChild size="sm" variant={isExpired ? "destructive" : "default"} className="shrink-0">
                        <Link href={PLAN_PAGE}>{action}</Link>
                    </Button>
                )}
            </div>
        </div>
    )
}
