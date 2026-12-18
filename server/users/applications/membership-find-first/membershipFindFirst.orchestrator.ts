import {IMemberShipRepository} from "@/server/users/domain/repositories/memberShip.repository";

// C2 — ส่วนหนึ่งของ Public Service ที่ auth เรียกข้าม domain ดู docs/fix/architecture/auth-cross-domain-public-services.md
export type MembershipFindFirstCommand = { profileId: string };

export class MembershipFindFirstOrchestrator {
    constructor(private readonly repository: IMemberShipRepository) {
    }

    execute(command: MembershipFindFirstCommand): Promise<{ workspaceId: string; roleId: string } | null> {
        return this.repository.findFirst(command.profileId);
    }
}
