'use client'

import {useRef, useState} from "react";
import {toast} from "sonner";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {handleActionResponse} from "@/server/share/libs/handleActionResponse";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {tenantPlanPurchaseSlipReadAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchaseSlipRead.action";
import {useRouter} from "next/navigation";
import {CheckCircle2, Package} from "lucide-react";
import {Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {PlanPurchaseLatest, TenantPlanSummary} from "@/server/tenant/domain/repositories/tenant.repository";
import {isOrderExpired} from "@/server/tenant/domain/services/planPurchaseOrder.service";
import {PlanChangeQuote} from "@/server/tenant/domain/services/planChangePricing.service";
import {QuotaFeature} from "@/server/tenant/domain/services/planQuotaFit.service";
import {GRACE_PERIOD_DAYS} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";
import type {TenantSummaryReadResult} from "@/server/tenant/applications/tenant-summary-read/tenantSummaryRead.orchestrator";
import {PurchasePlanDialog} from "./components/PurchasePlanDialog";
import {planLimitLines} from "./components/planLimitLines";
import {PlanPurchaseStatusNotice} from "./components/PlanPurchaseStatusNotice";
import {PlanPurchaseHistory, PlanPurchaseHistoryPage} from "./components/PlanPurchaseHistory";
import {PlanPurchaseCancelDialog} from "./components/PlanPurchaseCancelDialog";
import {PlanPurchaseSlipDialog} from "./components/PlanPurchaseSlipDialog";
import {SupportLineLink} from "./components/SupportLineLink";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";
import {formatCurrency} from "@/app/(dashboard)/(protected)/billing/components/billing.types";

const STATUS_LABEL: Record<TenantSummaryReadResult['status'], { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
    TRIALING: {label: 'ทดลองใช้งาน', variant: 'secondary'},
    ACTIVE: {label: 'ใช้งานอยู่', variant: 'default'},
    PAST_DUE: {label: 'ค้างชำระ', variant: 'destructive'},
    EXPIRED: {label: 'หมดอายุ', variant: 'destructive'},
    CANCELED: {label: 'ยกเลิกแล้ว', variant: 'outline'},
};

function formatDate(date: Date | string | null) {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric'});
}

type AllowedPlanChangeQuote = Extract<PlanChangeQuote, { allowed: true }>;

const KIND_BUTTON_LABEL: Record<AllowedPlanChangeQuote['kind'], string> = {
    NEW: 'ซื้อแผนนี้',
    RENEWAL: 'ต่ออายุแผนนี้',
    UPGRADE: 'อัปเกรดแผนนี้',
};

// เหตุผลที่กดซื้อ/ต่ออายุ/อัปเกรดแผนนี้ไม่ได้ตอนนี้ — server เป็นด่านสุดท้ายที่ enforce จริงอยู่แล้ว ข้อความนี้เป็นแค่ UX
const QUOTA_LABEL: Record<QuotaFeature, string> = {rooms: 'ห้อง', workspaces: 'หอ', users: 'ผู้ใช้'};

function blockedReasonText(quote: Extract<PlanChangeQuote, { allowed: false }>): string {
    // BR-37 — บอกว่าใช้อยู่เท่าไร/แผนนี้ได้เท่าไร ให้ลูกค้ารู้ว่าต้องลดอะไร
    if (quote.reason === 'OVER_QUOTA') {
        const usage = quote.overages.map((o) => `${QUOTA_LABEL[o.feature]} ${o.current}/${o.limit}`).join(', ');
        return `ใช้งานเกินโควตาของแผนนี้: ${usage} — ลดให้อยู่ในโควตาก่อน`;
    }
    if (quote.reason === 'RENEWAL_TOO_EARLY') return `ต่ออายุแผนนี้ได้ตั้งแต่วันที่ ${formatDate(quote.opensAt)}`;
    if (quote.reason === 'DOWNGRADE_NOT_ALLOWED') return 'ลดระดับแผนนี้ได้หลังจากรอบปัจจุบันสิ้นสุด';
    return 'ไม่สามารถเปลี่ยนเป็นแผนนี้ได้ในขณะนี้';
}

export interface PlanPageClientProps {
    summary: TenantSummaryReadResult | null;
    plans: TenantPlanSummary[];
    latestPurchase: PlanPurchaseLatest | null;
    // quote ต่อ planId — แผนที่ไม่มี key = quote โหลดไม่สำเร็จ (fail-open ดู page.tsx)
    quotes: Record<string, PlanChangeQuote>;
    // null = ไม่แสดงประวัติ (caller ไม่มี purchase_plan หรือโหลดไม่สำเร็จ)
    initialHistory: PlanPurchaseHistoryPage | null;
    // APP-18 (D2) — วันสิ้นสุดรอบใหม่โดยประมาณต่อ planId (มากับ quote) แสดงในหน้ายืนยันราคา
    estimatedPeriodEnds: Record<string, Date | null>;
    // ลิงก์ LINE OA ถามเจ้าหน้าที่ก่อนซื้อ — null/ไม่ส่ง = แพลตฟอร์มยังไม่ตั้ง ไม่แสดงลิงก์
    lineOaUrl?: string | null;
}

// รายการที่ dialog ยกเลิก/ดูสลิปต้องใช้ — มาได้ทั้งจาก notice (latest) และแถวประวัติ
type PurchaseTarget = { id: string; planName: string };

// เปลี่ยนเมื่อข้อมูลหน้าแรกเปลี่ยนจริง (รายการ/สถานะ/จำนวน) — ใช้เป็น key ให้ PlanPurchaseHistory reset หลัง refresh
function historyKey(history: PlanPurchaseHistoryPage): string {
    return `${history.total}:${history.items.map((item) => `${item.id}.${item.status}`).join(',')}`;
}

// ข้อมูลทั้งหมดมาจาก page.tsx (Server Component) — หลัง mutation เรียก router.refresh() ให้ server ดึงใหม่ แทน fetch-on-flag เดิม
export function PlanPageClient({summary, plans, latestPurchase, quotes, initialHistory, estimatedPeriodEnds, lineOaUrl = null}: PlanPageClientProps) {
    const router = useRouter();
    const {hasPermission} = useDashboardProfile();
    const [purchasingPlan, setPurchasingPlan] = useState<TenantPlanSummary | null>(null);
    const [cancelingPurchase, setCancelingPurchase] = useState<PurchaseTarget | null>(null);
    const [openSlip, setOpenSlip] = useState<{ planName: string; signedUrl: string } | null>(null);
    const [slipLoadingId, setSlipLoadingId] = useState<string | null>(null);
    // กันกดซ้ำระหว่างรอ — ref ไม่ใช่ state เพราะ 2 คลิกใน tick เดียวกันยังเห็น state เดิม
    const signingSlip = useRef(false);
    // ปุ่มยกเลิกเป็นแค่ UX — server action enforce purchase_plan เองอยู่แล้ว
    const canManagePurchase = hasPermission('purchase_plan');

    // sign ตอนกด (event handler ไม่ถูกรันซ้ำแบบ effect ใน dev) แล้วค่อยเปิด dialog พร้อมลิงก์
    const viewSlip = async (purchase: PurchaseTarget) => {
        if (signingSlip.current) return;
        signingSlip.current = true;
        setSlipLoadingId(purchase.id);
        try {
            const res = await tenantPlanPurchaseSlipReadAction({purchaseId: purchase.id});
            if (isResponseError(res)) {
                handleActionResponse(res);
                return;
            }
            setOpenSlip({planName: purchase.planName, signedUrl: res.signedUrl});
        } catch {
            toast.error(t(MessageKeyMap.error.common));
        } finally {
            signingSlip.current = false;
            setSlipLoadingId(null);
        }
    };

    // ใช้ effectiveStatus (คำนวณ lazy expiry แล้ว) ไม่ใช่ status ดิบ — trial ที่เลยกำหนดต้องแสดงเป็นหมดอายุ
    const statusInfo = summary ? STATUS_LABEL[summary.effectiveStatus] : null;
    // มีใบค้างอยู่ (รอตรวจสอบ หรือรอชำระที่ยังไม่หมดอายุ) = ออกใบใหม่ไม่ได้ (server ก็ block ด้วย
    // TenantPlanPurchasePendingExistsError — ปุ่มนี้เป็นแค่ UX)
    const hasPendingPurchase = latestPurchase?.status === 'PENDING';
    const hasAwaitingOrder = latestPurchase?.status === 'AWAITING_PAYMENT'
        && !isOrderExpired({status: latestPurchase.status, expiresAt: latestPurchase.expiresAt ? new Date(latestPurchase.expiresAt) : null}, new Date());
    const hasOpenPurchase = hasPendingPurchase || hasAwaitingOrder;

    return (
        <>
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-foreground md:text-3xl">แผนการใช้งาน</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    ดูแผนปัจจุบันและซื้อ/อัปเกรดแผนของหอพักคุณ
                </p>
            </div>

            {summary && (
                <Card className="mb-6">
                    <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                                <Package className="h-5 w-5 text-primary"/>
                            </div>
                            <div>
                                <p className="text-sm text-muted-foreground">แผนปัจจุบัน</p>
                                <p className="text-lg font-semibold text-foreground">{summary.planName}</p>
                            </div>
                        </div>
                        <div className="flex flex-col items-start gap-1 sm:items-end">
                            {statusInfo && <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>}
                            {summary.effectiveStatus === 'TRIALING' && summary.trialEndsAt && (
                                <p className="text-xs text-muted-foreground">ทดลองใช้งานถึง {formatDate(summary.trialEndsAt)}</p>
                            )}
                            {summary.effectiveStatus === 'ACTIVE' && summary.currentPeriodEnd && (
                                <p className="text-xs text-muted-foreground">ใช้งานได้ถึง {formatDate(summary.currentPeriodEnd)}</p>
                            )}
                            {summary.effectiveStatus === 'PAST_DUE' && summary.currentPeriodEnd && (
                                <p className="text-xs text-muted-foreground">
                                    สิ้นสุดเมื่อ {formatDate(summary.currentPeriodEnd)} — ผ่อนผันถึง {formatDate(new Date(new Date(summary.currentPeriodEnd).getTime() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000))}
                                </p>
                            )}
                            {summary.effectiveStatus === 'EXPIRED' && summary.status !== 'TRIALING' && summary.currentPeriodEnd && (
                                <p className="text-xs text-muted-foreground">สิ้นสุดเมื่อ {formatDate(summary.currentPeriodEnd)}</p>
                            )}
                        </div>
                    </CardContent>
                </Card>
            )}

            <PlanPurchaseStatusNotice latest={latestPurchase} onCancel={canManagePurchase ? setCancelingPurchase : undefined}/>

            {lineOaUrl && (
                <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    มีคำถามก่อนเลือกแผน? <SupportLineLink url={lineOaUrl}/>
                </p>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
                {plans.map((plan) => {
                    const isCurrentPlan = summary?.planId === plan.id;
                    // ไม่รู้ quote (โหลดไม่สำเร็จ) = fail-open ปล่อยให้กดได้ ให้ server เป็นด่านสุดท้าย (ไม่ล็อกผู้ใช้ไว้เพราะ UI พัง)
                    const quote = quotes[plan.id];
                    const blocked = quote && !quote.allowed;
                    const disabled = hasOpenPurchase || blocked;
                    const label = hasPendingPurchase
                        ? 'รอตรวจสอบสลิป'
                        : hasAwaitingOrder
                            ? 'มีใบสั่งซื้อรอชำระ'
                            : quote?.allowed
                            ? KIND_BUTTON_LABEL[quote.kind]
                            // ไม่รู้ผล/ถูกบล็อก — ถ้าเป็นแผนปัจจุบันคือ "ต่ออายุ" เสมอ (RENEWAL_TOO_EARLY เป็นเหตุผลบล็อกเดียวที่เกิดกับแผนปัจจุบัน)
                            : (isCurrentPlan ? 'ต่ออายุแผนนี้' : 'ซื้อแผนนี้');

                    return (
                        <Card key={plan.id} className={isCurrentPlan ? 'border-primary' : undefined}>
                            <CardHeader>
                                <CardTitle className="flex items-center justify-between">
                                    {plan.name}
                                    {isCurrentPlan && (
                                        <Badge variant="secondary" className="gap-1">
                                            <CheckCircle2 className="h-3 w-3"/>แผนปัจจุบัน
                                        </Badge>
                                    )}
                                </CardTitle>
                                <CardDescription>
                                    {formatCurrency(plan.price)} บาท / {plan.billingPeriodDays} วัน
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <ul className="space-y-2 text-sm text-foreground" data-testid={`plan-limits-${plan.id}`}>
                                    {planLimitLines(plan.limits).map(({icon: Icon, text}) => (
                                        <li key={text} className="flex items-center gap-2">
                                            <Icon className="h-4 w-4 shrink-0 text-muted-foreground"/>
                                            {text}
                                        </li>
                                    ))}
                                </ul>
                            </CardContent>
                            <CardFooter className="flex-col items-stretch gap-2">
                                {!hasOpenPurchase && blocked && (
                                    <p className="text-xs text-muted-foreground" data-testid={`plan-blocked-${plan.id}`}>
                                        {blockedReasonText(quote)}
                                    </p>
                                )}
                                <Button
                                    className="w-full"
                                    disabled={disabled}
                                    onClick={() => setPurchasingPlan(plan)}
                                >
                                    {label}
                                </Button>
                            </CardFooter>
                        </Card>
                    );
                })}
            </div>

            {initialHistory && (
                <PlanPurchaseHistory
                    // key ตามข้อมูลหน้าแรก — router.refresh() ส่งข้อมูลใหม่มา = reset หน้าที่โหลดเพิ่มไว้ ไม่ค้างสถานะเก่า
                    key={historyKey(initialHistory)}
                    initialHistory={initialHistory}
                    slipLoadingId={slipLoadingId}
                    onCancel={setCancelingPurchase}
                    onViewSlip={viewSlip}
                />
            )}

            {cancelingPurchase && (
                <PlanPurchaseCancelDialog
                    purchase={cancelingPurchase}
                    onClose={() => setCancelingPurchase(null)}
                    onSuccess={() => router.refresh()}
                />
            )}

            {openSlip && (
                <PlanPurchaseSlipDialog planName={openSlip.planName} signedUrl={openSlip.signedUrl} onClose={() => setOpenSlip(null)}/>
            )}

            {purchasingPlan && (
                <PurchasePlanDialog
                    plan={purchasingPlan}
                    quote={quotes[purchasingPlan.id]?.allowed ? quotes[purchasingPlan.id] as Extract<PlanChangeQuote, { allowed: true }> : undefined}
                    estimatedPeriodEnd={estimatedPeriodEnds[purchasingPlan.id] ?? null}
                    onClose={() => setPurchasingPlan(null)}
                />
            )}
        </>
    );
}
