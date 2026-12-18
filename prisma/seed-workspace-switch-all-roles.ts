// สคริปต์ seed แบบ idempotent สำหรับ docs/fix/users/add-member-from-other-tenant.md — ให้ OPERATOR/USER มี view_workspace
// (เปิดหน้า /workspaces เพื่อดูหอพักของตัวเองและสลับได้) บน DB ที่ prisma/seed.ts รันไปแล้ว — รันซ้ำได้
// add/change/delete_workspace ยังเป็นของ OWNER เท่านั้น ไม่แตะ
//
// รัน: pnpm exec tsx prisma/seed-workspace-switch-all-roles.ts
import {prisma} from "@/server/share/libs/prisma";

const ROLES = ['OPERATOR', 'USER'];

async function main() {
    for (const roleId of ROLES) {
        await prisma.rolePermission.upsert({
            where: {roleId_permissionKey: {roleId, permissionKey: 'view_workspace'}},
            update: {deletedAt: null},
            create: {roleId, permissionKey: 'view_workspace'},
        });
        console.log(`rolePermission: ${roleId} → view_workspace`);
    }
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
