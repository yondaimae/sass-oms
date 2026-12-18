'use client'

import {useMemo} from "react";
import {AlertTriangle} from "lucide-react";
import {formatUnitPrice} from "@/server/share/libs/money";
import {UTILITY_ELECTRIC_LABEL, UTILITY_WATER_LABEL} from "./billing.types";
import {MonthRateUtility, summarizeMonthRates} from "./monthRates";

const UTILITIES: { type: MonthRateUtility; label: string }[] = [
    {type: 'WATER', label: UTILITY_WATER_LABEL},
    {type: 'ELECTRIC', label: UTILITY_ELECTRIC_LABEL},
];

interface MonthRatesSummaryProps {
    rows: { roomId: string; meter: { type: MonthRateUtility; unitPrice: number }[] }[];
    className?: string;
}

// อัตราที่ใช้ของเดือน จากเลขมิเตอร์เท่านั้น — ไม่รับอัตราจากการตั้งค่า (ยังไม่จด = ไม่แสดง ไม่เดาอัตรา)
// docs/feature/billing/show-month-rates.md
export function MonthRatesSummary({rows, className}: MonthRatesSummaryProps) {
    const rates = useMemo(() => summarizeMonthRates(rows), [rows]);
    const shown = UTILITIES.filter(({type}) => rates[type].length > 0);
    if (shown.length === 0) return null;
    const mixed = shown.filter(({type}) => rates[type].length > 1);

    return (
        <div className={`rounded-lg border border-border bg-card p-3 text-sm ${className ?? ''}`}>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">อัตราค่าหน่วยที่ใช้เดือนนี้ (จากเลขมิเตอร์)</p>
            <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-6">
                {shown.map(({type, label}) => (
                    <p key={type} data-testid={`month-rate-${type}`} className="text-foreground">
                        <span className="text-muted-foreground">{label}</span>{' '}
                        {rates[type].map((rate, index) => (
                            <span key={rate.unitPrice} className="font-mono font-semibold">
                                {index > 0 && <span className="font-sans font-normal text-muted-foreground"> · </span>}
                                ฿{formatUnitPrice(rate.unitPrice)}/หน่วย
                                {rates[type].length > 1 && <span className="font-sans font-normal"> — {rate.roomCount} ห้อง</span>}
                            </span>
                        ))}
                    </p>
                ))}
            </div>
            {mixed.map(({type, label}) => (
                <div key={type} role="alert"
                     className="mt-2 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>
                    <span>
                        เดือนนี้มี{label}มากกว่า 1 อัตรา — มักเกิดจากการเปลี่ยนอัตราหลังบิลบางห้องเผยแพร่หรือชำระแล้ว (บิลเหล่านั้นคงอัตราเดิม)
                        ดูอัตราของแต่ละห้องได้ในบิลของห้องนั้น
                    </span>
                </div>
            ))}
        </div>
    );
}
