export interface MembershipWithProfile {
    membershipId: string;
    profileId: string;
    email: string;
    firstName: string;
    lastName: string;
    roleId: string;
    createdAt: Date;
}

export interface IMemberShipRepository {

    findFirst(profileId: string): Promise<{ workspaceId: string; roleId: string } | null>;

    hasPermission(roleId: string, permissionKey: string): Promise<boolean>;

    // membership ของ profile ใน workspace นี้ (กรอง workspace ที่ถูก soft-delete) — ใช้ตอน resolve workspace จาก cookie
    findByProfileAndWorkspace(profileId: string, workspaceId: string): Promise<{ workspaceId: string; roleId: string } | null>;

    // Permission.featureKey ของ permission นี้ — null ถ้า permission ไม่ผูกกับ Feature ไหน
    findPermissionFeatureKey(permissionKey: string): Promise<string | null>;

    // นับ "คน" ไม่ซ้ำ (profileId) รวมทุก workspace ของ tenant เดียวกัน (Membership.tenantId ที่ denormalize ไว้) — ใช้เฉพาะตอน
    // เช็ค plan limit ("global ต่อ tenant" ตาม docs/feature/users/user-management.md ข้อ 4) — owner ที่มีหลาย workspace = 1 seat,
    // ไม่นับ membership ที่ soft-deleted แล้ว (phase 2 ส่วนเพิ่ม A)
    countDistinctProfilesByTenantId(tenantId: string): Promise<number>;

    // soft-delete membership ทั้งหมดของ workspace (cascade ตอนลบ workspace — phase 2)
    softDeleteByWorkspaceId(workspaceId: string): Promise<void>;

    // นับจำนวนสมาชิกที่มี role OWNER ใน workspace นี้ (ไม่นับ soft-deleted) — ใช้เช็ค last-owner guard ตอน
    // เปลี่ยน role/ลบสมาชิก ส่ง excludeMembershipId เพื่อไม่นับ membership ที่กำลังจะถูกแก้/ลบเอง
    countOwnersByWorkSpaceId(workSpaceId: string, excludeMembershipId?: string): Promise<number>;

    // list สำหรับหน้า /users — scope แค่ workspace ปัจจุบัน ไม่รวม soft-deleted
    listByWorkSpaceId(workSpaceId: string): Promise<MembershipWithProfile[]>;

    findById(membershipId: string, workSpaceId: string): Promise<{ id: string; profileId: string; roleId: string } | null>;

    updateRole(membershipId: string, roleId: string): Promise<void>;

    // soft delete — ตั้ง deletedAt = now() ไม่ลบแถวจริง
    softDelete(membershipId: string): Promise<void>;

    // membership ทั้งหมด (รวมที่ soft-delete) ของคนนี้ใน tenant นี้ — จำนวนแถว ≤ จำนวน workspace ของ tenant จึงอ่านทั้งหมดได้
    // ใช้ตัดสินตอนเพิ่มคนที่มีบัญชีแล้ว ดู docs/feature/users/add-existing-member-to-workspace.md
    listByProfileAndTenant(profileId: string, tenantId: string): Promise<{
        id: string; workspaceId: string; roleId: string; deletedAt: Date | null
    }[]>;

    // คืนสมาชิกภาพที่ถูก soft-delete (workspace + role เดิม) — เลี่ยง unique(profileId, workspaceId, roleId) ที่นับแถวที่ลบแล้วด้วย
    restore(membershipId: string): Promise<void>;

    // profileId ของ OWNER ทุกคนใน tenant (ทุก workspace, ไม่ซ้ำ) — ไม่นับ membership ที่ถูกลบหรือ profile ที่ถูกลบ
    // ผู้รับอีเมลเตือนหมดอายุ (B5) ดู docs/feature/tenant/plan-expiry-reminder-email.md
    findOwnerProfileIdsByTenantId(tenantId: string): Promise<string[]>;

    // workspace ทุกตัว (ทุก tenant) ที่คนนี้มี membership live — รายการ "หอพักของฉัน" สำหรับสลับหอพัก
    // ดู docs/fix/users/add-member-from-other-tenant.md
    listLiveWorkspaceIdsByProfile(profileId: string): Promise<string[]>;

}
