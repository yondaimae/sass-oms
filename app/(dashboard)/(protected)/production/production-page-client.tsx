"use client"

import Link from "next/link"
import {useRouter} from "next/navigation"
import {t} from "i18next"
import {AlertTriangle} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {MessageKeyMap} from "@/messages"
import {useRequirePermission} from "@/hooks/useRequirePermission"
import {IResponseProductionSummary} from "@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator"
import {ProductionSummaryList} from "@/components/production/production-summary"
import {ProductionWeekTable} from "@/components/production/production-week-table"
import {ProductionRangeCalculator} from "@/components/production/production-range-calculator"
import {rangeLabel} from "@/components/production/production-date"
import {addDaysToIso} from "@/server/order/domain/services/orderDate.service"

const text = MessageKeyMap.content

// B5/B7 — แท็บ "ทำ": ตาราง 7 วัน (แถว = วันส่ง, คอลัมน์ = แป้ง) กดแถวกางไส้ · ‹ › เลื่อนทีละ 7 วัน (?date= — refresh/แชร์ได้) · แถบแดงค้างจากสัปดาห์ก่อน (สัปดาห์ที่มีวันนี้) · อ่านอย่างเดียว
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

    const {date, today, window: weekWindow, doughs, days, week, later, overdue} = summary
    // B7 รอบ 6 — หน้าต่าง = สัปดาห์จันทร์–อาทิตย์: มีวันนี้เมื่อ from <= today <= to
    const hasToday = weekWindow.from <= today && today <= weekWindow.to

    return (
        <>
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-foreground md:text-3xl">{t(text.productionTitle)}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t(text.productionDescription)}</p>
            </div>

            {/* B8 — คำนวณยอดตามช่วงวันส่ง (ผลอยู่ใน state ของ component — เลื่อนสัปดาห์แล้วยังอยู่) */}
            <ProductionRangeCalculator today={today}/>

            <div className="mb-4 flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="icon">
                    <Link href={`/production?date=${addDaysToIso(weekWindow.from, -7)}`} aria-label={t(text.productionPrevWeekLabel)}>{t(text.productionPrevWeek)}</Link>
                </Button>
                <p data-testid="production-range" className="min-w-0 px-1 text-base font-semibold">{rangeLabel(weekWindow.from, weekWindow.to)}</p>
                <Button asChild variant="outline" size="icon">
                    <Link href={`/production?date=${addDaysToIso(weekWindow.from, 7)}`} aria-label={t(text.productionNextWeekLabel)}>{t(text.productionNextWeek)}</Link>
                </Button>
                {!hasToday && (
                    <Button asChild variant="outline" size="sm">
                        <Link href="/production">{t(text.productionToday)}</Link>
                    </Button>
                )}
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

            <ProductionWeekTable key={`${weekWindow.from}|${date}`} days={days} week={week} doughs={doughs} date={date} today={today}/>

            {later && (
                <p data-testid="production-week-later" className="mt-3 text-sm text-muted-foreground">
                    {t(text.productionWeekLater, {orders: later.orderCount, balls: later.totalBalls})}
                </p>
            )}
        </>
    )
}
