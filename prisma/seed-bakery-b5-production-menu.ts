import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";
import {
    B5_FEATURE_KEY,
    B5_MENU_URL,
    BakeryB5State,
    BakeryB5Work,
    bakeryB5ExitCode,
    bakeryB5Pending,
    bakeryB5Target,
    planBakeryB5ProductionMenuSeed,
} from "./bakeryB5ProductionMenuSeed";

/**
 * B5 — เพิ่มชุดเมนู/สิทธิ์ "ทำ" (production_management · view_production · เมนูระดับบนสุด "/production") ให้ฐานที่ seed ไปแล้ว — ค่ามาจาก
 * prisma/seedCatalog.ts ตัวเดียวกับ fresh seed ดู docs/feature/bakery/B5-production-tab.md · CLAUDE.md "Dynamic Menu" ข้อ 8
 *
 *   pnpm exec tsx prisma/seed-bakery-b5-production-menu.ts --dry-run   # แสดงงานที่จะทำ ไม่เขียน
 *   pnpm exec tsx prisma/seed-bakery-b5-production-menu.ts             # เขียนเฉพาะที่ขาด แล้วอ่านกลับยืนยัน
 *   ... --dry-run --expect-none                                         # ตรวจหลัง apply: ยังมีงานค้าง = exit 1
 *   หรือผ่าน make seed-bakery-b5-production-menu ENV=<env> [APPLY=1] (docs/feature/ops/data-script-runner.md)
 *
 * - idempotent: แถวที่มีแล้วข้าม · แถวที่ถูก soft delete กู้คืน · รันซ้ำได้
 * - Feature → PlanFeature (ทุกแผนที่ไม่ถูกลบใน DB) → Permission view_production → RolePermission (OWNER · SUPER_ADMIN ตามกติกาเดิม ·
 *   OPERATOR ไม่ได้) → Menu ระดับบนสุด "/production" (number 0.5 — ถัดจากกรอกออเดอร์) — ทั้งหมดใน $transaction เดียว
 * - รันก่อนเปิดแอปหลัง deploy B5 — ไม่งั้นไม่มีเมนู "ทำ" และเปิด /production ถูกพาไปหน้าตั้งค่า
 */
const dryRun = process.argv.includes("--dry-run");
const expectNone = process.argv.includes("--expect-none");
const target = bakeryB5Target();
const permissionKeys = target.permissions.map((row) => row.key);

async function readState(): Promise<BakeryB5State> {
    const [plans, feature, planFeatures, permissions, rolePermissions, menus] = await Promise.all([
        prisma.plan.findMany({where: {deletedAt: null}, select: {id: true}}),
        prisma.feature.findUnique({where: {key: B5_FEATURE_KEY}, select: {deletedAt: true}}),
        prisma.planFeature.findMany({where: {featureKey: B5_FEATURE_KEY}, select: {planId: true, deletedAt: true}}),
        prisma.permission.findMany({where: {key: {in: permissionKeys}}, select: {key: true, deletedAt: true}}),
        prisma.rolePermission.findMany({where: {permissionKey: {in: permissionKeys}}, select: {roleId: true, permissionKey: true, deletedAt: true}}),
        // แถวที่ยังไม่ลบมาก่อน (กู้คืนเฉพาะเมื่อไม่มีแถวที่ใช้อยู่)
        prisma.menu.findMany({
            where: {url: B5_MENU_URL, parentId: null},
            orderBy: {deletedAt: {sort: 'desc', nulls: 'first'}},
            select: {deletedAt: true},
        }),
    ]);
    const menu = menus[0];
    return {
        planIds: plans.map((row) => row.id),
        feature: feature ? {deleted: feature.deletedAt !== null} : null,
        planFeatures: planFeatures.map((row) => ({planId: row.planId, deleted: row.deletedAt !== null})),
        permissions: permissions.map((row) => ({key: row.key, deleted: row.deletedAt !== null})),
        rolePermissions: rolePermissions.map((row) => ({roleId: row.roleId, permissionKey: row.permissionKey, deleted: row.deletedAt !== null})),
        menu: menu ? {deleted: menu.deletedAt !== null} : null,
    };
}

const label = (action: string) => (action === "create" ? "สร้าง" : "กู้คืน");

function report(work: BakeryB5Work) {
    if (work.feature) console.log(`feature ${B5_FEATURE_KEY}: ${label(work.feature)}`);
    for (const {planId, action} of work.planFeatures) console.log(`planFeature ${planId}/${B5_FEATURE_KEY}: ${label(action)}`);
    for (const {key, action} of work.permissions) console.log(`permission ${key}: ${label(action)}`);
    for (const {roleId, permissionKey, action} of work.rolePermissions) console.log(`rolePermission ${roleId}/${permissionKey}: ${label(action)}`);
    if (work.menu) console.log(`menu ${B5_MENU_URL} (ทำ): ${label(work.menu)}`);
    if (!bakeryB5Pending(work)) console.log("ไม่มีอะไรเปลี่ยน — ชุดเมนูทำครบแล้ว");
}

async function apply(work: BakeryB5Work) {
    // loop bound = แผน · 1 permission · role ของร้าน — ค่าคงที่เล็ก upsert ทีละแถวใน $transaction เดียว
    await prisma.$transaction(async (tx) => {
        const {key, ...featureData} = target.feature;
        const permissions = new Map(target.permissions.map((row) => [row.key, row]));
        if (work.feature) {
            await tx.feature.upsert({where: {key}, update: {deletedAt: null}, create: {key, ...featureData}});
        }
        for (const {planId} of work.planFeatures) {
            await tx.planFeature.upsert({
                where: {planId_featureKey: {planId, featureKey: key}},
                update: {deletedAt: null},
                create: {planId, featureKey: key},
            });
        }
        for (const {key: permissionKey} of work.permissions) {
            await tx.permission.upsert({where: {key: permissionKey}, update: {deletedAt: null}, create: permissions.get(permissionKey)!});
        }
        for (const {roleId, permissionKey} of work.rolePermissions) {
            await tx.rolePermission.upsert({
                where: {roleId_permissionKey: {roleId, permissionKey}},
                update: {deletedAt: null},
                create: {roleId, permissionKey},
            });
        }
        if (work.menu === "create") {
            await tx.menu.create({data: target.menu});
        } else if (work.menu === "restore") {
            const deleted = await tx.menu.findFirst({where: {url: B5_MENU_URL, parentId: null}, orderBy: {deletedAt: "desc"}, select: {id: true}});
            await tx.menu.update({where: {id: deleted!.id}, data: {deletedAt: null}});
        }
    });
}

async function main() {
    console.log(dryRun ? "DRY RUN — ไม่เขียนข้อมูล" : "รันจริง");
    const work = planBakeryB5ProductionMenuSeed(await readState(), target);
    report(work);

    if (dryRun) {
        process.exitCode = bakeryB5ExitCode(work, {expectNone});
        return;
    }
    if (!bakeryB5Pending(work)) return;

    await apply(work);
    const after = planBakeryB5ProductionMenuSeed(await readState(), target);
    if (bakeryB5Pending(after)) {
        console.error("ยังมีแถวที่ขาดหลังเขียน");
        process.exitCode = 1;
        return;
    }
    console.log("เขียนแล้ว — ชุดเมนูทำครบ");
}

main()
    .catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
