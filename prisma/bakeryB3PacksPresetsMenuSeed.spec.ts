import {describe, it, expect} from 'vitest';
import {
    B3_UNITS,
    BakeryB3State,
    bakeryB3ExitCode,
    bakeryB3Pending,
    bakeryB3Targets,
    planBakeryB3PacksPresetsMenuSeed,
} from './bakeryB3PacksPresetsMenuSeed';
import {FEATURES} from './planCatalog';
import {PERMISSIONS, settingMenuChildren} from './seedCatalog';

// B3 — phase seed ของฐานที่ seed แล้ว (docs/feature/bakery/B3-pack-types-presets.md · CLAUDE.md "Dynamic Menu" ข้อ 8)
const targets = bakeryB3Targets();
const PLAN_IDS = ['FreeTrial', 'Basic', 'Starter', 'Growth', 'Pro', 'Reference'];

const unitDone = (featureKey: string) => {
    const target = targets.find((row) => row.feature.key === featureKey)!;
    return {
        feature: {deleted: false},
        planFeatures: PLAN_IDS.map((planId) => ({planId, deleted: false})),
        permissions: target.permissions.map(({key}) => ({key, deleted: false})),
        rolePermissions: target.rolePermissions.map((row) => ({...row, deleted: false})),
        menu: {deleted: false},
    };
};
const unitEmpty = () => ({feature: null, planFeatures: [], permissions: [], rolePermissions: [], menu: null});
const state = (units: BakeryB3State['units'], settingMenuId: string | null = 'menu-settings'): BakeryB3State => ({planIds: PLAN_IDS, settingMenuId, units});

describe('planBakeryB3PacksPresetsMenuSeed() — Rule F', () => {
    it('target มาจาก seedCatalog ตัวเดียวกับ fresh seed: 2 feature · OWNER ได้ 8 สิทธิ์ · OPERATOR ไม่ได้ · เมนูใต้ตั้งค่าร้าน', () => {
        expect(B3_UNITS.map((unit) => unit.featureKey)).toEqual(['pack_type_management', 'preset_management']);
        for (const target of targets) {
            expect(target.feature).toEqual(FEATURES.find((feature) => feature.key === target.feature.key));
            expect(target.permissions).toEqual(PERMISSIONS.filter((permission) => permission.featureKey === target.feature.key));
            expect(target.rolePermissions.map((row) => row.roleId)).not.toContain('OPERATOR');
            const unit = B3_UNITS.find((row) => row.featureKey === target.feature.key)!;
            const {parentId: _parentId, ...menu} = settingMenuChildren('x').find((row) => row.url === unit.menuUrl)!;
            expect(target.menu).toEqual(menu);
        }
        expect(targets.flatMap((target) => target.rolePermissions).filter((row) => row.roleId === 'OWNER').map((row) => row.permissionKey).sort())
            .toEqual(['add_pack_type', 'add_preset', 'change_pack_type', 'change_preset', 'delete_pack_type', 'delete_preset', 'view_pack_type', 'view_preset']);
    });

    it('ฐานที่ยังไม่มีอะไรเลย → สร้างครบทั้ง 2 ชุด', () => {
        const work = planBakeryB3PacksPresetsMenuSeed(state({pack_type_management: unitEmpty(), preset_management: unitEmpty()}), targets);
        expect(work.units.map((unit) => [unit.featureKey, unit.work.feature, unit.work.menu, unit.work.permissions.length, unit.work.planFeatures.length]))
            .toEqual([['pack_type_management', 'create', 'create', 4, 6], ['preset_management', 'create', 'create', 4, 6]]);
        expect(bakeryB3Pending(work)).toBe(true);
        expect(bakeryB3ExitCode(work, {expectNone: false})).toBe(0);
        expect(bakeryB3ExitCode(work, {expectNone: true})).toBe(1);
    });

    it('รันซ้ำ (idempotent): ครบแล้ว = ไม่มีงาน · --expect-none ผ่าน', () => {
        const work = planBakeryB3PacksPresetsMenuSeed(state({pack_type_management: unitDone('pack_type_management'), preset_management: unitDone('preset_management')}), targets);
        expect(bakeryB3Pending(work)).toBe(false);
        expect(bakeryB3ExitCode(work, {expectNone: true})).toBe(0);
    });

    it('ขาดชุดเดียว / แถวถูก soft delete → ทำเฉพาะที่ขาด (กู้คืนแทนสร้างซ้ำ)', () => {
        const preset = {...unitDone('preset_management'), menu: {deleted: true}};
        const work = planBakeryB3PacksPresetsMenuSeed(state({pack_type_management: unitDone('pack_type_management'), preset_management: preset}), targets);
        expect(work.units[0].work.menu).toBeNull();
        expect(work.units[1].work.menu).toBe('restore');
        expect(bakeryB3Pending(work)).toBe(true);
    });

    it('ไม่มีเมนูตั้งค่าร้าน → exit 1 เสมอ (ไม่เขียนอะไร — รัน seed หลักก่อน)', () => {
        const work = planBakeryB3PacksPresetsMenuSeed(state({pack_type_management: unitEmpty(), preset_management: unitEmpty()}, null), targets);
        expect(work.missingSettingMenu).toBe(true);
        expect(bakeryB3ExitCode(work, {expectNone: false})).toBe(1);
    });
});
