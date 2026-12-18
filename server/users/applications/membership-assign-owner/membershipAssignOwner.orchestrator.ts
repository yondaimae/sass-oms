import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";

const OWNER_ROLE_ID = 'OWNER';

export interface MembershipAssignOwnerCommand {
    profileId: string;
    workspaceId: string;
    tenantId: string; // tenant ของ workspace — denormalize ลง Membership (phase 2)
}

export class MembershipAssignOwnerOrchestrator {
    constructor(private readonly profileRepository: IProfileRepository) {
    }

    async execute(command: MembershipAssignOwnerCommand): Promise<void> {
        await this.profileRepository.assignToMemberShip(command.profileId, command.workspaceId, OWNER_ROLE_ID, command.tenantId);
    }
}
