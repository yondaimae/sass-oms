import {IWorkSpaceRepository as IBillingWorkSpaceContract} from "@/server/billing/domain/contracts/workSpace.repository";
import {IWorkSpaceRepository as IAuthWorkSpaceContract} from "@/server/auth/domain/contracts/workSpace.repository";
import {IWorkSpaceNameRepository} from "@/server/notification/domain/contracts/workSpaceName.repository";
import {WorkSpaceFindNameUseCase} from "@/server/tenant/applications/workspace-find-name/workSpaceFindName.usecase";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    WorkSpaceFindTenantIdUseCase
} from "@/server/tenant/applications/workspace-find-tenant-id/workSpaceFindTenantId.usecase";
import {
    WorkSpaceCreateDefaultCommand
} from "@/server/tenant/applications/workspace-create-default/workSpaceCreateDefault.orchestrator";
import {
    WorkSpaceCreateDefaultUseCase
} from "@/server/tenant/applications/workspace-create-default/workSpaceCreateDefault.usecase";
import {
    WorkSpaceProfileCompleteCheckUseCase
} from "@/server/tenant/applications/workspace-profile-complete-check/workSpaceProfileCompleteCheck.usecase";

export class WorkSpacePublicService implements IBillingWorkSpaceContract, IAuthWorkSpaceContract, IWorkSpaceNameRepository {
    constructor(
        private readonly profileCompleteCheckUseCase: WorkSpaceProfileCompleteCheckUseCase,
        private readonly createDefaultUseCase: WorkSpaceCreateDefaultUseCase,
        private readonly findTenantIdUseCase: WorkSpaceFindTenantIdUseCase,
        private readonly findNameUseCase: WorkSpaceFindNameUseCase,
    ) {
    }

    hasCompletedProfile(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.profileCompleteCheckUseCase.handle(workSpaceId, traceId, audit);
    }

    // auth — สร้าง workspace แรกตอน signup (ผูก tx ของ signup ผ่าน workSpacePublicService(tx)) ดู
    // docs/fix/architecture/auth-cross-domain-public-services.md
    create(props: WorkSpaceCreateDefaultCommand) {
        const {traceId, audit} = getAuditContext();
        return this.createDefaultUseCase.handle(props, traceId, audit);
    }

    // auth — tenant ของ workspace ที่ active สำหรับ request context (phase 2) ดู
    // docs/fix/architecture/phase2-tenant-context-rooms-users.md
    findTenantIdByWorkSpaceId(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.findTenantIdUseCase.handle(workSpaceId, traceId, audit);
    }

    // notification — ชื่อหอพักในอีเมลแจ้งคนที่ถูกเพิ่ม ดู docs/fix/users/add-member-from-other-tenant.md
    findNameById(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.findNameUseCase.handle(workSpaceId, traceId, audit);
    }
}
