import {IMemberShipRepository, MembershipWithProfile} from "@/server/users/domain/repositories/memberShip.repository";

export interface UserListCommand {
    workSpaceId: string;
}

export class UserListOrchestrator {
    constructor(private readonly memberShipRepository: IMemberShipRepository) {
    }

    async execute(command: UserListCommand): Promise<MembershipWithProfile[]> {
        return this.memberShipRepository.listByWorkSpaceId(command.workSpaceId);
    }
}
