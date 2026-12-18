// contract ฝั่ง tenant — workspace ทุก tenant ที่คนนี้มี membership live (รายการ "หอพักของฉัน" ในหน้า /workspaces)
// implement โดย MembershipAccessPublicService ของ users ดู docs/fix/users/add-member-from-other-tenant.md
export interface IMemberWorkspacesRepository {
    listLiveWorkspaceIdsByProfile(profileId: string): Promise<string[]>;
}
