import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {evaluatePlanChange, PlanChangeQuote} from "@/server/tenant/domain/services/planChangePricing.service";
import {
    TenantNotFoundError,
    TenantPlanNotFoundError,
    TenantPlanNotPurchasableError,
} from "@/server/tenant/domain/errors/tenant.error";
import {computeNextPeriodEnd} from "@/server/tenant/domain/services/planPeriod.service";
import {PlanQuotaFitChecker} from "@/server/tenant/applications/plan-quota-fit/planQuotaFit.checker";

export interface TenantPlanQuoteCommand {
    workSpaceId: string;
    tenantId: string;
    planId: string;
}

export interface TenantPlanQuoteResult {
    planId: string;
    quote: PlanChangeQuote;
    // APP-18 (D2) — วันสิ้นสุดรอบใหม่ "ถ้าอนุมัติวันนี้" (วันจริงคิดตอนอนุมัติ) null เมื่อเปลี่ยนแผนนี้ไม่ได้
    estimatedPeriodEnd: Date | null;
}

// อ่านอย่างเดียว ไม่เขียนอะไรเลย — ให้หน้า /settings/plan รู้ล่วงหน้าว่าถ้าเลือกแผนนี้ต้องโอนเท่าไร/ทำไมกดซื้อไม่ได้
// ก่อน submit จริง (เห็นยอดตรงกับที่ TenantPlanPurchaseOrchestrator จะบันทึกเป๊ะๆ เพราะใช้ evaluatePlanChange ตัวเดียวกัน)
// ไม่คืนชื่อ/ราคาแผน — ฝั่ง UI มีอยู่แล้วจาก listPurchasablePlans()
export class TenantPlanQuoteOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly quotaFit: Pick<PlanQuotaFitChecker, 'findOverages'>,
    ) {
    }

    async execute(command: TenantPlanQuoteCommand): Promise<TenantPlanQuoteResult> {
        const plan = await this.tenantRepository.findPlanById(command.planId);
        if (!plan) {
            throw new TenantPlanNotFoundError();
        }
        if (!plan.isPurchasable) {
            throw new TenantPlanNotPurchasableError();
        }

        const summary = await this.tenantRepository.findSummaryByWorkSpaceId(command.workSpaceId);
        if (!summary) {
            throw new TenantNotFoundError();
        }
        const currentPlan = summary.planId === plan.id ? plan : await this.tenantRepository.findPlanById(summary.planId);
        if (!currentPlan) {
            throw new TenantPlanNotFoundError();
        }

        const now = new Date();
        const priceQuote = evaluatePlanChange({
            current: {planId: summary.planId, price: currentPlan.price, lockedPrice: summary.planPrice ?? null, periodDays: currentPlan.billingPeriodDays, currentPeriodEnd: summary.currentPeriodEnd},
            target: {planId: plan.id, price: plan.price, periodDays: plan.billingPeriodDays},
            now,
        });
        // BR-37 — ด่านเดียวกับ TenantPlanPurchaseOrchestrator: เปลี่ยนไปแผนที่ใช้เกินโควตา = ซื้อไม่ได้ (บอกว่าต้องลดอะไร)
        // ต่ออายุแผนเดิมไม่เช็ค — ไม่ใช่การเปลี่ยนแผน และไม่ควรล็อกลูกค้าเดิมออกจนหมดอายุ
        // K13 — แผนที่ถูกกว่าระหว่างรอบ (DOWNGRADE_NOT_ALLOWED) เช็คด้วย: เกินโควตา = บอกว่าต้องลดอะไร แทนการสัญญาว่า "ลดได้หลังรอบสิ้นสุด"
        // (หลังรอบหมดเป็น NEW ที่เช็คโควตาอยู่แล้ว) ดู docs/fix/tenant/k13-renew-over-quota.md
        const checksQuota = priceQuote.allowed ? priceQuote.kind !== 'RENEWAL' : priceQuote.reason === 'DOWNGRADE_NOT_ALLOWED';
        const overages = checksQuota ? await this.quotaFit.findOverages(command.tenantId, plan.id) : [];
        const quote: PlanChangeQuote = overages.length > 0 ? {allowed: false, reason: 'OVER_QUOTA', overages} : priceQuote;
        // กติกาวันเดียวกับ approvePlanPurchase: RENEWAL ต่อท้ายวันเดิม, NEW/UPGRADE นับจากวันอนุมัติ
        const estimatedPeriodEnd = quote.allowed
            ? computeNextPeriodEnd({
                previousEnd: quote.kind === 'RENEWAL' ? summary.currentPeriodEnd : null,
                now,
                periodDays: quote.newPeriodDays,
            })
            : null;

        return {planId: plan.id, quote, estimatedPeriodEnd};
    }
}
