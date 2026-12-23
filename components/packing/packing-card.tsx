"use client"

import {t} from "i18next"
import {AlertTriangle, CheckCircle2} from "lucide-react"
import {Badge} from "@/components/ui/badge"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {MessageKeyMap} from "@/messages"
import {cn} from "@/server/share/libs/helper"
import {IResponseOrder} from "@/server/order/applications/dto/order.dto"
import {isOverdue} from "@/server/order/domain/services/orderDate.service"
import {formatBaht, formatShopDate} from "@/components/order/orderFormValues"
import {OrderLines} from "@/components/order/order-lines"

const text = MessageKeyMap.content

interface PackingCardProps {
    order: IResponseOrder
    today: string
    busy: boolean
    canChange: boolean
    onDone: () => void
}

// B6 — การ์ดแท็บ "แพ็ก" ทีละออเดอร์: ชื่อ · วันส่ง (เลยกำหนด = แดง) · บล็อกสูตร / สั่งเดี่ยว (OrderLines เดียวกับหน้า /) · สรุป: แพ็ก · ลูกรวม · ยอดเงิน · หมายเหตุ
// ปุ่ม "เสร็จแล้ว" เฉพาะมี change_packing — docs/feature/bakery/B6-packing-tab.md
export function PackingCard({order, today, busy, canChange, onDone}: PackingCardProps) {
    const overdue = isOverdue(order.dueOn, today)
    return (
        <Card data-testid="packing-card" className={cn("gap-3 py-4", overdue && "border-destructive/60 bg-destructive/5")}>
            <CardContent className="space-y-2 px-4">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p data-testid="packing-card-name" className="truncate font-semibold">{order.customerName}</p>
                        <p className={cn("text-sm", overdue ? "font-medium text-destructive" : "text-muted-foreground")}>
                            {t(text.packingDueDate, {date: formatShopDate(order.dueOn)})}
                        </p>
                    </div>
                    {overdue && (
                        <Badge data-testid="packing-overdue" variant="destructive" className="shrink-0 gap-1">
                            <AlertTriangle className="h-3 w-3"/>{t(text.packingOverdue)}
                        </Badge>
                    )}
                </div>
                <OrderLines order={order} testIdPrefix="packing"/>
                <div data-testid="packing-summary" className="space-y-1 border-t pt-2 text-sm">
                    <p>
                        <span className="text-muted-foreground">{t(text.packingPackSection)}: </span>
                        {order.packs.map((pack) => `${pack.packTypeName} × ${pack.quantity}`).join(" · ")}
                    </p>
                    <p>
                        {t(text.packingSummaryBalls, {balls: order.totalBalls, presetBalls: order.presetBalls, singleBalls: order.singleBalls})}
                        {" · "}<span className="font-semibold">{t(text.packingSummaryTotal, {amount: formatBaht(order.totalAmount)})}</span>
                    </p>
                    {order.note && <p className="whitespace-pre-line text-muted-foreground">{order.note}</p>}
                </div>
                {canChange && (
                    <div className="flex justify-end pt-1">
                        <Button size="sm" onClick={onDone} disabled={busy}>
                            <CheckCircle2 className="mr-1 h-4 w-4"/>{t(text.packingDone)}
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    )
}
