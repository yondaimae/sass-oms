// ข้อมูลตั้งต้นของ DB ใหม่ (fresh seed) ของร้านขนม — prisma/seed.ts เขียนค่าในไฟล์นี้ลง DB ตรงๆ ไม่แปลงอะไรเพิ่ม
// แยกเป็น data ล้วนเพื่อให้ unit test ตรวจมติเมนู/สิทธิ์ได้โดยไม่ต้องต่อ DB (prisma/seedCatalog.spec.ts)
// S2b — docs/feature/bakery/S2b-schema-baseline-seed.md (มติเมนู + role 2 ระดับ ของเจ้าของ 19 ธ.ค. 2569)
//
// เพิ่มเมนู/feature ใหม่ของร้าน (B2…B6): ทำครบชุดตาม CLAUDE.md "Dynamic Menu" ข้อ 1–8 — Feature (planCatalog.FEATURES) →
// PlanFeature (อัตโนมัติทุกแผน) → Permission view/add/change/delete_<x> → RolePermission ของ OWNER (เพิ่ม featureKey ใน
// SHOP_FEATURE_KEYS) → Menu → requiredPermission ของ action → useRequirePermission ของหน้า + phase seed idempotent สำหรับ DB ที่ seed แล้ว
import {EnumRole, type Prisma} from "@/server/share/libs/prisma";
import {FEATURES, paidPlanFeatureRows, paidPlanLimitRows, paidPlanRows, referencePlanLimitRows, referencePlanRow} from "./planCatalog";

// Plans — แผนที่ซื้อได้ (Basic/Starter/Growth/Pro) มาจาก prisma/planCatalog.ts ที่เดียว (APP-03) — โค้ดแผนราคายังอยู่ (ซ่อนจากร้านใน B1)
export const planRows = (): Prisma.PlanCreateManyInput[] => [
    {id: 'FreeTrial', name: 'Free Trial', price: 0, billingPeriodDays: 30, isPurchasable: false},
    ...paidPlanRows(),
    referencePlanRow(), // BR-80
];

// PlanFeature — ทุกแผนได้ทุก feature (กฎเหล็กข้อ 2 ของ Dynamic Menu — ลืม = ลูกค้าจ่ายเงินแล้วเมนูหาย)
export const planFeatureRows = (): Prisma.PlanFeatureCreateManyInput[] => [
    ...['FreeTrial', 'Reference'].flatMap((planId) => FEATURES.map(({key}) => ({planId, featureKey: key}))),
    ...paidPlanFeatureRows(),
];

// FeatureLimit — user_management cap FreeTrial ที่ 3 คนต่อ tenant (นับรวมทุก workspace ของ tenant — docs/feature/users/user-management.md ข้อ 4)
// workspace_management FreeTrial 1 · แผนเสียเงินและ Reference มาจาก prisma/planCatalog.ts
export const featureLimitRows = (): Prisma.FeatureLimitCreateManyInput[] => [
    {featureKey: 'user_management', value: 3, planId: 'FreeTrial', unit: 'user'},
    {featureKey: 'workspace_management', value: 1, planId: 'FreeTrial', unit: 'workspace'},
    ...paidPlanLimitRows(),
    ...referencePlanLimitRows(),
];

// Role — id เดิม ไม่แก้ enum · ผู้ใช้ของร้านมี 2 ระดับ: OWNER (เจ้าของร้าน) / OPERATOR (officer/พนักงาน)
// SUPER_ADMIN = บัญชีระดับ platform · USER = ไม่ได้อะไร
export const ROLES: Prisma.RoleCreateManyInput[] = [EnumRole.SUPER_ADMIN, EnumRole.OWNER, EnumRole.OPERATOR, EnumRole.USER]
    .map((role) => ({id: role, name: role}));

const crud = (x: string, featureKey: string, noun: string): Prisma.PermissionCreateManyInput[] =>
    (['view', 'add', 'change', 'delete'] as const).map((verb) => ({
        key: `${verb}_${x}`,
        name: `${verb} ${x}`,
        description: `Can ${verb} ${noun}`,
        featureKey,
    }));

