import {TenantFeatureLimitContext} from "@/server/tenant/domain/repositories/tenant.repository";
import {evaluateTenantEffectiveStatus} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";

export interface TenantLimitEvaluationResult {
    allowed: boolean;
    reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED';
}

// Pure calculation logic ที่ TenantRoomLimitCheckOrchestrator/TenantUserLimitCheckOrchestrator ใช้ร่วมกัน —
// แยกออกมาจาก orchestrator เดิม (TenantRoomLimitCheckOrchestrator) ตอนมี consumer ตัวที่ 2 (user_management)
// ตาม pattern "Domain Service (Calculation Logic)" ใน CLAUDE.md
export class TenantLimitEvaluationService {
    evaluate(
        ctx: TenantFeatureLimitContext,
        currentCount: number,
        requestedCount: number,
    ): TenantLimitEvaluationResult {
        // effective status (lazy TRIALING→EXPIRED) มาจาก shared service เดียวกับที่ TenantExpiryCheckOrchestrator
        // ใช้ตอนเช็ค app-wide gate — ดู docs/feature/tenant/app-wide-expired-gating.md
        const effectiveStatus = evaluateTenantEffectiveStatus(ctx);
        if (effectiveStatus === 'EXPIRED' || effectiveStatus === 'CANCELED') {
            return {allowed: false, reason: 'TENANT_EXPIRED'};
        }

        if (ctx.overrideAllowed === false) {
            return {allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'};
        }
        const limit = ctx.overrideValue ?? ctx.planLimitValue; // null = unlimited
        if (limit !== null && currentCount + requestedCount > limit) {
            return {allowed: false, reason: 'PLAN_LIMIT_EXCEEDED'};
        }
        return {allowed: true};
    }
}
