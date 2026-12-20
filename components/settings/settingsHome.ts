// S2a M1 — หน้าตั้งค่าที่ร้านซึ่งตั้งค่าครบแล้วไปลง (ทั้ง /settings และหลังตั้งค่าเพิ่งครบ) — ต้องเป็นหน้าที่ role เปิดได้จริง
// /settings/information ต้องมี view_setting (useRequirePermission) · /settings/profile ไม่ต้องใช้ permission
// permissions ต้องมาจาก permissionListAction ที่อ่านสดจาก DB ทุก request (ห้าม cache — ค่านี้ตัดสินการนำทาง ดู CLAUDE.md incident 2026-11-19)
// ดู docs/feature/bakery/S2a-remove-dorm-business-code.md
export const SETTINGS_INFORMATION = "/settings/information"
export const SETTINGS_PROFILE = "/settings/profile"

export function settingsHomeFor(permissions: readonly string[]): string {
    return permissions.includes("view_setting") ? SETTINGS_INFORMATION : SETTINGS_PROFILE
}

// B2 — หน้าบังคับของการตั้งค่าครั้งแรก เรียงตามลำดับที่ต้องทำ — รายการเดียวที่ /settings · (protected)/layout · ForcedSetupChecklist ใช้ร่วมกัน
// permission = สิทธิ์ view_* ที่หน้านั้นเรียก useRequirePermission (ข้ามหน้าที่ role เปิดไม่ได้ ไม่งั้นเด้ง access-denied วน)
// B3 — + แพ็ก (สูตรไม่บังคับ) · docs/feature/bakery/B2-products-attributes.md · B3-pack-types-presets.md
export const SETTINGS_PRODUCTS = "/settings/products"
export const SETTINGS_PACK_TYPES = "/settings/pack-types"

export interface RequiredSettingsPage {
    key: "hasWorkSpaceProfile" | "hasProduct" | "hasPackType"
    href: string
    permission: string
    label: string
}

export const REQUIRED_SETTINGS_PAGES: readonly RequiredSettingsPage[] = [
    {key: "hasWorkSpaceProfile", href: SETTINGS_INFORMATION, permission: "view_setting", label: "ข้อมูลร้าน"},
    {key: "hasProduct", href: SETTINGS_PRODUCTS, permission: "view_product", label: "สินค้าและตัวเลือก"},
    {key: "hasPackType", href: SETTINGS_PACK_TYPES, permission: "view_pack_type", label: "แพ็ก"},
]

// หน้าบังคับแรกที่ยังไม่ครบและ role เปิดได้ — null = ครบแล้ว หรือไม่มีหน้าที่ role นี้ทำได้ (ผู้เรียกใช้ settingsHomeFor ต่อ)
export function nextRequiredSettingsHref(
    checklist: Record<RequiredSettingsPage["key"], boolean>,
    permissions: readonly string[],
): string | null {
    return REQUIRED_SETTINGS_PAGES.find((page) => !checklist[page.key] && permissions.includes(page.permission))?.href ?? null
}
