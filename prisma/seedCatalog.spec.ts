import {describe, it, expect} from 'vitest';
import {EnumRole} from '@/server/share/libs/prisma';
import {
    MENUS,
    PERMISSIONS,
    ROLE_PERMISSIONS,
    SETTING_MENU,
    SHOP_FEATURE_KEYS,
    featureLimitRows,
    planFeatureRows,
    planRows,
    settingMenuChildren,
} from './seedCatalog';
import {FEATURES} from './planCatalog';

// S2b — seed ใหม่ของร้านขนม (docs/feature/bakery/S2b-schema-baseline-seed.md Rule A/B)
// แหล่งความจริงของ "หลัง seed" คือข้อมูลใน prisma/seedCatalog.ts ที่ prisma/seed.ts เขียนลง DB ตรงๆ (ไม่แปลงอะไรเพิ่ม)
const allMenus = () => [...MENUS, SETTING_MENU, ...settingMenuChildren('setting-parent')];
const permissionsOf = (roleId: string) => ROLE_PERMISSIONS.filter((row) => row.roleId === roleId).map((row) => row.permissionKey).sort();
const featureKeyOf = (permissionKey: string) => PERMISSIONS.find((permission) => permission.key === permissionKey)?.featureKey ?? null;
const DORM_MARKERS = /room|meter|billing|dashboard/;

describe('seed catalog — เมนูของร้าน (Rule A)', () => {
    it('Rule A: seed ใหม่สร้างเมนูแค่ กรอกออเดอร์ (B4) · ตั้งค่าร้าน › ข้อมูลร้าน · สินค้าและตัวเลือก · แพ็ก · สูตร และ เจ้าหน้าที่', () => {
        expect(MENUS.map(({title, url, featureKey}) => ({title, url, featureKey}))).toEqual([
            {title: 'กรอกออเดอร์', url: '/', featureKey: 'order_management'},
            {title: 'ทำ', url: '/production', featureKey: 'production_management'},
            {title: 'แพ็ก', url: '/packing', featureKey: 'packing_management'},
            {title: 'เจ้าหน้าที่', url: '/users', featureKey: 'user_management'},
        ]);
        expect({title: SETTING_MENU.title, url: SETTING_MENU.url, featureKey: SETTING_MENU.featureKey})
            .toEqual({title: 'ตั้งค่าร้าน', url: '/settings', featureKey: 'setting_management'});
        expect(settingMenuChildren('setting-parent').map(({title, url, featureKey, parentId}) => ({title, url, featureKey, parentId})))
            .toEqual([
                {title: 'ข้อมูลร้าน', url: '/settings/information', featureKey: 'setting_management', parentId: 'setting-parent'},
                {title: 'สินค้าและตัวเลือก', url: '/settings/products', featureKey: 'product_management', parentId: 'setting-parent'},
                {title: 'แพ็ก', url: '/settings/pack-types', featureKey: 'pack_type_management', parentId: 'setting-parent'},
                {title: 'สูตร', url: '/settings/presets', featureKey: 'preset_management', parentId: 'setting-parent'},
            ]);
    });

    it('Rule A: ไม่มีแถวเมนูของหน้าที่ซ่อนจากร้าน (พื้นที่ทำงาน · ช่องทางชำระ · แดชบอร์ด)', () => {
        const urls = allMenus().map((menu) => menu.url);
        expect(urls).not.toContain('/workspaces');
        expect(urls).not.toContain('/settings/payment-methods');
        // B4 — "/" ไม่ใช่แดชบอร์ดแล้ว: เป็นหน้ากรอกออเดอร์ (เมนูเดียวที่ชี้ "/")
        expect(allMenus().filter((menu) => menu.url === '/').map((menu) => menu.featureKey)).toEqual(['order_management']);
    });

    it('Rule A: ไม่มี feature/permission/menu ของห้อง มิเตอร์ บิล หรือ dashboard ในฐานหลัง seed', () => {
        expect(FEATURES.map((feature) => feature.key).filter((key) => DORM_MARKERS.test(key))).toEqual([]);
        expect(PERMISSIONS.map((permission) => permission.key).filter((key) => DORM_MARKERS.test(key))).toEqual([]);
        expect(planFeatureRows().map((row) => row.featureKey).filter((key) => DORM_MARKERS.test(key))).toEqual([]);
        expect(featureLimitRows().map((row) => row.featureKey).filter((key) => DORM_MARKERS.test(key))).toEqual([]);
        expect(allMenus().filter((menu) => DORM_MARKERS.test(menu.url) || DORM_MARKERS.test(menu.featureKey ?? ''))).toEqual([]);
    });
});

