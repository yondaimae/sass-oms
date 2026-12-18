import {IWorkSpaceRepository} from "@/server/tenant/domain/repositories/workSpace.repository";

// C2 — ส่วนหนึ่งของ Public Service ที่ auth เรียกข้าม domain ดู docs/fix/architecture/auth-cross-domain-public-services.md
export type WorkSpaceCreateDefaultCommand = { name: string; description?: string | null; tenantId: string };

export class WorkSpaceCreateDefaultOrchestrator {
    constructor(private readonly repository: IWorkSpaceRepository) {
    }

    execute(command: WorkSpaceCreateDefaultCommand): Promise<{ id: string } | null> {
        return this.repository.create(command);
    }
}
