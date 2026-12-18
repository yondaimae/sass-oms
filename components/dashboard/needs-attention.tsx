import Link from "next/link"
import {AlertCircle, FilePlus, Gauge, LucideIcon, Send} from "lucide-react"
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card"
import {Button} from "@/components/ui/button"
import {AttentionItemType, IResponseAttentionItem} from "@/server/billing/applications/dto/dashboardAttention.dto"
import {formatCurrency, monthOptions} from "@/app/(dashboard)/(protected)/billing/components/billing.types"

interface AttentionView {
    title: string
    detail?: string
    actionLabel: string
    href: string
    icon: LucideIcon
    iconBg: string
    iconColor: string
}

const toView = (item: IResponseAttentionItem): AttentionView => {
    const views: Record<AttentionItemType, () => AttentionView> = {
        OVERDUE_INVOICES: () => ({
            title: `บิลเลยกำหนดชำระ ${item.count} ห้อง`,
            detail: `รวม ${formatCurrency(item.amount ?? 0)} บาท`,
            actionLabel: "ดูบิล",
            href: "/billing",
            icon: AlertCircle,
            iconBg: "bg-destructive/10",
            iconColor: "text-destructive",
        }),
        METER_MISSING: () => ({
            title: `ยังไม่ได้จดมิเตอร์ ${item.count} ห้อง`,
            actionLabel: "จดมิเตอร์",
            href: "/meter-record",
            icon: Gauge,
            iconBg: "bg-[var(--accent-yellow-light)]",
            iconColor: "text-[var(--accent-yellow)]",
        }),
        CYCLE_NOT_GENERATED: () => ({
            // 1 พ.ย. อาจเตือนเรื่องรอบ ต.ค. — ระบุเดือนแทน "รอบเดือนนี้" ดู docs/fix/billing/record-and-bill-after-cutoff.md
            title: item.cycleMonth && item.cycleYear
                ? `ยังไม่ได้ออกบิลรอบ ${monthOptions.find((m) => m.value === item.cycleMonth)?.shortLabel ?? item.cycleMonth} ${item.cycleYear}`
                : "ยังไม่ได้ออกบิลรอบเดือนนี้",
            actionLabel: "ออกบิล",
            href: "/billing",
            icon: FilePlus,
            iconBg: "bg-[var(--accent-yellow-light)]",
            iconColor: "text-[var(--accent-yellow)]",
        }),
        DRAFT_INVOICES: () => ({
            title: `บิลยังไม่ได้ส่ง ${item.count} ห้อง`,
            actionLabel: "ส่งบิล",
            href: "/billing",
            icon: Send,
            iconBg: "bg-[var(--accent-yellow-light)]",
            iconColor: "text-[var(--accent-yellow)]",
        }),
    }
    return views[item.type]()
}

// สิ่งที่ต้องทำต่อ คำนวณจาก state ปัจจุบัน — ทำเสร็จแล้วรายการหายเอง ดู docs/feature/dashboard/needs-attention.md
export function NeedsAttention({items}: { items: IResponseAttentionItem[] }) {
    if (items.length === 0) return null

    return (
        <Card>
            <CardHeader className="pb-3">
                <CardTitle className="text-lg">ต้องดำเนินการ</CardTitle>
            </CardHeader>
            <CardContent>
                <ul className="divide-y divide-border">
                    {items.map((item) => {
                        const view = toView(item)
                        return (
                            <li key={item.type} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                                <div className={`shrink-0 rounded-lg p-2 ${view.iconBg}`}>
                                    <view.icon className={`h-4 w-4 ${view.iconColor}`}/>
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-medium text-foreground">{view.title}</p>
                                    {view.detail && <p className="text-xs text-muted-foreground">{view.detail}</p>}
                                </div>
                                <Button asChild variant="outline" size="sm" className="shrink-0">
                                    <Link href={view.href}>{view.actionLabel}</Link>
                                </Button>
                            </li>
                        )
                    })}
                </ul>
            </CardContent>
        </Card>
    )
}
