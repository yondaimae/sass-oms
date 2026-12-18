'use client'

import {useMemo} from "react";
import {Info, LucideIcon, PieChart, Zap} from "lucide-react";
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Tooltip, TooltipContent, TooltipTrigger} from "@/components/ui/tooltip";
import {IResponseBillingCyclePeriod} from "@/server/billing/applications/dto/billingCycle.dto";
import {
    categoryMeta,
    computeCycleBreakdown,
    formatBillingPeriod,
    formatCurrency,
    getCycleStyle,
    INVOICE_STATUS_LABEL,
    monthOptions,
    UTILITY_ELECTRIC_LABEL,
    UTILITY_WATER_LABEL,
} from "./billing.types";

interface CycleSummaryDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    cyclePeriod: IResponseBillingCyclePeriod | null;
    cycleMonth: number;
    cycleYear: number;
    periodPreview: {startDate: Date; endDate: Date} | null;
}

interface CategoryRow {
    key: string;
    label: string;
    icon: LucideIcon;
    color: string;
    description?: string;
}

const CATEGORY_ROWS: CategoryRow[] = [
    {key: 'BASE_RENT', label: categoryMeta.BASE_RENT.label, icon: categoryMeta.BASE_RENT.icon, color: categoryMeta.BASE_RENT.color},
    {key: 'UTILITY_WATER', label: UTILITY_WATER_LABEL, icon: categoryMeta.UTILITY.icon, color: categoryMeta.UTILITY.color},
    {key: 'UTILITY_ELECTRIC', label: UTILITY_ELECTRIC_LABEL, icon: Zap, color: '#eab308'},
    {key: 'UTILITY_OTHER', label: categoryMeta.UTILITY.label, icon: categoryMeta.UTILITY.icon, color: categoryMeta.UTILITY.color},
    {key: 'SUBSCRIPTION', ...categoryMeta.SUBSCRIPTION},
    {key: 'COMMON_EXPENSE', ...categoryMeta.COMMON_EXPENSE},
    {key: 'ADJUSTMENT', ...categoryMeta.ADJUSTMENT},
    {key: 'SPECIAL_CHARGE', ...categoryMeta.SPECIAL_CHARGE},
];

const STATUS_ORDER: Array<'DRAFT' | 'PUBLISHED' | 'PAID'> = ['DRAFT', 'PUBLISHED', 'PAID'];

