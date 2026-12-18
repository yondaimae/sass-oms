import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Accordion, AccordionContent, AccordionItem, AccordionTrigger} from "@/components/ui/accordion";
import {BillingCycleEventProps, InvoiceItemReviseMetadata} from "@/server/billing/domain/entities/billingCycleEvent.entity";
import {ACTION_LABEL_MAP, formatEventDateTime, formatReviseSummary} from "./auditReport.types";

interface AuditTimelineProps {
    events: BillingCycleEventProps[];
}

interface RoomGroup {
    key: string;
    roomLabel: string;
    events: BillingCycleEventProps[];
}

function EventRow({event}: { event: BillingCycleEventProps }) {
    // metadata ปัจจุบันมีแค่ INVOICE_ITEM_REVISE เท่านั้นที่ populate (สรุปจำนวน+เหตุผล ไม่ใช่ before/after diff)
    // event เก่าก่อนหน้านี้ที่ยังไม่มี metadata field จะเป็น null — ต้อง fallback ให้ไม่ขึ้นบรรทัดสรุปแทน
    const reviseSummary = event.action === "INVOICE_ITEM_REVISE" && event.metadata
        ? formatReviseSummary(event.metadata as unknown as InvoiceItemReviseMetadata)
        : null;

    return (
        <li className="relative">
            <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-background bg-primary"/>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-foreground">
                    {ACTION_LABEL_MAP[event.action] ?? event.action}
                </p>
                <span className="text-xs text-muted-foreground">{formatEventDateTime(event.createdAt)}</span>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground">โดย {event.actorName ?? "ระบบ"}</p>
            {reviseSummary && (
                <p className="mt-0.5 text-sm text-muted-foreground">{reviseSummary}</p>
            )}
        </li>
    );
}

// จัดกลุ่ม event ระดับห้อง (invoiceId ไม่ null) แยกจาก event ระดับรอบบิล (GENERATE/PUBLISH/MARK_PAID/DELETE)
// เพราะ event ระดับห้องมีจำนวนมาก (1 แถวต่อห้องต่อครั้งที่ batch create/revise/mark paid) ห้องพักเยอะแล้ว timeline
// แบบเรียงเวลาล้วนๆ จะยาวเกินสแกน — เรียงกลุ่มตามหมายเลขห้องแบบคงที่ (ไม่สลับตามความล่าสุด กันรายการ "กระโดด" ทุกครั้ง
// ที่มีอัปเดต) แต่ละหัวข้อกลุ่มโชว์ recap ของ event ล่าสุดของห้องนั้นไว้ก่อนกดขยาย
function groupByRoom(events: BillingCycleEventProps[]): RoomGroup[] {
    const groups = new Map<string, RoomGroup>();
    for (const event of events) {
        const key = event.roomNumber ?? event.invoiceId ?? "unknown";
        const existing = groups.get(key);
        if (existing) {
            existing.events.push(event);
        } else {
            groups.set(key, {
                key,
                roomLabel: event.roomNumber ?? "ไม่พบข้อมูลห้อง",
                events: [event],
            });
        }
    }
    return [...groups.values()].sort((a, b) => a.roomLabel.localeCompare(b.roomLabel, undefined, {numeric: true}));
}

export function AuditTimeline({events}: AuditTimelineProps) {
    const cycleLevelEvents = events.filter((e) => e.invoiceId === null);
    const roomGroups = groupByRoom(events.filter((e) => e.invoiceId !== null));

    if (events.length === 0) {
        return (
            <Card>
                <CardHeader className="pb-4">
                    <CardTitle className="text-lg font-semibold">ประวัติการดำเนินการ</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="rounded-lg border border-dashed p-8 text-center">
                        <p className="text-sm text-muted-foreground">ยังไม่มีประวัติการดำเนินการสำหรับรอบบิลนี้</p>
                    </div>
                </CardContent>
            </Card>
        );
    }

    return (
        <Card>
            <CardHeader className="pb-4">
                <CardTitle className="text-lg font-semibold">ประวัติการดำเนินการ</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
                {cycleLevelEvents.length > 0 && (
                    <ol className="relative space-y-6 border-l border-border pl-6">
                        {cycleLevelEvents.map((event) => (
                            <EventRow key={event.id} event={event}/>
                        ))}
                    </ol>
                )}

                {roomGroups.length > 0 && (
                    <div>
                        <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">รายห้อง</p>
                        <Accordion type="multiple" className="rounded-lg border border-border px-4">
                            {roomGroups.map((group) => {
                                const latest = group.events[0];
                                return (
                                    <AccordionItem key={group.key} value={group.key}>
                                        <AccordionTrigger>
                                            <div className="flex flex-col items-start gap-0.5 text-left">
                                                <span className="font-medium text-foreground">
                                                    ห้อง {group.roomLabel}
                                                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                                                        {group.events.length} รายการ
                                                    </span>
                                                </span>
                                                <span className="text-xs text-muted-foreground">
                                                    ล่าสุด: {ACTION_LABEL_MAP[latest.action] ?? latest.action} · {formatEventDateTime(latest.createdAt)} · โดย {latest.actorName ?? "ระบบ"}
                                                </span>
                                            </div>
                                        </AccordionTrigger>
                                        <AccordionContent>
                                            <ol className="relative space-y-6 border-l border-border pl-6">
                                                {group.events.map((event) => (
                                                    <EventRow key={event.id} event={event}/>
                                                ))}
                                            </ol>
                                        </AccordionContent>
                                    </AccordionItem>
                                );
                            })}
                        </Accordion>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
