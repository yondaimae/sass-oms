import {ITenantRepository, PlanPurchaseHistoryItem} from "@/server/tenant/domain/repositories/tenant.repository";

export interface TenantPlanPurchaseHistoryListCommand {
    workSpaceId: string;
    skip: number;
    take: number;
}

export class TenantPlanPurchaseHistoryListOrchestrator {
    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(command: TenantPlanPurchaseHistoryListCommand): Promise<{ items: PlanPurchaseHistoryItem[]; total: number }> {
        return this.tenantRepository.listPlanPurchaseHistoryByWorkSpaceId(command.workSpaceId, {skip: command.skip, take: command.take});
    }
}
