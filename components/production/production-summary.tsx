"use client"

import {t} from "i18next"
import {Card, CardContent} from "@/components/ui/card"
import {MessageKeyMap} from "@/messages"
import {ProductionGroup} from "@/server/order/domain/services/productionSummary.service"

const text = MessageKeyMap.content

// B5 — การ์ดต่อแป้ง: หัว = ชื่อแป้ง + ยอดรวมของแป้ง · แถว = ไส้ (แป้งไม่มีไส้ = "—") + จำนวนลูก · มือถือ/จอใหญ่ใช้แบบเดียวกัน
export function ProductionSummaryList({groups, testId}: { groups: ProductionGroup[]; testId: string }) {
    return (
        <div className="grid gap-3 md:grid-cols-2">
            {groups.map((group) => (
                <Card key={group.productId} data-testid={testId} className="gap-2 py-4">
                    <CardContent className="space-y-2 px-4">
                        <div className="flex items-baseline justify-between gap-2 border-b pb-2">
                            <p className="font-semibold">{group.productName}</p>
                            <p className="shrink-0 text-sm font-semibold">{t(text.productionProductTotal, {balls: group.totalBalls})}</p>
                        </div>
                        <ul className="space-y-1">
                            {group.items.map((item) => (
                                <li key={item.productAttributeId ?? ""} className="flex items-baseline justify-between gap-2 text-sm">
                                    <span className="min-w-0 truncate">{item.attributeName ?? t(text.productionNoAttribute)}</span>
                                    <span className="shrink-0 text-base font-medium tabular-nums">{t(text.productionBalls, {balls: item.ballCount})}</span>
                                </li>
                            ))}
                        </ul>
                    </CardContent>
                </Card>
            ))}
        </div>
    )
}
