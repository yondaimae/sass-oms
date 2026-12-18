import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {IMemberWorkspacesRepository} from "@/server/tenant/domain/contracts/memberWorkspaces.repository";
import {TenantWorkspaceLimitCheckOrchestrator} from "@/server/tenant/applications/tenant-workspace-limit-check/tenantWorkspaceLimitCheck.orchestrator";
import {WorkSpaceNotFoundError} from "@/server/tenant/domain/errors/workSpace.error";
import {IResponseWorkSpaceList} from "@/server/tenant/applications/dto/workSpaceManage.dto";

export interface WorkSpaceListQuery {
    workSpaceId: string;
    actorProfileId: string;
}

// "หอพักของฉัน" — ทุก workspace ที่ผู้ใช้มี membership live ทุก tenant (หอพักของ tenant อื่นสลับได้อย่างเดียว) ไม่ใช่ทุก workspace ของ tenant
// ปัจจุบันอีกต่อไป (คนที่ไม่ใช่สมาชิกเข้าไม่ได้อยู่แล้ว) — owner เป็นสมาชิกทุกหอที่สร้างจึงเห็นเหมือนเดิม
// ดู docs/fix/users/add-member-from-other-tenant.md
export class WorkSpaceListOrchestrator {
    constructor(
        private readonly workSpaceRepository: IWorkSpaceRepository,
        // limit ของ workspace เป็นกติกาของ tenant โดเมนเดียวกัน — เรียก orchestrator ตรง ไม่ผ่าน Public Service (phase 1)
        private readonly tenantLimitRepository: TenantWorkspaceLimitCheckOrchestrator,
        private readonly memberWorkspaces: IMemberWorkspacesRepository,
    ) {
    }

    async execute({workSpaceId, actorProfileId}: WorkSpaceListQuery): Promise<IResponseWorkSpaceList> {
        const currentWorkspace = await this.workSpaceRepository.findById(workSpaceId);
        if (!currentWorkspace) {
            throw new WorkSpaceNotFoundError();
        }
        const currentTenantId = currentWorkspace.tenantId;
        const memberOf = await this.memberWorkspaces.listLiveWorkspaceIdsByProfile(actorProfileId);
        const ids = [...new Set([workSpaceId, ...memberOf])];
        const workspaces = await this.workSpaceRepository.findManyByIds(ids);

        const items = workspaces
            .map((workspace) => ({
                id: workspace.id as string,
                name: workspace.name,
                description: workspace.description ?? null,
                createdAt: workspace.createdAt,
                isActive: workspace.id === workSpaceId,
                otherTenant: workspace.tenantId !== currentTenantId,
            }))
            // tenant ปัจจุบันขึ้นก่อน แล้วเรียงตามวันที่สร้าง
            .sort((a, b) => Number(a.otherTenant) - Number(b.otherTenant)
                || new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime());

        // แค่ข้อมูลให้ UI ตัดสินใจเปลี่ยนปุ่ม/พาไปหน้าแผน ไม่ใช่ security boundary — WorkSpaceCreateOrchestrator ยัง enforce จริงตอนสร้าง
        // นับ workspace ของ tenant ปัจจุบันตรงๆ (รายการไม่เท่ากับ workspace ของ tenant แล้ว)
        const currentCount = await this.workSpaceRepository.countByTenantId(currentTenantId);
        const {allowed} = await this.tenantLimitRepository.execute({workSpaceId, currentCount, requestedCount: 1});

        return {items, canCreateMore: allowed};
    }
}
