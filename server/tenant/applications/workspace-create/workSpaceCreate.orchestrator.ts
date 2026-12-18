import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {TenantWorkspaceLimitCheckOrchestrator} from "@/server/tenant/applications/tenant-workspace-limit-check/tenantWorkspaceLimitCheck.orchestrator";
import {IMembershipRepository} from "@/server/tenant/domain/contracts/membership.repository";
import {WorkSpaceManageCreateCommand} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {
    CreateWorkSpaceError,
    WorkSpaceLimitExceededError,
    WorkSpaceNotFoundError,
    WorkSpacePlanExpiredError,
} from "@/server/tenant/domain/errors/workSpace.error";

export class WorkSpaceCreateOrchestrator {
    constructor(
        private readonly workSpaceRepository: IWorkSpaceRepository,
        // limit ของ workspace เป็นกติกาของ tenant โดเมนเดียวกัน — เรียก orchestrator ตรง ไม่ผ่าน Public Service (phase 1)
        private readonly tenantLimitRepository: TenantWorkspaceLimitCheckOrchestrator,
        private readonly membershipRepository: IMembershipRepository,
    ) {
    }

    async execute(command: WorkSpaceManageCreateCommand): Promise<{ id: string }> {
        const workSpaceId = command.workSpaceId as string;
        const actorId = command.actorId as string;

        const currentWorkspace = await this.workSpaceRepository.findById(workSpaceId);
        if (!currentWorkspace) {
            throw new WorkSpaceNotFoundError();
        }

        const currentCount = await this.workSpaceRepository.countByTenantId(currentWorkspace.tenantId);
        const {allowed, reason} = await this.tenantLimitRepository.execute({
            workSpaceId, currentCount, requestedCount: 1,
        });
        if (!allowed) {
            throw reason === 'TENANT_EXPIRED' ? new WorkSpacePlanExpiredError() : new WorkSpaceLimitExceededError();
        }

        const created = await this.workSpaceRepository.create({
            name: command.name,
            description: command.description,
            tenantId: currentWorkspace.tenantId,
        });
        if (!created) {
            throw new CreateWorkSpaceError();
        }

        await this.membershipRepository.assignOwner({profileId: actorId, workspaceId: created.id, tenantId: currentWorkspace.tenantId});

        return {id: created.id};
    }
}
