import {EnumRole, ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IMemberShipRepository, MembershipWithProfile} from "@/server/users/domain/repositories/memberShip.repository";
import {decryptPII} from "@/server/share/libs/crypto/piiCipher";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class MemberShipPrismaRepository implements IMemberShipRepository {
    // ใช้สำหรับเชื่อมกับ Prisma Client
    constructor(private readonly client: PrismaClientLike) {
    }

    // ใช้โดย AuthorizeOrchestrator (auth domain, ผ่าน IMemberShipRepository ของ auth เอง) ตอนมี active
    // workspace cookie จาก workspace switcher — กรอง workspace.deletedAt ด้วยเพื่อไม่ให้สลับเข้า workspace
    // ที่ถูก soft-delete ไปแล้วได้
    public async findByProfileAndWorkspace(profileId: string, workspaceId: string): Promise<{
        workspaceId: string; roleId: string
    } | null> {
        const data = await this.client.membership.findFirst({
            where: {
                profileId,
                workspaceId,
                // ไม่ join workspace — membership ของ workspace ที่ถูกลบถูก soft-delete ตามไปแล้ว (cascade, phase 2)
                deletedAt: null,
            },
        });
        return data ? {workspaceId: data.workspaceId, roleId: data.roleId} : null;
    }

    public async findFirst(profileId: string): Promise<{
        workspaceId: string; roleId: string
    } | null> {
        // fallback ของ AuthorizeOrchestrator ตอนไม่มี/cookie workspace ใช้ไม่ได้ — กรอง workspace.deletedAt เหมือน
        // findByProfileAndWorkspace และเรียง createdAt ให้ได้ membership เดิมทุกครั้ง ดู
        // docs/fix/security/list-scope-and-membership-fallback.md
        const data = await this.client.membership.findFirst({
            where: {
                profileId: profileId,
                deletedAt: null,
            },
            orderBy: {createdAt: 'asc'},
        });
        return data ? {workspaceId: data.workspaceId, roleId: data.roleId} : null;
    }

    public async hasPermission(roleId: string, permissionKey: string): Promise<boolean> {
        const count = await this.client.rolePermission.count({
            where: {roleId, permissionKey, deletedAt: null},
        });
        return count > 0;
    }

    // ใช้โดย AuthorizeOrchestrator (auth domain, ผ่าน IMemberShipRepository ของ auth เอง) เพื่อตัดสินว่า
    // permission นี้ต้องเช็ค app-wide EXPIRED gate ด้วยหรือไม่ — ไม่ผูกกับ roleId เพราะ featureKey เป็น
    // property ของ Permission เอง ไม่ใช่ของ role
    public async findPermissionFeatureKey(permissionKey: string): Promise<string | null> {
        const permission = await this.client.permission.findUnique({
            where: {key: permissionKey},
            select: {featureKey: true},
        });
        return permission?.featureKey ?? null;
    }

    // นับคนไม่ซ้ำของ tenant (Membership.tenantId ที่ denormalize ไว้ ไม่ join workspace) — ใช้เช็ค plan limit — groupBy แทน
    // $queryRaw COUNT(DISTINCT) เพื่อให้ architecture/schemaOwnership.spec.ts ยังมองเห็น query นี้ จำนวนแถวที่คืน = จำนวนคน
    // ซึ่งถูกคุมด้วย limit ของแผนอยู่แล้ว (docs/fix/architecture/phase2-tenant-context-rooms-users.md ส่วนเพิ่ม A)
    public async countDistinctProfilesByTenantId(tenantId: string): Promise<number> {
        const rows = await this.client.membership.groupBy({
            by: ['profileId'],
            where: {tenantId, deletedAt: null},
        });
        return rows.length;
    }

    // cascade ตอนลบ workspace (tenant เรียกผ่าน ProfilePublicService ใน transaction เดียวกับการลบ workspace)
    public async softDeleteByWorkspaceId(workspaceId: string): Promise<void> {
        await this.client.membership.updateMany({
            where: {workspaceId, deletedAt: null},
            data: {deletedAt: new Date()},
        });
    }

    public async findOwnerProfileIdsByTenantId(tenantId: string): Promise<string[]> {
        // relation membership → profile อยู่ใน users domain เดียวกัน
        const rows = await this.client.membership.findMany({
            where: {tenantId, roleId: EnumRole.OWNER, deletedAt: null, profile: {deletedAt: null}},
            select: {profileId: true},
            distinct: ['profileId'],
        });
        return rows.map((row) => row.profileId);
    }

    public async listLiveWorkspaceIdsByProfile(profileId: string): Promise<string[]> {
        const rows = await this.client.membership.findMany({
            where: {profileId, deletedAt: null},
            select: {workspaceId: true},
            distinct: ['workspaceId'],
        });
        return rows.map((row) => row.workspaceId);
    }

    public async countOwnersByWorkSpaceId(workSpaceId: string, excludeMembershipId?: string): Promise<number> {
        return this.client.membership.count({
            where: {
                workspaceId: workSpaceId,
                roleId: EnumRole.OWNER,
                deletedAt: null,
                ...(excludeMembershipId ? {id: {not: excludeMembershipId}} : {}),
            },
        });
    }

    public async listByWorkSpaceId(workSpaceId: string): Promise<MembershipWithProfile[]> {
        const memberships = await this.client.membership.findMany({
            where: {workspaceId: workSpaceId, deletedAt: null},
            include: {profile: true},
            orderBy: {createdAt: 'asc'},
        });
        return memberships.map((membership) => ({
            membershipId: membership.id,
            profileId: membership.profileId,
            email: membership.profile.email,
            firstName: decryptPII(membership.profile.firstName),
            lastName: decryptPII(membership.profile.lastName),
            roleId: membership.roleId,
            createdAt: membership.createdAt,
        }));
    }

    public async findById(membershipId: string, workSpaceId: string): Promise<{
        id: string; profileId: string; roleId: string
    } | null> {
        const membership = await this.client.membership.findFirst({
            where: {id: membershipId, workspaceId: workSpaceId, deletedAt: null},
        });
        return membership ? {id: membership.id, profileId: membership.profileId, roleId: membership.roleId} : null;
    }

    public async updateRole(membershipId: string, roleId: string): Promise<void> {
        await this.client.membership.update({
            where: {id: membershipId},
            data: {roleId},
        });
    }

    public async softDelete(membershipId: string): Promise<void> {
        await this.client.membership.update({
            where: {id: membershipId},
            data: {deletedAt: new Date()},
        });
    }

    // รวมแถวที่ soft-delete — ใช้ตัดสินตอนเพิ่มคนที่มีบัญชีแล้ว ดู docs/feature/users/add-existing-member-to-workspace.md
    public async listByProfileAndTenant(profileId: string, tenantId: string): Promise<{
        id: string; workspaceId: string; roleId: string; deletedAt: Date | null
    }[]> {
        return this.client.membership.findMany({
            where: {profileId, tenantId},
            select: {id: true, workspaceId: true, roleId: true, deletedAt: true},
        });
    }

    // updateMany + deletedAt not null — ไม่ทำอะไรถ้าแถวยัง live อยู่แล้ว
    public async restore(membershipId: string): Promise<void> {
        await this.client.membership.updateMany({
            where: {id: membershipId, deletedAt: {not: null}},
            data: {deletedAt: null},
        });
    }
}
