// Fix: purchase_plan ควรให้เฉพาะ OWNER เท่านั้น — เดิม seed ให้ SUPER_ADMIN ไปด้วย (platform admin คนละเรื่อง
// กับเจ้าของ workspace ไม่ควรมีสิทธิ์ซื้อแผนแทน tenant) — idempotent, soft-delete แถวนี้ถ้ามีอยู่จริง
//
// รัน: pnpm exec tsx prisma/fix-purchase-plan-owner-only.ts
import {EnumRole, prisma} from "@/server/share/libs/prisma";

async function main() {
    const existing = await prisma.rolePermission.findFirst({
        where: {roleId: EnumRole.SUPER_ADMIN, permissionKey: 'purchase_plan', deletedAt: null},
    });
    if (existing) {
        await prisma.rolePermission.update({
            where: {id: existing.id},
            data: {deletedAt: new Date()},
        });
        console.log(`rolePermission: soft-deleted SUPER_ADMIN/purchase_plan grant (${existing.id})`);
    } else {
        console.log('rolePermission: SUPER_ADMIN/purchase_plan grant not found (already removed or never seeded) — nothing to do');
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
