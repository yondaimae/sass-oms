"use client"

import Link from "next/link"
import {useRouter} from "next/navigation"
import {t} from "i18next"
import {AlertTriangle, ChefHat} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {Badge} from "@/components/ui/badge"
import {MessageKeyMap} from "@/messages"
import {useRequirePermission} from "@/hooks/useRequirePermission"
import {IResponseProductionSummary} from "@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator"
import {ProductionSummaryList} from "@/components/production/production-summary"
import {isIsoDate} from "@/server/order/domain/services/orderDate.service"

const text = MessageKeyMap.content

const shiftDay = (iso: string, days: number) => {
    const date = new Date(`${iso}T00:00:00.000Z`)
    date.setUTCDate(date.getUTCDate() + days)
    return date.toISOString().slice(0, 10)
}

// "2026-12-24" → "พฤหัสบดีที่ 24 ธันวาคม 2569" (วันตามปฏิทิน ไม่แปลงเขตเวลา)
const longDate = (iso: string) =>
    new Date(`${iso}T00:00:00.000Z`).toLocaleDateString("th-TH", {weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC"})

// B5 — แท็บ "ทำ": เลือกวันส่ง (ลิงก์ ?date= — refresh/แชร์ได้) → ยอดต่อแป้ง/ไส้ของวันนั้น · แถบแดงเลยกำหนด (เฉพาะวันนี้) · อ่านอย่างเดียว
export function ProductionPageClient({summary}: { summary: IResponseProductionSummary | null }) {
    useRequirePermission("view_production")
    const router = useRouter()

    if (!summary) {
        return (
            <Card>
                <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                    <p className="text-sm text-destructive">{t(text.productionLoadError)}</p>
                    <Button variant="outline" onClick={() => router.refresh()}>{t(text.productionRetry)}</Button>
                </CardContent>
            </Card>
        )
    }

    const {date, today, groups, totalBalls, orderCount, overdue} = summary
    const isToday = date === today

    return (
        <>
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-foreground md:text-3xl">{t(text.productionTitle)}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t(text.productionDescription)}</p>
            </div>

            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                    <p className="text-lg font-semibold">{longDate(date)}</p>
                    {isToday && <Badge variant="secondary">{t(text.productionTodayBadge)}</Badge>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/production?date=${shiftDay(date, -1)}`}>{t(text.productionPrevDay)}</Link>
                    </Button>
                    {!isToday && (
                        <Button asChild variant="outline" size="sm">
                            <Link href="/production">{t(text.productionToday)}</Link>
                        </Button>
                    )}
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/production?date=${shiftDay(date, 1)}`}>{t(text.productionNextDay)}</Link>
                    </Button>
                    <Input type="date" aria-label={t(text.productionDate)} className="w-auto" value={date}
                           onChange={(event) => {
                               // ระหว่างพิมพ์ปี browser ส่งค่าอย่าง 0002-12-24 มา — ไปเฉพาะวันที่ครบ (review L2)
                               const value = event.target.value
                               if (isIsoDate(value) && value >= "2000-01-01") router.push(`/production?date=${value}`)
                           }}/>
                </div>
            </div>

            {overdue && (
                <div data-testid="production-overdue" className="mb-6 space-y-3 rounded-xl border border-destructive/50 bg-destructive/10 p-4">
                    <div className="flex items-start gap-2 text-destructive">
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0"/>
                        <div>
                            <p className="font-semibold">{t(text.productionOverdueTitle, {orders: overdue.orderCount})}</p>
                            <p className="text-sm">{t(text.productionOverdueMessage, {balls: overdue.totalBalls})}</p>
                        </div>
                    </div>
                    <ProductionSummaryList groups={overdue.groups} testId="production-overdue-row"/>
                </div>
            )}

            {groups.length === 0 ? (
                <Card>
                    <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                        <ChefHat className="h-10 w-10 text-muted-foreground"/>
                        <p className="text-sm text-muted-foreground">{isToday ? t(text.productionEmptyToday) : t(text.productionEmptyDay)}</p>
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-4">
                    <ProductionSummaryList groups={groups} testId="production-row"/>
                    <p data-testid="production-total" className="text-right text-lg font-semibold">
                        {t(text.productionDayTotal, {balls: totalBalls, orders: orderCount})}
                    </p>
                </div>
            )}
        </>
    )
}
