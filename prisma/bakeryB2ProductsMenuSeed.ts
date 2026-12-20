// logic ของ prisma/seed-bakery-b2-products-menu.ts แยกเป็น pure function ให้ test ได้ — เทียบชุดเมนู/สิทธิ์ของ
// product_management ใน DB กับ fresh seed (prisma/planCatalog.ts + prisma/seedCatalog.ts) คืนเฉพาะงานที่ต่าง จึงรันซ้ำได้ (idempotent)
// B2 — docs/feature/bakery/B2-products-attributes.md มติข้อ 6 · CLAUDE.md "Dynamic Menu" ข้อ 8
import type {Prisma} from "@/server/share/libs/prisma";
import {FEATURES} from "./planCatalog";
import {PERMISSIONS, ROLE_PERMISSIONS, settingMenuChildren} from "./seedCatalog";

export const B2_PRODUCT_FEATURE_KEY = 'product_management';
export const B2_PRODUCT_MENU_URL = '/settings/products';
export const SETTING_MENU_URL = '/settings';

export interface BakeryB2Target {
    feature: Prisma.FeatureCreateManyInput;
    permissions: Prisma.PermissionCreateManyInput[];
    rolePermissions: { roleId: string; permissionKey: string }[];
    menu: Omit<Prisma.MenuCreateManyInput, 'parentId'>;
}

export function bakeryB2Target(): BakeryB2Target {
    const feature = FEATURES.find((row) => row.key === B2_PRODUCT_FEATURE_KEY);
    const permissions = PERMISSIONS.filter((row) => row.featureKey === B2_PRODUCT_FEATURE_KEY);
    const keys = permissions.map((row) => row.key);
    const menuRow = settingMenuChildren('').find((row) => row.url === B2_PRODUCT_MENU_URL);
    if (!feature || permissions.length === 0 || !menuRow) throw new Error('seedCatalog ไม่มีชุด product_management');
    const {parentId: _parentId, ...menu} = menuRow;
    return {
        feature,
        permissions,
        rolePermissions: ROLE_PERMISSIONS.filter((row) => keys.includes(row.permissionKey))
            .map(({roleId, permissionKey}) => ({roleId, permissionKey})),
        menu,
    };
}

// สถานะใน DB — deleted = มี deletedAt · null = ไม่มีแถว
export interface BakeryB2State {
    planIds: string[]; // แผนที่ยังไม่ถูกลบ — PlanFeature ต้องครบทุกแผน (กฎเหล็กข้อ 2)
    feature: { deleted: boolean } | null;
    planFeatures: { planId: string; deleted: boolean }[];
    permissions: { key: string; deleted: boolean }[];
    rolePermissions: { roleId: string; permissionKey: string; deleted: boolean }[];
    settingMenuId: string | null; // parent "ตั้งค่าร้าน" (url /settings, parentId null)
    productMenu: { deleted: boolean } | null; // เมนู /settings/products
}

type Action = 'create' | 'restore';

export interface BakeryB2Work {
    feature: Action | null;
    planFeatures: { planId: string; action: Action }[];
    permissions: { key: string; action: Action }[];
    rolePermissions: { roleId: string; permissionKey: string; action: Action }[];
    menu: Action | null;
    missingSettingMenu: boolean;
}

const actionFor = (row: { deleted: boolean } | null | undefined): Action | null => !row ? 'create' : row.deleted ? 'restore' : null;

export function planBakeryB2ProductsMenuSeed(state: BakeryB2State, target: BakeryB2Target): BakeryB2Work {
    const links = new Map(state.planFeatures.map((row) => [row.planId, row]));
    const permissions = new Map(state.permissions.map((row) => [row.key, row]));
    const grants = new Map(state.rolePermissions.map((row) => [`${row.roleId}:${row.permissionKey}`, row]));

    return {
        feature: actionFor(state.feature),
        planFeatures: state.planIds.flatMap((planId) => {
            const action = actionFor(links.get(planId));
            return action ? [{planId, action}] : [];
        }),
        permissions: target.permissions.flatMap(({key}) => {
            const action = actionFor(permissions.get(key));
            return action ? [{key, action}] : [];
        }),
        rolePermissions: target.rolePermissions.flatMap((row) => {
            const action = actionFor(grants.get(`${row.roleId}:${row.permissionKey}`));
            return action ? [{...row, action}] : [];
        }),
        menu: actionFor(state.productMenu),
        missingSettingMenu: state.settingMenuId === null,
    };
}

export const bakeryB2Pending = (work: BakeryB2Work) =>
    (work.feature ? 1 : 0) + work.planFeatures.length + work.permissions.length + work.rolePermissions.length + (work.menu ? 1 : 0) > 0;

// ไม่มีเมนูตั้งค่าร้าน = fail เสมอ (ไม่เขียนอะไร — รัน seed หลักก่อน); ยังมีงานค้าง = fail เฉพาะ --expect-none (ตรวจหลัง apply)
export function bakeryB2ExitCode(work: BakeryB2Work, {expectNone}: { expectNone: boolean }): 0 | 1 {
    if (work.missingSettingMenu) return 1;
    return expectNone && bakeryB2Pending(work) ? 1 : 0;
}
