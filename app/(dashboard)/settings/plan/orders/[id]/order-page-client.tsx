'use client'

import {useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {ArrowLeft, Printer, ReceiptText, XCircle} from "lucide-react";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
import {Button} from "@/components/ui/button";
import type {PlanOrderDetail} from "@/server/tenant/applications/tenant-plan-purchase-read/tenantPlanPurchaseRead.orchestrator";
import type {PlatformPaymentChannel as PaymentChannel} from "@/server/tenant/domain/contracts/platformPaymentChannel.repository";
import type {PlatformSellerProfile} from "@/server/tenant/domain/contracts/platformSeller.repository";
import {formatCurrency} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {PlatformPaymentChannel} from "../../components/PlatformPaymentChannel";
import {PlanPurchaseCancelDialog} from "../../components/PlanPurchaseCancelDialog";
import {SupportLineLink} from "../../components/SupportLineLink";
import {OrderSlipForm} from "./components/OrderSlipForm";
import {formatThaiDate} from "../../components/thaiDate";

interface OrderPageClientProps {
    // null = เปิดไม่ได้ (ไม่มีสิทธิ์ purchase_plan / โหลดไม่สำเร็จ)
    order: PlanOrderDetail | null;
    paymentChannel: PaymentChannel | null;
    // ผู้ขาย ณ ตอนนี้ (ใบเสร็จใช้ค่าที่ snapshot ไว้ตอนออก) — null = แอดมินยังไม่ตั้งค่า docs/feature/tenant/plan-purchase-receipt.md
    seller?: PlatformSellerProfile | null;
    // signed URL ของสลิปที่แนบ (sign ใน page.tsx เฉพาะใบรอตรวจสอบ/อนุมัติแล้ว) — null = ไม่มี/sign ไม่สำเร็จ
    slipUrl?: string | null;
}

type DisplayStatus = PlanOrderDetail['status'] | 'EXPIRED';

const STATUS_BADGE: Record<DisplayStatus, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    AWAITING_PAYMENT: {label: MessageKeyMap.content.orderStatusAwaitingPayment, variant: 'secondary'},
    PENDING: {label: MessageKeyMap.content.orderStatusPending, variant: 'secondary'},
    APPROVED: {label: MessageKeyMap.content.orderStatusApproved, variant: 'default'},
    REJECTED: {label: MessageKeyMap.content.orderStatusRejected, variant: 'destructive'},
    CANCELED: {label: MessageKeyMap.content.orderStatusCanceled, variant: 'outline'},
    EXPIRED: {label: MessageKeyMap.content.orderStatusExpired, variant: 'outline'},
};

const KIND_LABEL: Record<PlanOrderDetail['kind'], string> = {
    NEW: MessageKeyMap.content.orderKindNew,
    RENEWAL: MessageKeyMap.content.orderKindRenewal,
    UPGRADE: MessageKeyMap.content.orderKindUpgrade,
};

const STATUS_HINT: Partial<Record<DisplayStatus, string>> = {
    PENDING: MessageKeyMap.content.orderPendingHint,
    APPROVED: MessageKeyMap.content.orderApprovedHint,
    CANCELED: MessageKeyMap.content.orderCanceledHint,
    EXPIRED: MessageKeyMap.content.orderExpiredHint,
};

