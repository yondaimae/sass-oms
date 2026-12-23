"use client"

import {t} from "i18next"
import {Pencil, Trash2, XCircle} from "lucide-react"
import {Badge} from "@/components/ui/badge"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {MessageKeyMap} from "@/messages"
import {IResponseOrder} from "@/server/order/applications/dto/order.dto"
import {formatBaht, formatShopDate, groupOrderLines} from "@/components/order/orderFormValues"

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
// B4b — แยกบล็อก "สั่งตามสูตร" (ต่อสูตร: ชื่อ × จำนวน · ยอดลูก + แถวของสูตร) / "สั่งแบบแยกเดี่ยว" (+ ยอดลูก) ตอนแพ็กจะได้ไม่ปนกัน · ยังคงยอดรวมลูก/เงินของลูกค้าไว้เช็กเร็ว
// ค้าง → แก้ / ยกเลิก (change_order) · ยกเลิกแล้ว → ลบถาวร (delete_order — กติกา 9b)
export function OrderCard({order, busy, canChange, canDelete, onEdit, onCancel, onDelete}: OrderCardProps) {
    const pending = order.status === "PENDING"
    const {presets, singles} = groupOrderLines(order)
    const line = (item: IResponseOrder["items"][number]) => (
        <li key={`${item.presetId ?? ""}:${item.productId}:${item.productAttributeId ?? ""}`}>
            {item.productName}{item.attributeName ? ` · ${item.attributeName}` : ""} × {item.ballCount}
        </li>
    )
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
                {presets.length > 0 && (
                    <div data-testid="order-card-presets" className="space-y-2">
                        <p className="text-xs font-semibold text-muted-foreground">{t(text.orderEntryPresetSection)}</p>
                        {presets.map((preset) => (
                            <div key={preset.presetId} className="rounded-md bg-muted/40 px-3 py-2 text-sm">
                                <p className="flex items-baseline justify-between gap-2 font-medium">
                                    <span className="min-w-0 truncate">{t(text.orderEntryPresetCardTitle, {name: preset.presetName, quantity: preset.quantity})}</span>
                                    <span className="shrink-0">{t(text.orderEntryPresetCardBalls, {balls: preset.ballCount})}</span>
                                </p>
                                <ul>{preset.items.map(line)}</ul>
                            </div>
                        ))}
                    </div>
                )}
                {singles.length > 0 && (
                    <div data-testid="order-card-singles" className="space-y-1">
                        <p className="flex items-baseline justify-between text-xs font-semibold text-muted-foreground">
                            <span>{t(text.orderEntrySingleSection)}</span>
                            <span>{t(text.orderEntrySingleBalls, {balls: order.singleBalls})}</span>
                        </p>
                        <ul className="text-sm">{singles.map(line)}</ul>
                    </div>
                )}
                <p className="text-sm text-muted-foreground">
                    {order.packs.map((pack) => `${pack.packTypeName} × ${pack.quantity}`).join(" · ")}
                </p>
                {order.note && <p className="whitespace-pre-line text-sm text-muted-foreground">{order.note}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-sm">
                        {t(text.orderEntryCardBalls, {balls: order.totalBalls})} ({t(text.orderEntrySummaryPresetBalls, {balls: order.presetBalls})} + {t(text.orderEntrySummarySingleBalls, {balls: order.singleBalls})}) · <span className="font-semibold">{t(text.orderEntryCardTotal, {amount: formatBaht(order.totalAmount)})}</span>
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
