// สคริปต์ idempotent สำหรับ APP-04a (docs/feature/launch/phase1-sales-launch.md § 7) — แปลงค่าส่วนกลาง method FIXED → PER_ROOM
// ฟอร์มเดิมบันทึก FIXED ("เหมา") เป็นค่าเริ่มต้นเสมอ แต่ billingCalculation.service คิดทุกรายการเต็มจำนวนต่อห้องมาตลอด
// → ยอดในบิลเท่าเดิม 100% แค่ทำให้ป้ายตรงกับการคำนวณจริง; ไม่แตะ PER_PERSON (รอ APP-04b) รันซ้ำได้ (แถวที่แปลงแล้วไม่ตรงเงื่อนไข)
//
// รัน: pnpm exec tsx prisma/fix-common-expense-method-per-room.ts
import {prisma} from "@/server/share/libs/prisma";

async function main() {
    const {count} = await prisma.commonExpense.updateMany({
        where: {method: 'FIXED'},
        data: {method: 'PER_ROOM'},
    });
    console.log(`commonExpense: FIXED → PER_ROOM ${count} row(s)`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