describe('seed catalog — สิทธิ์ 2 ระดับ OWNER / OPERATOR (Rule B)', () => {
    it('Rule B: OWNER มี view/add/change/delete ของทุกเมนูร้าน (หน้าอ่านอย่างเดียว เช่น "ทำ" มีแค่ view) หลัง seed', () => {
        const owner = permissionsOf(EnumRole.OWNER);
        // B5 — แท็บ "ทำ" อ่านอย่างเดียว: ไม่สร้าง add/change/delete ที่ไม่มี action ใช้ (docs/feature/bakery/B5-production-tab.md)
        // B6 — แท็บ "แพ็ก": view_packing + change_packing (กด "เสร็จแล้ว") เท่านั้น (docs/feature/bakery/B6-packing-tab.md)
        const readOnly = ['production_management'];
        const verbsOf: Record<string, string[]> = {packing_management: ['change_packing', 'view_packing']};
        for (const featureKey of SHOP_FEATURE_KEYS) {
            const keys = PERMISSIONS.filter((permission) => permission.featureKey === featureKey).map((permission) => permission.key);
            const x = featureKey.replace(/_management$/, '');
            expect(keys.sort(), featureKey).toEqual(verbsOf[featureKey] ?? (readOnly.includes(featureKey) ? [`view_${x}`] : [`add_${x}`, `change_${x}`, `delete_${x}`, `view_${x}`]));
            expect(owner, featureKey).toEqual(expect.arrayContaining(keys));
        }
        expect(SHOP_FEATURE_KEYS.slice().sort()).toEqual(['order_management', 'pack_type_management', 'packing_management', 'preset_management', 'product_management', 'production_management', 'setting_management', 'user_management']);
    });

    it('Rule B: OWNER ยังได้สิทธิ์ของ platform ตามเดิม (ซื้อแผน · พื้นที่ทำงาน · โปรไฟล์)', () => {
        expect(permissionsOf(EnumRole.OWNER)).toEqual(expect.arrayContaining([
            'purchase_plan', 'change_profile', 'view_workspace', 'add_workspace', 'change_workspace', 'delete_workspace',
        ]));
    });

    it('Rule B: OPERATOR ไม่มี permission ของร้านเลยหลัง seed แต่ยังแก้โปรไฟล์ตัวเองได้', () => {
        const operator = permissionsOf(EnumRole.OPERATOR);
        expect(operator).toEqual(['change_profile']);
        expect(operator.every((key) => featureKeyOf(key) === null)).toBe(true);
    });

    it('Rule B: OPERATOR ไม่มี view_* ที่ผูก feature → เมนู sidebar ว่าง และ /settings พาไปหน้าโปรไฟล์ (ไม่ติด access-denied)', () => {
        // เมนูเห็นได้เมื่อ role มี view_<x> ของ featureKey นั้น (PermissionPrismaRepository.findFeatureKeysByRoleId)
        const visibleFeatureKeys = permissionsOf(EnumRole.OPERATOR)
            .filter((key) => key.startsWith('view_') && featureKeyOf(key) !== null)
            .map(featureKeyOf);
        expect(allMenus().filter((menu) => visibleFeatureKeys.includes(menu.featureKey ?? null))).toEqual([]);
        expect(permissionsOf(EnumRole.OPERATOR)).not.toContain('view_setting');
    });

    it('Rule B: USER ไม่ได้อะไร และ SUPER_ADMIN ไม่ได้ self-service ของ tenant (ซื้อแผน/พื้นที่ทำงาน)', () => {
        expect(permissionsOf(EnumRole.USER)).toEqual([]);
        const superAdmin = permissionsOf(EnumRole.SUPER_ADMIN);
        expect(superAdmin).not.toContain('purchase_plan');
        expect(superAdmin.filter((key) => featureKeyOf(key) === 'workspace_management')).toEqual([]);
    });

    it('Rule B: ทุกแถว Menu ชี้ featureKey ที่มี Permission view_<x> และมี PlanFeature ครบทุกแผน', () => {
        const planIds = planRows().map((plan) => plan.id);
        expect(planIds).toEqual(expect.arrayContaining(['FreeTrial', 'Basic', 'Starter', 'Growth', 'Pro', 'Reference']));
        for (const menu of allMenus()) {
            const featureKey = menu.featureKey!;
            expect(PERMISSIONS.some((p) => p.featureKey === featureKey && p.key.startsWith('view_')), `${menu.url} view_`).toBe(true);
            const plansWithFeature = planFeatureRows().filter((row) => row.featureKey === featureKey).map((row) => row.planId).sort();
            expect(plansWithFeature, `${menu.url} PlanFeature`).toEqual(planIds.slice().sort());
        }
    });

    it('Rule B: ทุก RolePermission ชี้ permission ที่มีจริง และทุก permission ที่ผูก feature ชี้ feature ที่มีจริง', () => {
        const permissionKeys = new Set(PERMISSIONS.map((permission) => permission.key));
        const featureKeys = new Set(FEATURES.map((feature) => feature.key));
        expect(ROLE_PERMISSIONS.filter((row) => !permissionKeys.has(row.permissionKey))).toEqual([]);
        expect(PERMISSIONS.filter((permission) => permission.featureKey && !featureKeys.has(permission.featureKey))).toEqual([]);
    });
});

