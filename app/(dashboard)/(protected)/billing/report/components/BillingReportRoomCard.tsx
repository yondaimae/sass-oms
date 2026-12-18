'use client'

import {RoomStateBadge} from "@/app/(dashboard)/(protected)/billing/components/RoomStateBadge";
import {useState} from "react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import {Ban, ChevronDownIcon, CornerDownRight, LucideIcon, Pencil, Printer, Tag} from "lucide-react";
import {IResponseInvoiceDetail} from "@/server/billing/applications/dto/billingCycle.dto";
import {formatCurrency, getCycleStyle, getItemIcon, INVOICE_STATUS_LABEL, isSharableInvoiceStatus} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {InvoiceMeterTable} from "@/app/(dashboard)/(protected)/billing/components/InvoiceMeterTable";
import {computeReportLineItems, ReportLineItemState} from "./billingReport.auditTrail";
import {AccordionContent, AccordionItem} from "@/components/ui/accordion";
import {Button} from "@/components/ui/button";
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {REASON_ADDED, REASON_CARRIED_OVER, REASON_CORRECTION} from "@/server/billing/domain/constants/auditReason.constant";

interface BillingReportRoomCardProps {
    invoice: IResponseInvoiceDetail;
    // เรียกตอนกดปุ่มพิมพ์เฉพาะห้องนี้ — page.tsx เป็นคนตัดสินใจ expand + trigger window.print() จริง (component
    // นี้แค่รายงาน id กลับไป ไม่ผูก side effect ของการพิมพ์ไว้ในตัวเอง)
    onPrintRoom?: (roomId: string) => void;
    // true เมื่อกำลังพิมพ์ห้องอื่นอยู่ (single-room print) — ซ่อนการ์ดนี้เฉพาะตอนพิมพ์ (print:hidden) ไม่กระทบ
    // การแสดงผลบนจอเลย
    isHiddenForPrint?: boolean;
    // true เมื่อพิมพ์ทั้งฉบับ (หลายห้องต่อกัน) และห้องนี้ไม่ใช่ห้องสุดท้าย — เพิ่มเส้นคั่นท้ายห้องนี้ตอนพิมพ์ เป็น
    // border-bottom ของการ์ดเอง (ไม่ใช่ <hr> แยกเป็น sibling) เพื่อให้เส้นติดอยู่กับท้ายห้องนี้เสมอไม่ว่า page
    // break จะตกตรงไหน — ดู docs/feature/billing/print-invoice-by-room.md
    showPrintDivider?: boolean;
}

interface ReasonVisual {
    icon: LucideIcon;
    textClass: string;
    bgClass: string;
}

// สีต่างกันตาม reason จริง (ไม่ใช่แค่ state) — correction/added/carried-over อ่านความหมายต่างกัน แม้จะเป็น
// state: 'revised' เหมือนกันทั้งหมดก็ตาม — removed ใช้สีเดียว (แดง) ไม่แยกย่อยตาม reason เพราะทุกเหตุผลของการ
// terminal removal (waived/deferred/removed-from-invoice/subscription-cancelled) สื่อความหมายเดียวกันคือ "ไม่
// เรียกเก็บเงินแล้ว"
const REVISED_REASON_VISUAL: Record<string, ReasonVisual> = {
    [REASON_CORRECTION]: {icon: Pencil, textClass: 'text-amber-600', bgClass: 'bg-amber-500/10'},
    [REASON_ADDED]: {icon: Tag, textClass: 'text-blue-600', bgClass: 'bg-blue-500/10'},
    [REASON_CARRIED_OVER]: {icon: CornerDownRight, textClass: 'text-violet-600', bgClass: 'bg-violet-500/10'},
};
const DEFAULT_REVISED_VISUAL: ReasonVisual = {icon: Pencil, textClass: 'text-amber-600', bgClass: 'bg-amber-500/10'};
const REMOVED_VISUAL: ReasonVisual = {icon: Ban, textClass: 'text-destructive', bgClass: 'bg-destructive/10'};

function getReasonVisual(state: ReportLineItemState, reason?: string): ReasonVisual {
    if (state === 'removed') return REMOVED_VISUAL;
    return (reason && REVISED_REASON_VISUAL[reason]) || DEFAULT_REVISED_VISUAL;
}

