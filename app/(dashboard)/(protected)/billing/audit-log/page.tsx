'use client'

import {useEffect, useState} from "react";
import {Download, FileText} from "lucide-react";
import {Button} from "@/components/ui/button";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {
    billingCycleAuditReportAction
} from "@/server/billing/infrastructure/actions/billingCycleAuditReport.action";
import {IResponseBillingCycleAuditReport} from "@/server/billing/applications/dto/billingCycleAuditReport.dto";
import {AuditReportMonthFilterCard} from "./components/AuditReportMonthFilterCard";
import {CycleSummaryHeaderCard} from "./components/CycleSummaryHeaderCard";
import {AuditTimeline} from "./components/AuditTimeline";
import {AuditLogSkeleton} from "./components/AuditLogSkeleton";
import {NoCycleEmptyState} from "@/app/(dashboard)/(protected)/billing/components/NoCycleEmptyState";
import {exportEventsToCsv, exportReportToPdf} from "./components/auditReport.types";

export default function BillingCycleAuditReportPage() {
    const [month, setMonth] = useState(() => new Date().getMonth() + 1);
    const [year, setYear] = useState(() => new Date().getFullYear());
    const [report, setReport] = useState<IResponseBillingCycleAuditReport | null>(null);
    const [isFetch, setIsFetch] = useState(true);

    useEffect(() => {
        async function fetchData() {
            const res = await billingCycleAuditReportAction({month, year});
            if (isResponseError(res)) {
                setReport(null);
                setIsFetch(false);
                return;
            }
            setReport(res);
            setIsFetch(false);
        }

        if (isFetch) fetchData();
    }, [isFetch, month, year]);

    useEffect(() => {
        setIsFetch(true);
    }, [month, year]);

    const handleMonthChange = (nextMonth: number, nextYear: number) => {
        setMonth(nextMonth);
        setYear(nextYear);
    };

    return (
        // print:min-h-0 — ทับ min-h-screen (min-height:100vh) ตอนพิมพ์ ไม่งั้น min-height:100vh จะบังคับให้หน้า
        // กระดาษสูงอย่างน้อย 1 viewport เสมอ ดันเนื้อหาที่ควรพอดี 1 หน้าให้ล้นไปหน้าเปล่าที่ 2 โดยไม่จำเป็น (bug
        // เดียวกับที่เจอใน app/billing/page.tsx และ app/billing/report/page.tsx — ดู
        // docs/feature/billing/print-invoice-by-room.md)
        <div className="min-h-screen print:min-h-0 bg-background">
                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
                        <div>
                            <h1 className="text-2xl font-bold text-foreground md:text-3xl">ประวัติการดำเนินการ</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                ดูประวัติการดำเนินการของรอบบิลรายเดือน (สร้าง, เผยแพร่, แก้ไข, ชำระเงิน)
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <AuditReportMonthFilterCard month={month} year={year} onChange={handleMonthChange}/>
                            <Button
                                variant="outline"
                                disabled={!report?.events.length}
                                onClick={() => exportEventsToCsv(report?.events ?? [], report?.cycle ?? null)}
                            >
                                <Download className="mr-2 h-4 w-4"/>
                                CSV
                            </Button>
                            <Button
                                variant="outline"
                                disabled={!report?.cycle}
                                onClick={exportReportToPdf}
                            >
                                <FileText className="mr-2 h-4 w-4"/>
                                PDF
                            </Button>
                        </div>
                    </div>

                    {isFetch ? (
                        <AuditLogSkeleton/>
                    ) : !report?.cycle ? (
                        <NoCycleEmptyState/>
                    ) : (
                        <>
                            <CycleSummaryHeaderCard cycle={report.cycle} events={report.events}/>
                            <AuditTimeline events={report.events}/>
                        </>
                    )}
        </div>
    );
}
