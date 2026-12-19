// S2a M1 — หน้าตั้งค่าที่ร้านซึ่งตั้งค่าครบแล้วไปลง (ทั้ง /settings และหลังตั้งค่าเพิ่งครบ) — ต้องเป็นหน้าที่ role เปิดได้จริง
// /settings/information ต้องมี view_setting (useRequirePermission) · /settings/profile ไม่ต้องใช้ permission
// permissions ต้องมาจาก permissionListAction ที่อ่านสดจาก DB ทุก request (ห้าม cache — ค่านี้ตัดสินการนำทาง ดู CLAUDE.md incident 2026-11-19)
// ดู docs/feature/bakery/S2a-remove-dorm-business-code.md
export const SETTINGS_INFORMATION = "/settings/information"
export const SETTINGS_PROFILE = "/settings/profile"

export function settingsHomeFor(permissions: readonly string[]): string {
    return permissions.includes("view_setting") ? SETTINGS_INFORMATION : SETTINGS_PROFILE
}
