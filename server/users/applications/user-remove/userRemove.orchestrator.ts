import {IMemberShipRepository} from "@/server/users/domain/repositories/memberShip.repository";
import {UserRemoveCommand} from "@/server/users/applications/dto/userManagement.dto";
import {CannotRemoveSelfError, LastOwnerError, MembershipNotFoundError} from "@/server/users/domain/errors/user.error";

const OWNER_ROLE_ID = 'OWNER';

export class UserRemoveOrchestrator {
    constructor(private readonly memberShipRepository: IMemberShipRepository) {
    }

    async execute(command: UserRemoveCommand): Promise<void> {
        // workSpaceId/actorProfileId เป็น optional ใน DTO เพราะ action เติมจาก getAuthorizedActionContext เสมอ
        const workSpaceId = command.workSpaceId as string;
        const actorProfileId = command.actorProfileId as string;

        const membership = await this.memberShipRepository.findById(command.membershipId, workSpaceId);
        if (!membership) {
            throw new MembershipNotFoundError();
        }

        if (membership.profileId === actorProfileId) {
            throw new CannotRemoveSelfError();
        }

        if (membership.roleId === OWNER_ROLE_ID) {
            const remainingOwners = await this.memberShipRepository.countOwnersByWorkSpaceId(
                workSpaceId, command.membershipId,
            );
            if (remainingOwners === 0) {
                throw new LastOwnerError();
            }
        }

        await this.memberShipRepository.softDelete(command.membershipId);
    }
}
