// สคริปต์ seed แบบ idempotent เฉพาะส่วนที่เพิ่ม/แก้สำหรับ Phase 5 (Settings) ของ
// docs/feature/settings/dynamic-menu-and-permission.md — ใช้ upsert ทุกจุด ปลอดภัยที่จะรันซ้ำบน DB ที่
// seed script ก่อนหน้านี้ (Phase 1-4) รันไปแล้ว โดยไม่ต้อง reset ทั้งฐานข้อมูล
//
// ไม่ต้องแตะ Feature/PlanFeature เลย — setting_management ถูก seed มาแล้วครบทั้ง 4 แผนตั้งแต่ Phase 1
//
// รัน: pnpm exec tsx prisma/seed-settings-phase5.ts
import {EnumRole, prisma} from "@/server/share/libs/prisma";

async function main() {
    // 1) permission ใหม่ 4 ตัว — view/add/change/delete setting
    const settingPermissions = [
        {key: 'view_setting', name: 'view setting', description: 'Can view workspace/billing configuration pages'},
        {key: 'add_setting', name: 'add setting', description: 'Can add workspace/billing configuration entries'},
        {key: 'change_setting', name: 'change setting', description: 'Can change workspace/billing configuration entries'},
        {key: 'delete_setting', name: 'delete setting', description: 'Can delete workspace/billing configuration entries'},
    ];
    for (const permission of settingPermissions) {
        await prisma.permission.upsert({
            where: {key: permission.key},
            update: {featureKey: 'setting_management'},
            create: {...permission, featureKey: 'setting_management'},
        });
    }
    console.log(`permission: upserted ${settingPermissions.length} setting permissions`);

    // 2) ให้ SUPER_ADMIN/OWNER/OPERATOR ทั้ง 4 permission — USER ไม่ได้เลย
    const roleIds = [EnumRole.SUPER_ADMIN, EnumRole.OWNER, EnumRole.OPERATOR];
    let grantCount = 0;
    for (const roleId of roleIds) {
        for (const permission of settingPermissions) {
            await prisma.rolePermission.upsert({
                where: {roleId_permissionKey: {roleId, permissionKey: permission.key}},
                update: {},
                create: {roleId, permissionKey: permission.key},
            });
            grantCount++;
        }
    }
    console.log(`rolePermission: upserted ${grantCount} grants (${roleIds.length} roles x ${settingPermissions.length} permissions)`);

    // 3) Menu "ตั้งค่าระบบ" (parent) + 9 children — title/url/icon ตรงกับ settingsChildren เดิมทุกตัว
    let parent = await prisma.menu.findFirst({where: {featureKey: 'setting_management', parentId: null}});
    if (parent) {
        await prisma.menu.update({
            where: {id: parent.id},
            data: {title: 'ตั้งค่าระบบ', icon: 'settings', url: '/settings', number: 5, deletedAt: null},
        });
        console.log(`menu: updated existing ตั้งค่าระบบ parent row (${parent.id})`);
    } else {
        parent = await prisma.menu.create({
            data: {title: 'ตั้งค่าระบบ', icon: 'settings', url: '/settings', featureKey: 'setting_management', number: 5},
        });
        console.log(`menu: created ตั้งค่าระบบ parent row (${parent.id})`);
    }

    const children = [
        {title: 'ข้อมูลหอพัก', icon: 'bed-double', url: '/settings/information', number: 1},
        // 'สร้างห้องพัก' (/settings/rooms) ถูกเอาออกใน APP-20 — ห้ามใส่กลับ (สคริปต์นี้ตั้ง deletedAt: null ให้แถวที่เจอ)
        {title: 'ตั้งค่าใบแจ้งหนี้', icon: 'receipt', url: '/settings/billing-config', number: 3},
        {title: 'อัตราค่าสาธารณูปโภค', icon: 'zap', url: '/settings/utility-rates', number: 4},
        {title: 'ค่าใช้จ่ายส่วนกลาง', icon: 'dollar-sign', url: '/settings/common-expenses', number: 5},
        {title: 'ค่าบริการเสริมรายเดือน', icon: 'calendar-days', url: '/settings/room-subscription', number: 6},
        {title: 'ค่าใช้จ่ายพิเศษ', icon: 'credit-card', url: '/settings/special-charge', number: 7},
        {title: 'ส่วนลด/ส่วนเพิ่ม', icon: 'badge-percent', url: '/settings/adjustment', number: 8},
        {title: 'ช่องทางการชำระเงิน', icon: 'qr-code', url: '/settings/payment-methods', number: 9},
    ];
    for (const child of children) {
        const existing = await prisma.menu.findFirst({
            where: {featureKey: 'setting_management', url: child.url, parentId: parent.id},
        });
        if (existing) {
            await prisma.menu.update({
                where: {id: existing.id},
                data: {title: child.title, icon: child.icon, number: child.number, deletedAt: null},
            });
            console.log(`menu: updated existing child ${child.title} row (${existing.id})`);
        } else {
            const created = await prisma.menu.create({
                data: {...child, featureKey: 'setting_management', parentId: parent.id},
            });
            console.log(`menu: created child ${child.title} row (${created.id})`);
        }
    }
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
