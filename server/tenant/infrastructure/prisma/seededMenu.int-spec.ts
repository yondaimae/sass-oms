import {describe, it, expect, afterAll} from 'vitest';
import {prisma} from '@/server/share/libs/prisma';
import {MenuPrismaRepository} from './menu.prisma.repository';

// S2b Rule A/B — เมนู/feature/แผนของร้านใน DB dev "หลังรัน pnpm seed" (อ่านอย่างเดียว ไม่เขียนแถวใด)
// ดู docs/feature/bakery/S2b-schema-baseline-seed.md — ต้องรัน runbook ข้อ 6 (ล้างฐาน → migrate → seed) ก่อน
const PLAN_IDS = ['Basic', 'FreeTrial', 'Growth', 'Pro', 'Reference', 'Starter'];
const DORM = ['room', 'meter', 'billing', 'dashboard'];

describe.skipIf(!process.env.DATABASE_URL)('seeded menus and features (DB)', () => {
    afterAll(() => prisma.$disconnect());

    // B2 — + ตั้งค่าร้าน › สินค้าและตัวเลือก · B3 — + แพ็ก · สูตร · B4 — + กรอกออเดอร์ (/) · B5 — + ทำ (/production) · B6 — + แพ็ก (/packing)
    // (หลัง seed ใหม่ หรือรัน phase seed seed-bakery-b2-products-menu · b3-packs-presets-menu · b4-orders-menu · b5-production-menu · b6-packing-menu)
    it('Rule A: seed ใหม่สร้างเมนูแค่ กรอกออเดอร์ · ทำ · แพ็ก · ตั้งค่าร้าน › ข้อมูลร้าน · สินค้าและตัวเลือก · แพ็ก · สูตร และ เจ้าหน้าที่', async () => {
        const menus = await new MenuPrismaRepository(prisma).list();
        const byId = new Map(menus.map((menu) => [menu.id, menu]));
        expect(menus.map((menu) => ({
            title: menu.title, url: menu.url, featureKey: menu.featureKey,
            parentUrl: menu.parentId ? byId.get(menu.parentId)?.url ?? null : null,
        })).sort((a, b) => a.url.localeCompare(b.url))).toEqual([
            {title: 'กรอกออเดอร์', url: '/', featureKey: 'order_management', parentUrl: null},
            {title: 'แพ็ก', url: '/packing', featureKey: 'packing_management', parentUrl: null},
            {title: 'ทำ', url: '/production', featureKey: 'production_management', parentUrl: null},
            {title: 'ตั้งค่าร้าน', url: '/settings', featureKey: 'setting_management', parentUrl: null},
            {title: 'ข้อมูลร้าน', url: '/settings/information', featureKey: 'setting_management', parentUrl: '/settings'},
            {title: 'แพ็ก', url: '/settings/pack-types', featureKey: 'pack_type_management', parentUrl: '/settings'},
            {title: 'สูตร', url: '/settings/presets', featureKey: 'preset_management', parentUrl: '/settings'},
            {title: 'สินค้าและตัวเลือก', url: '/settings/products', featureKey: 'product_management', parentUrl: '/settings'},
            {title: 'เจ้าหน้าที่', url: '/users', featureKey: 'user_management', parentUrl: null},
        ]);
    });

    it('Rule A: ไม่มี feature ของห้อง มิเตอร์ บิล หรือ dashboard ในฐานหลัง seed', async () => {
        const features = await prisma.feature.findMany({select: {key: true}});
        expect(features.map((f) => f.key).filter((key) => DORM.some((word) => key.includes(word)))).toEqual([]);
    });

    it('Rule B: ทุกแถว Menu ชี้ featureKey ที่มี PlanFeature ครบทุกแผน', async () => {
        const menus = await prisma.menu.findMany({where: {deletedAt: null}, select: {url: true, featureKey: true}});
        for (const menu of menus) {
            const rows = await prisma.planFeature.findMany({where: {featureKey: menu.featureKey!, deletedAt: null}, select: {planId: true}});
            expect(rows.map((row) => row.planId).sort(), menu.url).toEqual(PLAN_IDS);
        }
    });
});
