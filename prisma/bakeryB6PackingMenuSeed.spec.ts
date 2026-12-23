import {describe, it, expect} from 'vitest';
import {B6_MENU_URL, BakeryB6State, bakeryB6ExitCode, bakeryB6Pending, bakeryB6Target, planBakeryB6PackingMenuSeed} from './bakeryB6PackingMenuSeed';
import {FEATURES} from './planCatalog';
import {MENUS, PERMISSIONS} from './seedCatalog';

// B6 — phase seed ของฐานที่ seed แล้ว (docs/feature/bakery/B6-packing-tab.md · CLAUDE.md "Dynamic Menu" ข้อ 8)
const target = bakeryB6Target();
const PLAN_IDS = ['FreeTrial', 'Basic', 'Starter', 'Growth', 'Pro', 'Reference'];

const done = (): BakeryB6State => ({
    planIds: PLAN_IDS,
    feature: {deleted: false},
    planFeatures: PLAN_IDS.map((planId) => ({planId, deleted: false})),
    permissions: target.permissions.map(({key}) => ({key, deleted: false})),
    rolePermissions: target.rolePermissions.map((row) => ({...row, deleted: false})),
    menu: {deleted: false},
});
const empty = (): BakeryB6State => ({planIds: PLAN_IDS, feature: null, planFeatures: [], permissions: [], rolePermissions: [], menu: null});

describe('planBakeryB6PackingMenuSeed() — Rule G', () => {
    it('target มาจาก seedCatalog ตัวเดียวกับ fresh seed: packing_management · OWNER ได้ view/change_packing · OPERATOR ไม่ได้ · เมนูระดับบนสุด /packing', () => {
        expect(target.feature).toEqual(FEATURES.find((feature) => feature.key === 'packing_management'));
        expect(target.permissions).toEqual(PERMISSIONS.filter((permission) => permission.featureKey === 'packing_management'));
        expect(target.permissions.map((row) => row.key).sort()).toEqual(['change_packing', 'view_packing']);
        expect(target.rolePermissions.filter((row) => row.roleId === 'OWNER').map((row) => row.permissionKey).sort()).toEqual(['change_packing', 'view_packing']);
        expect(target.rolePermissions.map((row) => row.roleId)).not.toContain('OPERATOR');
        expect(B6_MENU_URL).toBe('/packing');
        expect(target.menu).toEqual(MENUS.find((menu) => menu.url === '/packing'));
        expect(target.menu.parentId ?? null).toBeNull();
    });

    it('ฐานที่ยังไม่มีอะไร → สร้างครบ: feature · PlanFeature ทุกแผน · 2 permission · RolePermission · เมนู', () => {
        const work = planBakeryB6PackingMenuSeed(empty(), target);
        expect(work.feature).toBe('create');
        expect(work.planFeatures.map((row) => row.planId)).toEqual(PLAN_IDS);
        expect(work.permissions.map((row) => row.key).sort()).toEqual(['change_packing', 'view_packing']);
        expect(work.rolePermissions.length).toBe(target.rolePermissions.length);
        expect(work.menu).toBe('create');
        expect(bakeryB6Pending(work)).toBe(true);
    });

    it('idempotent: ครบแล้ว = ไม่มีงาน · --expect-none ผ่าน', () => {
        const work = planBakeryB6PackingMenuSeed(done(), target);
        expect(bakeryB6Pending(work)).toBe(false);
        expect(bakeryB6ExitCode(work, {expectNone: true})).toBe(0);
    });

    it('แถวที่ถูก soft delete ถูกกู้คืน · ยังมีงานค้าง + --expect-none = exit 1', () => {
        const state = done();
        state.menu = {deleted: true};
        state.rolePermissions[0] = {...state.rolePermissions[0], deleted: true};
        const work = planBakeryB6PackingMenuSeed(state, target);
        expect(work.menu).toBe('restore');
        expect(work.rolePermissions).toEqual([{...target.rolePermissions[0], action: 'restore'}]);
        expect(bakeryB6ExitCode(work, {expectNone: true})).toBe(1);
        expect(bakeryB6ExitCode(work, {expectNone: false})).toBe(0);
    });
});
