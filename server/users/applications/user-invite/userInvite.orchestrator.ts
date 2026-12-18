import {IMemberShipRepository} from "@/server/users/domain/repositories/memberShip.repository";
import {IProfileRepository} from "@/server/users/domain/repositories/profile.repository";
import {ITenantLimitRepository} from "@/server/users/domain/contracts/tenantLimit.repository";
import {IAuthAccountRepository} from "@/server/users/domain/contracts/authAccount.repository";
import {UserInviteCommand} from "@/server/users/applications/dto/userManagement.dto";
import {IEventBus} from "@/server/share/events/domain/eventBus.interface";
import {MemberAddedToWorkspaceEvent} from "@/server/users/domain/events/memberAddedToWorkspace.event";
import {
    MemberAlreadyInWorkspaceError,
    UserAccountProvisionError,
    UserLimitExceededError,
    UserPlanExpiredError,
} from "@/server/users/domain/errors/user.error";

export class UserInviteOrchestrator {
    constructor(
        private readonly memberShipRepository: IMemberShipRepository,
        private readonly profileRepository: IProfileRepository,
        private readonly tenantLimitRepository: ITenantLimitRepository,
        private readonly authAccountRepository: IAuthAccountRepository,
        // แจ้งคนที่มีบัญชีอยู่แล้วว่าถูกเพิ่ม (notification ส่งอีเมล) ดู docs/fix/users/add-member-from-other-tenant.md
        private readonly eventBus: IEventBus,
    ) {
    }

    async execute(command: UserInviteCommand): Promise<{ id: string; existing: boolean }> {
        // workSpaceId เป็น optional ใน DTO เพราะฟอร์มฝั่ง client ไม่ต้องกรอก (action เติมจาก
        // getAuthorizedActionContext ก่อนเรียกมาถึงนี่เสมอ) — cast แบบเดียวกับ RoomCreateOrchestrator
        const workSpaceId = command.workSpaceId as string;
        // tenantId มาจาก request context (action เติมให้) — Membership.tenantId ที่ denormalize ไว้ ไม่ join workspace
        const tenantId = command.tenantId as string;

        // หาคนก่อนเช็ค limit — คนที่ถือ seat ใน tenant อยู่แล้วต้องขอ 0 seat (tenant ที่เต็ม limit ยังเพิ่มเขาเข้า workspace อื่นได้)
        // ดู docs/feature/users/add-existing-member-to-workspace.md
        const existingProfile = await this.profileRepository.findByEmail(command.email);
        if (existingProfile) {
            const added = await this.addExistingPerson(existingProfile.id, workSpaceId, tenantId, command.roleId);
            await this.eventBus.publish(new MemberAddedToWorkspaceEvent(
                existingProfile.id, workSpaceId, command.roleId, command.actorProfileId ?? null,
            ));
            return added;
        }

        await this.assertSeatAvailable(workSpaceId, tenantId, 1);

        // password เป็น throwaway ที่ auth domain สร้างเอง ไม่มีใครเห็น — ผู้ใช้ใหม่ตั้งรหัสผ่านผ่านอีเมล
        // เชิญเท่านั้น (sendInviteEmail ด้านล่าง)
        const account = await this.authAccountRepository.createAccount(command.email);
        if (!account) {
            throw new UserAccountProvisionError();
        }

        const profile = await this.profileRepository.create({
            id: account.id, email: command.email, firstName: command.firstName, lastName: command.lastName,
        });
        if (!profile) {
            // rollback แบบเดียวกับ signupEmail.orchestrator.ts — ลบ auth account ที่เพิ่งสร้างทันที
            await this.authAccountRepository.deleteAccount(account.id);
            throw new UserAccountProvisionError();
        }

        await this.profileRepository.assignToMemberShip(profile.id, workSpaceId, command.roleId, tenantId);
        await this.authAccountRepository.sendInviteEmail(account.id, command.email);

        return {id: profile.id, existing: false};
    }

    // คนที่มีบัญชีแล้ว (สมาชิก/อดีตสมาชิกของ tenant นี้ หรือบัญชีของ tenant อื่น) — ไม่สร้างบัญชี ไม่ส่งลิงก์ตั้งรหัสผ่าน ใช้ชื่อเดิมใน profile
    // ดู docs/feature/users/add-existing-member-to-workspace.md และ docs/fix/users/add-member-from-other-tenant.md
    private async addExistingPerson(profileId: string, workSpaceId: string, tenantId: string, roleId: string): Promise<{ id: string; existing: boolean }> {
        // ไม่เคยอยู่ใน tenant นี้ = รายการว่าง → กิน 1 seat และสร้าง membership ใหม่ตามทางปกติด้านล่าง
        const memberships = await this.memberShipRepository.listByProfileAndTenant(profileId, tenantId);
        if (memberships.some((m) => m.workspaceId === workSpaceId && m.deletedAt === null)) {
            throw new MemberAlreadyInWorkspaceError();
        }

        // ถือ seat อยู่แล้ว (มี membership live ที่ workspace อื่น) = ไม่นับเพิ่ม, อดีตสมาชิก/คนจาก tenant อื่น = กิน seat ใหม่
        const holdsSeat = memberships.some((m) => m.deletedAt === null);
        await this.assertSeatAvailable(workSpaceId, tenantId, holdsSeat ? 0 : 1);

        // แถวที่ถูกลบด้วย workspace + role เดิมยังนับใน unique(profileId, workspaceId, roleId) — revive แทน create
        const removedSameRole = memberships.find((m) => m.workspaceId === workSpaceId && m.roleId === roleId && m.deletedAt !== null);
        if (removedSameRole) {
            await this.memberShipRepository.restore(removedSameRole.id);
        } else {
            await this.profileRepository.assignToMemberShip(profileId, workSpaceId, roleId, tenantId);
        }
        return {id: profileId, existing: true};
    }

    // นับรวมทุก workspace ของ tenant เดียวกัน เป็นจำนวนคนไม่ซ้ำ ("global ต่อ tenant", owner หลาย workspace = 1 seat)
    private async assertSeatAvailable(workSpaceId: string, tenantId: string, requestedCount: number): Promise<void> {
        const currentCount = await this.memberShipRepository.countDistinctProfilesByTenantId(tenantId);
        const {allowed, reason} = await this.tenantLimitRepository.checkCanCreateUser({workSpaceId, currentCount, requestedCount});
        if (!allowed) {
            throw reason === 'TENANT_EXPIRED' ? new UserPlanExpiredError() : new UserLimitExceededError();
        }
    }
}
