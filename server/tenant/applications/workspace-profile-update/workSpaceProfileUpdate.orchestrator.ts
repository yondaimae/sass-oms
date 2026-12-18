import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {IStorageRepository} from "@/server/tenant/domain/contracts/storage.repository";
import {WorkSpaceProfileUpdateCommand} from "@/server/tenant/applications/dto/workSpace.dto";
import {WorkSpaceEntity} from "@/server/tenant/domain/entities/workSpace.entity";
import {
    WorkSpaceLogoInvalidError,
    WorkSpaceNotFoundError,
    WorkSpaceProfileUpdateError,
} from "@/server/tenant/domain/errors/workSpace.error";
import {isOwnedStoragePath} from "@/server/share/libs/storagePath";
import {WORKSPACE_BUCKET, WORKSPACE_LOGO_FOLDER} from "@/server/share/constants/storageBuckets";

export class WorkSpaceProfileUpdateOrchestrator {
    constructor(
        private readonly workSpaceRepository: IWorkSpaceRepository,
        private readonly storageRepository: IStorageRepository,
    ) {
    }

    async execute(command: WorkSpaceProfileUpdateCommand): Promise<WorkSpaceEntity> {
        const workSpace = await this.workSpaceRepository.findById(command.workSpaceId as string);
        if (!workSpace) {
            throw new WorkSpaceNotFoundError();
        }

        const previousLogoPath = workSpace.logoPath;

        // logo ใหม่ต้องเป็นไฟล์ที่ workspace นี้อัปโหลดเอง (`logos/<workSpaceId>/...`) — path เดิมใน DB บันทึกซ้ำได้
        // ดู docs/fix/storage/storage-path-ownership.md Rule B
        const logoChanged = !!command.logoPath && command.logoPath !== previousLogoPath;
        if (logoChanged && !isOwnedStoragePath(command.logoPath as string, WORKSPACE_LOGO_FOLDER, command.workSpaceId as string)) {
            throw new WorkSpaceLogoInvalidError();
        }

        workSpace.updateProfile({
            name: command.name,
            description: command.description,
            logoPath: command.logoPath,
            logoBucket: command.logoPath ? WORKSPACE_BUCKET : null,
            address: command.address,
            mobile: command.mobile,
            phone: command.phone,
        });

        const updated = await this.workSpaceRepository.update(workSpace);
        if (!updated) {
            throw new WorkSpaceProfileUpdateError();
        }

        if (previousLogoPath && previousLogoPath !== command.logoPath) {
            try {
                await this.storageRepository.delete(previousLogoPath, WORKSPACE_BUCKET);
            } catch {
                // ลบ logo เก่าไม่สำเร็จ ไม่ทำให้การอัปเดตโปรไฟล์ล้มเหลว — เหลือเป็น orphan file ใน storage
            }
        }

        return updated;
    }
}