// feature ที่มีเมนูของร้าน — OWNER ได้ view/add/change/delete ครบทุกตัว · OPERATOR ยังไม่ได้ (เจ้าของเปิดเองด้วยการเพิ่มแถว
// RolePermission อย่างเดียว ไม่ต้องแก้โค้ด)
// B2 — product_management · B3 — pack_type_management, preset_management · B4 — order_management · B5 — production_management (view อย่างเดียว) · B6 — packing_management (view + change)
// (SUPER_ADMIN ได้ด้วยตามกติกาเดิมของรายการนี้)
export const SHOP_FEATURE_KEYS = ['setting_management', 'user_management', 'product_management', 'pack_type_management', 'preset_management', 'order_management', 'production_management', 'packing_management'];

export const PERMISSIONS: Prisma.PermissionCreateManyInput[] = [
    ...crud('setting', 'setting_management', 'shop settings (shop information, payment methods)'),
    ...crud('user', 'user_management', 'staff'),
    ...crud('product', 'product_management', 'products and options'),
    ...crud('pack_type', 'pack_type_management', 'pack types'),
    ...crud('preset', 'preset_management', 'presets'),
    // B4 — ยกเลิกออเดอร์ = change_order · ลบถาวร (ยกเลิกแล้วเท่านั้น) = delete_order
    ...crud('order', 'order_management', 'orders'),
    // B5 — แท็บ "ทำ" อ่านอย่างเดียว: view_production ตัวเดียว (ไม่มี action เขียน — docs/feature/bakery/B5-production-tab.md)
    {key: 'view_production', name: 'view production', description: 'Can view production summary', featureKey: 'production_management'},
    // B6 — แท็บ "แพ็ก": view_packing (เปิดหน้า) + change_packing (กด "เสร็จแล้ว") — docs/feature/bakery/B6-packing-tab.md
    {key: 'view_packing', name: 'view packing', description: 'Can view packing list', featureKey: 'packing_management'},
    {key: 'change_packing', name: 'change packing', description: 'Can mark orders done', featureKey: 'packing_management'},
    // platform — ไม่มีแถวเมนู (หน้า /workspaces ยังอยู่ ซ่อนจากร้านแบบร้านเดียว)
    ...crud('workspace', 'workspace_management', 'workspaces'),
    {
        // ไม่ผูก featureKey — self-scoped ด้วย actorId อยู่แล้ว (profileUpdate.action.ts / passwordChange.action.ts ไม่ส่ง
        // requiredPermission) เก็บไว้เป็นสิทธิ์ส่วนตัวที่ทุก role ของร้านมี
        key: 'change_profile',
        name: 'change profile',
        description: 'Can change profile',
    },
    {
        // ไม่ผูก featureKey — self-service ของ tenant (ซื้อแผน) ให้ OWNER เท่านั้น ไม่ให้ SUPER_ADMIN (platform admin คนละเรื่อง
        // กับเจ้าของร้าน — ดู docs/feature/tenant/plan-purchase-self-service.md)
        key: 'purchase_plan',
        name: 'purchase plan',
        description: 'Can purchase/upgrade the tenant subscription plan',
    },
];

const keysOf = (featureKey: string) =>
    PERMISSIONS.filter((permission) => permission.featureKey === featureKey).map((permission) => permission.key);
const grant = (roleId: string, keys: string[]): Prisma.RolePermissionCreateManyInput[] =>
    keys.map((permissionKey) => ({roleId, permissionKey}));

