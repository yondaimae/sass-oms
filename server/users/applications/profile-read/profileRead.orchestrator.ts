import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";
import {IStorageRepository} from "@/server/users/domain/contracts/storage.repository";
import {ProfileIdCommand} from "@/server/users/applications/dto/profile.dto";
import {ProfileProps} from "@/server/users/domain/entities/profile.entity";
import {ProfileNotFoundError} from "@/server/users/domain/errors/user.error";
import {isOwnedStoragePath} from "@/server/share/libs/storagePath";
import {AVATAR_BUCKET, AVATAR_FOLDER} from "@/server/share/constants/storageBuckets";

const SIGNED_URL_EXPIRES_IN = 3600;

export class ProfileReadOrchestrator {
    constructor(
        private readonly profileRepository: IProfileRepository,
        private readonly storageRepository: IStorageRepository,
    ) {
    }

    async execute(profileId: ProfileIdCommand): Promise<ProfileProps> {
        const profile = await this.profileRepository.findProfileById(profileId);
        if (!profile) {
            throw new ProfileNotFoundError();
        }

        const props = profile.toJSON();
        // sign เฉพาะไฟล์ที่อยู่ใน namespace ของผู้ใช้เองด้วย AVATAR_BUCKET เสมอ (ไม่ใช้ bucket ใน DB) — path อื่นที่ค้าง
        // อยู่ใน DB (legacy หรือถูกยัดมาก่อนแก้) ไม่ sign ให้ ดู docs/fix/storage/storage-path-ownership.md Rule E
        // ไม่มี path ที่เป็นของตัวเอง = ไม่มีรูป — ไม่คืน avatarUrl ที่ค้างใน DB (docs/fix/storage/client-supplied-logo-avatar-url.md)
        props.avatarUrl = props.avatarPath && isOwnedStoragePath(props.avatarPath, AVATAR_FOLDER, profile.id ?? '')
            ? await this.storageRepository.createSignedUrl(props.avatarPath, AVATAR_BUCKET, SIGNED_URL_EXPIRES_IN)
            : null;
        return props;
    }
}
