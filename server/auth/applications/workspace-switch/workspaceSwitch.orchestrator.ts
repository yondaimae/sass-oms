import {IMemberShipRepository} from "@/server/auth/domain/contracts/memberShip.repository";
import {MemberShipNotFound} from "@/server/auth/domain/errors/auth.error";

export interface WorkspaceSwitchCommand {
    profileId: string;
    workspaceId: string;
}

export class WorkspaceSwitchOrchestrator {
    constructor(private readonly memberShipRepository: IMemberShipRepository) {
    }

    async execute(command: WorkspaceSwitchCommand): Promise<{ workspaceId: string }> {
        const membership = await this.memberShipRepository.findByProfileAndWorkspace(command.profileId, command.workspaceId);
        if (!membership) {
            // ไม่ใช่สมาชิกของ workspace นี้ หรือ workspace ถูก soft-delete ไปแล้ว (repository กรองให้แล้ว)
            throw new MemberShipNotFound();
        }
        return {workspaceId: membership.workspaceId};
    }
}
