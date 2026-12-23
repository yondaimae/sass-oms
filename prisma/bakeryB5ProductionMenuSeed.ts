// logic ของ prisma/seed-bakery-b5-production-menu.ts แยกเป็น pure function ให้ test ได้ — เทียบชุดเมนู/สิทธิ์ของ production_management ใน DB
// กับ fresh seed (prisma/planCatalog.ts + prisma/seedCatalog.ts) คืนเฉพาะงานที่ต่าง (idempotent)
// B5 — docs/feature/bakery/B5-production-tab.md · CLAUDE.md "Dynamic Menu" ข้อ 8
// ต่างจาก B2/B3: เมนู "ทำ" เป็นเมนูระดับบนสุด (parentId null) จึงไม่ต้องมีเมนู "ตั้งค่าร้าน" — ใช้ตัววางแผนของ B2 กับแถวที่เหลือ
import type {Prisma} from "@/server/share/libs/prisma";
import {FEATURES} from "./planCatalog";
import {PRODUCTION_MENU, PERMISSIONS, ROLE_PERMISSIONS} from "./seedCatalog";
import {BakeryB2Work, bakeryB2Pending, planBakeryB2ProductsMenuSeed} from "./bakeryB2ProductsMenuSeed";

export const B5_FEATURE_KEY = 'production_management';
export const B5_MENU_URL = '/production';

export interface BakeryB5Target {
    feature: Prisma.FeatureCreateManyInput;
    permissions: Prisma.PermissionCreateManyInput[];
    rolePermissions: { roleId: string; permissionKey: string }[];
    menu: Prisma.MenuCreateManyInput; // ระดับบนสุด — ไม่มี parentId
}

export function bakeryB5Target(): BakeryB5Target {
    const feature = FEATURES.find((row) => row.key === B5_FEATURE_KEY);
    const permissions = PERMISSIONS.filter((row) => row.featureKey === B5_FEATURE_KEY);
    const keys = permissions.map((row) => row.key);
    if (!feature || permissions.length === 0 || PRODUCTION_MENU.url !== B5_MENU_URL) throw new Error('seedCatalog ไม่มีชุด production_management');
    return {
        feature,
        permissions,
        rolePermissions: ROLE_PERMISSIONS.filter((row) => keys.includes(row.permissionKey)).map(({roleId, permissionKey}) => ({roleId, permissionKey})),
        menu: PRODUCTION_MENU,
    };
}

// สถานะใน DB — deleted = มี deletedAt · null = ไม่มีแถว · menu = เมนูระดับบนสุดที่ url "/production"
export interface BakeryB5State {
    planIds: string[]; // แผนที่ยังไม่ถูกลบ — PlanFeature ต้องครบทุกแผน (กฎเหล็กข้อ 2)
    feature: { deleted: boolean } | null;
    planFeatures: { planId: string; deleted: boolean }[];
    permissions: { key: string; deleted: boolean }[];
    rolePermissions: { roleId: string; permissionKey: string; deleted: boolean }[];
    menu: { deleted: boolean } | null;
}

export type BakeryB5Work = Omit<BakeryB2Work, 'missingSettingMenu'>;

export function planBakeryB5ProductionMenuSeed(state: BakeryB5State, target: BakeryB5Target): BakeryB5Work {
    // B2 planner ใช้ settingMenuId แค่ตั้ง missingSettingMenu — ส่งค่าใดก็ได้แล้วตัดทิ้ง (เมนูนี้ไม่มี parent)
    const {missingSettingMenu: _ignored, ...work} = planBakeryB2ProductsMenuSeed({
        planIds: state.planIds,
        feature: state.feature,
        planFeatures: state.planFeatures,
        permissions: state.permissions,
        rolePermissions: state.rolePermissions,
        settingMenuId: 'not-used',
        productMenu: state.menu,
    }, {...target, menu: target.menu});
    return work;
}

export const bakeryB5Pending = (work: BakeryB5Work) => bakeryB2Pending({...work, missingSettingMenu: false});

// ยังมีงานค้าง = fail เฉพาะ --expect-none (ตรวจหลัง apply)
export function bakeryB5ExitCode(work: BakeryB5Work, {expectNone}: { expectNone: boolean }): 0 | 1 {
    return expectNone && bakeryB5Pending(work) ? 1 : 0;
}
