// สคริปต์ seed แบบ idempotent สำหรับ APP-03 (docs/feature/launch/phase1-sales-launch.md § 4) — เพิ่มแผน Growth/Pro
// และปรับราคา Basic 100→120 / Starter 200→240 ในแถวเดิม (D1 = A: ยังไม่มีลูกค้าจ่ายเงิน ณ 20 ต.ค. 2569)
// ค่าทั้งหมดมาจาก prisma/planCatalog.ts ที่เดียวกับ prisma/seed.ts — ใช้ upsert ทุกจุด รันซ้ำได้
//
// รัน: pnpm exec tsx prisma/seed-tenant-plans-phase1.ts
// ⚠️ ใช้ make seed-paid-plans ENV=<env> แทน (prisma/seed-paid-plans.ts — มี dry-run/ตรวจซ้ำ) ดู docs/feature/ops/seed-paid-plans.md
import {prisma} from "@/server/share/libs/prisma";
import {paidPlanFeatureRows, paidPlanLimitRows, paidPlanRows} from "./planCatalog";

async function main() {
    // 1) Plan — ราคา/ระยะรอบ/เปิดขาย (deletedAt: null เผื่อแถวเคยถูก soft-delete)
    for (const plan of paidPlanRows()) {
        const {id, ...data} = plan;
        await prisma.plan.upsert({
            where: {id},
            update: {...data, deletedAt: null},
            create: plan,
        });
    }
    console.log(`plan: upserted ${paidPlanRows().map((plan) => `${plan.id}=${plan.price}`).join(', ')}`);

    // 2) PlanFeature — แผนเสียเงินได้ทุก feature (Feature ทุกตัวต้องมีอยู่แล้วจาก seed เดิม)
    const featureRows = paidPlanFeatureRows();
    for (const {planId, featureKey} of featureRows) {
        await prisma.planFeature.upsert({
            where: {planId_featureKey: {planId, featureKey}},
            update: {deletedAt: null},
            create: {planId, featureKey},
        });
    }
    console.log(`planFeature: upserted ${featureRows.length} rows`);

    // 3) FeatureLimit — ห้อง/หอ/ผู้ใช้ ต่อแผน
    const limitRows = paidPlanLimitRows();
    for (const {planId, featureKey, value, unit} of limitRows) {
        await prisma.featureLimit.upsert({
            where: {planId_featureKey: {planId, featureKey}},
            update: {value, unit, deletedAt: null},
            create: {planId, featureKey, value, unit},
        });
    }
    console.log(`featureLimit: upserted ${limitRows.length} rows`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
