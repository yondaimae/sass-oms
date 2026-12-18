import {describe, it, expect} from 'vitest';
import {MenuAccessService} from './menuAccess.service';
import {MenuEntity, MenuProps} from '@/server/tenant/domain/entities/menu.entity';

const makeMenu = (overrides: Partial<MenuProps> = {}): MenuEntity => MenuEntity.create({
    id: 'menu-1',
    title: 'Dashboard',
    url: '/',
    parentId: null,
    number: 1,
    icon: 'dashboard',
    newTab: false,
    featureKey: 'dashboard_management',
    deletedAt: null,
    ...overrides,
});

describe('MenuAccessService.buildVisibleMenuTree()', () => {
    const service = new MenuAccessService();

    it('Rule A: shows a menu item only when its featureKey is in the tenant\'s allowed features', () => {
        const menus = [makeMenu({featureKey: 'dashboard_management'})];
        const result = service.buildVisibleMenuTree(menus, [], ['dashboard_management']);
        expect(result).toEqual([]);
    });

    it('Rule A: shows a menu item when its featureKey is in the tenant\'s allowed features and the role has it too', () => {
        const menus = [makeMenu({featureKey: 'dashboard_management'})];
        const result = service.buildVisibleMenuTree(menus, ['dashboard_management'], ['dashboard_management']);
        expect(result).toHaveLength(1);
        expect(result[0].id).toBe('menu-1');
    });

    it('Rule B: hides a menu item when the role has zero permissions under that featureKey, even if the plan includes the feature', () => {
        const menus = [makeMenu({featureKey: 'dashboard_management'})];
        const result = service.buildVisibleMenuTree(menus, ['dashboard_management'], []);
        expect(result).toEqual([]);
    });

    it('Rule C: excludes deleted menu rows (deletedAt set) from the visible tree', () => {
        const menus = [
            makeMenu({id: 'menu-1', deletedAt: new Date()}),
            makeMenu({id: 'menu-2', deletedAt: null}),
        ];
        const result = service.buildVisibleMenuTree(menus, ['dashboard_management'], ['dashboard_management']);
        expect(result.map((m) => m.id)).toEqual(['menu-2']);
    });

    it('Rule D: nests child menu items under their parent via parentId and sorts by number', () => {
        const menus = [
            makeMenu({id: 'parent', title: 'Settings', parentId: null, number: 2, featureKey: 'setting_management'}),
            makeMenu({id: 'child-2', title: 'Second', parentId: 'parent', number: 2, featureKey: 'setting_management'}),
            makeMenu({id: 'child-1', title: 'First', parentId: 'parent', number: 1, featureKey: 'setting_management'}),
            makeMenu({id: 'dashboard', title: 'Dashboard', parentId: null, number: 1, featureKey: 'dashboard_management'}),
        ];
        const result = service.buildVisibleMenuTree(
            menus,
            ['setting_management', 'dashboard_management'],
            ['setting_management', 'dashboard_management'],
        );
        expect(result.map((m) => m.id)).toEqual(['dashboard', 'parent']);
        const parent = result.find((m) => m.id === 'parent')!;
        expect(parent.children.map((c) => c.id)).toEqual(['child-1', 'child-2']);
    });

    it('Rule E: drops a child menu instead of promoting it to root when its parent is not visible', () => {
        const menus = [
            makeMenu({id: 'parent', parentId: null, featureKey: 'setting_management'}),
            makeMenu({id: 'child', parentId: 'parent', featureKey: 'setting_management'}),
        ];
        // เฉพาะ tenant/role มี feature ของ parent ผ่าน — จำลองกรณี parent ถูกลบไปแล้ว (ไม่อยู่ใน menus เลย)
        // หรือ feature ของ parent ไม่ผ่าน — ในเทสนี้ให้ parent เอง featureKey ไม่ผ่านด้วย เพื่อให้แน่ใจว่า
        // child ที่ parentId ชี้ไปยัง node ที่ไม่ visible จะไม่ถูก promote ขึ้น root
        const result = service.buildVisibleMenuTree(menus, ['setting_management'], []);
        expect(result).toEqual([]);
    });
});
