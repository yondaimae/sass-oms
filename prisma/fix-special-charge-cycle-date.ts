// สคริปต์ idempotent สำหรับบั๊ก "ลบบิลร่างแล้วสร้างใหม่ ค่าใช้จ่ายพิเศษที่ยกมา/เพิ่มผ่าน Edit Invoice หาย" (docs/fix/billing/special-charge-cycle-date.md)
// ก่อนแก้ แถวพวกนี้ลงวันที่ = วันเริ่มรอบ (เช่น 26 ก.ย. ของรอบ ต.ค.) ซึ่ง generation ของเดือน ต.ค. อ่านไม่เจอ
// สคริปต์นี้ย้าย occurredAt ของแถว active ที่อยู่บนบิล (รวมบิลร่างที่ลบแล้ว) แต่ลงวันที่นอกเดือนของบิลนั้น ไปวันที่ 1 ของเดือนบิล
// ไม่แตะแถวที่วันที่อยู่ในเดือนแล้ว (วันที่ที่เจ้าของเลือกเอง) และไม่เดาแถวที่อยู่บนบิลหลายเดือน — รันซ้ำได้ (รอบสองจะไม่เจออะไร)
// รันได้ทั้งก่อนและหลัง deploy โค้ดใหม่ (โค้ดเดิมก็อ่านวันที่ใหม่ถูก) — แนะนำรันก่อน deploy
//
// ดูก่อน (ไม่แก้ DB): pnpm exec tsx prisma/fix-special-charge-cycle-date.ts
// แก้จริง:           pnpm exec tsx prisma/fix-special-charge-cycle-date.ts --apply
import {prisma} from "@/server/share/libs/prisma";
import {planSpecialChargeDateFixes} from "./specialChargeCycleDate";

async function main() {
    const apply = process.argv.includes('--apply');
    const charges = await prisma.specialCharge.findMany({
        where: {isActive: true, deletedAt: null},
        select: {id: true, workSpaceId: true, occurredAt: true},
    });
    const items = await prisma.invoiceItem.findMany({
        where: {category: 'SPECIAL_CHARGE', sourceId: {in: charges.map((charge) => charge.id)}},
        select: {sourceId: true, invoice: {select: {cycle: {select: {cycleMonth: true, cycleYear: true}}}}},
    });
    const plan = planSpecialChargeDateFixes(charges, items.map((item) => ({
        chargeId: item.sourceId!,
        cycleMonth: item.invoice.cycle.cycleMonth,
        cycleYear: item.invoice.cycle.cycleYear,
    })));

    const workSpaceOf = new Map(charges.map((charge) => [charge.id, charge.workSpaceId]));
    const perWorkSpace = plan.fixes.reduce<Record<string, number>>((acc, fix) => {
        const workSpaceId = workSpaceOf.get(fix.id)!;
        acc[workSpaceId] = (acc[workSpaceId] ?? 0) + 1;
        return acc;
    }, {});
    console.log(`specialCharge dated outside its bill month: ${plan.fixes.length} row(s)`, perWorkSpace);
    for (const fix of plan.fixes) {
        console.log(`  ${fix.id}: ${fix.from.toISOString()} → ${fix.to.toISOString()}`);
    }
    if (plan.ambiguous.length > 0) {
        console.log(`on bills of more than one month (not changed — check by hand): ${plan.ambiguous.join(', ')}`);
    }

    if (!apply) {
        console.log('dry run — ไม่ได้แก้ DB (เพิ่ม --apply เพื่อแก้จริง)');
        return;
    }
    // แต่ละแถวได้วันที่ของตัวเอง — จำนวนแถวเท่ากับค่าใช้จ่ายพิเศษที่ยกมา/เพิ่มผ่านบิล (หลักสิบ) รันใน tx เดียว
    await prisma.$transaction(plan.fixes.map((fix) => prisma.specialCharge.update({
        where: {id: fix.id},
        data: {occurredAt: fix.to},
    })));
    console.log(`specialCharge: moved ${plan.fixes.length} row(s)`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
