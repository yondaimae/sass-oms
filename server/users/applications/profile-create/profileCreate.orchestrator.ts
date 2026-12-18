import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";

// C2 — ส่วนหนึ่งของ Public Service ที่ auth เรียกข้าม domain ดู docs/fix/architecture/auth-cross-domain-public-services.md
export type ProfileCreateCommand = { id: string; email: string; firstName: string; lastName: string };

export class ProfileCreateOrchestrator {
    constructor(private readonly repository: IProfileRepository) {
    }

    execute(command: ProfileCreateCommand): Promise<{ id: string; fullName: string } | null> {
        return this.repository.create(command);
    }
}
