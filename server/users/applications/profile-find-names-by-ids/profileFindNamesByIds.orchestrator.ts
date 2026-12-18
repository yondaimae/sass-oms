import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";

export class ProfileFindNamesByIdsOrchestrator {
    constructor(private readonly profileRepository: IProfileRepository) {
    }

    async execute(ids: string[]): Promise<{ id: string; fullName: string }[]> {
        const profiles = await this.profileRepository.findManyByIds(ids);
        return profiles.map((profile) => ({id: profile.id as string, fullName: profile.fullName}));
    }
}
