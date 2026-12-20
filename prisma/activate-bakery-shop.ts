import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";
import {ACTIVATE_TARGET, ActivateShopState, ActivateWork, activateBakeryShopExitCode, planActivateBakeryShop} from "./activateBakeryShop";

/**
 * B1 ข้อ A — ร้านเดียวไม่มีวันหมดอายุ: tenant ของร้าน → ACTIVE ถึง 2099-12-31 แผน Reference ไม่มีวันจบทดลอง
 * ดู docs/feature/bakery/B1-skeleton-login-shop-settings.md
 *
 *   pnpm exec tsx prisma/activate-bakery-shop.ts --dry-run   # แสดงงานที่จะทำ ไม่เขียน
 *   pnpm exec tsx prisma/activate-bakery-shop.ts             # เขียนแล้วอ่านกลับยืนยัน
 *   ... --dry-run --expect-none                               # ตรวจหลัง apply: ยังมีงานค้าง = exit 1
 *   ปกติรันผ่าน make activate-bakery-shop ENV=<env> [APPLY=1] (docs/feature/ops/data-script-runner.md)
 *
 * - guard: ต้องมี tenant ที่ยังไม่ถูกลบตัวเดียว และมีแผน Reference — ไม่งั้นไม่เขียนอะไร exit 1
 * - idempotent: ACTIVE ถึง 2099 แล้ว = ไม่ทำอะไร
 * - พิมพ์แค่ id/สถานะ/วันที่ (ชื่อ tenant ไม่พิมพ์)
 */
const dryRun = process.argv.includes("--dry-run");
const expectNone = process.argv.includes("--expect-none");

async function readState(): Promise<ActivateShopState> {
    const [tenants, referencePlan] = await Promise.all([
        prisma.tenant.findMany({
            where: {deletedAt: null},
            select: {id: true, status: true, planId: true, trialEndsAt: true, currentPeriodEnd: true},
        }),
        prisma.plan.findFirst({where: {id: ACTIVATE_TARGET.planId, deletedAt: null}, select: {id: true}}),
    ]);
    return {tenants, referencePlanExists: referencePlan !== null};
}

function report(work: ActivateWork, state: ActivateShopState) {
    if (work.kind === "blocked") {
        const reason = {
            "no-tenant": "ไม่พบ tenant — สมัคร/สร้างร้านก่อน",
            "multiple-tenants": `พบ tenant ${work.tenantCount} ตัว — สคริปต์นี้ใช้กับฐานที่มีร้านเดียวเท่านั้น (ไม่เดาว่าตัวไหนคือร้าน)`,
            "reference-plan-missing": "ไม่พบแผน Reference — รัน seed หลักก่อน",
        }[work.reason];
        console.log(`หยุด ไม่เขียนอะไร: ${reason}`);
        return;
    }
    if (work.kind === "none") {
        console.log(`tenant ${work.tenantId}: ACTIVE ถึง 2099-12-31 แผน Reference แล้ว — ไม่มีอะไรเปลี่ยน`);
        return;
    }
    const tenant = state.tenants[0];
    for (const field of work.fields) {
        const from = tenant[field];
        const to = ACTIVATE_TARGET[field];
        const show = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value));
        console.log(`tenant ${work.tenantId}: ${field} ${show(from)} -> ${show(to)}`);
    }
}

async function main() {
    console.log(dryRun ? "DRY RUN — ไม่เขียนข้อมูล" : "รันจริง");
    const state = await readState();
    const work = planActivateBakeryShop(state);
    report(work, state);

    if (dryRun || work.kind !== "update") {
        process.exitCode = activateBakeryShopExitCode(work, {expectNone: dryRun && expectNone});
        return;
    }

    // เขียนเฉพาะเมื่อยังเป็น tenant เดียวกันและยังไม่ถูกลบ (กันแถวเปลี่ยนระหว่างอ่านกับเขียน)
    const updated = await prisma.tenant.updateMany({
        where: {id: work.tenantId, deletedAt: null},
        data: {...ACTIVATE_TARGET},
    });
    const after = planActivateBakeryShop(await readState());
    if (updated.count !== 1 || after.kind !== "none") {
        console.error("หลังเขียนแล้วยังไม่ตรง — ตรวจฐานอีกครั้ง");
        process.exitCode = 1;
        return;
    }
    console.log(`เขียนแล้ว — tenant ${work.tenantId} ACTIVE ถึง 2099-12-31 แผน Reference`);
}

main()
    .catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
