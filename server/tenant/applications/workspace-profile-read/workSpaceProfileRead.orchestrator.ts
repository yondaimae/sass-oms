import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";
import {IStorageRepository} from "@/server/tenant/domain/contracts/storage.repository";
import {IResponseWorkSpaceProfile, WorkSpaceIdCommand} from "@/server/tenant/applications/dto/workSpace.dto";
import {WorkSpaceNotFoundError} from "@/server/tenant/domain/errors/workSpace.error";
import {isOwnedStoragePath} from "@/server/share/libs/storagePath";
import {WORKSPACE_BUCKET, WORKSPACE_LOGO_FOLDER} from "@/server/share/constants/storageBuckets";

const SIGNED_URL_EXPIRES_IN = 3600;

export class WorkSpaceProfileReadOrchestrator {
    constructor(
        private readonly workSpaceRepository: Pick<IWorkSpaceRepository, 'findById'>,
        private readonly storageRepository: IStorageRepository,
    ) {
    }

    async execute(workSpaceId: WorkSpaceIdCommand): Promise<IResponseWorkSpaceProfile> {
        // signed url สร้างใหม่ทุกครั้ง (หมดอายุใน 1 ชม.)
        const props = (await this.workSpaceRepository.findById(workSpaceId))?.toJSON() ?? null;
        if (!props) {
            throw new WorkSpaceNotFoundError();
        }

        // sign เฉพาะไฟล์ใน namespace ของ workspace นี้ — path อื่นที่ค้างอยู่ใน DB ไม่ sign ให้ ดู
        // docs/fix/storage/storage-path-ownership.md Rule E
        // ไม่มี path ที่เป็นของตัวเอง = ไม่มีโลโก้ — ไม่คืน logoUrl ที่ค้างใน DB (docs/fix/storage/client-supplied-logo-avatar-url.md)
        props.logoUrl = props.logoPath && isOwnedStoragePath(props.logoPath, WORKSPACE_LOGO_FOLDER, workSpaceId)
            ? await this.storageRepository.createSignedUrl(props.logoPath, WORKSPACE_BUCKET, SIGNED_URL_EXPIRES_IN)
            : null;
        return {...props, id: props.id ?? workSpaceId};
    }
}
