// Contract ของฝั่ง users domain (ผู้เรียก) — implement โดย TenantLimitPublicService (server/tenant)
export interface ITenantLimitRepository {
    checkCanCreateUser(params: {
        workSpaceId: string;
        currentCount: number;
        requestedCount: number;
    }): Promise<{ allowed: boolean; reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED' }>;
}
