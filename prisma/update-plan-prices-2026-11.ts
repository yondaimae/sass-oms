import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";
import {PAID_PLANS} from "./planCatalog";
import {planPriceChanges, priceCheckExitCode} from "./planPriceUpdate";

/**
 * ปรับราคาแผนที่ซื้อได้ในแถวเดิมให้ตรง prisma/planCatalog.ts (charm pricing 6 พ.ย. 2569) — แก้เฉพาะ Plan.price
 * ไม่แตะโควตา/feature/FreeTrial/Reference ดู docs/feature/tenant/plan-price-charm-2026-11.md
 *
 *   pnpm exec tsx prisma/update-plan-prices-2026-11.ts --dry-run   # แสดงราคาเดิม -> ใหม่ ไม่เขียน
 *   pnpm exec tsx prisma/update-plan-prices-2026-11.ts             # เขียนจริง แล้วอ่านกลับยืนยัน
 *   ... --dry-run --expect-none                                     # ตรวจหลัง apply: ยังมีราคาไม่ตรง = exit 1
 *   ปกติรันผ่าน make update-plan-prices ENV=<env> [APPLY=1] (docs/feature/ops/data-script-runner.md)
 *
 * - idempotent: แผนที่ราคาตรงแล้วข้าม รันซ้ำได้
 * - ใบสั่งซื้อที่ออกไปแล้วเก็บยอดของตัวเอง (amount/listPrice) ไม่เปลี่ยนตาม — สคริปต์รายงานแค่จำนวน
 * - ลูกค้าที่ล็อกราคาเดิม (Tenant.planPrice) สูงกว่าราคาใหม่ ต่ออายุที่ราคาใหม่เอง (min ใน planChangePricing.service.ts) ไม่ต้องแก้แถว
 */
const dryRun = process.argv.includes("--dry-run");
// ใช้คู่กับ --dry-run หลัง apply — ยังมีราคาไม่ตรง = exit 1 (docs/feature/ops/data-script-runner.md Rule E)
const expectNone = process.argv.includes("--expect-none");
const catalog = PAID_PLANS.map(({id, price}) => ({id, price}));
const ids = catalog.map((plan) => plan.id);

async function readPrices() {
    const rows = await prisma.plan.findMany({where: {id: {in: ids}}, select: {id: true, price: true}});
    return rows.map((row) => ({id: row.id, price: row.price.toNumber()}));
}

async function main() {
    console.log(dryRun ? "DRY RUN — ไม่เขียนข้อมูล" : "รันจริง");
    const plan = planPriceChanges(await readPrices(), catalog);
    const {changes, missing} = plan;

    for (const {id, price} of catalog) {
        const change = changes.find((item) => item.id === id);
        if (missing.includes(id)) console.log(`${id}: ไม่พบแถวใน DB — รัน seed ก่อน`);
        else console.log(change ? `${id}: ${change.from} -> ${change.to}` : `${id}: ${price} (ไม่เปลี่ยน)`);
    }

    const openOrders = await prisma.tenantPlanPurchase.count({
        where: {planId: {in: ids}, status: {in: ["AWAITING_PAYMENT", "PENDING"]}, deletedAt: null},
    });
    console.log(`ใบสั่งซื้อที่ค้างอยู่ (คงยอดเดิม): ${openOrders}`);
    for (const {id, price} of catalog) {
        const locked = await prisma.tenant.count({where: {planId: id, planPrice: {gt: price}, deletedAt: null}});
        if (locked > 0) console.log(`${id}: tenant ที่ล็อกราคาสูงกว่า ${price} (ต่ออายุที่ราคาใหม่): ${locked}`);
    }

    if (dryRun || missing.length > 0) {
        if (changes.length === 0 && missing.length === 0) console.log("ไม่มีอะไรเปลี่ยน");
        process.exitCode = priceCheckExitCode(plan, {expectNone: dryRun && expectNone});
        return;
    }
    if (changes.length === 0) {
        console.log("ไม่มีอะไรเปลี่ยน");
        return;
    }

    await prisma.$transaction(changes.map(({id, to}) => prisma.plan.update({where: {id}, data: {price: to}})));
    const after = planPriceChanges(await readPrices(), catalog);
    if (after.changes.length > 0 || after.missing.length > 0) {
        console.error(`ยังมีแผนที่ราคาไม่ตรง: ${after.changes.map((item) => item.id).join(", ")}`);
        process.exitCode = 1;
        return;
    }
    console.log(`อัปเดตแล้ว ${changes.length} แผน — ราคาตรงแคตตาล็อกครบ`);
}

main()
    .catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
