import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {evaluatePlanChange} from "@/server/tenant/domain/services/planChangePricing.service";
import {
    PlanChangeNotPayableError,
    PlanQuotaExceededError,
    PlanDowngradeNotAllowedError,
    PlanRenewalTooEarlyError,
    TenantNotFoundError,
    TenantPlanNotFoundError,
    TenantPlanNotPurchasableError,
    TenantPlanPurchasePendingExistsError,
    TenantUpdatePlanError,
} from "@/server/tenant/domain/errors/tenant.error";
import {orderExpiresAt} from "@/server/tenant/domain/services/planPurchaseOrder.service";
import {PlanQuotaFitChecker} from "@/server/tenant/applications/plan-quota-fit/planQuotaFit.checker";

export interface TenantPlanPurchaseCommand {
    workSpaceId: string;
    tenantId: string;
    planId: string;
    actorId: string;
}

// APP-18: "ซื้อแผน" = ออกใบสั่งซื้อ (AWAITING_PAYMENT) ล็อกยอด/ราคาเต็ม/ระยะวันตอนออก (D2) — สลิปแนบทีหลังที่
// TenantPlanPurchaseSlipAttachOrchestrator (แจ้งแอดมินตอนนั้น ไม่ใช่ตอนออกใบ) ดู docs/feature/launch/phase1-sales-launch.md § 3
export class TenantPlanPurchaseOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly quotaFit: Pick<PlanQuotaFitChecker, 'findOverages'>,
    ) {
    }

    async execute(command: TenantPlanPurchaseCommand): Promise<{ id: string; tenantId: string; orderNo: string }> {
        const now = new Date();
        const plan = await this.tenantRepository.findPlanById(command.planId);
        if (!plan) {
            throw new TenantPlanNotFoundError();
        }
        if (!plan.isPurchasable) {
            throw new TenantPlanNotPurchasableError();
        }
        if (await this.tenantRepository.hasOpenPlanPurchase(command.workSpaceId, now)) {
            throw new TenantPlanPurchasePendingExistsError();
        }

        // ราคา/ระยะเวลา/ยอดที่ต้องโอนคำนวณจากข้อมูลใน DB เสมอ ไม่รับจาก client แม้แต่ field เดียว (แม้แต่ kind/creditAmount)
        // ดู docs/feature/tenant/plan-change-pricing.md
        const summary = await this.tenantRepository.findSummaryByWorkSpaceId(command.workSpaceId);
        if (!summary) {
            throw new TenantNotFoundError();
        }
        // แผนปัจจุบัน === แผนที่ซื้อ (ต่ออายุ) ไม่ต้อง query ซ้ำ
        const currentPlan = summary.planId === plan.id ? plan : await this.tenantRepository.findPlanById(summary.planId);
        if (!currentPlan) {
            throw new TenantPlanNotFoundError();
        }

        const quote = evaluatePlanChange({
            current: {planId: summary.planId, price: currentPlan.price, lockedPrice: summary.planPrice ?? null, periodDays: currentPlan.billingPeriodDays, currentPeriodEnd: summary.currentPeriodEnd},
            target: {planId: plan.id, price: plan.price, periodDays: plan.billingPeriodDays},
            now,
        });
        if (!quote.allowed) {
            if (quote.reason === 'RENEWAL_TOO_EARLY') throw new PlanRenewalTooEarlyError();
            if (quote.reason === 'DOWNGRADE_NOT_ALLOWED') throw new PlanDowngradeNotAllowedError();
            throw new PlanChangeNotPayableError();
        }
        // BR-37 — เปลี่ยนไปแผนที่ใช้เกินโควตา ต้องลดก่อน (หลังเช็คราคา: เหตุผลเรื่องรอบ/เงินมาก่อนเรื่องโควตา)
        // ต่ออายุแผนเดิมไม่เช็ค — ไม่ใช่การเปลี่ยนแผน และไม่ควรล็อกลูกค้าเดิมออกจนหมดอายุ
        const overages = quote.kind === 'RENEWAL' ? [] : await this.quotaFit.findOverages(command.tenantId, plan.id);
        if (overages.length > 0) {
            throw new PlanQuotaExceededError(overages);
        }

        const created = await this.tenantRepository.createPlanOrder(command.workSpaceId, {
            planId: plan.id,
            amount: quote.amountDue,
            // BR-14 — ต่ออายุ = ราคาที่ล็อก (amountDue เต็มรอบ) ให้อนุมัติแล้วล็อกต่อ; เปลี่ยนแผน = ราคาปัจจุบันของแผนใหม่
            listPrice: quote.kind === 'RENEWAL' ? quote.amountDue : plan.price,
            billingPeriodDays: plan.billingPeriodDays,
            actorId: command.actorId,
            kind: quote.kind,
            creditAmount: quote.creditAmount,
            fromPlanId: summary.planId,
            fromPeriodEnd: summary.currentPeriodEnd,
            expiresAt: orderExpiresAt(now),
        }, now);
        // เช็คด้านบนเป็นแค่ fail-fast — คำขอพร้อมกันที่ผ่านเช็คมาด้วยกัน repository ตรวจซ้ำใน transaction เดียวกับที่สร้าง (security review #2)
        if (created === 'OPEN_EXISTS') {
            throw new TenantPlanPurchasePendingExistsError();
        }
        if (!created) {
            throw new TenantUpdatePlanError();
        }
        return created;
    }
}
