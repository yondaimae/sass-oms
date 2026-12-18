import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {WorkSpaceManageUpdateCommand} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {WorkSpaceNotFoundError} from "@/server/tenant/domain/errors/workSpace.error";

export class WorkSpaceUpdateOrchestrator {
    constructor(private readonly workSpaceRepository: IWorkSpaceRepository) {
    }

    async execute(command: WorkSpaceManageUpdateCommand): Promise<void> {
        const workSpaceId = command.workSpaceId as string;

        const target = await this.workSpaceRepository.findById(command.id);
        if (!target) {
            throw new WorkSpaceNotFoundError();
        }

        const current = await this.workSpaceRepository.findById(workSpaceId);
        if (!current || target.tenantId !== current.tenantId) {
            throw new WorkSpaceNotFoundError();
        }

        // ตั้งใจเรียก updateName/updateDescription แยกกัน ห้ามเรียก updateProfile() ที่นี่ เพราะ updateProfile
        // จะเซ็ต logoUrl/address/mobile/phone เป็น null ทั้งหมดถ้าไม่ส่งมา — จะล้างข้อมูล profile ของ workspace
        // นี้ทิ้งโดยไม่ตั้งใจทุกครั้งที่แก้แค่ชื่อจากหน้า /workspaces (ดู Rule I)
        target.updateName(command.name);
        target.updateDescription(command.description ?? null);

        await this.workSpaceRepository.update(target);
    }
}
