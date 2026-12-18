import {IMemberShipRepository} from "@/server/users/domain/repositories/memberShip.repository";

// C2 — ส่วนหนึ่งของ Public Service ที่ auth เรียกข้าม domain ดู docs/fix/architecture/auth-cross-domain-public-services.md
export type PermissionFindFeatureKeyCommand = { permissionKey: string };

export class PermissionFindFeatureKeyOrchestrator {
    constructor(private readonly repository: IMemberShipRepository) {
    }

    execute(command: PermissionFindFeatureKeyCommand): Promise<string | null> {
        return this.repository.findPermissionFeatureKey(command.permissionKey);
    }
}
