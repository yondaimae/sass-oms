import {ITenantRepository, TenantSummary} from "@/server/tenant/domain/repositories/tenant.repository";
import {TenantNotFoundError} from "@/server/tenant/domain/errors/tenant.error";
import {TenantStatusValue} from "@/server/tenant/domain/entities/tenant.entity";
import {
    evaluateTenantEffectiveStatus,
    evaluateTenantNotice,
    TenantNotice,
} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";

export type TenantSummaryReadResult = TenantSummary & {
    // สถานะจริงหลังคำนวณ lazy expiry (TRIALING ที่เลย trialEndsAt = EXPIRED) — `status` ยังเป็นค่าดิบใน DB
    effectiveStatus: TenantStatusValue;
    notice: TenantNotice;
};

export class TenantSummaryReadOrchestrator {
    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(workSpaceId: string): Promise<TenantSummaryReadResult> {
        const summary = await this.tenantRepository.findSummaryByWorkSpaceId(workSpaceId);
        if (!summary) {
            throw new TenantNotFoundError();
        }
        return {
            ...summary,
            effectiveStatus: evaluateTenantEffectiveStatus(summary),
            notice: evaluateTenantNotice(summary),
        };
    }
}
