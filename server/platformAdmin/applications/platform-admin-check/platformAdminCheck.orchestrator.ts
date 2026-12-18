import {IPlatformAdminRepository} from "@/server/platformAdmin/domain/repositories/platformAdmin.repository";
import {NotPlatformAdminError} from "@/server/platformAdmin/domain/errors/platformAdmin.error";

export class PlatformAdminCheckOrchestrator {
    constructor(private readonly platformAdminRepository: IPlatformAdminRepository) {
    }

    async execute(profileId: string): Promise<void> {
        const allowed = await this.platformAdminRepository.isPlatformAdmin(profileId);
        if (!allowed) {
            throw new NotPlatformAdminError();
        }
    }
}
