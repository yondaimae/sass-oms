'use client'

import {useRef} from "react";
import {useRouter} from "next/navigation";
import {FileText} from "lucide-react";
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {tenantPlanPurchaseAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchase.action";
import {TenantPlanSummary} from "@/server/tenant/domain/repositories/tenant.repository";
import {PlanChangeQuote} from "@/server/tenant/domain/services/planChangePricing.service";
import {PLAN_ORDER_TTL_DAYS} from "@/server/tenant/domain/services/planPurchaseOrder.service";
import {useFormAction} from "@/hooks/useFormAction";
import {formatCurrency} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {planLimitLines} from "./planLimitLines";

type AllowedPlanChangeQuote = Extract<PlanChangeQuote, { allowed: true }>;

interface PurchasePlanDialogProps {
    plan: TenantPlanSummary;
    // undefined = โควตยังไม่รู้ (เช่น quote fetch พัง) — fail-open แสดงเป็นซื้อแผนใหม่ราคาเต็ม เหมือนพฤติกรรมเดิมก่อนมี quote
    // (ปุ่มเปิด dialog นี้ถูก disable ไปแล้วตอน quote บอกว่า allowed:false จากหน้า /settings/plan จึงเปิดมาถึงนี่ได้แค่ 2 กรณีนี้)
    quote?: AllowedPlanChangeQuote;
    // D2 — วันสิ้นสุดรอบใหม่ "ถ้าอนุมัติวันนี้" (null = ไม่รู้) วันจริงคิดตอนแอดมินอนุมัติ
    estimatedPeriodEnd: Date | null;
    onClose: () => void;
}

const KIND_TITLE: Record<AllowedPlanChangeQuote['kind'], (name: string) => string> = {
    NEW: (name) => `ซื้อแผน ${name}`,
    RENEWAL: (name) => `ต่ออายุแผน ${name}`,
    UPGRADE: (name) => `อัปเกรดเป็นแผน ${name}`,
};

function formatDate(date: Date | string) {
    return new Date(date).toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric'});
}

// APP-18 — ขั้นยืนยันราคา: ยังไม่บันทึกอะไรจนกว่าจะกดยืนยัน (Rule A) แล้วไปหน้าใบสั่งซื้อเพื่อชำระ/แนบสลิป
// ดู docs/feature/launch/phase1-sales-launch.md § 3
export function PurchasePlanDialog({plan, quote, estimatedPeriodEnd, onClose}: PurchasePlanDialogProps) {
    const router = useRouter();
    const kind = quote?.kind ?? 'NEW';
    const amountDue = quote?.amountDue ?? plan.price;
    const creditAmount = quote?.creditAmount ?? 0;
    const remainingDays = quote?.remainingDays ?? 0;
    const periodDays = quote?.newPeriodDays ?? plan.billingPeriodDays;
    // id ของใบที่เพิ่งออก — onSuccess ของ useFormAction ไม่ได้รับ response มาด้วย
    const orderId = useRef<string | null>(null);

    const {isLoading, onSubmit} = useFormAction<void>(
        async () => {
            const res = await tenantPlanPurchaseAction({planId: plan.id});
            if (!isResponseError(res)) orderId.current = res.id;
            return res;
        },
        () => router.push(`/settings/plan/orders/${orderId.current}`),
        'ออกใบสั่งซื้อแล้ว',
    );

    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{KIND_TITLE[kind](plan.name)}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                    <ul className="space-y-2 text-sm text-foreground" data-testid="confirm-limits">
                        {planLimitLines(plan.limits).map(({icon: Icon, text}) => (
                            <li key={text} className="flex items-center gap-2">
                                <Icon className="h-4 w-4 shrink-0 text-muted-foreground"/>
                                {text}
                            </li>
                        ))}
                    </ul>

                    <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3 text-sm">
                        <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">ราคาแผน</span>
                            <span className="text-foreground">{formatCurrency(plan.price)} บาท</span>
                        </div>
                        {/* BR-14 — ต่ออายุด้วยราคาที่ล็อกไว้ (ต่ำกว่าราคาปัจจุบัน) บอกให้รู้ว่าทำไมยอดไม่เท่าราคาแผน */}
                        {kind === 'RENEWAL' && amountDue !== plan.price && (
                            <div className="flex items-center justify-between" data-testid="locked-price-line">
                                <span className="text-muted-foreground">ราคาเดิมที่คุณซื้อไว้</span>
                                <span className="text-foreground">{formatCurrency(amountDue)} บาท</span>
                            </div>
                        )}
                        {creditAmount > 0 && (
                            <div className="flex items-center justify-between" data-testid="credit-line">
                                <span className="text-muted-foreground">ส่วนลดจากวันที่เหลือ {remainingDays} วัน</span>
                                <span className="text-foreground">-{formatCurrency(creditAmount)} บาท</span>
                            </div>
                        )}
                        <div className="flex items-center justify-between border-t border-border pt-1">
                            <span className="text-muted-foreground">ยอดที่ต้องชำระ</span>
                            <span className="font-semibold text-foreground" data-testid="amount-due">
                                {formatCurrency(amountDue)} บาท / {periodDays} วัน
                            </span>
                        </div>
                        {estimatedPeriodEnd && (
                            <div className="flex items-center justify-between" data-testid="estimated-period-end">
                                <span className="text-muted-foreground">ใช้งานได้ถึง (ถ้าอนุมัติวันนี้)</span>
                                <span className="text-foreground">ประมาณ {formatDate(estimatedPeriodEnd)}</span>
                            </div>
                        )}
                    </div>

                    {kind === 'RENEWAL' && (
                        <p data-testid="renewal-note" className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
                            ระยะเวลาใหม่จะนับต่อจากวันสิ้นสุดเดิม (รวมช่วงผ่อนผัน 3 วัน) — หากแผนสิ้นสุดและพ้นช่วงผ่อนผันไปแล้ว
                            จะนับจากวันที่อนุมัติ และแผนจะกลับมาใช้งานได้หลังเจ้าหน้าที่อนุมัติ
                        </p>
                    )}

                    {kind === 'UPGRADE' && (
                        <p data-testid="upgrade-note" className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
                            ระยะเวลาที่เหลือของแผนเดิมถูกหักเป็นส่วนลดในยอดที่ต้องชำระแล้ว รอบใหม่จึงนับจากวันที่อนุมัติ ไม่ต่อจากวันสิ้นสุดเดิม
                            — ส่วนลดคิดจากวันเต็มที่เหลือ ณ วันที่ออกใบ ส่วนลดจะลดลงทุกวันจนกว่าจะออกใบ เมื่อออกใบแล้วยอดในใบจะล็อกไว้
                        </p>
                    )}

                    <p className="text-xs text-muted-foreground" data-testid="order-next-step">
                        กดยืนยันเพื่อออกใบสั่งซื้อ (ชำระภายใน {PLAN_ORDER_TTL_DAYS} วัน) — ใบสั่งซื้อจะแสดงช่องทางชำระเงินและให้แนบสลิป
                    </p>

                    <div className="flex justify-end gap-3">
                        <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>ยกเลิก</Button>
                        <Button type="button" disabled={isLoading} onClick={() => onSubmit()}>
                            {isLoading
                                ? <><span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>กำลังดำเนินการ...</>
                                : <><FileText className="mr-2 h-4 w-4"/>ยืนยันและออกใบสั่งซื้อ</>}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
