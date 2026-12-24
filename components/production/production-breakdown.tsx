"use client"

import {t} from "i18next"
import {cn} from "@/server/share/libs/helper"
import {MessageKeyMap} from "@/messages"
import {ProductionGroup} from "@/server/order/domain/services/productionSummary.service"

const text = MessageKeyMap.content

// B7/B8 — การ์ดยอดต่อแป้ง/ไส้ ใช้ร่วมกันระหว่างตารางสัปดาห์ (แถวที่กาง) กับผล "คำนวณยอดที่ต้องทำ"
// การ์ดแป้งสีขาววางบนสีของบล็อก: หัว = ชื่อแป้ง + ตัวเลข/หน่วย · แถวไส้ ตัวเลข/หน่วย (แป้งไม่มีไส้ = "—") · 2 คอลัมน์ตั้งแต่ sm เมื่อมี ≥ 2 แป้ง
export function Breakdown({groups}: { groups: ProductionGroup[] }) {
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
export function Balls({balls}: { balls: number }) {
    return (
        <span className="shrink-0 whitespace-nowrap">
            <span className="font-semibold">{balls}</span>{" "}
            <span className="text-[13px] font-normal text-production-sub">{t(text.productionBallUnit)}</span>
        </span>
    )
}
