'use client'

import {IResponseBillingCyclePeriod} from "@/server/billing/applications/dto/billingCycle.dto";
import {buildReportPeriodLabel, ReportWorkspaceInfo} from "./billingReport.export";

interface BillingReportLetterheadProps {
    workSpace: ReportWorkspaceInfo | null;
    cyclePeriod: IResponseBillingCyclePeriod | null;
}

// หัวเอกสารแบบใบแจ้งหนี้ (โลโก้/ชื่อ/ที่อยู่/เบอร์โทร + ช่วงบิล) — โชว์ทั้งบนจอและตอนพิมพ์ (ทั้งฉบับและรายห้อง,
// ดู page.tsx) ให้เห็นว่ากำลังดูรายงานของ workspace ไหนอยู่แม้ยังไม่ได้กดพิมพ์ — ใช้ buildReportPeriodLabel()
// เดียวกับที่ CSV export ใช้ กันข้อความช่วงบิลเพี้ยนไม่ตรงกัน
export function BillingReportLetterhead({workSpace, cyclePeriod}: BillingReportLetterheadProps) {
    const periodLabel = buildReportPeriodLabel(cyclePeriod);
    if (!workSpace && !periodLabel) return null;

    return (
        <div
            data-testid="report-letterhead"
            className="mb-4 flex items-center gap-3 border-b border-border pb-3"
        >
            {workSpace?.logoUrl && (
                <img src={workSpace.logoUrl} alt={workSpace.name} className="h-12 w-12 shrink-0 rounded object-cover"/>
            )}
            <div>
                {workSpace?.name && <p className="text-lg font-bold text-foreground">{workSpace.name}</p>}
                {workSpace?.address && <p className="text-xs text-muted-foreground">{workSpace.address}</p>}
                {(workSpace?.phone || workSpace?.mobile) && (
                    <p className="text-xs text-muted-foreground">โทร: {workSpace.phone || workSpace.mobile}</p>
                )}
                {periodLabel && <p className="mt-1 text-sm font-medium text-foreground">{periodLabel}</p>}
            </div>
        </div>
    );
}
