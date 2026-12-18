import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {TenantNotFoundError} from "@/server/tenant/domain/errors/tenant.error";
import {TenantLimitEvaluationService} from "@/server/tenant/domain/services/tenantLimitEvaluation.service";

const WORKSPACE_FEATURE_KEY = 'workspace_management';

export interface TenantWorkspaceLimitCheckCommand {
    workSpaceId: string;
    currentCount: number;
    requestedCount: number;
}

export interface TenantWorkspaceLimitCheckResult {
    allowed: boolean;
    reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED';
}

export class TenantWorkspaceLimitCheckOrchestrator {
    private readonly evaluationService = new TenantLimitEvaluationService();

    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(command: TenantWorkspaceLimitCheckCommand): Promise<TenantWorkspaceLimitCheckResult> {
        const ctx = await this.tenantRepository.findFeatureLimitContextByWorkSpaceId(command.workSpaceId, WORKSPACE_FEATURE_KEY);
        if (!ctx) {
            throw new TenantNotFoundError();
        }
        return this.evaluationService.evaluate(ctx, command.currentCount, command.requestedCount);
    }
}
