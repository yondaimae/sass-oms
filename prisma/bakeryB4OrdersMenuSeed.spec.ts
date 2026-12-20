import {describe, it, expect} from 'vitest';
import {B4_MENU_URL, BakeryB4State, bakeryB4ExitCode, bakeryB4Pending, bakeryB4Target, planBakeryB4OrdersMenuSeed} from './bakeryB4OrdersMenuSeed';
import {FEATURES} from './planCatalog';
import {MENUS, PERMISSIONS} from './seedCatalog';

// B4 — phase seed ของฐานที่ seed แล้ว (docs/feature/bakery/B4-order-entry.md · CLAUDE.md "Dynamic Menu" ข้อ 8)
const target = bakeryB4Target();
const PLAN_IDS = ['FreeTrial', 'Basic', 'Starter', 'Growth', 'Pro', 'Reference'];

const done = (): BakeryB4State => ({
    planIds: PLAN_IDS,
    feature: {deleted: false},
    planFeatures: PLAN_IDS.map((planId) => ({planId, deleted: false})),
    permissions: target.permissions.map(({key}) => ({key, deleted: false})),
    rolePermissions: target.rolePermissions.map((row) => ({...row, deleted: false})),
    menu: {deleted: false},
});
const empty = (): BakeryB4State => ({planIds: PLAN_IDS, feature: null, planFeatures: [], permissions: [], rolePermissions: [], menu: null});

describe('planBakeryB4OrdersMenuSeed() — Rule G', () => {
    it('target มาจาก seedCatalog ตัวเดียวกับ fresh seed: order_management · OWNER 4 สิทธิ์ · OPERATOR ไม่ได้ · เมนูระดับบนสุดที่ "/"', () => {
        expect(target.feature).toEqual(FEATURES.find((feature) => feature.key === 'order_management'));
        expect(target.permissions).toEqual(PERMISSIONS.filter((permission) => permission.featureKey === 'order_management'));
        expect(target.rolePermissions.filter((row) => row.roleId === 'OWNER').map((row) => row.permissionKey).sort())
            .toEqual(['add_order', 'change_order', 'delete_order', 'view_order']);
        expect(target.rolePermissions.map((row) => row.roleId)).not.toContain('OPERATOR');
        expect(B4_MENU_URL).toBe('/');
        expect(target.menu).toEqual(MENUS.find((menu) => menu.url === '/'));
        expect(target.menu.parentId ?? null).toBeNull();
    });

    it('ฐานที่ยังไม่มีอะไร → สร้างครบ: feature · PlanFeature ทุกแผน · 4 permission · RolePermission · เมนู', () => {
        const work = planBakeryB4OrdersMenuSeed(empty(), target);
        expect(work.feature).toBe('create');
        expect(work.planFeatures.map((row) => row.planId)).toEqual(PLAN_IDS);
        expect(work.permissions.map((row) => row.key).sort()).toEqual(['add_order', 'change_order', 'delete_order', 'view_order']);
        expect(work.rolePermissions.length).toBe(target.rolePermissions.length);
        expect(work.menu).toBe('create');
        expect(bakeryB4Pending(work)).toBe(true);
    });

    it('idempotent: ครบแล้ว = ไม่มีงาน · --expect-none ผ่าน', () => {
        const work = planBakeryB4OrdersMenuSeed(done(), target);
        expect(bakeryB4Pending(work)).toBe(false);
        expect(bakeryB4ExitCode(work, {expectNone: true})).toBe(0);
    });

    it('แถวที่ถูก soft delete ถูกกู้คืน · ยังมีงานค้าง + --expect-none = exit 1', () => {
        const state = done();
        state.menu = {deleted: true};
        state.rolePermissions[0] = {...state.rolePermissions[0], deleted: true};
        const work = planBakeryB4OrdersMenuSeed(state, target);
        expect(work.menu).toBe('restore');
        expect(work.rolePermissions).toEqual([{...target.rolePermissions[0], action: 'restore'}]);
        expect(bakeryB4ExitCode(work, {expectNone: true})).toBe(1);
        expect(bakeryB4ExitCode(work, {expectNone: false})).toBe(0);
    });

    it('ไม่ต้องมีเมนู "ตั้งค่าร้าน" (เมนูนี้อยู่ระดับบนสุด)', () => {
        expect(bakeryB4ExitCode(planBakeryB4OrdersMenuSeed(empty(), target), {expectNone: false})).toBe(0);
    });
});
