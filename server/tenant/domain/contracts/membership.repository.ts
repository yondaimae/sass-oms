// contract ของ tenant ต่อ users (implement โดย ProfilePublicService) — membership ของ workspace
export interface IMembershipRepository {
    // tenantId ของ workspace — denormalize ลง Membership (phase 2)
    assignOwner(params: { profileId: string; workspaceId: string; tenantId: string }): Promise<void>;

    // cascade ตอนลบ workspace — ต้องเรียกใน transaction เดียวกับการลบ workspace
    softDeleteMembershipsOfWorkspace(workspaceId: string): Promise<void>;
}
