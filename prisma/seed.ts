import {ITransactionClient, prisma} from "@/server/share/libs/prisma";
import {
    MENUS,
    PERMISSIONS,
    ROLE_PERMISSIONS,
    ROLES,
    SETTING_MENU,
    featureLimitRows,
    planFeatureRows,
    planRows,
    settingMenuChildren,
} from "./seedCatalog";
import {FEATURES} from "./planCatalog";

// Fresh-seed path ของ DB ใหม่เท่านั้น (createMany — รันซ้ำกับ DB เดิมจะ error) — ข้อมูลทั้งหมดอยู่ใน prisma/seedCatalog.ts
// S2b — ร้านขนม: ไม่มีห้อง/มิเตอร์/บิล/แดชบอร์ด · เมนู ตั้งค่าร้าน › ข้อมูลร้าน + เจ้าหน้าที่ · role OWNER/OPERATOR
// ดู docs/feature/bakery/S2b-schema-baseline-seed.md
async function main() {
    await prisma.$transaction(async (tx: ITransactionClient) => {
        console.log('plan: ', await tx.plan.createMany({data: planRows()}));
        console.log('feature: ', await tx.feature.createMany({data: FEATURES}));
        console.log('planFeature: ', await tx.planFeature.createMany({data: planFeatureRows()}));
        console.log('featureLimit: ', await tx.featureLimit.createMany({data: featureLimitRows()}));
        console.log('role: ', await tx.role.createMany({data: ROLES}));
        console.log('permission: ', await tx.permission.createMany({data: PERMISSIONS}));
        console.log('rolePermissions: ', await tx.rolePermission.createMany({data: ROLE_PERMISSIONS}));
        console.log('menu: ', await tx.menu.createMany({data: MENUS}));
        const settingMenu = await tx.menu.create({data: SETTING_MENU});
        console.log('settingMenu: ', settingMenu.id);
        console.log('settingMenuChildren: ', await tx.menu.createMany({data: settingMenuChildren(settingMenu.id)}));
    });
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    })
