import {describe, it, expect} from 'vitest';
import {
    B2_PRODUCT_FEATURE_KEY,
    B2_PRODUCT_MENU_URL,
    BakeryB2State,
    bakeryB2ExitCode,
    bakeryB2Pending,
    bakeryB2Target,
    planBakeryB2ProductsMenuSeed,
} from './bakeryB2ProductsMenuSeed';
import {FEATURES} from './planCatalog';
import {PERMISSIONS, ROLE_PERMISSIONS, settingMenuChildren} from './seedCatalog';

// B2 — phase seed ของฐานที่ seed แล้ว (docs/feature/bakery/B2-products-attributes.md มติข้อ 6 · CLAUDE.md "Dynamic Menu" ข้อ 8)
const target = bakeryB2Target();
const PLAN_IDS = ['FreeTrial', 'Basic', 'Starter', 'Growth', 'Pro', 'Reference'];

const done = (): BakeryB2State => ({
    planIds: PLAN_IDS,
    feature: {deleted: false},
    planFeatures: PLAN_IDS.map((planId) => ({planId, deleted: false})),
    permissions: target.permissions.map(({key}) => ({key, deleted: false})),
    rolePermissions: target.rolePermissions.map((row) => ({...row, deleted: false})),
    settingMenuId: 'menu-settings',
    productMenu: {deleted: false},
});

const empty = (): BakeryB2State => ({
    planIds: PLAN_IDS,
    feature: null,
    planFeatures: [],
    permissions: [],
    rolePermissions: [],
    settingMenuId: 'menu-settings',
    productMenu: null,
});

describe('planBakeryB2ProductsMenuSeed() — Rule F', () => {
    it('target มาจาก seedCatalog ตัวเดียวกับ fresh seed (feature/permission/OWNER/menu ของ product_management)', () => {
        expect(target.feature).toEqual(FEATURES.find((feature) => feature.key === B2_PRODUCT_FEATURE_KEY));
        expect(target.permissions).toEqual(PERMISSIONS.filter((permission) => permission.featureKey === B2_PRODUCT_FEATURE_KEY));
        const keys = target.permissions.map((permission) => permission.key);
        expect(target.rolePermissions).toEqual(ROLE_PERMISSIONS.filter((row) => keys.includes(row.permissionKey)));
        expect(target.rolePermissions.map((row) => row.roleId)).not.toContain('OPERATOR');
        expect(target.rolePermissions.filter((row) => row.roleId === 'OWNER').map((row) => row.permissionKey).sort())
            .toEqual(['add_product', 'change_product', 'delete_product', 'view_product']);
        const {parentId: _parentId, ...menu} = settingMenuChildren('x').find((row) => row.url === B2_PRODUCT_MENU_URL)!;
        expect(target.menu).toEqual(menu);
    });

    it('ฐานที่ยังไม่มีอะไรเลย → สร้าง feature · PlanFeature ทุกแผนใน DB · permission 4 · RolePermission · เมนูใต้ ตั้งค่าร้าน', () => {
        const work = planBakeryB2ProductsMenuSeed(empty(), target);
        expect(work.feature).toBe('create');
        expect(work.planFeatures).toEqual(PLAN_IDS.map((planId) => ({planId, action: 'create'})));
        expect(work.permissions.map((row) => row.action)).toEqual(['create', 'create', 'create', 'create']);
        expect(work.rolePermissions).toHaveLength(target.rolePermissions.length);
        expect(work.menu).toBe('create');
        expect(work.missingSettingMenu).toBe(false);
        expect(bakeryB2Pending(work)).toBe(true);
    });

    it('รันซ้ำบนฐานที่ทำแล้ว ไม่มีงานค้าง', () => {
        const work = planBakeryB2ProductsMenuSeed(done(), target);
        expect(bakeryB2Pending(work)).toBe(false);
        expect(bakeryB2ExitCode(work, {expectNone: true})).toBe(0);
    });

    it('แถวที่ถูก soft delete → กู้คืน ไม่สร้างซ้ำ', () => {
        const state = done();
        state.feature = {deleted: true};
        state.planFeatures[0] = {planId: 'FreeTrial', deleted: true};
        state.permissions[0] = {...state.permissions[0], deleted: true};
        state.rolePermissions[0] = {...state.rolePermissions[0], deleted: true};
        state.productMenu = {deleted: true};

        const work = planBakeryB2ProductsMenuSeed(state, target);
        expect(work.feature).toBe('restore');
        expect(work.planFeatures).toEqual([{planId: 'FreeTrial', action: 'restore'}]);
        expect(work.permissions).toEqual([{key: state.permissions[0].key, action: 'restore'}]);
        expect(work.rolePermissions).toEqual([{...target.rolePermissions[0], action: 'restore'}]);
        expect(work.menu).toBe('restore');
    });

    it('ไม่มีเมนูตั้งค่าร้าน (/settings) → หยุด ไม่เขียน (exit 1)', () => {
        const state = empty();
        state.settingMenuId = null;
        const work = planBakeryB2ProductsMenuSeed(state, target);
        expect(work.missingSettingMenu).toBe(true);
        expect(bakeryB2ExitCode(work, {expectNone: false})).toBe(1);
    });

    it('--expect-none ล้มเมื่อยังมีงานค้าง', () => {
        const work = planBakeryB2ProductsMenuSeed(empty(), target);
        expect(bakeryB2ExitCode(work, {expectNone: true})).toBe(1);
        expect(bakeryB2ExitCode(work, {expectNone: false})).toBe(0);
    });
});
