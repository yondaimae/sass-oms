import {ITenantLimitRepository as IRoomTenantLimitContract} from "@/server/rooms/domain/contracts/tenantLimit.repository";
import {ITenantLimitRepository as IUserTenantLimitContract} from "@/server/users/domain/contracts/tenantLimit.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {TenantRoomLimitCheckUseCase} from "@/server/tenant/applications/tenant-room-limit-check/tenantRoomLimitCheck.usecase";
import {TenantUserLimitCheckUseCase} from "@/server/tenant/applications/tenant-user-limit-check/tenantUserLimitCheck.usecase";

// limit ของ workspace ไม่อยู่ที่นี่แล้ว — workspace อยู่โดเมนเดียวกับ tenant ตั้งแต่ phase 0 จึงเรียก
// TenantWorkspaceLimitCheckOrchestrator ตรง (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
export class TenantLimitPublicService implements IRoomTenantLimitContract, IUserTenantLimitContract {
    constructor(
        private readonly tenantRoomLimitCheckUseCase: TenantRoomLimitCheckUseCase,
        private readonly tenantUserLimitCheckUseCase: TenantUserLimitCheckUseCase,
    ) {
    }

    checkCanCreateRoom(params: { workSpaceId: string; currentCount: number; requestedCount: number }) {
        const {traceId, audit} = getAuditContext();
        return this.tenantRoomLimitCheckUseCase.handle(params, traceId, audit);
    }

    checkCanCreateUser(params: { workSpaceId: string; currentCount: number; requestedCount: number }) {
        const {traceId, audit} = getAuditContext();
        return this.tenantUserLimitCheckUseCase.handle(params, traceId, audit);
    }
}