function formatDateTime(date: Date | string) {
    return new Date(date).toLocaleString('th-TH', {day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'});
}

// Rule E — ช่วงวันที่จริงหลังอนุมัติ; ก่อนอนุมัติยังไม่รู้วันเริ่ม (ขึ้นกับวันอนุมัติ) ต่ออายุบอกได้ว่าต่อจากวันสิ้นสุดเดิม
function periodText(order: PlanOrderDetail): string {
    if (order.periodStart && order.periodEnd) {
        return t(MessageKeyMap.content.orderPeriodRange, {start: formatThaiDate(order.periodStart), end: formatThaiDate(order.periodEnd)});
    }
    if (order.kind === 'RENEWAL' && order.fromPeriodEnd) {
        return t(MessageKeyMap.content.orderPeriodAfter, {value: order.billingPeriodDays, date: formatThaiDate(order.fromPeriodEnd)});
    }
    return t(MessageKeyMap.content.orderPeriodFromApproval, {value: order.billingPeriodDays});
}

function SellerBlock({seller}: { seller: PlatformSellerProfile | null }) {
    const lines = [seller?.legalName, seller?.address, seller?.email, seller?.lineId && `LINE ${seller.lineId}`].filter(Boolean);
    return (
        <div className="space-y-0.5" data-testid="order-seller">
            <p className="text-xs text-muted-foreground">{t(MessageKeyMap.content.orderSeller)}</p>
            <p className="font-medium text-foreground">{seller?.brandName ?? '-'}</p>
            {lines.map((line) => <p key={line as string} className="whitespace-pre-line text-muted-foreground">{line}</p>)}
        </div>
    );
}

// APP-18 — ใบสั่งซื้อ: ยอดที่ล็อกไว้, ช่องทางชำระ (APP-01), แนบสลิป, ยกเลิก, พิมพ์ docs/feature/launch/phase1-sales-launch.md § 3
export function OrderPageClient({order, paymentChannel, seller = null, slipUrl = null}: OrderPageClientProps) {
    const router = useRouter();
    const [isCanceling, setIsCanceling] = useState(false);

    if (!order) {
        return <p className="py-10 text-center text-sm text-muted-foreground">{t(MessageKeyMap.content.orderLoadError)}</p>;
    }

    const displayStatus: DisplayStatus = order.isExpired ? 'EXPIRED' : order.status;
    const canPay = displayStatus === 'AWAITING_PAYMENT';
    // BR-25: แนบสลิปแล้ว (PENDING) ยกเลิกเองไม่ได้ — รอแอดมินตรวจ
    const canCancel = displayStatus === 'AWAITING_PAYMENT';
    const hint = STATUS_HINT[displayStatus];
    const isApproved = order.status === 'APPROVED';

    return (
        <>
            <div className="mb-4 flex items-center justify-between gap-2 print:hidden">
                <Link href="/settings/plan" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="h-4 w-4"/>{t(MessageKeyMap.content.orderBack)}
                </Link>
                <div className="flex gap-2">
                    {/* Rule G — ใบเสร็จรับเงินมีเฉพาะใบที่อนุมัติแล้ว (ใบที่อนุมัติก่อนมีระบบใบเสร็จไม่มีปุ่ม — D2) */}
                    {isApproved && order.activeReceiptNo && (
                        <Button asChild size="sm">
                            <Link href={`/settings/plan/orders/${order.id}/receipt`}>
                                <ReceiptText className="mr-1 h-4 w-4"/>{t(MessageKeyMap.content.orderViewReceipt)}
                            </Link>
                        </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => window.print()}>
                        <Printer className="mr-1 h-4 w-4"/>{t(MessageKeyMap.content.orderPrint)}
                    </Button>
                    {canCancel && (
                        <Button variant="outline" size="sm" onClick={() => setIsCanceling(true)}
                                className="border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">
                            <XCircle className="mr-1 h-4 w-4"/>{t(MessageKeyMap.content.orderCancel)}
                        </Button>
                    )}
                </div>
            </div>

            <div className="mx-auto max-w-2xl space-y-4">
                <Card>
                    <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
                        <CardTitle className="text-xl" data-testid="order-no">{t(MessageKeyMap.content.orderTitle, {value: order.orderNo})}</CardTitle>
                        <Badge variant={STATUS_BADGE[displayStatus].variant} data-testid="order-status">
                            {t(STATUS_BADGE[displayStatus].label)}
                        </Badge>
                    </CardHeader>
                    <CardContent className="space-y-4 text-sm">
                        <dl className="grid grid-cols-2 gap-2">
                            <dt className="text-muted-foreground">{t(MessageKeyMap.content.orderIssuedAt)}</dt>
                            <dd className="text-right text-foreground">{formatDateTime(order.createdAt)}</dd>
                            {order.expiresAt && order.status === 'AWAITING_PAYMENT' && (
                                <>
                                    <dt className="text-muted-foreground">{t(MessageKeyMap.content.orderExpiresAt)}</dt>
                                    <dd className="text-right text-foreground" data-testid="order-expires-at">{formatDateTime(order.expiresAt)}</dd>
                                </>
                            )}
                        </dl>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <SellerBlock seller={seller}/>
                            <div className="space-y-0.5" data-testid="order-buyer">
                                <p className="text-xs text-muted-foreground">{t(MessageKeyMap.content.orderBuyer)}</p>
                                <p className="font-medium text-foreground">{order.buyer.dormName}</p>
                                <p className="text-muted-foreground">{t(MessageKeyMap.content.orderBuyerOwner)} {order.buyer.ownerName}</p>
                            </div>
                        </div>

                        <div className="space-y-1 rounded-lg border border-border p-3">
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-foreground">
                                    {t(KIND_LABEL[order.kind], {value: order.planName})}
                                    <span className="block text-xs text-muted-foreground" data-testid="order-period">{periodText(order)}</span>
                                </span>
                                <span className="text-foreground">{formatCurrency(order.listPrice ?? order.amount + order.creditAmount)} บาท</span>
                            </div>
                            {order.creditAmount > 0 && (
                                <div className="flex items-center justify-between gap-3" data-testid="order-credit">
                                    <span className="text-muted-foreground">{t(MessageKeyMap.content.orderCredit)}</span>
                                    <span className="text-foreground">-{formatCurrency(order.creditAmount)} บาท</span>
                                </div>
                            )}
                            <div className="flex items-center justify-between gap-3 border-t border-border pt-1">
                                {/* Rule H — อนุมัติแล้ว = รับเงินแล้ว */}
                                <span className="font-medium text-foreground" data-testid="order-total-label">
                                    {t(isApproved ? MessageKeyMap.content.orderTotalPaid : MessageKeyMap.content.orderTotal)}
                                </span>
                                <span className="text-lg font-semibold text-foreground" data-testid="order-total">{formatCurrency(order.amount)} บาท</span>
                            </div>
                        </div>

                        {(displayStatus === 'PENDING' || isApproved) && (
                            <dl className="grid grid-cols-2 gap-2" data-testid="order-payment">
                                <dt className="col-span-2 text-xs text-muted-foreground">{t(MessageKeyMap.content.orderPayment)}</dt>
                                <dt className="text-muted-foreground">{t(MessageKeyMap.content.orderPaymentMethod)}</dt>
                                <dd className="text-right text-foreground">{t(MessageKeyMap.content.orderPaymentBankTransfer)}</dd>
                                {order.slipSubmittedAt && (
                                    <>
                                        <dt className="text-muted-foreground">{t(MessageKeyMap.content.orderPaidAt)}</dt>
                                        <dd className="text-right text-foreground">{formatThaiDate(order.slipSubmittedAt)}</dd>
                                    </>
                                )}
                                {isApproved && order.reviewedAt && (
                                    <>
                                        <dt className="text-muted-foreground">{t(MessageKeyMap.content.orderApprovedAt)}</dt>
                                        <dd className="text-right text-foreground">{formatThaiDate(order.reviewedAt)}</dd>
                                    </>
                                )}
                            </dl>
                        )}

                        {canPay && order.rejectReason && (
                            <p className="rounded-lg border border-destructive p-3 text-destructive" data-testid="order-reject-reason">
                                {t(MessageKeyMap.content.orderRejectedReason, {value: order.rejectReason})}
                            </p>
                        )}
                        {hint && <p className="text-muted-foreground" data-testid="order-hint">{t(hint)}</p>}
                        {/* รอตรวจสอบ — ช่องทางถามเจ้าหน้าที่ (ตอนรอชำระ ลิงก์อยู่ในกล่องช่องทางชำระแล้ว) */}
                        {displayStatus === 'PENDING' && (
                            <div className="print:hidden"><SupportLineLink url={paymentChannel?.lineOaUrl}/></div>
                        )}
                    </CardContent>
                </Card>

                {(displayStatus === 'PENDING' || displayStatus === 'APPROVED') && order.hasSlip && (
                    <Card data-testid="order-slip">
                        <CardHeader className="space-y-1">
                            <CardTitle className="text-base">{t(MessageKeyMap.content.orderSlipAttached)}</CardTitle>
                            {order.slipSubmittedAt && (
                                <p className="text-xs text-muted-foreground">{t(MessageKeyMap.content.orderSlipSentAt, {value: formatDateTime(order.slipSubmittedAt)})}</p>
                            )}
                        </CardHeader>
                        <CardContent>
                            {slipUrl ? (
                                <img src={slipUrl} alt={t(MessageKeyMap.content.orderSlipAttached)}
                                     className="mx-auto max-h-[60vh] w-full rounded-md border border-border object-contain"/>
                            ) : (
                                <p className="text-sm text-muted-foreground">{t(MessageKeyMap.content.orderSlipUnavailable)}</p>
                            )}
                        </CardContent>
                    </Card>
                )}

                {canPay && (
                    <>
                        <p className="text-sm text-muted-foreground">{t(MessageKeyMap.content.orderPayHint)}</p>
                        <PlatformPaymentChannel channel={paymentChannel} amount={order.amount}/>
                        <div className="print:hidden">
                            <OrderSlipForm orderId={order.id} onSuccess={() => router.refresh()}/>
                        </div>
                    </>
                )}
            </div>

            {isCanceling && (
                <PlanPurchaseCancelDialog
                    purchase={{id: order.id, planName: order.planName}}
                    onClose={() => setIsCanceling(false)}
                    onSuccess={() => router.refresh()}
                />
            )}
        </>
    );
}
