// สคริปต์ seed แบบ idempotent สำหรับ BR-80 (docs/fix/business-rules/phase1-br-fixes.md) — แผน Reference ได้รอบ 12 เดือน
// และโควตา 100 ห้อง / 5 หอ / 10 ผู้ใช้ ค่าทั้งหมดมาจาก prisma/planCatalog.ts ที่เดียวกับ prisma/seed.ts — ใช้ upsert ทุกจุด รันซ้ำได้
// ไม่แตะ tenant ที่ใช้ Reference อยู่แล้ว (วันหมดอายุเดิมคงไว้ ตั้งใหม่ตอนแอดมินตั้งแผนให้อีกครั้ง) — แค่พิมพ์จำนวนให้ดู
//
// รัน: pnpm exec tsx prisma/seed-reference-plan-phase1.ts
import {prisma} from "@/server/share/libs/prisma";
import {REFERENCE_PLAN, referencePlanLimitRows, referencePlanRow} from "./planCatalog";

async function main() {
    // 1) Plan — รอบ 12 เดือน (deletedAt: null เผื่อแถวเคยถูก soft-delete)
    const plan = referencePlanRow();
    const {id, ...data} = plan;
    await prisma.plan.upsert({where: {id}, update: {...data, deletedAt: null}, create: plan});
    console.log(`plan: upserted ${id} billingPeriodDays=${plan.billingPeriodDays}`);

    // 2) FeatureLimit — ห้อง/หอ/ผู้ใช้
    const limitRows = referencePlanLimitRows();
    for (const {planId, featureKey, value, unit} of limitRows) {
        await prisma.featureLimit.upsert({
            where: {planId_featureKey: {planId, featureKey}},
            update: {value, unit, deletedAt: null},
            create: {planId, featureKey, value, unit},
        });
    }
    console.log(`featureLimit: upserted ${limitRows.map((row) => `${row.featureKey}=${row.value}`).join(', ')}`);

    const onPlan = await prisma.tenant.count({where: {planId: REFERENCE_PLAN.id, deletedAt: null}});
    console.log(`tenants on ${REFERENCE_PLAN.id}: ${onPlan} (cap 10 — enforced when an admin assigns the plan)`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
