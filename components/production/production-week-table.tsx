"use client"

import {useState} from "react"
import {t} from "i18next"
import {ChevronDown} from "lucide-react"
import {cn} from "@/server/share/libs/helper"
import {MessageKeyMap} from "@/messages"
import {IResponseProductionSummary, ProductionDaySummary} from "@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator"
import {ProductionDough, ProductionGroup} from "@/server/order/domain/services/productionSummary.service"
import {dayOfMonth, longDate, shortWeekday} from "@/components/production/production-date"
import {groupWeekRows, initialOpenDay} from "@/components/production/production-week-rows"

const text = MessageKeyMap.content
const MIN_DOUGH_COLUMNS = 2
const MAX_DOUGH_COLUMNS = 3
const WEEK_KEY = "week"

// B7 รอบ 2–6 — ตารางแถว = วันส่ง (สัปดาห์จันทร์–อาทิตย์ · วันที่ผ่านมาแล้วที่ยังค้าง = เลยกำหนด · ออเดอร์เสร็จแล้วแสดงอย่างเดียว) · คอลัมน์ = แป้งของร้านจาก Product (แสดงเมื่อมี 2–3 แป้ง) · วันว่างติดกันรวมเป็นแถวเดียว (display only) · กดแถวกางไส้ใต้แถว (state ฝั่ง client ไม่ navigate)
// โครง: แถว = <button> ที่จัด grid ด้วย <span> (tr เป็นปุ่มไม่ได้ · ไม่มี interactive ซ้อน/ตารางซ้อน) · พื้นที่กาง = <div hidden>
// ตัวเลขเป็นข้อความธรรมดา ไม่ใช้ locale formatting (กัน hydration mismatch) · ไม่ใช้ tabular-nums (ตัวเลข tabular ของ Satoshi บาง/เหลี่ยม)
export function ProductionWeekTable({days, week, doughs: shopDoughs, date, today}: {
    days: ProductionDaySummary[]
    week: IResponseProductionSummary["week"]
    doughs: ProductionDough[] // B7 รอบ 5 — แป้งของร้าน (ตาราง Product) ไม่ใช่เฉพาะแป้งที่มีออเดอร์
    date: string
    today: string
}) {
    // เปิดตั้งต้น: วัน ?date= ถ้ามีค้าง → วันแรกตั้งแต่วันนี้ที่มีค้าง → วันแรกที่มีค้าง (parent ใส่ key ให้รีเซ็ตเมื่อหน้าต่าง/วันเปลี่ยน)
    const [open, setOpen] = useState<Set<string>>(() => {
        const initial = initialOpenDay(days, date, today)
        return new Set(initial ? [initial] : [])
    })
    const toggle = (key: string) => setOpen((current) => {
        const next = new Set(current)
        if (!next.delete(key)) next.add(key)
        return next
    })

    const showDoughs = shopDoughs.length >= MIN_DOUGH_COLUMNS && shopDoughs.length <= MAX_DOUGH_COLUMNS
    const doughs = showDoughs ? shopDoughs : []
    // วันส่ง | แป้ง… | รวม | ลูกศร — คอลัมน์รวมกว้างคงที่ทุกแถว (หัวตารางกับแถวชิดขวาตรงกัน) · ทุกแถวมีแถบซ้าย 6px (หัว/แถวว่างใช้แถบโปร่งใส/สีเดียวกับพื้น)
    const template = doughs.length > 0
        ? `minmax(64px,1.4fr) ${doughs.map(() => "minmax(0,1fr)").join(" ")} 4.5rem 20px`
        : "minmax(0,1fr) 4.5rem 20px"
    const rowClass = "grid w-full items-center gap-x-1.5 gap-y-0 px-3 text-left"
    const focusClass = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    const doughBalls = (groups: ProductionGroup[], productId: string) => groups.find((group) => group.productId === productId)?.totalBalls ?? 0
    const dayLabel = (iso: string) => `${shortWeekday(iso)} ${dayOfMonth(iso)}`
    const todayBadge = (
        <span className="shrink-0 rounded-full bg-production-today-bar px-2 text-xs font-medium text-production-today-badge-fg">{t(text.productionTodayBadge)}</span>
    )
    const overdueBadge = (
        <span className="shrink-0 rounded-full bg-production-overdue-bar px-2 text-xs font-medium text-production-overdue-badge-fg">{t(text.productionOverdueBadge)}</span>
    )
    // บรรทัดที่สองของแถววัน/รวมสัปดาห์: มีเสร็จแล้ว → "เหลือ x แพ็ก · เสร็จแล้ว y" · ไม่มี → "x แพ็ก" · ไม่มีอะไร → ไม่แสดง
    const packText = (packCount: number, doneOrderCount: number, donePackCount: number) => {
        if (doneOrderCount > 0) return t(text.productionPacksWithDone, {packs: packCount, done: donePackCount})
        return packCount > 0 ? t(text.productionPacks, {packs: packCount}) : null
    }
    const weekSub = packText(week.packCount, week.doneOrderCount, week.donePackCount)
    const emptyRowClass = "flex h-10 items-center justify-between gap-2 border-b border-l-[6px] border-b-production-line px-3 text-sm"

    const cells = (groups: ProductionGroup[], totalBalls: number, strong: boolean) => (
        <>
            {doughs.map((dough) => {
                const balls = doughBalls(groups, dough.productId)
                return (
                    <span key={dough.productId} data-testid={`production-cell-${dough.productId}`}
                          className={cn("text-right text-base font-semibold", balls === 0 && !strong && "text-production-sub")}>
                        {balls === 0 ? t(text.productionWeekEmptyCell) : balls}
                    </span>
                )
            })}
            <span data-testid="production-row-total"
                  className={cn("text-right text-2xl font-semibold", !strong && "text-production-number")}>{totalBalls}</span>
        </>
    )

    // วันที่ผ่านมาแล้วที่ยังค้าง = สีเลยกำหนด (ปิด/เปิดพื้นเดียวกัน) · วันนี้ = สีวันนี้ · อนาคต = card / day-open
    const renderWorkingDay = (day: ProductionDaySummary, overdue: boolean) => {
        const isToday = day.date === today
        const isOpen = open.has(day.date)
        const detailId = `production-detail-${day.date}`
        const bar = overdue ? "border-production-overdue-bar" : isToday ? "border-production-today-bar" : "border-production-day-bar"
        const fixedBg = overdue ? "bg-production-overdue" : isToday ? "bg-production-today" : null
        const sub = packText(day.packCount, day.doneOrderCount, day.donePackCount)
        const ariaLabel = [
            t(text.productionWeekDayLabel, {date: longDate(day.date), balls: day.totalBalls, packs: day.packCount, orders: day.orderCount}),
            overdue ? t(text.productionOverdueBadge) : null,
            day.doneOrderCount > 0 ? t(text.productionDayAriaDone, {done: day.doneOrderCount}) : null,
        ].filter(Boolean).join(" ")
        return (
            <div key={day.date}
                 className={cn("border-l-[6px]", bar,
                     isOpen ? cn("border-y-2", fixedBg ?? "bg-production-day-open")
                         : cn("border-b border-b-production-line", fixedBg ?? "bg-card"))}>
                <button type="button" data-testid={`production-day-${day.date}`} aria-expanded={isOpen} aria-controls={detailId}
                        aria-label={ariaLabel}
                        onClick={() => toggle(day.date)}
                        className={cn(rowClass, "min-h-14 bg-transparent py-2 hover:bg-foreground/5", focusClass)}
                        style={{gridTemplateColumns: template}}>
                    {/* บรรทัด 1: ชื่อวัน | แป้ง… | รวม | ลูกศร · บรรทัด 2 (รอบ 7): ป้ายเลยกำหนด + ข้อความแพ็ก เต็มความกว้าง */}
                    <span data-testid="production-row-label"
                          className="flex items-center gap-x-2 whitespace-nowrap text-[17px] font-medium text-foreground">{dayLabel(day.date)}{isToday && todayBadge}</span>
                    {cells(day.groups, day.totalBalls, false)}
                    <ChevronDown aria-hidden className={cn("h-5 w-5 text-production-sub transition-transform", isOpen && "rotate-180")}/>
                    {(overdue || sub) && (
                        <span data-testid="production-row-sub" className="col-span-full flex items-center gap-x-2 text-left text-sm text-production-sub">
                            {overdue && overdueBadge}{sub && <span>{sub}</span>}
                        </span>
                    )}
                </button>
                <div id={detailId} data-testid={detailId} hidden={!isOpen} className="px-3 pb-3">
                    <Breakdown groups={day.groups}/>
                </div>
            </div>
        )
    }

    return (
        <div data-testid="production-table" role="group" aria-label={t(text.productionWeekNav)}
             className="max-w-[560px] overflow-hidden rounded-xl border border-production-line bg-card text-card-foreground">
            <div className={cn(rowClass, "items-end border-l-[6px] border-production-strong bg-production-strong py-2 text-[13px] font-medium text-production-strong-fg")}
                 style={{gridTemplateColumns: template}}>
                <span>{t(text.productionDate)}</span>
                {doughs.map((dough) => (
                    <span key={dough.productId} data-testid="production-dough-header" title={dough.name}
                          className="line-clamp-2 break-words text-right text-xs leading-tight sm:text-[13px]">{dough.name}</span>
                ))}
                <span className="text-right">{t(text.productionTotalColumn)}</span>
                <span/>
            </div>

            {groupWeekRows(days, today).map((row) => {
                if (row.kind === "working") return renderWorkingDay(row.day, row.overdue)
                if (row.kind === "done") {
                    // ไม่มีค้างแต่มีเสร็จแล้ว: แถวบาง ไม่กาง ไม่รวมกับวันว่าง · วันนี้คงสี/ป้าย
                    const isToday = row.day.date === today
                    return (
                        <div key={row.day.date} data-testid={`production-day-${row.day.date}`}
                             className={cn(emptyRowClass, isToday ? "border-l-production-today-bar bg-production-today" : "border-l-transparent bg-card")}>
                            <span className="flex items-center gap-2 text-foreground">{dayLabel(row.day.date)}{isToday && todayBadge}</span>
                            <span className="font-medium text-production-number">{t(text.productionDoneDay, {packs: row.day.donePackCount})}</span>
                        </div>
                    )
                }
                if (row.kind === "today-empty") {
                    // วันนี้ไม่ถูกรวมเสมอ: สีวันนี้ + ป้าย แต่ยังบาง
                    return (
                        <div key={row.day.date} data-testid={`production-day-${row.day.date}`}
                             className={cn(emptyRowClass, "border-l-production-today-bar bg-production-today text-production-sub")}>
                            <span className="flex items-center gap-2">{dayLabel(row.day.date)}{todayBadge}</span>
                            <span>{t(text.productionDayEmpty)}</span>
                        </div>
                    )
                }
                const single = row.days === 1
                return (
                    <div key={row.from} data-testid={single ? `production-day-${row.from}` : `production-empty-${row.from}_${row.to}`}
                         className={cn(emptyRowClass, "border-l-transparent bg-card text-production-empty-fg")}>
                        <span>{single ? dayLabel(row.from) : t(text.productionEmptyRange, {from: dayLabel(row.from), to: dayLabel(row.to)})}</span>
                        <span>{single ? t(text.productionDayEmpty) : t(text.productionEmptyDays, {days: row.days})}</span>
                    </div>
                )
            })}

            {week.orderCount === 0 ? (
                // ไม่มีค้างแต่มีเสร็จแล้ว ≠ ไม่มีออเดอร์
                <p data-testid="production-week-empty" className="border-l-[6px] border-production-empty-bar bg-production-empty px-3 py-3 text-sm text-production-empty-fg">
                    {week.doneOrderCount > 0 ? t(text.productionWeekAllDone) : t(text.productionWeekEmpty)}
                </p>
            ) : (
                <div className="border-l-[6px] border-production-strong bg-production-strong text-production-strong-fg">
                    <button type="button" data-testid="production-week-row" aria-expanded={open.has(WEEK_KEY)} aria-controls="production-week-detail"
                            onClick={() => toggle(WEEK_KEY)}
                            className={cn(rowClass, "min-h-14 bg-transparent py-2 font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-production-strong-fg")}
                            style={{gridTemplateColumns: template}}>
                        {/* ต่ำกว่า sm ใช้ 16px ให้พอคอลัมน์วันโดยไม่ชนตัวเลขแป้ง */}
                        <span data-testid="production-row-label" className="whitespace-nowrap text-base sm:text-[17px]">{t(text.productionWeekLabel)}</span>
                        {cells(week.groups, week.totalBalls, true)}
                        <ChevronDown aria-hidden className={cn("h-5 w-5 transition-transform", open.has(WEEK_KEY) && "rotate-180")}/>
                        {weekSub && <span data-testid="production-row-sub" className="col-span-full text-left text-sm font-normal text-production-strong-sub">{weekSub}</span>}
                    </button>
                    <div id="production-week-detail" data-testid="production-week-detail" hidden={!open.has(WEEK_KEY)} className="px-3 pb-3">
                        <Breakdown groups={week.groups}/>
                    </div>
                </div>
            )}
        </div>
    )
}

