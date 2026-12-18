import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";

export interface ProfileRecipient {
    name: string;
    email: string;
}

export class ProfileFindRecipientOrchestrator {
    constructor(private readonly profileRepository: IProfileRepository) {
    }

    // findProfileById คืน entity ที่ถอดรหัส PII ให้แล้ว (ProfilePrismaRepository.toDomain)
    async execute(profileId: string): Promise<ProfileRecipient | null> {
        const profile = await this.profileRepository.findProfileById(profileId);
        if (!profile) return null;
        return {name: profile.fullName, email: profile.email};
    }
}
