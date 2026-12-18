// สคริปต์ seed แบบ idempotent เฉพาะส่วนที่เพิ่ม/แก้สำหรับ Phase 3 (Meter) ของ
// docs/feature/meter/dynamic-menu-and-permission.md — ใช้ upsert ทุกจุด ปลอดภัยที่จะรันซ้ำบน DB
// ที่ prisma/seed.ts + prisma/seed-dynamic-menu-phase1.ts + prisma/seed-rooms-phase2.ts รันไปแล้วก่อนหน้านี้
// โดยไม่ต้อง reset ทั้งฐานข้อมูล
//
// รัน: pnpm exec tsx prisma/seed-meter-phase3.ts
import {EnumRole, prisma} from "@/server/share/libs/prisma";

async function main() {
    // 1) Feature ใหม่ meter_management
    await prisma.feature.upsert({
        where: {key: 'meter_management'},
        update: {},
        create: {key: 'meter_management', name: 'Meter Management', description: 'Can manage meter records'},
    });
    console.log('feature: upserted meter_management');

    // 2) เพิ่ม meter_management เข้าทุกแผน (core operation ไม่ใช่ feature ระดับ tier)
    const planIds = ['FreeTrial', 'Basic', 'Starter', 'Reference'];
    for (const planId of planIds) {
        await prisma.planFeature.upsert({
            where: {planId_featureKey: {planId, featureKey: 'meter_management'}},
            update: {},
            create: {planId, featureKey: 'meter_management'},
        });
    }
    console.log(`planFeature: upserted meter_management for ${planIds.length} plans`);

    // 3) permission ใหม่ 4 ตัว — view/add/change/delete meter
    const meterPermissions = [
        {key: 'view_meter', name: 'view meter', description: 'Can view meter records'},
        {key: 'add_meter', name: 'add meter', description: 'Can add meter records'},
        {key: 'change_meter', name: 'change meter', description: 'Can change meter records'},
        {key: 'delete_meter', name: 'delete meter', description: 'Can delete meter records'},
    ];
    for (const permission of meterPermissions) {
        await prisma.permission.upsert({
            where: {key: permission.key},
            update: {featureKey: 'meter_management'},
            create: {...permission, featureKey: 'meter_management'},
        });
    }
    console.log(`permission: upserted ${meterPermissions.length} meter permissions`);

    // 4) ให้ SUPER_ADMIN/OWNER/OPERATOR ทั้ง 4 permission — USER ไม่ได้เลย
    const roleIds = [EnumRole.SUPER_ADMIN, EnumRole.OWNER, EnumRole.OPERATOR];
    let grantCount = 0;
    for (const roleId of roleIds) {
        for (const permission of meterPermissions) {
            await prisma.rolePermission.upsert({
                where: {roleId_permissionKey: {roleId, permissionKey: permission.key}},
                update: {},
                create: {roleId, permissionKey: permission.key},
            });
            grantCount++;
        }
    }
    console.log(`rolePermission: upserted ${grantCount} grants (${roleIds.length} roles x ${meterPermissions.length} permissions)`);

    // 5) Menu "บันทึกมิเตอร์" — สร้างใหม่ถ้ายังไม่มี, แก้ให้ตรงถ้ามีอยู่แล้วแต่ข้อมูลไม่ตรง
    const meterMenu = await prisma.menu.findFirst({where: {featureKey: 'meter_management'}});
    if (meterMenu) {
        await prisma.menu.update({
            where: {id: meterMenu.id},
            data: {title: 'บันทึกมิเตอร์', icon: 'gauge', url: '/meter-record', number: 3, deletedAt: null},
        });
        console.log(`menu: updated existing บันทึกมิเตอร์ row (${meterMenu.id})`);
    } else {
        const created = await prisma.menu.create({
            data: {title: 'บันทึกมิเตอร์', icon: 'gauge', url: '/meter-record', featureKey: 'meter_management', number: 3},
        });
        console.log(`menu: created บันทึกมิเตอร์ row (${created.id})`);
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
