import {IMemberShipRepository} from "@/server/users/domain/repositories/memberShip.repository";
import {UserRoleChangeCommand} from "@/server/users/applications/dto/userManagement.dto";
import {LastOwnerError, MembershipNotFoundError} from "@/server/users/domain/errors/user.error";

const OWNER_ROLE_ID = 'OWNER';

export class UserRoleChangeOrchestrator {
    constructor(private readonly memberShipRepository: IMemberShipRepository) {
    }

    async execute(command: UserRoleChangeCommand): Promise<void> {
        // workSpaceId เป็น optional ใน DTO เพราะ action เติมจาก getAuthorizedActionContext เสมอ
        const workSpaceId = command.workSpaceId as string;

        const membership = await this.memberShipRepository.findById(command.membershipId, workSpaceId);
        if (!membership) {
            throw new MembershipNotFoundError();
        }

        // เช็ค last-owner guard เฉพาะตอนที่กำลังจะเอา role OWNER ออก (membership เดิมเป็น OWNER และ role ใหม่
        // ไม่ใช่ OWNER) — เปลี่ยนจาก OPERATOR/USER ไปเป็นอะไรก็ได้ไม่ต้องเช็ค
        if (membership.roleId === OWNER_ROLE_ID && command.roleId !== OWNER_ROLE_ID) {
            const remainingOwners = await this.memberShipRepository.countOwnersByWorkSpaceId(
                workSpaceId, command.membershipId,
            );
            if (remainingOwners === 0) {
                throw new LastOwnerError();
            }
        }

        await this.memberShipRepository.updateRole(command.membershipId, command.roleId);
    }
}
