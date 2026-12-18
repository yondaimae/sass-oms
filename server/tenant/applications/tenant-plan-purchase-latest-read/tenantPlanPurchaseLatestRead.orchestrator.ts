import {ITenantRepository, PlanPurchaseLatest} from "@/server/tenant/domain/repositories/tenant.repository";

export class TenantPlanPurchaseLatestReadOrchestrator {
    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(workSpaceId: string): Promise<PlanPurchaseLatest | null> {
        return this.tenantRepository.findLatestPlanPurchaseByWorkSpaceId(workSpaceId);
    }
}
