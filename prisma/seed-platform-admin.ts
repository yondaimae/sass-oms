// Seed: เพิ่ม platform admin (ผู้ยืนยันการซื้อแผนที่ /admin/plan-purchases) จากอีเมลของบัญชีที่ sign up ไว้แล้ว
// ต้อง sign up ปกติก่อนเพื่อให้มี Profile (จะได้ trial tenant ติดมาด้วย ไม่เป็นอันตราย) — idempotent (upsert + คืนสถานะถ้าเคยถูกลบ)
//
// รัน: pnpm exec tsx prisma/seed-platform-admin.ts <admin-email>
import {prisma} from "@/server/share/libs/prisma";

async function main() {
    const email = process.argv[2]?.trim().toLowerCase();
    if (!email) {
        console.error('usage: pnpm exec tsx prisma/seed-platform-admin.ts <admin-email>');
        process.exit(1);
    }

    const profile = await prisma.profile.findUnique({where: {email}, select: {id: true}});
    if (!profile) {
        console.error(`profile not found for ${email} — sign up with this email first, then run this script again`);
        process.exit(1);
    }

    await prisma.platformAdmin.upsert({
        where: {profileId: profile.id},
        create: {profileId: profile.id},
        update: {deletedAt: null},
    });
    console.log(`platformAdmin: ${email} (${profile.id}) is now a platform admin`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
