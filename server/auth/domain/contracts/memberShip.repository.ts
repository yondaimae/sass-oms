export interface IMemberShipRepository {
    findFirst(profileId: string): Promise<{ workspaceId: string; roleId: string } | null>;

    hasPermission(roleId: string, permissionKey: string): Promise<boolean>;

    // ใช้โดย AuthorizeOrchestrator เมื่อมี active workspace cookie (workspace switcher) — คืน null ถ้า
    // profile ไม่ใช่สมาชิกของ workspace นี้ หรือ workspace ถูก soft-delete ไปแล้ว (caller ต้อง fallback เอง)
    findByProfileAndWorkspace(profileId: string, workspaceId: string): Promise<{ workspaceId: string; roleId: string } | null>;

    // คืน Permission.featureKey ของ permissionKey นี้ — null ถ้า permission ไม่ผูกกับ Feature ไหนเลย (เช่น
    // change_profile, purchase_plan) ใช้โดย AuthorizeOrchestrator เพื่อตัดสินว่า permission นี้ต้องเช็ค
    // app-wide EXPIRED gate ด้วยหรือไม่ (featureKey เป็น null = ปล่อยผ่านเสมอ กัน lockout ตอน tenant หมดอายุ)
    findPermissionFeatureKey(permissionKey: string): Promise<string | null>;
}
