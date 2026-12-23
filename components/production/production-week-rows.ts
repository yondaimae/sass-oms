import {ProductionDaySummary} from "@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator"

// B7 รอบ 4/6 — จัดแถวที่จะแสดง (display only — server ยังคืน 7 วันเสมอ)
// มีค้าง = แถวทำงาน (วันที่ผ่านมาแล้ว = เลยกำหนด) · ไม่มีค้างแต่มีเสร็จแล้ว = แถว "เสร็จแล้ว" ของตัวเอง (ไม่รวม)
// วันนี้ที่ว่าง = แถวของตัวเองเสมอ · วันว่างติดกัน ≥ 2 วัน = แถวรวม · อดีตกับอนาคตไม่รวมกัน
export type ProductionWeekRow =
    | { kind: "working"; day: ProductionDaySummary; overdue: boolean }
    | { kind: "done"; day: ProductionDaySummary }
    | { kind: "today-empty"; day: ProductionDaySummary }
    | { kind: "empty"; from: string; to: string; days: number; past: boolean }

export function groupWeekRows(days: ProductionDaySummary[], today: string): ProductionWeekRow[] {
    const rows: ProductionWeekRow[] = []
    let run: ProductionDaySummary[] = []
    const flush = () => {
        if (run.length > 0) rows.push({kind: "empty", from: run[0].date, to: run[run.length - 1].date, days: run.length, past: run[0].date < today})
        run = []
    }
    for (const day of days) {
        if (day.orderCount > 0) {
            flush()
            rows.push({kind: "working", day, overdue: day.date < today})
        } else if (day.doneOrderCount > 0) {
            flush()
            rows.push({kind: "done", day})
        } else if (day.date === today) {
            flush()
            rows.push({kind: "today-empty", day})
        } else {
            if (run.length > 0 && (run[0].date < today) !== (day.date < today)) flush()
            run.push(day)
        }
    }
    flush()
    return rows
}

// แถวที่เปิดตั้งต้น: วัน ?date= ถ้ามีค้าง → วันแรกตั้งแต่วันนี้ที่มีค้าง → วันแรกที่มีค้าง → ไม่เปิด
export function initialOpenDay(days: ProductionDaySummary[], date: string, today: string): string | null {
    const pending = days.filter((day) => day.orderCount > 0)
    return (pending.find((day) => day.date === date) ?? pending.find((day) => day.date >= today) ?? pending[0])?.date ?? null
}
