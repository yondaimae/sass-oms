import {describe, it, expect, afterAll} from 'vitest';
import {EnumRole, prisma} from '@/server/share/libs/prisma';
import {PermissionPrismaRepository} from './permission.prisma.repository';

// S2b Rule B — สิทธิ์ 2 ระดับของร้านใน DB dev "หลังรัน pnpm seed" (อ่านอย่างเดียว ไม่เขียนแถวใด)
// ดู docs/feature/bakery/S2b-schema-baseline-seed.md — ต้องรัน runbook ข้อ 6 (ล้างฐาน → migrate → seed) ก่อน
// ตั้งค่าที่คาดไว้ตรงนี้แยกจาก prisma/seedCatalog.ts โดยตั้งใจ — เทียบ DB จริงกับมติเจ้าของ ไม่ใช่กับโค้ดที่ seed เอง
const SHOP_PERMISSIONS = [
    'view_setting', 'add_setting', 'change_setting', 'delete_setting',
    'view_user', 'add_user', 'change_user', 'delete_user',
    // B2
    'view_product', 'add_product', 'change_product', 'delete_product',
    // B3
    'view_pack_type', 'add_pack_type', 'change_pack_type', 'delete_pack_type',
    'view_preset', 'add_preset', 'change_preset', 'delete_preset',
    // B4 — กรอกออเดอร์
    'view_order', 'add_order', 'change_order', 'delete_order',
    // B5 — ทำ (อ่านอย่างเดียว)
    'view_production',
];

describe.skipIf(!process.env.DATABASE_URL)('seeded role permissions (DB)', () => {
    const repo = new PermissionPrismaRepository(prisma);
    afterAll(() => prisma.$disconnect());

    it('Rule B: OWNER มี view/add/change/delete ของทุกเมนูร้าน (setting, user, product, pack_type, preset, order — และ production อ่านอย่างเดียว) หลัง seed', async () => {
        const keys = await repo.findKeysByRoleId(EnumRole.OWNER);
        expect(keys).toEqual(expect.arrayContaining([...SHOP_PERMISSIONS, 'change_profile', 'purchase_plan']));
        expect((await repo.findFeatureKeysByRoleId(EnumRole.OWNER)).sort())
            .toEqual(['order_management', 'pack_type_management', 'preset_management', 'product_management', 'production_management', 'setting_management', 'user_management', 'workspace_management']);
    });

    it('Rule B: OPERATOR ไม่มี permission ของร้านเลยหลัง seed แต่ยังแก้โปรไฟล์ตัวเองได้', async () => {
        expect(await repo.findKeysByRoleId(EnumRole.OPERATOR)).toEqual(['change_profile']);
    });

    it('Rule B: OPERATOR ล็อกอินแล้วเห็น sidebar ว่าง (ไม่มี feature ที่ role มี view_*)', async () => {
        expect(await repo.findFeatureKeysByRoleId(EnumRole.OPERATOR)).toEqual([]);
    });

    it('Rule A: ไม่มี permission ของห้อง มิเตอร์ บิล หรือ dashboard ในฐานหลัง seed', async () => {
        const dorm = await prisma.permission.findMany({
            where: {OR: ['room', 'meter', 'billing', 'dashboard'].map((word) => ({key: {contains: word}}))},
            select: {key: true},
        });
        expect(dorm).toEqual([]);
    });
});
