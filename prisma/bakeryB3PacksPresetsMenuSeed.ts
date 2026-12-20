// logic ของ prisma/seed-bakery-b3-packs-presets-menu.ts แยกเป็น pure function ให้ test ได้ — เทียบชุดเมนู/สิทธิ์ของ
// pack_type_management + preset_management ใน DB กับ fresh seed (prisma/planCatalog.ts + prisma/seedCatalog.ts) คืนเฉพาะงานที่ต่าง (idempotent)
// B3 — docs/feature/bakery/B3-pack-types-presets.md · CLAUDE.md "Dynamic Menu" ข้อ 8
// ต่อ 1 feature ใช้ตัววางแผนของ B2 ตัวเดิม (planBakeryB2ProductsMenuSeed รับ target ใดก็ได้) — B3 แค่วนให้ครบ 2 ชุด
import {FEATURES} from "./planCatalog";
import {PERMISSIONS, ROLE_PERMISSIONS, settingMenuChildren} from "./seedCatalog";
import {BakeryB2Target, BakeryB2Work, bakeryB2Pending, planBakeryB2ProductsMenuSeed} from "./bakeryB2ProductsMenuSeed";

export const B3_UNITS = [
    {featureKey: 'pack_type_management', menuUrl: '/settings/pack-types'},
    {featureKey: 'preset_management', menuUrl: '/settings/presets'},
] as const;

export type B3FeatureKey = (typeof B3_UNITS)[number]['featureKey'];

export function featureMenuTarget(featureKey: string, menuUrl: string): BakeryB2Target {
    const feature = FEATURES.find((row) => row.key === featureKey);
    const permissions = PERMISSIONS.filter((row) => row.featureKey === featureKey);
    const keys = permissions.map((row) => row.key);
    const menuRow = settingMenuChildren('').find((row) => row.url === menuUrl);
    if (!feature || permissions.length === 0 || !menuRow) throw new Error(`seedCatalog ไม่มีชุด ${featureKey}`);
    const {parentId: _parentId, ...menu} = menuRow;
    return {
        feature,
        permissions,
        rolePermissions: ROLE_PERMISSIONS.filter((row) => keys.includes(row.permissionKey))
            .map(({roleId, permissionKey}) => ({roleId, permissionKey})),
        menu,
    };
}

export const bakeryB3Targets = (): BakeryB2Target[] => B3_UNITS.map(({featureKey, menuUrl}) => featureMenuTarget(featureKey, menuUrl));

// สถานะใน DB ต่อ feature — deleted = มี deletedAt · null = ไม่มีแถว
export interface BakeryB3UnitState {
    feature: { deleted: boolean } | null;
    planFeatures: { planId: string; deleted: boolean }[];
    permissions: { key: string; deleted: boolean }[];
    rolePermissions: { roleId: string; permissionKey: string; deleted: boolean }[];
    menu: { deleted: boolean } | null;
}

export interface BakeryB3State {
    planIds: string[]; // แผนที่ยังไม่ถูกลบ — PlanFeature ต้องครบทุกแผน (กฎเหล็กข้อ 2)
    settingMenuId: string | null; // parent "ตั้งค่าร้าน" (url /settings, parentId null)
    units: Record<string, BakeryB3UnitState>;
}

export interface BakeryB3Work {
    units: { featureKey: string; menuUrl: string; work: BakeryB2Work }[];
    missingSettingMenu: boolean;
}

export function planBakeryB3PacksPresetsMenuSeed(state: BakeryB3State, targets: BakeryB2Target[]): BakeryB3Work {
    const units = targets.map((target) => {
        const unit = state.units[target.feature.key];
        const menuUrl = B3_UNITS.find((row) => row.featureKey === target.feature.key)?.menuUrl ?? target.menu.url ?? '';
        const work = planBakeryB2ProductsMenuSeed({
            planIds: state.planIds,
            settingMenuId: state.settingMenuId,
            feature: unit?.feature ?? null,
            planFeatures: unit?.planFeatures ?? [],
            permissions: unit?.permissions ?? [],
            rolePermissions: unit?.rolePermissions ?? [],
            productMenu: unit?.menu ?? null,
        }, target);
        return {featureKey: target.feature.key, menuUrl, work};
    });
    return {units, missingSettingMenu: state.settingMenuId === null};
}

export const bakeryB3Pending = (work: BakeryB3Work) => work.units.some((unit) => bakeryB2Pending(unit.work));

// ไม่มีเมนูตั้งค่าร้าน = fail เสมอ (ไม่เขียนอะไร — รัน seed หลักก่อน); ยังมีงานค้าง = fail เฉพาะ --expect-none (ตรวจหลัง apply)
export function bakeryB3ExitCode(work: BakeryB3Work, {expectNone}: { expectNone: boolean }): 0 | 1 {
    if (work.missingSettingMenu) return 1;
    return expectNone && bakeryB3Pending(work) ? 1 : 0;
}
