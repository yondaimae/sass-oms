import {IMemberShipRepository} from "@/server/users/domain/repositories/memberShip.repository";

// C2 — ส่วนหนึ่งของ Public Service ที่ auth เรียกข้าม domain ดู docs/fix/architecture/auth-cross-domain-public-services.md
export type RolePermissionCheckCommand = { roleId: string; permissionKey: string };

export class RolePermissionCheckOrchestrator {
    constructor(private readonly repository: IMemberShipRepository) {
    }

    execute(command: RolePermissionCheckCommand): Promise<boolean> {
        return this.repository.hasPermission(command.roleId, command.permissionKey);
    }
}