// B2 — สินค้าและตัวเลือก (docs/feature/bakery/B2-products-attributes.md Rule F)
describe('seed catalog — สินค้าและตัวเลือก (Rule F)', () => {
    it('seed: product_management มี PlanFeature ครบทุกแผน · OWNER ได้ 4 สิทธิ์ · OPERATOR ไม่ได้', () => {
        expect(FEATURES.map((feature) => feature.key)).toContain('product_management');
        const planIds = planRows().map((plan) => plan.id).sort();
        expect(planFeatureRows().filter((row) => row.featureKey === 'product_management').map((row) => row.planId).sort()).toEqual(planIds);

        const productKeys = ['add_product', 'change_product', 'delete_product', 'view_product'];
        expect(PERMISSIONS.filter((permission) => permission.featureKey === 'product_management').map((permission) => permission.key).sort())
            .toEqual(productKeys);
        expect(permissionsOf(EnumRole.OWNER).filter((key) => productKeys.includes(key))).toEqual(productKeys);
        expect(permissionsOf(EnumRole.OPERATOR).filter((key) => productKeys.includes(key))).toEqual([]);
        expect(permissionsOf(EnumRole.USER)).toEqual([]);
    });

    it('เมนูสินค้าและตัวเลือก อยู่ใต้ ตั้งค่าร้าน', () => {
        const children = settingMenuChildren('setting-parent');
        const product = children.find((menu) => menu.url === '/settings/products');
        expect(product).toMatchObject({title: 'สินค้าและตัวเลือก', featureKey: 'product_management', parentId: 'setting-parent', icon: 'cookie'});
        const information = children.find((menu) => menu.url === '/settings/information')!;
        expect(product!.number).toBeGreaterThan(information.number);
        expect(MENUS.map((menu) => menu.url)).not.toContain('/settings/products');
    });
});

// B3 — แพ็ก + สูตร (docs/feature/bakery/B3-pack-types-presets.md Rule F) — 1 เมนู = 1 feature
describe('seed catalog — แพ็ก + สูตร (Rule F)', () => {
    it('seed: 2 feature ใหม่มี PlanFeature ทุกแผน · OWNER ได้ 8 สิทธิ์ · OPERATOR ไม่ได้', () => {
        const planIds = planRows().map((plan) => plan.id).sort();
        const expected: Record<string, string[]> = {
            pack_type_management: ['add_pack_type', 'change_pack_type', 'delete_pack_type', 'view_pack_type'],
            preset_management: ['add_preset', 'change_preset', 'delete_preset', 'view_preset'],
        };
        const all = Object.values(expected).flat().sort();
        for (const [featureKey, keys] of Object.entries(expected)) {
            expect(FEATURES.map((feature) => feature.key)).toContain(featureKey);
            expect(planFeatureRows().filter((row) => row.featureKey === featureKey).map((row) => row.planId).sort(), featureKey).toEqual(planIds);
            expect(PERMISSIONS.filter((permission) => permission.featureKey === featureKey).map((permission) => permission.key).sort()).toEqual(keys);
        }
        expect(permissionsOf(EnumRole.OWNER).filter((key) => all.includes(key))).toEqual(all);
        expect(permissionsOf(EnumRole.OPERATOR).filter((key) => all.includes(key))).toEqual([]);
        expect(permissionsOf(EnumRole.USER)).toEqual([]);
    });

    it('เมนูแพ็กและสูตรอยู่ใต้ตั้งค่าร้านตามลำดับ (ข้อมูลร้าน → สินค้าและตัวเลือก → แพ็ก → สูตร)', () => {
        const children = settingMenuChildren('setting-parent');
        const ordered = [...children].sort((a, b) => a.number - b.number).map((menu) => menu.url);
        expect(ordered).toEqual(['/settings/information', '/settings/products', '/settings/pack-types', '/settings/presets']);
        expect(children.find((menu) => menu.url === '/settings/pack-types')).toMatchObject({title: 'แพ็ก', icon: 'package', parentId: 'setting-parent'});
        expect(children.find((menu) => menu.url === '/settings/presets')).toMatchObject({title: 'สูตร', icon: 'list-checks', parentId: 'setting-parent'});
        expect(MENUS.map((menu) => menu.url)).not.toContain('/settings/pack-types');
        expect(MENUS.map((menu) => menu.url)).not.toContain('/settings/presets');
    });
});

