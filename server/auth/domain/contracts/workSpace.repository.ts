export interface IWorkSpaceRepository {
    create(props: { name: string; description?: string | null; tenantId: string }): Promise<{ id: string } | null>;

    // tenant ของ workspace ที่ active — ใส่ใน request context (phase 2, implement โดย WorkSpacePublicService ที่ cache ไว้)
    findTenantIdByWorkSpaceId(workSpaceId: string): Promise<string | null>;
}
