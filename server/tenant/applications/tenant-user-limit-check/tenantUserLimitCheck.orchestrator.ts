import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {TenantNotFoundError} from "@/server/tenant/domain/errors/tenant.error";
import {TenantLimitEvaluationService} from "@/server/tenant/domain/services/tenantLimitEvaluation.service";

const USER_FEATURE_KEY = 'user_management';

export interface TenantUserLimitCheckCommand {
    workSpaceId: string;
    currentCount: number;
    requestedCount: number;
}

export interface TenantUserLimitCheckResult {
    allowed: boolean;
    reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED';
}

export class TenantUserLimitCheckOrchestrator {
    private readonly evaluationService = new TenantLimitEvaluationService();

    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(command: TenantUserLimitCheckCommand): Promise<TenantUserLimitCheckResult> {
        const ctx = await this.tenantRepository.findFeatureLimitContextByWorkSpaceId(command.workSpaceId, USER_FEATURE_KEY);
        if (!ctx) {
            throw new TenantNotFoundError();
        }
        return this.evaluationService.evaluate(ctx, command.currentCount, command.requestedCount);
    }
}
