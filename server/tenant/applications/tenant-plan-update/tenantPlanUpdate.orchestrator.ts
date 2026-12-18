import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {ReferencePlanCapReachedError, TenantPlanNotFoundError, TenantUpdatePlanError} from "@/server/tenant/domain/errors/tenant.error";
import {REFERENCE_PLAN_ID, REFERENCE_PLAN_TENANT_CAP} from "@/server/tenant/domain/services/referencePlan.policy";

export interface TenantPlanUpdateCommand {
    tenantId: string;
    planId: string;
    periodDays?: number;
}

const DEFAULT_PERIOD_DAYS = 30;

export class TenantPlanUpdateOrchestrator {
    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(command: TenantPlanUpdateCommand): Promise<string> {
        const plan = await this.tenantRepository.findPlanById(command.planId);
        if (!plan) {
            throw new TenantPlanNotFoundError();
        }
        const isReference = plan.id === REFERENCE_PLAN_ID;
        // BR-80 — หอตัวอย่างจำกัดทั้งระบบ (ไม่นับ tenant นี้เอง ตั้งซ้ำได้)
        if (isReference && await this.tenantRepository.countTenantsOnPlan(plan.id, command.tenantId) >= REFERENCE_PLAN_TENANT_CAP) {
            throw new ReferencePlanCapReachedError();
        }
        // BR-80 — Reference มีรอบ 12 เดือน (billingPeriodDays ของแผน) หมดอายุได้; แผน internal อื่นไม่มีรอบบิล — ไม่ตั้งวันหมดอายุ
        // (null = ไม่หมดอายุ) เว้นแต่ผู้เรียกระบุ periodDays มาเอง ดู docs/feature/tenant/paid-plan-expiry.md
        const periodDays = command.periodDays
            ?? (isReference ? plan.billingPeriodDays : plan.isPurchasable ? DEFAULT_PERIOD_DAYS : null);
        const currentPeriodEnd = periodDays === null ? null : new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000);
        const tenant = await this.tenantRepository.updatePlan(command.tenantId, {
            planId: command.planId,
            status: 'ACTIVE',
            currentPeriodEnd,
        });
        if (!tenant) {
            throw new TenantUpdatePlanError();
        }
        return tenant.id;
    }
}
