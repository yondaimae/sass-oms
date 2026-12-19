import {ITenantLimitRepository as IUserTenantLimitContract} from "@/server/users/domain/contracts/tenantLimit.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {TenantUserLimitCheckUseCase} from "@/server/tenant/applications/tenant-user-limit-check/tenantUserLimitCheck.usecase";

// limit ของ workspace ไม่อยู่ที่นี่แล้ว — workspace อยู่โดเมนเดียวกับ tenant ตั้งแต่ phase 0 จึงเรียก
// TenantWorkspaceLimitCheckOrchestrator ตรง (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
// S2a — limit ห้องถูกลบพร้อม domain rooms (docs/feature/bakery/S2a-remove-dorm-business-code.md)
export class TenantLimitPublicService implements IUserTenantLimitContract {
    constructor(
        private readonly tenantUserLimitCheckUseCase: TenantUserLimitCheckUseCase,
    ) {
    }

    checkCanCreateUser(params: { workSpaceId: string; currentCount: number; requestedCount: number }) {
        const {traceId, audit} = getAuditContext();
        return this.tenantUserLimitCheckUseCase.handle(params, traceId, audit);
    }
}
