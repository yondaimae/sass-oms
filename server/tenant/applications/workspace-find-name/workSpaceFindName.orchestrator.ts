import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";

export type WorkSpaceFindNameCommand = string; // workSpaceId

// ชื่อหอพักสำหรับอีเมลแจ้งคนที่ถูกเพิ่มเข้าหอพัก (notification ผ่าน WorkSpacePublicService) — ไม่พบ/ถูกลบ = null
// ดู docs/fix/users/add-member-from-other-tenant.md
export class WorkSpaceFindNameOrchestrator {
    constructor(private readonly repository: Pick<IWorkSpaceRepository, 'findById'>) {
    }

    async execute(workSpaceId: WorkSpaceFindNameCommand): Promise<string | null> {
        const workspace = await this.repository.findById(workSpaceId);
        return workspace?.name ?? null;
    }
}