// B4 — กรอกออเดอร์ (docs/feature/bakery/B4-order-entry.md Rule G)
describe('seed catalog — กรอกออเดอร์ (Rule G)', () => {
    it('Rule G: order_management มี PlanFeature ครบทุกแผน · OWNER ได้ 4 สิทธิ์ · OPERATOR ไม่ได้', () => {
        const plans = planRows().map((plan) => plan.id).sort();
        expect(planFeatureRows().filter((row) => row.featureKey === 'order_management').map((row) => row.planId).sort()).toEqual(plans);
        const keys = PERMISSIONS.filter((permission) => permission.featureKey === 'order_management').map((permission) => permission.key).sort();
        expect(keys).toEqual(['add_order', 'change_order', 'delete_order', 'view_order']);
        expect(permissionsOf(EnumRole.OWNER)).toEqual(expect.arrayContaining(keys));
        expect(permissionsOf(EnumRole.OPERATOR).filter((key) => keys.includes(key))).toEqual([]);
    });

    it('Rule G: เมนู "กรอกออเดอร์" อยู่บนสุด (ลำดับก่อน ตั้งค่าร้าน และ เจ้าหน้าที่) และเป็นเมนูระดับบนสุด', () => {
        const topLevel = [...MENUS, SETTING_MENU].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
        expect(topLevel[0]).toMatchObject({title: 'กรอกออเดอร์', url: '/', featureKey: 'order_management'});
        expect(topLevel[0].parentId ?? null).toBeNull();
    });
});

// B5 — แท็บ "ทำ" (docs/feature/bakery/B5-production-tab.md Rule G)
describe('seed catalog — ทำ (B5 Rule G)', () => {
    it('Rule G: production_management ทุกแผน · มีแค่ view_production · OWNER ได้ · OPERATOR ไม่ได้', () => {
        const plans = planRows().map((plan) => plan.id).sort();
        expect(planFeatureRows().filter((row) => row.featureKey === 'production_management').map((row) => row.planId).sort()).toEqual(plans);
        expect(PERMISSIONS.filter((permission) => permission.featureKey === 'production_management').map((permission) => permission.key)).toEqual(['view_production']);
        expect(permissionsOf(EnumRole.OWNER)).toContain('view_production');
        expect(permissionsOf(EnumRole.OPERATOR)).not.toContain('view_production');
    });

    it('B6 Rule G: packing_management ทุกแผน · OWNER ได้ view_packing + change_packing · OPERATOR ไม่ได้', () => {
        expect(FEATURES.some((feature) => feature.key === 'packing_management')).toBe(true);
        expect(PERMISSIONS.filter((permission) => permission.featureKey === 'packing_management').map((permission) => permission.key).sort())
            .toEqual(['change_packing', 'view_packing']);
        expect(permissionsOf(EnumRole.OWNER)).toEqual(expect.arrayContaining(['view_packing', 'change_packing']));
        expect(permissionsOf(EnumRole.OPERATOR)).not.toContain('view_packing');
        expect(permissionsOf(EnumRole.OPERATOR)).not.toContain('change_packing');
    });

    it('Rule G: เมนู "ทำ" · "แพ็ก" ระดับบนสุด อยู่ถัดจาก "กรอกออเดอร์" ตามลำดับ (ก่อน ตั้งค่าร้าน)', () => {
        const topLevel = [...MENUS, SETTING_MENU].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
        expect(topLevel.slice(0, 4).map((menu) => menu.url)).toEqual(['/', '/production', '/packing', '/settings']);
        expect(topLevel[2]).toMatchObject({title: 'แพ็ก', icon: 'package', featureKey: 'packing_management'});
        expect(topLevel[2].parentId ?? null).toBeNull();
        expect(topLevel[1]).toMatchObject({title: 'ทำ', icon: 'chef-hat', featureKey: 'production_management'});
        expect(topLevel[1].parentId ?? null).toBeNull();
    });
});
