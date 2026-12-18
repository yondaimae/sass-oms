import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";

// C2 — ส่วนหนึ่งของ Public Service ที่ auth เรียกข้าม domain ดู docs/fix/architecture/auth-cross-domain-public-services.md
export type TenantCreateCommand = Parameters<ITenantRepository['create']>[0];

export class TenantCreateOrchestrator {
    constructor(private readonly repository: ITenantRepository) {
    }

    execute(command: TenantCreateCommand): Promise<{ id: string } | null> {
        return this.repository.create(command);
    }
}
