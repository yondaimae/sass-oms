import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";
import {paidPlanFeatureRows, paidPlanLimitRows, paidPlanRows} from "./planCatalog";
import {PaidPlanSeedState, PaidPlanSeedTarget, PaidPlanSeedWork, paidPlanSeedExitCode, paidPlanSeedPending, planPaidPlanSeed} from "./paidPlanSeed";

/**
 * ทำแผนที่ซื้อได้ (Plan + PlanFeature + FeatureLimit) ใน DB ให้ตรง prisma/planCatalog.ts — แทน prisma/seed-tenant-plans-phase1.ts
 * สำหรับ DB ที่ seed ไปแล้ว ดู docs/feature/ops/seed-paid-plans.md
 *
 *   pnpm exec tsx prisma/seed-paid-plans.ts --dry-run   # แสดงงานที่จะทำ ไม่เขียน
 *   pnpm exec tsx prisma/seed-paid-plans.ts             # เขียนเฉพาะที่ต่าง แล้วอ่านกลับยืนยัน
 *   ... --dry-run --expect-none                          # ตรวจหลัง apply: ยังมีงานค้าง = exit 1
 *   ปกติรันผ่าน make seed-paid-plans ENV=<env> [APPLY=1] (docs/feature/ops/data-script-runner.md)
 *
 * - idempotent: แถวที่ตรงแล้วข้าม รันซ้ำได้ — แตะเฉพาะแผนในแคตตาล็อก (FreeTrial/Reference/Tenant/ใบสั่งซื้อไม่แตะ)
 * - Feature ที่แคตตาล็อกต้องใช้แต่ไม่มีใน DB → ไม่เขียนอะไรเลย exit 1 (ไม่สร้าง Feature เอง)
 * - ราคาที่ tenant ล็อกไว้ (Tenant.planPrice) ไม่เปลี่ยน — ต่ออายุที่ราคาต่ำกว่าเอง (planChangePricing.service.ts)
 */
const dryRun = process.argv.includes("--dry-run");
const expectNone = process.argv.includes("--expect-none");

const target: PaidPlanSeedTarget = {
    plans: paidPlanRows(),
    planFeatures: paidPlanFeatureRows().map(({planId, featureKey}) => ({planId, featureKey})),
    limits: paidPlanLimitRows(),
};
const planIds = target.plans.map((plan) => plan.id);

async function readState(): Promise<PaidPlanSeedState> {
    const [features, plans, planFeatures, limits] = await Promise.all([
        prisma.feature.findMany({where: {deletedAt: null}, select: {key: true}}),
        prisma.plan.findMany({
            where: {id: {in: planIds}},
            select: {id: true, name: true, price: true, billingPeriodDays: true, isPurchasable: true, deletedAt: true},
        }),
        prisma.planFeature.findMany({where: {planId: {in: planIds}}, select: {planId: true, featureKey: true, deletedAt: true}}),
        prisma.featureLimit.findMany({
            where: {planId: {in: planIds}},
            select: {planId: true, featureKey: true, value: true, unit: true, deletedAt: true},
        }),
    ]);
    return {
        featureKeys: features.map((row) => row.key),
        plans: plans.map(({deletedAt, price, ...row}) => ({...row, price: price.toNumber(), deleted: deletedAt !== null})),
        planFeatures: planFeatures.map(({deletedAt, ...row}) => ({...row, deleted: deletedAt !== null})),
        limits: limits.map(({deletedAt, ...row}) => ({...row, deleted: deletedAt !== null})),
    };
}

function report(work: PaidPlanSeedWork) {
    for (const {id, action, fields} of work.plans) {
        const plan = target.plans.find((item) => item.id === id)!;
        console.log(`plan ${id}: ${action === "create" ? `สร้าง (ราคา ${plan.price})` : `แก้ ${fields.join(", ")} (ราคา ${plan.price})`}`);
    }
    for (const {planId, featureKey, action} of work.planFeatures) {
        console.log(`planFeature ${planId}/${featureKey}: ${action === "create" ? "สร้าง" : "กู้คืน"}`);
    }
    for (const {planId, featureKey, action, from, to} of work.limits) {
        const change = from ? `${from.value} ${from.unit} -> ${to.value} ${to.unit}` : `${to.value} ${to.unit}`;
        console.log(`featureLimit ${planId}/${featureKey}: ${{create: "สร้าง", update: "แก้", restore: "กู้คืน"}[action]} ${change}`);
    }
    for (const key of work.missingFeatures) console.log(`feature ${key}: ไม่พบใน DB — รัน seed หลักก่อน (สคริปต์นี้ไม่สร้าง Feature)`);
    if (!paidPlanSeedPending(work) && work.missingFeatures.length === 0) console.log("ไม่มีอะไรเปลี่ยน — แผนตรงแคตตาล็อกครบ");
}

async function apply(work: PaidPlanSeedWork) {
    // loop bound = แผนในแคตตาล็อก × feature (ค่าคงที่เล็ก) — upsert ทีละแถวใน $transaction เดียว
    const plans = new Map(target.plans.map((plan) => [plan.id, plan]));
    const limits = new Map(target.limits.map((limit) => [`${limit.planId}:${limit.featureKey}`, limit]));
    await prisma.$transaction([
        ...work.plans.map(({id}) => {
            const {id: _id, ...data} = plans.get(id)!;
            return prisma.plan.upsert({where: {id}, update: {...data, deletedAt: null}, create: {id, ...data}});
        }),
        ...work.planFeatures.map(({planId, featureKey}) => prisma.planFeature.upsert({
            where: {planId_featureKey: {planId, featureKey}},
            update: {deletedAt: null},
            create: {planId, featureKey},
        })),
        ...work.limits.map(({planId, featureKey}) => {
            const {value, unit} = limits.get(`${planId}:${featureKey}`)!;
            return prisma.featureLimit.upsert({
                where: {planId_featureKey: {planId, featureKey}},
                update: {value, unit, deletedAt: null},
                create: {planId, featureKey, value, unit},
            });
        }),
    ]);
}

async function main() {
    console.log(dryRun ? "DRY RUN — ไม่เขียนข้อมูล" : "รันจริง");
    const work = planPaidPlanSeed(await readState(), target);
    report(work);

    if (dryRun || work.missingFeatures.length > 0) {
        process.exitCode = paidPlanSeedExitCode(work, {expectNone: dryRun && expectNone});
        return;
    }
    if (!paidPlanSeedPending(work)) return;

    await apply(work);
    const after = planPaidPlanSeed(await readState(), target);
    if (paidPlanSeedPending(after) || after.missingFeatures.length > 0) {
        console.error("ยังมีแถวที่ไม่ตรงแคตตาล็อกหลังเขียน");
        process.exitCode = 1;
        return;
    }
    console.log(`เขียนแล้ว — plan ${work.plans.length}, planFeature ${work.planFeatures.length}, featureLimit ${work.limits.length} — ตรงแคตตาล็อกครบ`);
}

main()
    .catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
