import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {TenantNotFoundError} from "@/server/tenant/domain/errors/tenant.error";
import {isTenantEffectivelyExpired} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";

export interface TenantExpiryCheckCommand {
    workSpaceId: string;
}

export interface TenantExpiryCheckResult {
    expired: boolean;
}

// เช็คเฉพาะสถานะ tenant (ไม่เกี่ยวกับ plan limit) — ใช้โดย AuthorizeOrchestrator (ผ่าน Public Service)
// เป็น app-wide gate ก่อน mutation action ที่ผูกกับ Feature ทุกตัว ดู
// docs/feature/tenant/app-wide-expired-gating.md
export class TenantExpiryCheckOrchestrator {
    constructor(private readonly tenantRepository: ITenantRepository) {
    }

    async execute(command: TenantExpiryCheckCommand): Promise<TenantExpiryCheckResult> {
        const summary = await this.tenantRepository.findSummaryByWorkSpaceId(command.workSpaceId);
        if (!summary) {
            throw new TenantNotFoundError();
        }
        return {expired: isTenantEffectivelyExpired(summary)};
    }
}