// รายละเอียด 1 ห้องในรายงาน — เป็น AccordionItem (ต้องอยู่ใต้ <Accordion> ของ page.tsx) พับเก็บโดย default เห็น
// แค่ห้อง/สถานะ/ยอดรวม กดเพื่อขยายดูรายละเอียด — invoiceItems ที่แสดงผ่าน computeReportLineItems() เอง (ไม่รับ
// pre-filtered list จาก caller) เพื่อให้ component self-contained เหมือน CycleSummaryDialog/InvoicePreviewDialog
// เดิม
export function BillingReportRoomCard({invoice, onPrintRoom, isHiddenForPrint, showPrintDivider}: BillingReportRoomCardProps) {
    const lineItems = computeReportLineItems(invoice.invoiceItems);
    const cycleStyle = getCycleStyle(invoice.status ?? null);
    const accordionValue = invoice.id ?? invoice.roomId;
    const [isSlipOpen, setIsSlipOpen] = useState(false);

    return (
        <AccordionItem
            value={accordionValue}
            data-testid="room-card"
            className={`break-inside-avoid rounded-lg border border-border bg-card px-4 ${isHiddenForPrint ? "print:hidden" : ""} ${showPrintDivider ? "print:border-b-2 print:border-slate-400 print:pb-4" : ""}`}
        >
            {/* Header ประกอบเอง (ไม่ใช้ AccordionTrigger ที่ห่อ chevron ไว้ในตัว) เพราะต้องวางปุ่มพิมพ์เป็น sibling
                นอก <button> ของ trigger — ปุ่มซ้อนปุ่มผิด HTML semantics และจะโดน trigger's click ครอบไปด้วย */}
            <AccordionPrimitive.Header className="flex items-center gap-1">
                <AccordionPrimitive.Trigger
                    className="flex flex-1 items-center justify-between gap-2 rounded-md py-4 text-left text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&[data-state=open]>svg]:rotate-180"
                >
                    <div className="flex flex-1 flex-wrap items-center justify-between gap-2 pr-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-foreground">ห้อง {invoice.roomName}</h3>
                            <RoomStateBadge roomState={invoice.roomState}/>
                            {invoice.status && (
                                <span
                                    className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
                                    style={{backgroundColor: cycleStyle.bg, color: cycleStyle.text}}
                                >
                                    {INVOICE_STATUS_LABEL[invoice.status]}
                                </span>
                            )}
                        </div>
                        <span className="font-mono text-sm font-semibold text-foreground">
                            {formatCurrency(invoice.grandTotal)} บาท
                        </span>
                    </div>
                    <ChevronDownIcon className="pointer-events-none size-4 shrink-0 text-muted-foreground transition-transform duration-200"/>
                </AccordionPrimitive.Trigger>
                {/* พิมพ์ได้เฉพาะบิลที่เผยแพร่แล้ว ดู docs/fix/billing/rate-change-flow.md Rule F */}
                {isSharableInvoiceStatus(invoice.status) && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0 print:hidden"
                        aria-label={`พิมพ์ห้อง ${invoice.roomName}`}
                        onClick={() => onPrintRoom?.(accordionValue)}
                    >
                        <Printer className="h-4 w-4"/>
                    </Button>
                )}
            </AccordionPrimitive.Header>

            <AccordionContent>
                <div className="space-y-3">
                    {invoice.slip && (
                        <div className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-2">
                            <img
                                src={invoice.slip.slipUrl}
                                alt={`สลิปการโอนเงิน ห้อง ${invoice.roomName}`}
                                data-testid="slip-thumbnail"
                                className="h-16 w-16 cursor-pointer rounded object-cover print:h-40 print:w-40 print:cursor-default"
                                onClick={() => setIsSlipOpen(true)}
                            />
                            <div className="text-xs text-muted-foreground">
                                <p className="font-medium text-foreground">หลักฐานการโอนเงิน</p>
                                <p>
                                    {formatCurrency(invoice.slip.amount)} บาท
                                    {' · '}{new Date(invoice.slip.paymentDate).toLocaleDateString('th-TH')}
                                </p>
                            </div>
                        </div>
                    )}

                    {invoice.meter.length > 0 && (
                        <div data-testid="room-card-meter" className="overflow-x-auto rounded-md bg-muted p-2">
                            <InvoiceMeterTable
                                rows={invoice.meter.map((m) => ({
                                    type: m.type,
                                    previous: m.previousMeter,
                                    current: m.currentMeter,
                                    units: m.currentMeter - m.previousMeter,
                                    unitPrice: m.unitPrice,
                                    amount: m.totalAmount,
                                }))}
                                tableClassName="w-full min-w-[420px] text-xs text-muted-foreground"
                                headClassName="font-normal"
                                cellClassName="py-1 text-foreground"
                            />
                        </div>
                    )}

                    <div data-testid="room-card-items" className="space-y-2">
                        {lineItems.length === 0 && (
                            <p className="py-2 text-center text-sm text-muted-foreground">ไม่มีรายการในบิลนี้</p>
                        )}
                        {lineItems.map(({item, state}, index) => {
                            const Icon = getItemIcon(item);
                            const isNegative = item.amount < 0;
                            const isRemoved = state === 'removed';
                            const isRevised = state === 'revised';
                            const visual = state !== 'normal' ? getReasonVisual(state, item.reason) : null;
                            const ReasonIcon = visual?.icon;

                            return (
                                <div key={item.id ?? `${item.category}-${index}`} className="text-sm">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex min-w-0 items-center gap-2">
                                            <Icon className="h-4 w-4 shrink-0 text-muted-foreground"/>
                                            <span className="truncate text-foreground">{item.name}</span>
                                            {/* removed items: short badge inline next to the name (mockup style) — reason text is short enough not to need its own line */}
                                            {isRemoved && visual && (
                                                <span className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${visual.bgClass} ${visual.textClass}`}>
                                                    {item.reason}
                                                </span>
                                            )}
                                        </div>
                                        <span
                                            className={`whitespace-nowrap font-mono ${
                                                isRemoved ? "text-muted-foreground line-through" : (isNegative ? "text-destructive" : "text-foreground")
                                            }`}
                                        >
                                            {isNegative ? "-" : ""}{formatCurrency(Math.abs(item.amount))} บาท
                                        </span>
                                    </div>
                                    {/* revised items: reason on its own sub-line with a tree-connector indent — avoids
                                        crowding/wrapping into the name+amount row on longer reason text */}
                                    {isRevised && visual && ReasonIcon && (
                                        <div
                                            data-testid={`item-reason-${item.id}`}
                                            className="ml-6 mt-1 flex items-center gap-1.5 border-l-2 border-border pl-2"
                                        >
                                            <ReasonIcon className={`h-3 w-3 shrink-0 ${visual.textClass}`}/>
                                            <span className={`rounded px-1.5 py-0.5 text-xs ${visual.bgClass} ${visual.textClass}`}>
                                                {item.reason}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    <div className="flex items-center justify-between rounded-md bg-primary/10 p-2">
                        <span className="text-sm font-semibold text-foreground">ยอดรวมห้องนี้</span>
                        <span className="font-mono text-sm font-bold text-primary">{formatCurrency(invoice.grandTotal)} บาท</span>
                    </div>
                </div>
            </AccordionContent>

            {invoice.slip && (
                <Dialog open={isSlipOpen} onOpenChange={setIsSlipOpen}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle>สลิปการโอนเงิน — ห้อง {invoice.roomName}</DialogTitle>
                        </DialogHeader>
                        <img
                            src={invoice.slip.slipUrl}
                            alt={`สลิปการโอนเงิน ห้อง ${invoice.roomName}`}
                            className="w-full rounded object-contain"
                        />
                        <p className="text-sm text-muted-foreground">
                            {formatCurrency(invoice.slip.amount)} บาท
                            {' · '}{new Date(invoice.slip.paymentDate).toLocaleDateString('th-TH')}
                            {invoice.slip.note ? ` · ${invoice.slip.note}` : ''}
                        </p>
                    </DialogContent>
                </Dialog>
            )}
        </AccordionItem>
    );
}
