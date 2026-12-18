// สคริปต์ seed แบบ idempotent เฉพาะส่วนที่เพิ่ม/แก้สำหรับ Phase 4 (Billing) ของ
// docs/feature/billing/dynamic-menu-and-permission.md — ใช้ upsert ทุกจุด ปลอดภัยที่จะรันซ้ำบน DB ที่
// seed script ก่อนหน้านี้ (Phase 1-3) รันไปแล้ว โดยไม่ต้อง reset ทั้งฐานข้อมูล
//
// รัน: pnpm exec tsx prisma/seed-billing-phase4.ts
import {EnumRole, prisma} from "@/server/share/libs/prisma";

async function main() {
    // 1) Feature ใหม่ billing_management
    await prisma.feature.upsert({
        where: {key: 'billing_management'},
        update: {},
        create: {key: 'billing_management', name: 'Billing Management', description: 'Can manage billing cycles and invoices'},
    });
    console.log('feature: upserted billing_management');

    // 2) เพิ่ม billing_management เข้าทุกแผน (core operation ไม่ใช่ feature ระดับ tier)
    const planIds = ['FreeTrial', 'Basic', 'Starter', 'Reference'];
    for (const planId of planIds) {
        await prisma.planFeature.upsert({
            where: {planId_featureKey: {planId, featureKey: 'billing_management'}},
            update: {},
            create: {planId, featureKey: 'billing_management'},
        });
    }
    console.log(`planFeature: upserted billing_management for ${planIds.length} plans`);

    // 3) permission ใหม่ 4 ตัว — view/add/change/delete billing
    const billingPermissions = [
        {key: 'view_billing', name: 'view billing', description: 'Can view billing cycles and invoices'},
        {key: 'add_billing', name: 'add billing', description: 'Can generate invoices / upload payment slips'},
        {key: 'change_billing', name: 'change billing', description: 'Can publish/mark paid/revise/regenerate invoices'},
        {key: 'delete_billing', name: 'delete billing', description: 'Can cancel invoices / delete billing cycles'},
    ];
    for (const permission of billingPermissions) {
        await prisma.permission.upsert({
            where: {key: permission.key},
            update: {featureKey: 'billing_management'},
            create: {...permission, featureKey: 'billing_management'},
        });
    }
    console.log(`permission: upserted ${billingPermissions.length} billing permissions`);

    // 4) ให้ SUPER_ADMIN/OWNER/OPERATOR ทั้ง 4 permission — USER ไม่ได้เลย
    const roleIds = [EnumRole.SUPER_ADMIN, EnumRole.OWNER, EnumRole.OPERATOR];
    let grantCount = 0;
    for (const roleId of roleIds) {
        for (const permission of billingPermissions) {
            await prisma.rolePermission.upsert({
                where: {roleId_permissionKey: {roleId, permissionKey: permission.key}},
                update: {},
                create: {roleId, permissionKey: permission.key},
            });
            grantCount++;
        }
    }
    console.log(`rolePermission: upserted ${grantCount} grants (${roleIds.length} roles x ${billingPermissions.length} permissions)`);

    // 5) Menu "ใบแจ้งหนี้" (parent) + 3 children — เมนูแรกที่มี parentId nesting จริง
    let parent = await prisma.menu.findFirst({where: {featureKey: 'billing_management', parentId: null}});
    if (parent) {
        await prisma.menu.update({
            where: {id: parent.id},
            data: {title: 'ใบแจ้งหนี้', icon: 'receipt', url: '/billing', number: 4, deletedAt: null},
        });
        console.log(`menu: updated existing ใบแจ้งหนี้ parent row (${parent.id})`);
    } else {
        parent = await prisma.menu.create({
            data: {title: 'ใบแจ้งหนี้', icon: 'receipt', url: '/billing', featureKey: 'billing_management', number: 4},
        });
        console.log(`menu: created ใบแจ้งหนี้ parent row (${parent.id})`);
    }

    const children = [
        {title: 'ใบแจ้งหนี้', icon: 'receipt', url: '/billing', number: 1},
        {title: 'รายงานบิล', icon: 'file-bar-chart', url: '/billing/report', number: 2},
        {title: 'ประวัติการดำเนินการ', icon: 'clipboard-list', url: '/billing/audit-log', number: 3},
    ];
    for (const child of children) {
        const existing = await prisma.menu.findFirst({
            where: {featureKey: 'billing_management', url: child.url, parentId: parent.id},
        });
        if (existing) {
            await prisma.menu.update({
                where: {id: existing.id},
                data: {title: child.title, icon: child.icon, number: child.number, deletedAt: null},
            });
            console.log(`menu: updated existing child ${child.title} row (${existing.id})`);
        } else {
            const created = await prisma.menu.create({
                data: {...child, featureKey: 'billing_management', parentId: parent.id},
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
