// สคริปต์ seed แบบ idempotent เฉพาะส่วนที่เพิ่ม/แก้สำหรับ docs/feature/workspaces/workspace-management.md —
// ใช้ upsert/findFirst+create ทุกจุด ปลอดภัยที่จะรันซ้ำบน DB ที่ prisma/seed.ts (main seed) รันไปแล้วก่อนหน้านี้
// โดยไม่ต้อง reset ทั้งฐานข้อมูล
//
// รัน: pnpm exec tsx prisma/seed-workspace-management-phase.ts
import {prisma} from "@/server/share/libs/prisma";

async function main() {
    // 1) Feature "workspace_management"
    await prisma.feature.upsert({
        where: {key: 'workspace_management'},
        update: {name: 'Workspace Management', description: 'Can manage workspaces'},
        create: {key: 'workspace_management', name: 'Workspace Management', description: 'Can manage workspaces'},
    });
    console.log('feature: upserted workspace_management');

    // 2) PlanFeature — ทุกแผน (core operation ไม่ใช่ tier-gated)
    const planIds = ['FreeTrial', 'Basic', 'Starter', 'Reference'];
    for (const planId of planIds) {
        await prisma.planFeature.upsert({
            where: {planId_featureKey: {planId, featureKey: 'workspace_management'}},
            update: {},
            create: {planId, featureKey: 'workspace_management'},
        });
    }
    console.log(`planFeature: upserted workspace_management for ${planIds.length} plans`);

    // 3) FeatureLimit — Free/Basic/Starter จำกัด 1 workspace ต่อ tenant, Reference ไม่มี row = unlimited
    const limitedPlanIds = ['FreeTrial', 'Basic', 'Starter'];
    for (const planId of limitedPlanIds) {
        await prisma.featureLimit.upsert({
            where: {planId_featureKey: {planId, featureKey: 'workspace_management'}},
            update: {value: 1, unit: 'workspace'},
            create: {planId, featureKey: 'workspace_management', value: 1, unit: 'workspace'},
        });
    }
    console.log(`featureLimit: upserted workspace_management=1 for ${limitedPlanIds.length} plans`);

    // 4) Permission — view/add/change/delete_workspace
    const permissions: Array<{ key: string; name: string; description: string }> = [
        {key: 'view_workspace', name: 'view workspace', description: 'Can view workspaces'},
        {key: 'add_workspace', name: 'add workspace', description: 'Can add workspaces'},
        {key: 'change_workspace', name: 'change workspace', description: 'Can change workspaces'},
        {key: 'delete_workspace', name: 'delete workspace', description: 'Can delete workspaces'},
    ];
    for (const permission of permissions) {
        await prisma.permission.upsert({
            where: {key: permission.key},
            update: {name: permission.name, description: permission.description, featureKey: 'workspace_management'},
            create: {...permission, featureKey: 'workspace_management'},
        });
    }
    console.log(`permission: upserted ${permissions.length} workspace_management permissions`);

    // 5) RolePermission — เฉพาะ OWNER เท่านั้น (SUPER_ADMIN/OPERATOR/USER ไม่ได้เลย)
    for (const permission of permissions) {
        await prisma.rolePermission.upsert({
            where: {roleId_permissionKey: {roleId: 'OWNER', permissionKey: permission.key}},
            update: {},
            create: {roleId: 'OWNER', permissionKey: permission.key},
        });
    }
    console.log(`rolePermission: upserted ${permissions.length} OWNER permissions`);

    // 6) Menu "พื้นที่ทำงาน" — number: 0 = บนสุดของเมนู (เหนือ Dashboard)
    const existingMenu = await prisma.menu.findFirst({where: {featureKey: 'workspace_management'}});
    if (existingMenu) {
        await prisma.menu.update({
            where: {id: existingMenu.id},
            data: {title: 'พื้นที่ทำงาน', icon: 'building-2', url: '/workspaces', number: 0, deletedAt: null},
        });
        console.log(`menu: reactivated/updated "พื้นที่ทำงาน" row (${existingMenu.id})`);
    } else {
        const created = await prisma.menu.create({
            data: {title: 'พื้นที่ทำงาน', icon: 'building-2', url: '/workspaces', featureKey: 'workspace_management', number: 0},
        });
        console.log(`menu: created "พื้นที่ทำงาน" row (${created.id})`);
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
