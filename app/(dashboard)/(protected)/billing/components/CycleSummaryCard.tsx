'use client'

import {AlertTriangle, FileText, PieChart, Printer, Trash2} from "lucide-react";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {Card, CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {IResponseBillingCyclePeriod} from "@/server/billing/applications/dto/billingCycle.dto";
import {formatBillingPeriod, formatCurrency, getCycleStyle, INVOICE_STATUS_LABEL, monthOptions, MAX_ROOMS_PER_GENERATION} from "./billing.types";

interface CycleSummaryCardProps {
    cyclePeriod: IResponseBillingCyclePeriod | null;
    cycleMonth: number;
    cycleYear: number;
    periodPreview: {startDate: Date; endDate: Date} | null;
    selectedCount: number;
    readyRoomCount: number;
    cycleInvoiceCount: number;
    isOverLimit: boolean;
    onOpenGlobalAction: () => void;
    onOpenSummary: () => void;
    // มี permission delete_billing — docs/fix/billing/draft-bill-delete-and-recreate.md
    canDeleteCycle: boolean;
    onDeleteCycle: () => void;
    // มีบิลร่างที่ใช้ข้อมูลเก่า — เผยแพร่ทั้งรอบไม่ได้ (docs/fix/billing/rate-change-flow.md Rule E)
    hasStaleDraft?: boolean;
    // พิมพ์ใบแจ้งหนี้ผู้เช่าทั้งรอบ — กดได้เมื่อมีบิลที่เผยแพร่แล้ว (docs/feature/billing/tenant-print-invoice.md D6)
    canPrintAll?: boolean;
    onPrintAll?: () => void;
}

export function CycleSummaryCard({
    cyclePeriod,
    cycleMonth,
    cycleYear,
    periodPreview,
    selectedCount,
    readyRoomCount,
    cycleInvoiceCount,
    isOverLimit,
    onOpenGlobalAction,
    onOpenSummary,
    canDeleteCycle,
    onDeleteCycle,
    hasStaleDraft = false,
    canPrintAll = false,
    onPrintAll,
}: CycleSummaryCardProps) {
    const existingCycle = cyclePeriod?.id ? cyclePeriod : undefined;
    const cycleStyle = getCycleStyle(existingCycle?.status ?? null);
    // มีรอบบิลอยู่แล้ว → ใช้ startDate/endDate จริงที่ persist ไว้; ยังไม่มี → ใช้ค่า preview
    // (คำนวณจาก cutOffDay + รอบล่าสุดแบบ read-only ดู billingCyclePeriodPreview.orchestrator.ts)
    const displayPeriod = existingCycle?.startDate && existingCycle?.endDate
        ? {startDate: existingCycle.startDate, endDate: existingCycle.endDate}
        : periodPreview;
    // ลบทั้งรอบได้เฉพาะรอบร่างที่ทุกบิลยังเป็นร่าง (เผยแพร่ทีละห้องได้โดยรอบยังเป็น DRAFT) — Rule A
    const showDeleteCycle = canDeleteCycle && existingCycle?.status === 'DRAFT'
        && (existingCycle.invoice ?? []).every((invoice) => invoice.status === 'DRAFT');

    return (
        <Card className="mb-6 border-[var(--primary-light)] bg-[var(--primary-light)]/30">
            <CardContent className="py-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary">
                            <FileText className="h-5 w-5 text-primary-foreground"/>
                        </div>
                        <div>
                            <p className="text-sm font-medium text-foreground">
                                รอบ {monthOptions.find((m) => m.value === cycleMonth)?.label} {cycleYear}
                            </p>
                            {displayPeriod && (
                                <p className="text-xs font-semibold text-primary">
                                    ช่วงบิล: {formatBillingPeriod(displayPeriod.startDate, displayPeriod.endDate)}
                                </p>
                            )}
                            <p className="text-xs text-muted-foreground">
                                เลือก {selectedCount} ห้อง
                                {existingCycle && ` · ออกบิลแล้ว ${cycleInvoiceCount} ห้อง`}
                                {` · มิเตอร์ครบ ${readyRoomCount} ห้อง`}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button size="sm" variant="ghost" className="shrink-0 gap-1.5" onClick={onOpenSummary}>
                            <PieChart className="h-4 w-4"/> ดูสรุปรายละเอียด
                        </Button>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted sm:w-48 sm:flex-initial">
                            <div
                                className={`h-full transition-all duration-300 ${isOverLimit ? "bg-destructive" : "bg-primary"}`}
                                style={{width: `${Math.min(Math.round((selectedCount / MAX_ROOMS_PER_GENERATION) * 100), 100)}%`}}
                            />
                        </div>
                        <span className={`text-sm font-semibold ${isOverLimit ? "text-destructive" : "text-primary"}`}>
                            {selectedCount}/{MAX_ROOMS_PER_GENERATION}
                        </span>
                    </div>
                </div>

                {isOverLimit && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                        <AlertTriangle className="h-4 w-4 shrink-0"/>
                        <span>เลือกห้องเกิน {MAX_ROOMS_PER_GENERATION} ห้อง กรุณาลดจำนวนการเลือก</span>
                    </div>
                )}

                <div
                    className="mt-3 flex items-center justify-between gap-3 rounded-lg p-3 text-sm font-medium"
                    style={{backgroundColor: cycleStyle.bg, color: cycleStyle.text}}
                >
                    <div className="flex min-w-0 items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0"/>
                        {existingCycle ? (
                            <span className="truncate">
                                มีรอบบิลของเดือนนี้อยู่แล้ว · สถานะ: {existingCycle.status ? INVOICE_STATUS_LABEL[existingCycle.status] : '-'}
                                {(existingCycle.totalAmount ?? 0) > 0
                                    ? ` · ยอดรวม ${formatCurrency(existingCycle.totalAmount ?? 0)} บาท`
                                    : ''}
                            </span>
                        ) : (
                            <span>ยังไม่มีรอบบิลสำหรับเดือนนี้</span>
                        )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                    {showDeleteCycle && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="shrink-0 gap-1.5 border-destructive/40 bg-white/60 text-destructive hover:bg-white/80"
                            onClick={onDeleteCycle}
                        >
                            <Trash2 className="h-4 w-4"/>{t(MessageKeyMap.content.draftCycleDeleteButton)}
                        </Button>
                    )}
                    {existingCycle && onPrintAll && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="shrink-0 gap-1.5 border-current/30 bg-white/60 hover:bg-white/80"
                            disabled={!canPrintAll}
                            onClick={onPrintAll}
                        >
                            <Printer className="h-4 w-4"/>พิมพ์ใบแจ้งหนี้ทั้งหมด
                        </Button>
                    )}
                    {(existingCycle?.status === 'DRAFT' || existingCycle?.status === 'PUBLISHED') && (
                        <Button
                            size="sm"
                            variant="outline"
                            className="shrink-0 border-current/30 bg-white/60 hover:bg-white/80"
                            disabled={existingCycle.status === 'DRAFT' && hasStaleDraft}
                            onClick={onOpenGlobalAction}
                        >
                            {existingCycle.status === 'DRAFT' ? 'เผยแพร่ทั้งหมด' : 'ยืนยันชำระแล้วทั้งหมด'}
                        </Button>
                    )}
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
