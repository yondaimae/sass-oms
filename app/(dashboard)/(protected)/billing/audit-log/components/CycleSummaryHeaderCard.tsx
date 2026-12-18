import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {IResponseBillingCycle} from "@/server/billing/applications/dto/billingCycle.dto";
import {BillingCycleEventProps} from "@/server/billing/domain/entities/billingCycleEvent.entity";
import {formatCurrency, getCycleStyle} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {formatEventDateTime} from "./auditReport.types";

interface CycleSummaryHeaderCardProps {
    cycle: IResponseBillingCycle;
    events: BillingCycleEventProps[];
}

const statusLabel: Record<string, string> = {
    DRAFT: "ฉบับร่าง",
    PUBLISHED: "เผยแพร่แล้ว",
    PAID: "ปิดรอบแล้ว",
};

// การ์ดสรุป derive จาก events เดียวกับ timeline (ไม่ query แยก) — BillingCycle มี actorId เดียว (คนสร้าง)
// เท่านั้น ไม่มี column แยกสำหรับ "ใครเผยแพร่"/"ใครปิดรอบ" ข้อมูลนี้จึงมาจาก event ล่าสุดของแต่ละ action แทน
export function CycleSummaryHeaderCard({cycle, events}: CycleSummaryHeaderCardProps) {
    const generatedEvent = events.find((e) => e.action === 'GENERATE');
    const publishedEvent = events.find((e) => e.action === 'PUBLISH');
    const markPaidEvent = events.find((e) => e.action === 'MARK_PAID');
    const style = getCycleStyle(cycle.status);

    return (
        <Card className="mb-6">
            <CardHeader className="pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-lg font-semibold">สรุปรอบบิล</CardTitle>
                    <span
                        className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
                        style={{backgroundColor: style.bg, color: style.text}}
                    >
                        {statusLabel[cycle.status] ?? cycle.status}
                    </span>
                </div>
            </CardHeader>
            <CardContent>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                        <p className="text-xs text-muted-foreground">ยอดรวม</p>
                        <p className="mt-1 text-lg font-bold text-foreground">฿{formatCurrency(cycle.totalAmount ?? 0)}</p>
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground">สร้างรอบบิล</p>
                        <p className="mt-1 text-sm font-medium text-foreground">
                            {generatedEvent ? formatEventDateTime(generatedEvent.createdAt) : "-"}
                        </p>
                        <p className="text-xs text-muted-foreground">{generatedEvent?.actorName ?? "-"}</p>
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground">เผยแพร่</p>
                        <p className="mt-1 text-sm font-medium text-foreground">
                            {publishedEvent ? formatEventDateTime(publishedEvent.createdAt) : "ยังไม่เผยแพร่"}
                        </p>
                        <p className="text-xs text-muted-foreground">{publishedEvent?.actorName ?? "-"}</p>
                    </div>
                    <div>
                        <p className="text-xs text-muted-foreground">ปิดรอบ (ชำระครบ)</p>
                        <p className="mt-1 text-sm font-medium text-foreground">
                            {markPaidEvent ? formatEventDateTime(markPaidEvent.createdAt) : "ยังไม่ปิดรอบ"}
                        </p>
                        <p className="text-xs text-muted-foreground">{markPaidEvent?.actorName ?? "-"}</p>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
