export interface IPermissionRepository {
    // featureKey ที่ role มี "สิทธิ์ view" เท่านั้น (permission key ขึ้นต้นด้วย view_) ใช้โดย MenuListOrchestrator
    // สำหรับ gate การแสดงเมนู — ไม่ใช่ featureKey ใดๆ ที่ role มี permission ภายใต้นั้นเฉยๆ (ถ้าฟีเจอร์มีหลาย
    // permission เช่น user_management มี view/add/change/delete_user การนับ permission อื่นที่ไม่ใช่ view จะทำให้
    // เมนูโผล่ค้างแม้ view_user ถูกลบไปแล้ว)
    findFeatureKeysByRoleId(roleId: string): Promise<string[]>;

    // permission key ดิบทุกตัวที่ role มี (ไม่ dedupe ตาม feature, ไม่กรองเฉพาะ view_*) — ใช้โดย
    // permission-list use-case สำหรับ permission-aware UI (ซ่อน/แสดงปุ่มตาม permission ของ actor)
    findKeysByRoleId(roleId: string): Promise<string[]>;
}
