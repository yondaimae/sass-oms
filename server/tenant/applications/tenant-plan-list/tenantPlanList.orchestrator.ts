import {ITenantRepository, TenantPlanSummary} from "@/server/tenant/domain/repositories/tenant.repository";

export class TenantPlanListOrchestrator {
    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    execute(): Promise<TenantPlanSummary[]> {
        return this.tenantRepository.listPurchasablePlans();
    }
}
