"use client"

import {t} from "i18next"
import {MessageKeyMap} from "@/messages"
import {IResponseOrder} from "@/server/order/applications/dto/order.dto"
import {groupOrderLines} from "@/components/order/orderFormValues"

const text = MessageKeyMap.content

// B4b/B6 — บล็อก "สั่งตามสูตร" (ต่อสูตร: ชื่อ × จำนวน · ยอดลูก + แถวของสูตร) กับ "สั่งแบบแยกเดี่ยว" (+ ยอดลูก) — กฎจัดกลุ่มอยู่ที่ groupOrderLines ที่เดียว
// ใช้ร่วมกันระหว่างการ์ดหน้า / (testIdPrefix "order-card") และการ์ดแท็บ "แพ็ก" ("packing") — แถวสูตรไม่ปนแถวเดี่ยวแม้แป้ง/ไส้เดียวกัน
export function OrderLines({order, testIdPrefix}: { order: IResponseOrder; testIdPrefix: string }) {
    const {presets, singles} = groupOrderLines(order)
    const line = (item: IResponseOrder["items"][number]) => (
        <li key={`${item.presetId ?? ""}:${item.productId}:${item.productAttributeId ?? ""}`}>
            {item.productName}{item.attributeName ? ` · ${item.attributeName}` : ""} × {item.ballCount}
        </li>
    )
    return (
        <>
            {presets.length > 0 && (
                <div data-testid={`${testIdPrefix}-presets`} className="space-y-2">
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
                <div data-testid={`${testIdPrefix}-singles`} className="space-y-1">
                    <p className="flex items-baseline justify-between text-xs font-semibold text-muted-foreground">
                        <span>{t(text.orderEntrySingleSection)}</span>
                        <span>{t(text.orderEntrySingleBalls, {balls: order.singleBalls})}</span>
                    </p>
                    <ul className="text-sm">{singles.map(line)}</ul>
                </div>
            )}
        </>
    )
}
