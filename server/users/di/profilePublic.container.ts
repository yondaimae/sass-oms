import {MembershipCountSeatsOrchestrator} from "@/server/users/applications/membership-count-seats/membershipCountSeats.orchestrator";
import {MembershipCountSeatsUseCase} from "@/server/users/applications/membership-count-seats/membershipCountSeats.usecase";
import {ProfilePrismaRepository} from "@/server/users/infrastructure/prisma/profile.prisma.repository";
import {ProfileFindNamesByIdsOrchestrator} from "@/server/users/applications/profile-find-names-by-ids/profileFindNamesByIds.orchestrator";
import {ProfileFindNamesByIdsUseCase} from "@/server/users/applications/profile-find-names-by-ids/profileFindNamesByIds.usecase";
import {MembershipAssignOwnerOrchestrator} from "@/server/users/applications/membership-assign-owner/membershipAssignOwner.orchestrator";
import {MembershipAssignOwnerUseCase} from "@/server/users/applications/membership-assign-owner/membershipAssignOwner.usecase";
import {ProfileFindRecipientOrchestrator} from "@/server/users/applications/profile-find-recipient/profileFindRecipient.orchestrator";
import {ProfileFindRecipientUseCase} from "@/server/users/applications/profile-find-recipient/profileFindRecipient.usecase";
import {ProfileFindContactsByIdsOrchestrator} from "@/server/users/applications/profile-find-contacts-by-ids/profileFindContactsByIds.orchestrator";
import {ProfileFindContactsByIdsUseCase} from "@/server/users/applications/profile-find-contacts-by-ids/profileFindContactsByIds.usecase";
import {ProfilePublicService} from "@/server/users/infrastructure/services/profilePublic.service";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {ITransactionClient, prisma, PrismaClient} from "@/server/share/libs/prisma";
import {ProfileFindByIdOrchestrator} from "@/server/users/applications/profile-find-by-id/profileFindById.orchestrator";
import {ProfileFindByIdUseCase} from "@/server/users/applications/profile-find-by-id/profileFindById.usecase";
import {ProfileFindByEmailOrchestrator} from "@/server/users/applications/profile-find-by-email/profileFindByEmail.orchestrator";
import {ProfileFindByEmailUseCase} from "@/server/users/applications/profile-find-by-email/profileFindByEmail.usecase";
import {ProfileCreateOrchestrator} from "@/server/users/applications/profile-create/profileCreate.orchestrator";
import {ProfileCreateUseCase} from "@/server/users/applications/profile-create/profileCreate.usecase";
import {MemberShipPrismaRepository} from "@/server/users/infrastructure/memberShip.prisma.repository";
import {
    MembershipSoftDeleteByWorkspaceOrchestrator
} from "@/server/users/applications/membership-soft-delete-by-workspace/membershipSoftDeleteByWorkspace.orchestrator";
import {
    MembershipSoftDeleteByWorkspaceUseCase
} from "@/server/users/applications/membership-soft-delete-by-workspace/membershipSoftDeleteByWorkspace.usecase";
import {
    ProfileFindOwnerRecipientsOrchestrator
} from "@/server/users/applications/profile-find-owner-recipients/profileFindOwnerRecipients.orchestrator";
import {
    ProfileFindOwnerRecipientsUseCase
} from "@/server/users/applications/profile-find-owner-recipients/profileFindOwnerRecipients.usecase";

// client — signup ส่ง tx ของตัวเองเข้ามาให้ create/assignOwner atomic กับ tenant/workspace (ผู้เรียกอื่นใช้ prisma ปกติ)
// ดู docs/fix/architecture/auth-cross-domain-public-services.md
export const profilePublicService = (client: PrismaClient | ITransactionClient = prisma) => {
    const logger = new WinstonLogger();
    const profileRepository = new ProfilePrismaRepository(client);
    const memberShipRepository = new MemberShipPrismaRepository(client);
    const profileFindNamesByIdsUseCase = new ProfileFindNamesByIdsUseCase(
        new ProfileFindNamesByIdsOrchestrator(profileRepository),
        logger,
    );
    const membershipAssignOwnerUseCase = new MembershipAssignOwnerUseCase(
        new MembershipAssignOwnerOrchestrator(profileRepository),
        logger,
    );
    const profileFindRecipientUseCase = new ProfileFindRecipientUseCase(
        new ProfileFindRecipientOrchestrator(profileRepository),
        logger,
    );
    const profileFindContactsByIdsUseCase = new ProfileFindContactsByIdsUseCase(
        new ProfileFindContactsByIdsOrchestrator(profileRepository),
        logger,
    );
    return new ProfilePublicService(
        profileFindNamesByIdsUseCase,
        membershipAssignOwnerUseCase,
        profileFindRecipientUseCase,
        profileFindContactsByIdsUseCase,
        new ProfileFindByIdUseCase(new ProfileFindByIdOrchestrator(profileRepository), logger),
        new ProfileFindByEmailUseCase(new ProfileFindByEmailOrchestrator(profileRepository), logger),
        new ProfileCreateUseCase(new ProfileCreateOrchestrator(profileRepository), logger),
        // cascade ตอนลบ workspace — repository ผูก client เดียวกัน (tx ของผู้เรียก) ให้ atomic กับการลบ workspace
        new MembershipSoftDeleteByWorkspaceUseCase(
            new MembershipSoftDeleteByWorkspaceOrchestrator(memberShipRepository), logger),
        // notification — OWNER ทุกคนของ tenant (อีเมลเตือนหมดอายุ B5)
        new ProfileFindOwnerRecipientsUseCase(
            new ProfileFindOwnerRecipientsOrchestrator(memberShipRepository, profileRepository), logger),
        // tenant — ที่นั่งทั้ง tenant ก่อนเปลี่ยนแผน (BR-37)
        new MembershipCountSeatsUseCase(new MembershipCountSeatsOrchestrator(memberShipRepository), logger),
    );
};
