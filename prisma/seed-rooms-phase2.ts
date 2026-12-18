// สคริปต์ seed แบบ idempotent เฉพาะส่วนที่เพิ่ม/แก้สำหรับ Phase 2 (Rooms) ของ
// docs/feature/rooms/dynamic-menu-and-permission.md — ใช้ upsert ทุกจุด ปลอดภัยที่จะรันซ้ำบน DB
// ที่ prisma/seed.ts (main seed) + prisma/seed-dynamic-menu-phase1.ts รันไปแล้วก่อนหน้านี้ โดยไม่ต้อง reset
// ทั้งฐานข้อมูล
//
// รัน: pnpm exec tsx prisma/seed-rooms-phase2.ts
import {EnumRole, prisma} from "@/server/share/libs/prisma";

async function main() {
    // 1) permission ใหม่ 4 ตัว — view/add/change/delete room
    const roomPermissions = [
        {key: 'view_room', name: 'view room', description: 'Can view rooms'},
        {key: 'add_room', name: 'add room', description: 'Can add rooms'},
        {key: 'change_room', name: 'change room', description: 'Can change rooms'},
        {key: 'delete_room', name: 'delete room', description: 'Can delete rooms'},
    ];
    for (const permission of roomPermissions) {
        await prisma.permission.upsert({
            where: {key: permission.key},
            update: {featureKey: 'room_management'},
            create: {...permission, featureKey: 'room_management'},
        });
    }
    console.log(`permission: upserted ${roomPermissions.length} room permissions`);

    // 2) ให้ SUPER_ADMIN/OWNER/OPERATOR ทั้ง 4 permission — USER ไม่ได้เลย
    const roleIds = [EnumRole.SUPER_ADMIN, EnumRole.OWNER, EnumRole.OPERATOR];
    let grantCount = 0;
    for (const roleId of roleIds) {
        for (const permission of roomPermissions) {
            await prisma.rolePermission.upsert({
                where: {roleId_permissionKey: {roleId, permissionKey: permission.key}},
                update: {},
                create: {roleId, permissionKey: permission.key},
            });
            grantCount++;
        }
    }
    console.log(`rolePermission: upserted ${grantCount} grants (${roleIds.length} roles x ${roomPermissions.length} permissions)`);

    // 3) Menu "ห้องพัก" — สร้างใหม่ถ้ายังไม่มี, แก้ให้ตรงถ้ามีอยู่แล้วแต่ข้อมูลไม่ตรง
    const roomsMenu = await prisma.menu.findFirst({where: {featureKey: 'room_management'}});
    if (roomsMenu) {
        await prisma.menu.update({
            where: {id: roomsMenu.id},
            data: {title: 'ห้องพัก', icon: 'room', url: '/rooms', number: 2, deletedAt: null},
        });
        console.log(`menu: updated existing ห้องพัก row (${roomsMenu.id})`);
    } else {
        const created = await prisma.menu.create({
            data: {title: 'ห้องพัก', icon: 'room', url: '/rooms', featureKey: 'room_management', number: 2},
        });
        console.log(`menu: created ห้องพัก row (${created.id})`);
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
