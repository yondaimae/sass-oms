// สคริปต์ seed แบบ idempotent เฉพาะส่วนที่เพิ่ม/แก้สำหรับ docs/feature/users/user-management.md —
// ใช้ upsert/update ทุกจุด ปลอดภัยที่จะรันซ้ำบน DB ที่ prisma/seed.ts (main seed) รันไปแล้วก่อนหน้านี้
// โดยไม่ต้อง reset ทั้งฐานข้อมูล
//
// รัน: pnpm exec tsx prisma/seed-user-management-phase.ts
import {prisma} from "@/server/share/libs/prisma";

async function main() {
    // 1) FeatureLimit ของ user_management — cap ทุกแผนที่ 3 คนต่อ tenant (FreeTrial เดิมมี row อยู่แล้วที่
    // value 2 ต้อง update เป็น 3, Basic/Starter/Reference ยังไม่มี row ต้อง insert ใหม่)
    const featureLimitFixes: Array<{ planId: string; value: number }> = [
        {planId: 'FreeTrial', value: 3},
        {planId: 'Basic', value: 3},
        {planId: 'Starter', value: 3},
        {planId: 'Reference', value: 3},
    ];
    for (const {planId, value} of featureLimitFixes) {
        await prisma.featureLimit.upsert({
            where: {planId_featureKey: {planId, featureKey: 'user_management'}},
            update: {value, unit: 'user'},
            create: {planId, featureKey: 'user_management', value, unit: 'user'},
        });
    }
    console.log(`featureLimit: upserted user_management=3 for ${featureLimitFixes.length} plans`);

    // 2) Menu "เจ้าหน้าที่" — seed-dynamic-menu-phase1.ts เคย soft-delete row นี้ไว้ตอน defer ไป Staff
    // phase (ถ้ามี) ต้อง reactivate (เอา deletedAt ออก) แทนการสร้างซ้ำ ถ้าไม่เคยมีมาก่อนเลยค่อยสร้างใหม่
    const existingMenu = await prisma.menu.findFirst({where: {featureKey: 'user_management'}});
    if (existingMenu) {
        await prisma.menu.update({
            where: {id: existingMenu.id},
            data: {title: 'เจ้าหน้าที่', icon: 'user-cog', url: '/users', number: 6, deletedAt: null},
        });
        console.log(`menu: reactivated/updated "เจ้าหน้าที่" row (${existingMenu.id})`);
    } else {
        const created = await prisma.menu.create({
            data: {title: 'เจ้าหน้าที่', icon: 'user-cog', url: '/users', featureKey: 'user_management', number: 6},
        });
        console.log(`menu: created "เจ้าหน้าที่" row (${created.id})`);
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