export function CycleSummaryDialog({
    open,
    onOpenChange,
    cyclePeriod,
    cycleMonth,
    cycleYear,
    periodPreview,
}: CycleSummaryDialogProps) {
    const existingCycle = cyclePeriod?.id ? cyclePeriod : undefined;
    const displayPeriod = existingCycle?.startDate && existingCycle?.endDate
        ? {startDate: existingCycle.startDate, endDate: existingCycle.endDate}
        : periodPreview;

    const {categoryTotals, statusBreakdown, grandTotal, roomStats} = useMemo(
        () => computeCycleBreakdown(cyclePeriod),
        [cyclePeriod],
    );

    const cycleStyle = getCycleStyle(existingCycle?.status ?? null);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <PieChart className="h-5 w-5"/>
                        สรุปรอบบิล {monthOptions.find((m) => m.value === cycleMonth)?.label} {cycleYear}
                    </DialogTitle>
                    {displayPeriod && (
                        <p className="text-xs font-semibold text-primary">
                            ช่วงบิล: {formatBillingPeriod(displayPeriod.startDate, displayPeriod.endDate)}
                        </p>
                    )}
                    {existingCycle && (
                        <span
                            className="mt-1 inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
                            style={{backgroundColor: cycleStyle.bg, color: cycleStyle.text}}
                        >
                            สถานะ: {existingCycle.status}
                        </span>
                    )}
                </DialogHeader>

                {!existingCycle ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีรอบบิลสำหรับเดือนนี้</p>
                ) : (
                    <div className="space-y-5">
                        {/* สรุปตามหมวดหมู่ค่าใช้จ่าย */}
                        <div>
                            <h3 className="mb-2 text-sm font-semibold text-foreground">สรุปตามหมวดหมู่ค่าใช้จ่าย</h3>
                            <div className="space-y-2">
                                {CATEGORY_ROWS.filter((row) => categoryTotals.has(row.key)).map((row) => {
                                    const Icon = row.icon;
                                    const amount = categoryTotals.get(row.key) ?? 0;
                                    const percent = grandTotal > 0 ? Math.min(Math.round((amount / grandTotal) * 100), 100) : 0;
                                    return (
                                        <div key={row.key} className="rounded-lg border border-border p-2.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <Icon className="h-4 w-4 shrink-0" style={{color: row.color}}/>
                                                    <span className="text-sm text-foreground">{row.label}</span>
                                                    {row.description && (
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground"/>
                                                            </TooltipTrigger>
                                                            <TooltipContent className="max-w-64">{row.description}</TooltipContent>
                                                        </Tooltip>
                                                    )}
                                                </div>
                                                <span className="font-mono text-sm font-semibold text-foreground">
                                                    {formatCurrency(amount)} บาท
                                                </span>
                                            </div>
                                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                                                <div
                                                    className="h-full rounded-full transition-all duration-300"
                                                    style={{width: `${percent}%`, backgroundColor: row.color}}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                                {categoryTotals.size === 0 && (
                                    <p className="text-center text-sm text-muted-foreground">ยังไม่มีรายการในรอบบิลนี้</p>
                                )}
                            </div>
                        </div>

                        {/* สรุปตามสถานะ Invoice */}
                        <div>
                            <h3 className="mb-2 text-sm font-semibold text-foreground">สรุปตามสถานะ Invoice</h3>
                            <div className="grid grid-cols-3 gap-2">
                                {STATUS_ORDER.map((status) => {
                                    const style = getCycleStyle(status);
                                    const data = statusBreakdown[status];
                                    return (
                                        <div key={status} className="rounded-lg p-2.5 text-center" style={{backgroundColor: style.bg}}>
                                            <p className="text-xs font-medium" style={{color: style.text}}>{INVOICE_STATUS_LABEL[status]}</p>
                                            <p className="mt-1 text-lg font-bold" style={{color: style.text}}>{data.count}</p>
                                            <p className="text-xs" style={{color: style.text}}>{formatCurrency(data.amount)} บาท</p>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* สรุปห้อง */}
                        <div>
                            <h3 className="mb-2 text-sm font-semibold text-foreground">สรุปห้อง</h3>
                            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                                <div className="rounded-lg bg-muted p-2.5 text-center">
                                    <p className="text-lg font-bold text-foreground">{roomStats.total}</p>
                                    <p className="text-xs text-muted-foreground">ห้องทั้งหมด</p>
                                </div>
                                <div className="rounded-lg bg-muted p-2.5 text-center">
                                    <p className="text-lg font-bold text-foreground">{roomStats.invoiced}</p>
                                    <p className="text-xs text-muted-foreground">ออกบิลแล้ว</p>
                                </div>
                                <div className="rounded-lg bg-muted p-2.5 text-center">
                                    <p className="text-lg font-bold text-foreground">{roomStats.notInvoiced}</p>
                                    <p className="text-xs text-muted-foreground">ยังไม่ออกบิล</p>
                                </div>
                                <div className="rounded-lg bg-muted p-2.5 text-center">
                                    <p className="text-lg font-bold text-foreground">{roomStats.meterReady}</p>
                                    <p className="text-xs text-muted-foreground">มิเตอร์ครบ</p>
                                </div>
                            </div>
                        </div>

                        {/* Grand Total */}
                        <div className="flex items-center justify-between rounded-lg bg-primary/10 p-3">
                            <span className="text-sm font-semibold text-foreground">ยอดรวมทั้งหมด</span>
                            <span className="text-lg font-bold text-primary">{formatCurrency(grandTotal)} บาท</span>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
