export interface IProfileRepository {
    create(props: { id: string; email: string; firstName: string; lastName: string }): Promise<{ id: string; fullName: string } | null>;

    findByEmail(email: string): Promise<{ id: string } | null>;

    findById(id: string): Promise<{ id: string } | null>;

    // signup ผูก profile ใหม่เป็น OWNER ของ workspace แรกเสมอ — implement โดย ProfilePublicService (users)
    assignOwner(params: { profileId: string; workspaceId: string; tenantId: string }): Promise<void>;
}
