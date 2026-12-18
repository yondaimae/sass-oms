// contract ของ auth domain — ใช้โดย AuthorizeOrchestrator เพื่อเช็ค app-wide EXPIRED gate ก่อน mutation
// action ที่ผูกกับ Feature ทุกตัว (ดู docs/feature/tenant/app-wide-expired-gating.md) implement โดย
// TenantExpiryPublicService (server/tenant/infrastructure/services/tenantExpiryPublic.service.ts)
export interface ITenantExpiryRepository {
    checkExpired(workSpaceId: string): Promise<{ expired: boolean }>;
}
