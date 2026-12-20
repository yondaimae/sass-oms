"use client"

import {t} from "i18next"
import {Pencil, Trash2, XCircle} from "lucide-react"
import {Badge} from "@/components/ui/badge"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {MessageKeyMap} from "@/messages"
import {IResponseOrder} from "@/server/order/applications/dto/order.dto"
import {formatBaht, formatShopDate} from "@/components/order/orderFormValues"

const text = MessageKeyMap.content

interface OrderCardProps {
    order: IResponseOrder
    busy: boolean
    canChange: boolean
    canDelete: boolean
    onEdit: () => void
    onCancel: () => void
    onDelete: () => void
}

// B4 — การ์ดออเดอร์ในรายการ (มือถือ/จอใหญ่ใช้แบบเดียวกัน): ชื่อ · วันส่ง · ช่องทาง · ขนม · แพ็ก · รวมลูก · ยอดรวม
// ค้าง → แก้ / ยกเลิก (change_order) · ยกเลิกแล้ว → ลบถาวร (delete_order — กติกา 9b)
export function OrderCard({order, busy, canChange, canDelete, onEdit, onCancel, onDelete}: OrderCardProps) {
    const pending = order.status === "PENDING"
    return (
        <Card data-testid="order-card" className="gap-3 py-4">
            <CardContent className="space-y-2 px-4">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p data-testid="order-card-name" className="truncate font-semibold">{order.customerName}</p>
                        <p className="text-sm text-muted-foreground">
                            {t(text.orderEntryDue, {date: formatShopDate(order.dueOn)})} · {t(text[`orderEntryChannel${order.channel}`])}
                        </p>
                    </div>
                    {!pending && <Badge variant="secondary">{t(text.orderEntryCancelled)}</Badge>}
                </div>
                <ul className="text-sm">
                    {order.items.map((item) => (
                        <li key={`${item.productId}:${item.productAttributeId ?? ""}`}>
                            {item.productName}{item.attributeName ? ` · ${item.attributeName}` : ""} × {item.ballCount}
                        </li>
                    ))}
                </ul>
                <p className="text-sm text-muted-foreground">
                    {order.packs.map((pack) => `${pack.packTypeName} × ${pack.quantity}`).join(" · ")}
                </p>
                {order.note && <p className="whitespace-pre-line text-sm text-muted-foreground">{order.note}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-sm">
                        {t(text.orderEntryCardBalls, {balls: order.totalBalls})} · <span className="font-semibold">{t(text.orderEntryCardTotal, {amount: formatBaht(order.totalAmount)})}</span>
                    </p>
                    <div className="flex gap-2">
                        {pending && canChange && (
                            <>
                                <Button size="sm" variant="outline" onClick={onEdit} disabled={busy}>
                                    <Pencil className="mr-1 h-4 w-4"/>{t(text.orderEntryEdit)}
                                </Button>
                                <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>
                                    <XCircle className="mr-1 h-4 w-4"/>{t(text.orderEntryCancel)}
                                </Button>
                            </>
                        )}
                        {!pending && canDelete && (
                            <Button size="sm" variant="destructive" onClick={onDelete} disabled={busy}>
                                <Trash2 className="mr-1 h-4 w-4"/>{t(text.orderEntryDelete)}
                            </Button>
                        )}
                    </div>
                </div>
            </CardContent>
        </Card>
    )
}
