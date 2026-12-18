import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {TenantNotFoundError} from "@/server/tenant/domain/errors/tenant.error";
import {TenantLimitEvaluationService} from "@/server/tenant/domain/services/tenantLimitEvaluation.service";

const ROOM_FEATURE_KEY = 'room_management';

export interface TenantRoomLimitCheckCommand {
    workSpaceId: string;
    currentCount: number;
    requestedCount: number;
}

export interface TenantRoomLimitCheckResult {
    allowed: boolean;
    reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED';
}

export class TenantRoomLimitCheckOrchestrator {
    private readonly evaluationService = new TenantLimitEvaluationService();

    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(command: TenantRoomLimitCheckCommand): Promise<TenantRoomLimitCheckResult> {
        const ctx = await this.tenantRepository.findFeatureLimitContextByWorkSpaceId(command.workSpaceId, ROOM_FEATURE_KEY);
        if (!ctx) {
            throw new TenantNotFoundError();
        }
        return this.evaluationService.evaluate(ctx, command.currentCount, command.requestedCount);
    }
}
