import {IMemberShipRepository} from "@/server/users/domain/repositories/memberShip.repository";
import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";
import {ProfileRecipient} from "@/server/users/applications/profile-find-recipient/profileFindRecipient.orchestrator";

// OWNER ทุกคนของ tenant (ทุก workspace, ไม่ซ้ำคน) — ผู้รับอีเมลเตือนหมดอายุ (B5) ดู docs/feature/tenant/plan-expiry-reminder-email.md
export class ProfileFindOwnerRecipientsOrchestrator {
    constructor(
        private readonly memberShipRepository: IMemberShipRepository,
        private readonly profileRepository: IProfileRepository,
    ) {
    }

    // findManyByIds คืน entity ที่ถอดรหัส PII ให้แล้ว (ProfilePrismaRepository.toDomain)
    async execute(tenantId: string): Promise<ProfileRecipient[]> {
        const profileIds = await this.memberShipRepository.findOwnerProfileIdsByTenantId(tenantId);
        if (profileIds.length === 0) return [];
        const profiles = await this.profileRepository.findManyByIds(profileIds);
        return profiles.map((profile) => ({name: profile.fullName, email: profile.email}));
    }
}
