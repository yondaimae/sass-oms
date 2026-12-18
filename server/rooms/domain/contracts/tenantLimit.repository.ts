export interface ITenantLimitRepository {
    checkCanCreateRoom(params: {
        workSpaceId: string;
        currentCount: number;
        requestedCount: number;
    }): Promise<{ allowed: boolean; reason?: 'PLAN_LIMIT_EXCEEDED' | 'TENANT_EXPIRED' }>;
}
