import {IProfileContactRepository as IPlatformAdminProfileContract} from "@/server/platformAdmin/domain/contracts/profileContact.repository";
import {IProfileNameRepository} from "@/server/billing/domain/contracts/profileName.repository";
import {IMembershipRepository} from "@/server/tenant/domain/contracts/membership.repository";
import {IProfileRecipientRepository} from "@/server/notification/domain/contracts/profileRecipient.repository";
import {ITenantOwnerRecipientRepository} from "@/server/notification/domain/contracts/tenantOwnerRecipient.repository";
import {IProfileContactRepository} from "@/server/tenant/domain/contracts/profileContact.repository";
import {IProfileRepository as IAuthProfileContract} from "@/server/auth/domain/contracts/profile.repository";
import {ITenantSeatUsageRepository} from "@/server/tenant/domain/contracts/tenantUsage.repository";
import {MembershipCountSeatsUseCase} from "@/server/users/applications/membership-count-seats/membershipCountSeats.usecase";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {ProfileFindNamesByIdsUseCase} from "@/server/users/applications/profile-find-names-by-ids/profileFindNamesByIds.usecase";
import {MembershipAssignOwnerUseCase} from "@/server/users/applications/membership-assign-owner/membershipAssignOwner.usecase";
import {ProfileFindRecipientUseCase} from "@/server/users/applications/profile-find-recipient/profileFindRecipient.usecase";
import {ProfileFindContactsByIdsUseCase} from "@/server/users/applications/profile-find-contacts-by-ids/profileFindContactsByIds.usecase";
import {ProfileFindByIdUseCase} from "@/server/users/applications/profile-find-by-id/profileFindById.usecase";
import {ProfileFindByEmailUseCase} from "@/server/users/applications/profile-find-by-email/profileFindByEmail.usecase";
import {ProfileCreateUseCase} from "@/server/users/applications/profile-create/profileCreate.usecase";
import {
    MembershipSoftDeleteByWorkspaceUseCase
} from "@/server/users/applications/membership-soft-delete-by-workspace/membershipSoftDeleteByWorkspace.usecase";
import {
    ProfileFindOwnerRecipientsUseCase
} from "@/server/users/applications/profile-find-owner-recipients/profileFindOwnerRecipients.usecase";

export class ProfilePublicService implements IProfileNameRepository, IMembershipRepository, IProfileRecipientRepository, IProfileContactRepository,
    IAuthProfileContract, IPlatformAdminProfileContract, ITenantOwnerRecipientRepository, ITenantSeatUsageRepository {
    constructor(
        private readonly profileFindNamesByIdsUseCase: ProfileFindNamesByIdsUseCase,
        private readonly membershipAssignOwnerUseCase: MembershipAssignOwnerUseCase,
        private readonly profileFindRecipientUseCase: ProfileFindRecipientUseCase,
        private readonly profileFindContactsByIdsUseCase: ProfileFindContactsByIdsUseCase,
        private readonly profileFindByIdUseCase: ProfileFindByIdUseCase,
        private readonly profileFindByEmailUseCase: ProfileFindByEmailUseCase,
        private readonly profileCreateUseCase: ProfileCreateUseCase,
        private readonly membershipSoftDeleteByWorkspaceUseCase: MembershipSoftDeleteByWorkspaceUseCase,
        private readonly profileFindOwnerRecipientsUseCase: ProfileFindOwnerRecipientsUseCase,
        private readonly membershipCountSeatsUseCase: MembershipCountSeatsUseCase,
    ) {
    }

    findNamesByIds(ids: string[]) {
        const {traceId, audit} = getAuditContext();
        return this.profileFindNamesByIdsUseCase.handle({ids}, traceId, audit);
    }

    assignOwner(params: { profileId: string; workspaceId: string; tenantId: string }) {
        const {traceId, audit} = getAuditContext();
        return this.membershipAssignOwnerUseCase.handle(params, traceId, audit);
    }

    findRecipientByProfileId(profileId: string) {
        const {traceId, audit} = getAuditContext();
        return this.profileFindRecipientUseCase.handle({profileId}, traceId, audit);
    }

    findContactsByIds(ids: string[]) {
        const {traceId, audit} = getAuditContext();
        return this.profileFindContactsByIdsUseCase.handle({ids}, traceId, audit);
    }

    // auth — authorize (hot path: UseCase log สำเร็จที่ระดับ debug) ดู docs/fix/architecture/auth-cross-domain-public-services.md
    findById(id: string) {
        const {traceId, audit} = getAuditContext();
        return this.profileFindByIdUseCase.handle({id}, traceId, audit);
    }

    // auth — signup (ผูก tx ของ signup ผ่าน profilePublicService(tx))
    findByEmail(email: string) {
        const {traceId, audit} = getAuditContext();
        return this.profileFindByEmailUseCase.handle({email}, traceId, audit);
    }

    create(props: { id: string; email: string; firstName: string; lastName: string }) {
        const {traceId, audit} = getAuditContext();
        return this.profileCreateUseCase.handle(props, traceId, audit);
    }

    // tenant — cascade ตอนลบ workspace (ผูก tx ของ tenant ผ่าน profilePublicService(tx)) ดู
    // docs/fix/architecture/phase2-tenant-context-rooms-users.md
    softDeleteMembershipsOfWorkspace(workspaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.membershipSoftDeleteByWorkspaceUseCase.handle(workspaceId, traceId, audit);
    }

    // notification — ผู้รับอีเมลเตือนหมดอายุ (B5) ดู docs/feature/tenant/plan-expiry-reminder-email.md
    listOwnerRecipientsByTenantId(tenantId: string) {
        const {traceId, audit} = getAuditContext();
        return this.profileFindOwnerRecipientsUseCase.handle({tenantId}, traceId, audit);
    }

    // tenant — ที่นั่งทั้ง tenant ก่อนเปลี่ยนแผน (BR-37) owner หลายหอ = 1 ที่นั่ง
    countSeatsByTenantId(tenantId: string) {
        const {traceId, audit} = getAuditContext();
        return this.membershipCountSeatsUseCase.handle(tenantId, traceId, audit);
    }
}