// การ์ดแป้งสีขาววางบนสีของบล็อก: หัว = ชื่อแป้ง + ตัวเลข/หน่วย · แถวไส้ ตัวเลข/หน่วย (แป้งไม่มีไส้ = "—") · 2 คอลัมน์ตั้งแต่ sm เมื่อมี ≥ 2 แป้ง
function Breakdown({groups}: { groups: ProductionGroup[] }) {
    return (
        <div className={cn("grid grid-cols-1 gap-3", groups.length >= 2 && "sm:grid-cols-2")}>
            {groups.map((group) => (
                <div key={group.productId} className="rounded-lg bg-card p-3 text-card-foreground">
                    <p className="flex items-baseline justify-between gap-2 pb-1 font-medium text-production-number">
                        <span className="min-w-0 truncate">{group.productName}</span>
                        <Balls balls={group.totalBalls}/>
                    </p>
                    <ul className="divide-y divide-production-line">
                        {group.items.map((item) => (
                            <li key={item.productAttributeId ?? ""} className="flex items-baseline justify-between gap-2 py-1.5 text-[15px]">
                                <span className="min-w-0 truncate">{item.attributeName ?? t(text.productionNoAttribute)}</span>
                                <Balls balls={item.ballCount}/>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </div>
    )
}

// ตัวเลข (semibold) กับหน่วย "ลูก" (13px ปกติ สีรอง) แยก span — ไม่ใส่ HTML ในข้อความแปล
function Balls({balls}: { balls: number }) {
    return (
        <span className="shrink-0 whitespace-nowrap">
            <span className="font-semibold">{balls}</span>{" "}
            <span className="text-[13px] font-normal text-production-sub">{t(text.productionBallUnit)}</span>
        </span>
    )
}
