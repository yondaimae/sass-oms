// สคริปต์ seed แบบ idempotent เฉพาะส่วนที่เพิ่ม/แก้สำหรับ Phase 1 (Dashboard) ของ
// docs/feature/tenant/dynamic-menu-by-feature.md — ใช้ upsert/update ทุกจุด ปลอดภัยที่จะรันซ้ำบน DB
// ที่ prisma/seed.ts (main seed) รันไปแล้วก่อนหน้านี้ โดยไม่ต้อง reset ทั้งฐานข้อมูล
//
// รัน: pnpm exec tsx prisma/seed-dynamic-menu-phase1.ts
import {prisma} from "@/server/share/libs/prisma";

async function main() {
    // 1) Gap 1 — เพิ่ม dashboard_management/user_management/setting_management ให้ Basic/Starter
    const planFeatureFixes: Array<{ planId: string; featureKey: string }> = [
        {planId: 'Basic', featureKey: 'dashboard_management'},
        {planId: 'Basic', featureKey: 'user_management'},
        {planId: 'Basic', featureKey: 'setting_management'},
        {planId: 'Starter', featureKey: 'dashboard_management'},
        {planId: 'Starter', featureKey: 'user_management'},
        {planId: 'Starter', featureKey: 'setting_management'},
    ];
    for (const {planId, featureKey} of planFeatureFixes) {
        await prisma.planFeature.upsert({
            where: {planId_featureKey: {planId, featureKey}},
            update: {},
            create: {planId, featureKey},
        });
    }
    console.log(`planFeature: upserted ${planFeatureFixes.length} rows`);

    // 2) permission ใหม่ view_dashboard + featureKey backfill ให้ permission เดิมของ user_management
    await prisma.permission.upsert({
        where: {key: 'view_dashboard'},
        update: {featureKey: 'dashboard_management'},
        create: {
            key: 'view_dashboard',
            name: 'view dashboard',
            description: 'Can view dashboard',
            featureKey: 'dashboard_management',
        },
    });
    const userManagementKeys = ['view_user', 'add_user', 'change_user', 'delete_user'];
    await prisma.permission.updateMany({
        where: {key: {in: userManagementKeys}},
        data: {featureKey: 'user_management'},
    });
    console.log(`permission: upserted view_dashboard, backfilled featureKey on ${userManagementKeys.length} rows`);

    // 3) view_dashboard ให้ทั้ง 4 roles
    const roleIds = ['SUPER_ADMIN', 'OWNER', 'OPERATOR', 'USER'];
    for (const roleId of roleIds) {
        await prisma.rolePermission.upsert({
            where: {roleId_permissionKey: {roleId, permissionKey: 'view_dashboard'}},
            update: {},
            create: {roleId, permissionKey: 'view_dashboard'},
        });
    }
    console.log(`rolePermission: upserted view_dashboard for ${roleIds.length} roles`);

    // 4) Menu Dashboard — url เดิม '/dashboard' ผิด route จริง แก้เป็น '/' (สร้างใหม่ถ้ายังไม่มี)
    const dashboardMenu = await prisma.menu.findFirst({where: {featureKey: 'dashboard_management'}});
    if (dashboardMenu) {
        await prisma.menu.update({
            where: {id: dashboardMenu.id},
            data: {url: '/', title: 'Dashboard', icon: 'dashboard', number: 1, deletedAt: null},
        });
        console.log(`menu: updated existing Dashboard row (${dashboardMenu.id}) url -> '/'`);
    } else {
        const created = await prisma.menu.create({
            data: {title: 'Dashboard', icon: 'dashboard', url: '/', featureKey: 'dashboard_management', number: 1},
        });
        console.log(`menu: created Dashboard row (${created.id})`);
    }

    // 5) เมนู "บุคลากร" (Staff) ตั้งใจ defer ไป Staff phase — soft-delete ถ้ามีอยู่แล้วจาก seed เก่า
    // (view_user/user_management พร้อมใช้งานแล้วตั้งแต่ก่อนหน้านี้ ถ้าปล่อยไว้จะโผล่ในเมนูก่อนมี route จริงรองรับ)
    const staffMenu = await prisma.menu.findFirst({
        where: {featureKey: 'user_management', deletedAt: null},
    });
    if (staffMenu) {
        await prisma.menu.update({where: {id: staffMenu.id}, data: {deletedAt: new Date()}});
        console.log(`menu: soft-deleted "บุคลากร" row (${staffMenu.id}) — deferred to Staff phase`);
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