export const ROLE_PERMISSIONS: Prisma.RolePermissionCreateManyInput[] = [
    // OWNER — ทุก permission ของร้าน + ของ platform ตามเดิม (พื้นที่ทำงาน · ซื้อแผน · โปรไฟล์)
    ...grant(EnumRole.OWNER, [
        ...SHOP_FEATURE_KEYS.flatMap(keysOf),
        ...keysOf('workspace_management'),
        'change_profile',
        'purchase_plan',
    ]),
    // OPERATOR — ยังไม่ได้ permission ของร้าน (รวม view_workspace) · ได้แค่สิทธิ์ส่วนตัวที่ featureKey: null
    // ล็อกอินแล้ว sidebar ว่าง และ /settings พาไป /settings/profile (settingsHomeFor — S2a M1)
    ...grant(EnumRole.OPERATOR, ['change_profile']),
    // SUPER_ADMIN — ตามกติกาเดิม: สิทธิ์ของร้านได้ แต่ไม่ได้ self-service ของ tenant (purchase_plan, workspace_management)
    ...grant(EnumRole.SUPER_ADMIN, [...SHOP_FEATURE_KEYS.flatMap(keysOf), 'change_profile']),
    // USER — ไม่ได้อะไร
];

// Menu — มติเจ้าของ: seed เฉพาะหน้าที่มีจริง · ไม่มีแถวเมนูของ /workspaces · /settings/payment-methods
// B4 — "/" = หน้ากรอกออเดอร์ เมนูระดับบนสุดลำดับแรก (number 0 < ตั้งค่าร้าน 1 < เจ้าหน้าที่ 2 — ไม่ต้องเลื่อนแถวเดิมใน DB ที่ seed แล้ว)
export const ORDER_MENU: Prisma.MenuCreateManyInput = {title: 'กรอกออเดอร์', icon: 'clipboard-list', url: '/', featureKey: 'order_management', number: 0};

// B5 — "ทำ" ระดับบนสุด ถัดจากกรอกออเดอร์ (number 0.5 — Menu.number เป็น Float ไม่ต้องเลื่อนแถวเดิม)
export const PRODUCTION_MENU: Prisma.MenuCreateManyInput = {title: 'ทำ', icon: 'chef-hat', url: '/production', featureKey: 'production_management', number: 0.5};

// B6 — "แพ็ก" ระดับบนสุด ถัดจาก "ทำ" (number 0.6 — Menu.number เป็น Float ไม่ต้องเลื่อนแถวเดิม)
export const PACKING_MENU: Prisma.MenuCreateManyInput = {title: 'แพ็ก', icon: 'package', url: '/packing', featureKey: 'packing_management', number: 0.6};

export const MENUS: Prisma.MenuCreateManyInput[] = [
    ORDER_MENU,
    PRODUCTION_MENU,
    PACKING_MENU,
    {title: 'เจ้าหน้าที่', icon: 'user-cog', url: '/users', featureKey: 'user_management', number: 2},
];

// parent ต้องสร้างแยกก่อนเพื่อเอา id มาเป็น parentId ของ children (createMany เดียว backfill self-reference ไม่ได้)
// url ของ parent ต้องเป็น '/settings' ตรงๆ — sidebar ผูก data-tour="nav-settings" ด้วย url นี้
export const SETTING_MENU: Prisma.MenuCreateManyInput = {
    title: 'ตั้งค่าร้าน',
    icon: 'settings',
    url: '/settings',
    featureKey: 'setting_management',
    number: 1,
};

export const settingMenuChildren = (parentId: string): Prisma.MenuCreateManyInput[] => [
    {title: 'ข้อมูลร้าน', icon: 'store', url: '/settings/information', featureKey: 'setting_management', number: 1, parentId},
    // B2 — เห็นเมนูได้เมื่อ role มีทั้ง view_setting (parent) และ view_product
    {title: 'สินค้าและตัวเลือก', icon: 'cookie', url: '/settings/products', featureKey: 'product_management', number: 2, parentId},
    // B3 — เห็นเมนูได้เมื่อ role มีทั้ง view_setting (parent) และ view_pack_type / view_preset
    {title: 'แพ็ก', icon: 'package', url: '/settings/pack-types', featureKey: 'pack_type_management', number: 3, parentId},
    {title: 'สูตร', icon: 'list-checks', url: '/settings/presets', featureKey: 'preset_management', number: 4, parentId},
];
