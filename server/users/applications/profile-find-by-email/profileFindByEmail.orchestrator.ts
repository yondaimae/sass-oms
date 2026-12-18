import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";

// C2 — ส่วนหนึ่งของ Public Service ที่ auth เรียกข้าม domain ดู docs/fix/architecture/auth-cross-domain-public-services.md
export type ProfileFindByEmailCommand = { email: string };

export class ProfileFindByEmailOrchestrator {
    constructor(private readonly repository: IProfileRepository) {
    }

    execute(command: ProfileFindByEmailCommand): Promise<{ id: string } | null> {
        return this.repository.findByEmail(command.email);
    }
}
