import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";

export interface ProfileContactItem {
    id: string;
    name: string;
    email: string;
}

export class ProfileFindContactsByIdsOrchestrator {
    constructor(private readonly profileRepository: IProfileRepository) {
    }

    // findManyByIds คืน entity ที่ถอดรหัส PII ให้แล้ว (ProfilePrismaRepository.toDomain) — 1 query ต่อทั้ง batch
    async execute(ids: string[]): Promise<ProfileContactItem[]> {
        const profiles = await this.profileRepository.findManyByIds(ids);
        return profiles.map((profile) => ({id: profile.id as string, name: profile.fullName, email: profile.email}));
    }
}
