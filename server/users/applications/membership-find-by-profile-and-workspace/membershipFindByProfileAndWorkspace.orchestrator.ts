import {IMemberShipRepository} from "@/server/users/domain/repositories/memberShip.repository";

// C2 — ส่วนหนึ่งของ Public Service ที่ auth เรียกข้าม domain ดู docs/fix/architecture/auth-cross-domain-public-services.md
export type MembershipFindByProfileAndWorkspaceCommand = { profileId: string; workspaceId: string };

export class MembershipFindByProfileAndWorkspaceOrchestrator {
    constructor(private readonly repository: IMemberShipRepository) {
    }

    execute(command: MembershipFindByProfileAndWorkspaceCommand): Promise<{ workspaceId: string; roleId: string } | null> {
        return this.repository.findByProfileAndWorkspace(command.profileId, command.workspaceId);
    }
}
