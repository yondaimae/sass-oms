import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";
import {IStorageRepository} from "@/server/users/domain/contracts/storage.repository";
import {ProfileUpdateCommand} from "@/server/users/applications/dto/profile.dto";
import {ProfileEntity} from "@/server/users/domain/entities/profile.entity";
import {ProfileAvatarInvalidError, ProfileNotFoundError, ProfileUpdateError} from "@/server/users/domain/errors/user.error";
import {isOwnedStoragePath} from "@/server/share/libs/storagePath";
import {AVATAR_BUCKET, AVATAR_FOLDER} from "@/server/share/constants/storageBuckets";

export class ProfileUpdateOrchestrator {
    constructor(
        private readonly profileRepository: IProfileRepository,
        private readonly storageRepository: IStorageRepository,
    ) {
    }

    async execute(command: ProfileUpdateCommand): Promise<ProfileEntity> {
        const profile = await this.profileRepository.findProfileById(command.profileId as string);
        if (!profile) {
            throw new ProfileNotFoundError();
        }

        const previousAvatarPath = profile.avatarPath;

        // avatar ใหม่ต้องเป็นไฟล์ที่ผู้ใช้คนนี้อัปโหลดเอง (`avatars/<profileId>/...`) — path เดิมที่อยู่ใน DB อยู่แล้ว
        // (รวม legacy path ที่ไม่มี scope) บันทึกซ้ำได้ เพื่อไม่ให้บันทึกฟอร์มโปรไฟล์ไม่ได้ ดู
        // docs/fix/storage/storage-path-ownership.md Rule B
        const avatarChanged = !!command.avatarPath && command.avatarPath !== previousAvatarPath;
        if (avatarChanged && !isOwnedStoragePath(command.avatarPath as string, AVATAR_FOLDER, profile.id ?? '')) {
            throw new ProfileAvatarInvalidError();
        }

        profile.updateProfile({
            firstName: command.firstName,
            lastName: command.lastName,
            phone: command.phone,
            avatarPath: command.avatarPath,
            avatarBucket: command.avatarPath ? AVATAR_BUCKET : null,
        });

        const updated = await this.profileRepository.update(profile);
        if (!updated) {
            throw new ProfileUpdateError();
        }

        // ลบผ่าน storage Public Service (scope check ด้วย actorId ใน storage domain) ด้วย AVATAR_BUCKET เสมอ
        if (previousAvatarPath && previousAvatarPath !== command.avatarPath) {
            try {
                await this.storageRepository.delete(previousAvatarPath, AVATAR_BUCKET);
            } catch {
                // ลบ avatar เก่าไม่สำเร็จ ไม่ทำให้การอัปเดตโปรไฟล์ล้มเหลว — เหลือเป็น orphan file ใน storage
            }
        }

        return updated;
    }
}
