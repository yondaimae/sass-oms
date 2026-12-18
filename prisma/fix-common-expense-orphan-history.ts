// สคริปต์ idempotent สำหรับบั๊ก "ลบค่าส่วนกลางหลังแก้ไขแล้วแถวเก่าโผล่กลับมา" (docs/feature/launch/phase1-sales-launch.md § 7)
// ก่อนแก้ softDelete ลบแค่แถวหัวของ chain → แถวเก่า (isActive:false) ที่หัวเคยอ้างถึงกลับมาเป็นหัวใหม่
// สคริปต์นี้ soft-delete แถว live ที่ "ถูกแทนที่โดยแถวที่ลบไปแล้วเท่านั้น" (ไม่มีแถว live อ้างถึง) รวมทั้ง chain เก่าของมัน
// ไม่แตะแถวที่ไม่เคยแก้ไข และไม่แตะ chain ที่หัวยัง live อยู่ — รันซ้ำได้ (รอบสองจะไม่เจออะไร)
//
// ดูก่อน (ไม่แก้ DB): pnpm exec tsx prisma/fix-common-expense-orphan-history.ts
// แก้จริง:           pnpm exec tsx prisma/fix-common-expense-orphan-history.ts --apply
import {prisma} from "@/server/share/libs/prisma";

async function main() {
    const apply = process.argv.includes('--apply');
    const rows = await prisma.commonExpense.findMany({
        select: {id: true, workSpaceId: true, referenceId: true, deletedAt: true},
    });

    // เดินจนนิ่ง: ลบแถว orphan แล้ว แถวเก่าที่มันอ้างถึงจะกลายเป็น orphan ในรอบถัดไป
    const deleted = new Set(rows.filter((row) => row.deletedAt).map((row) => row.id));
    const toDelete: typeof rows = [];
    let changed = true;
    while (changed) {
        changed = false;
        for (const row of rows) {
            if (deleted.has(row.id)) continue;
            const referencedBy = rows.filter((other) => other.referenceId === row.id);
            const supersededOnlyByDeleted = referencedBy.length > 0 && referencedBy.every((other) => deleted.has(other.id));
            if (supersededOnlyByDeleted) {
                deleted.add(row.id);
                toDelete.push(row);
                changed = true;
            }
        }
    }

    const perWorkSpace = toDelete.reduce<Record<string, number>>((acc, row) => {
        acc[row.workSpaceId] = (acc[row.workSpaceId] ?? 0) + 1;
        return acc;
    }, {});
    console.log(`commonExpense orphan history: ${toDelete.length} row(s)`, perWorkSpace);

    if (!apply) {
        console.log('dry run — ไม่ได้แก้ DB (เพิ่ม --apply เพื่อแก้จริง)');
        return;
    }
    const {count} = await prisma.commonExpense.updateMany({
        where: {id: {in: toDelete.map((row) => row.id)}, deletedAt: null},
        data: {deletedAt: new Date()},
    });
    console.log(`commonExpense: soft-deleted ${count} row(s)`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
