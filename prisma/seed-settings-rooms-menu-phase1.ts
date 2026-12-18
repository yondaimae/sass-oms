// สคริปต์ idempotent สำหรับ APP-20 (docs/feature/launch/phase1-sales-launch.md § 5) — soft-delete เมนู "สร้างห้องพัก"
// (/settings/rooms) ใต้ "ตั้งค่าระบบ" บน DB ที่ seed ไปแล้ว — วิซาร์ดเปิดได้จากเช็คลิสต์ตั้งค่าครั้งแรกเท่านั้น
// (components/settings/forced-setup-checklist.tsx ลิงก์ตรง ไม่พึ่ง Menu) รันซ้ำได้: แถวที่ลบแล้วไม่ถูกนับซ้ำ
//
// รัน: pnpm exec tsx prisma/seed-settings-rooms-menu-phase1.ts
import {prisma} from "@/server/share/libs/prisma";

async function main() {
    const {count} = await prisma.menu.updateMany({
        where: {url: '/settings/rooms', featureKey: 'setting_management', deletedAt: null},
        data: {deletedAt: new Date()},
    });
    console.log(`menu: soft-deleted ${count} "/settings/rooms" row(s)`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
