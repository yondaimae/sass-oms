import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {WorkSpaceManageDeleteCommand} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {WorkSpaceCannotDeleteActiveError, WorkSpaceNotFoundError} from "@/server/tenant/domain/errors/workSpace.error";
import {IMembershipRepository} from "@/server/tenant/domain/contracts/membership.repository";

export class WorkSpaceDeleteOrchestrator {
    // ทั้งสอง repository ต้องผูก tx เดียวกัน (WorkSpaceDeleteUseCase เปิด unit of work) — ลบ workspace + cascade membership
    // ต้อง atomic ไม่งั้นผู้ใช้ resolve เข้า workspace ที่ถูกลบได้ (T3) ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
    constructor(
        private readonly workSpaceRepository: IWorkSpaceRepository,
        private readonly membershipRepository: IMembershipRepository,
    ) {
    }

    async execute(command: WorkSpaceManageDeleteCommand): Promise<void> {
        const workSpaceId = command.workSpaceId as string;

        const target = await this.workSpaceRepository.findById(command.id);
        if (!target) {
            throw new WorkSpaceNotFoundError();
        }

        const current = await this.workSpaceRepository.findById(workSpaceId);
        if (!current || target.tenantId !== current.tenantId) {
            throw new WorkSpaceNotFoundError();
        }

        // ห้ามลบ workspace ที่ actor กำลัง active อยู่ตอนนี้ — กันไม่ให้ตัวเองล็อกตัวเองออกจากระบบ เพราะเฟสนี้
        // ยังไม่มี workspace switcher ให้สลับไปที่อื่นก่อนลบ (ดูขอบเขตข้อ 5 ใน
        // docs/feature/workspaces/workspace-management.md)
        if (command.id === workSpaceId) {
            throw new WorkSpaceCannotDeleteActiveError();
        }

        await this.workSpaceRepository.softDelete(command.id);
        await this.membershipRepository.softDeleteMembershipsOfWorkspace(command.id);
    }
}
