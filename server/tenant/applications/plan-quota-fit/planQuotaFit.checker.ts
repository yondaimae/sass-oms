import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {ITenantRoomUsageRepository, ITenantSeatUsageRepository} from "@/server/tenant/domain/contracts/tenantUsage.repository";
import {findQuotaOverages, QuotaOverage} from "@/server/tenant/domain/services/planQuotaFit.service";

// BR-37 — ใช้ร่วมกันระหว่าง quote (บอกล่วงหน้าบนหน้าแผน) และ purchase (บังคับจริงตอนออกใบ)
// อ่านสดทุกครั้ง ไม่ผ่าน cache เพราะเป็น guard ดู docs/fix/business-rules/phase1-br-fixes.md
export class PlanQuotaFitChecker {
    constructor(
        private readonly tenantRepository: Pick<ITenantRepository, 'findPlanLimitsForTenant'>,
        private readonly workSpaceRepository: Pick<IWorkSpaceRepository, 'countByTenantId'>,
        private readonly roomUsage: ITenantRoomUsageRepository,
        private readonly seatUsage: ITenantSeatUsageRepository,
    ) {
    }

    async findOverages(tenantId: string, planId: string): Promise<QuotaOverage[]> {
        const limits = await this.tenantRepository.findPlanLimitsForTenant(tenantId, planId);
        if (limits.rooms === null && limits.workspaces === null && limits.users === null) {
            return [];
        }
        const [rooms, workspaces, users] = await Promise.all([
            this.roomUsage.countByTenantId(tenantId),
            this.workSpaceRepository.countByTenantId(tenantId),
            this.seatUsage.countSeatsByTenantId(tenantId),
        ]);
        return findQuotaOverages({rooms, workspaces, users}, limits);
    }
}
