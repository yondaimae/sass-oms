import {describe, it, expect} from 'vitest';
import {B5_MENU_URL, BakeryB5State, bakeryB5ExitCode, bakeryB5Pending, bakeryB5Target, planBakeryB5ProductionMenuSeed} from './bakeryB5ProductionMenuSeed';
import {FEATURES} from './planCatalog';
import {MENUS, PERMISSIONS} from './seedCatalog';

// B5 — phase seed ของฐานที่ seed แล้ว (docs/feature/bakery/B5-production-tab.md · CLAUDE.md "Dynamic Menu" ข้อ 8)
const target = bakeryB5Target();
const PLAN_IDS = ['FreeTrial', 'Basic', 'Starter', 'Growth', 'Pro', 'Reference'];

const done = (): BakeryB5State => ({
    planIds: PLAN_IDS,
    feature: {deleted: false},
    planFeatures: PLAN_IDS.map((planId) => ({planId, deleted: false})),
    permissions: target.permissions.map(({key}) => ({key, deleted: false})),
    rolePermissions: target.rolePermissions.map((row) => ({...row, deleted: false})),
    menu: {deleted: false},
});
const empty = (): BakeryB5State => ({planIds: PLAN_IDS, feature: null, planFeatures: [], permissions: [], rolePermissions: [], menu: null});

describe('planBakeryB5ProductionMenuSeed() — Rule G', () => {
    it('target มาจาก seedCatalog ตัวเดียวกับ fresh seed: production_management · OWNER ได้ view_production · OPERATOR ไม่ได้ · เมนูระดับบนสุด /production', () => {
        expect(target.feature).toEqual(FEATURES.find((feature) => feature.key === 'production_management'));
        expect(target.permissions).toEqual(PERMISSIONS.filter((permission) => permission.featureKey === 'production_management'));
        expect(target.rolePermissions.filter((row) => row.roleId === 'OWNER').map((row) => row.permissionKey)).toEqual(['view_production']);
        expect(target.rolePermissions.map((row) => row.roleId)).not.toContain('OPERATOR');
        expect(B5_MENU_URL).toBe('/production');
        expect(target.menu).toEqual(MENUS.find((menu) => menu.url === '/production'));
        expect(target.menu.parentId ?? null).toBeNull();
    });

    it('ฐานที่ยังไม่มีอะไร → สร้างครบ: feature · PlanFeature ทุกแผน · permission · RolePermission · เมนู', () => {
        const work = planBakeryB5ProductionMenuSeed(empty(), target);
        expect(work.feature).toBe('create');
        expect(work.planFeatures.map((row) => row.planId)).toEqual(PLAN_IDS);
        expect(work.permissions.map((row) => row.key)).toEqual(['view_production']);
        expect(work.rolePermissions.length).toBe(target.rolePermissions.length);
        expect(work.menu).toBe('create');
        expect(bakeryB5Pending(work)).toBe(true);
    });

    it('idempotent: ครบแล้ว = ไม่มีงาน · --expect-none ผ่าน', () => {
        const work = planBakeryB5ProductionMenuSeed(done(), target);
        expect(bakeryB5Pending(work)).toBe(false);
        expect(bakeryB5ExitCode(work, {expectNone: true})).toBe(0);
    });

    it('แถวที่ถูก soft delete ถูกกู้คืน · ยังมีงานค้าง + --expect-none = exit 1', () => {
        const state = done();
        state.menu = {deleted: true};
        state.rolePermissions[0] = {...state.rolePermissions[0], deleted: true};
        const work = planBakeryB5ProductionMenuSeed(state, target);
        expect(work.menu).toBe('restore');
        expect(work.rolePermissions).toEqual([{...target.rolePermissions[0], action: 'restore'}]);
        expect(bakeryB5ExitCode(work, {expectNone: true})).toBe(1);
        expect(bakeryB5ExitCode(work, {expectNone: false})).toBe(0);
    });

    it('ไม่ต้องมีเมนู "ตั้งค่าร้าน" (เมนูนี้อยู่ระดับบนสุด)', () => {
        expect(bakeryB5ExitCode(planBakeryB5ProductionMenuSeed(empty(), target), {expectNone: false})).toBe(0);
    });
});
