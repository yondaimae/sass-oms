import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";
import {
    B2_PRODUCT_FEATURE_KEY,
    B2_PRODUCT_MENU_URL,
    BakeryB2State,
    BakeryB2Work,
    SETTING_MENU_URL,
    bakeryB2ExitCode,
    bakeryB2Pending,
    bakeryB2Target,
    planBakeryB2ProductsMenuSeed,
} from "./bakeryB2ProductsMenuSeed";

/**
 * B2 — เพิ่มชุดเมนู/สิทธิ์ "สินค้าและตัวเลือก" (product_management) ให้ฐานที่ seed ไปแล้ว — ค่ามาจาก prisma/seedCatalog.ts
 * ตัวเดียวกับ fresh seed ดู docs/feature/bakery/B2-products-attributes.md (มติข้อ 6) · CLAUDE.md "Dynamic Menu" ข้อ 8
 *
 *   pnpm exec tsx prisma/seed-bakery-b2-products-menu.ts --dry-run   # แสดงงานที่จะทำ ไม่เขียน
 *   pnpm exec tsx prisma/seed-bakery-b2-products-menu.ts             # เขียนเฉพาะที่ขาด แล้วอ่านกลับยืนยัน
 *   ... --dry-run --expect-none                                       # ตรวจหลัง apply: ยังมีงานค้าง = exit 1
 *   หรือผ่าน make seed-bakery-b2-products-menu ENV=<env> [APPLY=1] (docs/feature/ops/data-script-runner.md)
 *
 * - idempotent: แถวที่มีแล้วข้าม · แถวที่ถูก soft delete กู้คืน · รันซ้ำได้
 * - Feature → PlanFeature (ทุกแผนที่ไม่ถูกลบใน DB) → Permission view/add/change/delete_product → RolePermission (OWNER · SUPER_ADMIN ตามกติกาเดิม
 *   · OPERATOR ไม่ได้) → Menu ใต้ "ตั้งค่าร้าน" — ใน $transaction เดียว
 * - ไม่มีเมนู "ตั้งค่าร้าน" (/settings) → ไม่เขียนอะไร exit 1 (รัน seed หลักก่อน)
 */
const dryRun = process.argv.includes("--dry-run");
const expectNone = process.argv.includes("--expect-none");
const target = bakeryB2Target();
const permissionKeys = target.permissions.map((row) => row.key);

async function readState(): Promise<BakeryB2State> {
    const [plans, feature, planFeatures, permissions, rolePermissions, settingMenu, productMenu] = await Promise.all([
        prisma.plan.findMany({where: {deletedAt: null}, select: {id: true}}),
        prisma.feature.findUnique({where: {key: B2_PRODUCT_FEATURE_KEY}, select: {deletedAt: true}}),
        prisma.planFeature.findMany({where: {featureKey: B2_PRODUCT_FEATURE_KEY}, select: {planId: true, deletedAt: true}}),
        prisma.permission.findMany({where: {key: {in: permissionKeys}}, select: {key: true, deletedAt: true}}),
        prisma.rolePermission.findMany({where: {permissionKey: {in: permissionKeys}}, select: {roleId: true, permissionKey: true, deletedAt: true}}),
        prisma.menu.findFirst({where: {url: SETTING_MENU_URL, parentId: null, deletedAt: null}, select: {id: true}}),
        // แถวที่ยังไม่ลบมาก่อน (กู้คืนเฉพาะเมื่อไม่มีแถวที่ใช้อยู่)
        prisma.menu.findFirst({where: {url: B2_PRODUCT_MENU_URL}, orderBy: {deletedAt: {sort: 'desc', nulls: 'first'}}, select: {id: true, deletedAt: true}}),
    ]);
    return {
        planIds: plans.map((row) => row.id),
        feature: feature ? {deleted: feature.deletedAt !== null} : null,
        planFeatures: planFeatures.map((row) => ({planId: row.planId, deleted: row.deletedAt !== null})),
        permissions: permissions.map((row) => ({key: row.key, deleted: row.deletedAt !== null})),
        rolePermissions: rolePermissions.map((row) => ({roleId: row.roleId, permissionKey: row.permissionKey, deleted: row.deletedAt !== null})),
        settingMenuId: settingMenu?.id ?? null,
        productMenu: productMenu ? {deleted: productMenu.deletedAt !== null} : null,
    };
}

const label = (action: string) => (action === "create" ? "สร้าง" : "กู้คืน");

function report(work: BakeryB2Work) {
    if (work.feature) console.log(`feature ${B2_PRODUCT_FEATURE_KEY}: ${label(work.feature)}`);
    for (const {planId, action} of work.planFeatures) console.log(`planFeature ${planId}/${B2_PRODUCT_FEATURE_KEY}: ${label(action)}`);
    for (const {key, action} of work.permissions) console.log(`permission ${key}: ${label(action)}`);
    for (const {roleId, permissionKey, action} of work.rolePermissions) console.log(`rolePermission ${roleId}/${permissionKey}: ${label(action)}`);
    if (work.menu) console.log(`menu ${B2_PRODUCT_MENU_URL}: ${label(work.menu)}`);
    if (work.missingSettingMenu) console.log(`menu ${SETTING_MENU_URL}: ไม่พบ — รัน seed หลักก่อน (หยุด ไม่เขียนอะไร)`);
    if (!bakeryB2Pending(work) && !work.missingSettingMenu) console.log("ไม่มีอะไรเปลี่ยน — ชุดสินค้าและตัวเลือกครบแล้ว");
}

async function apply(work: BakeryB2Work, settingMenuId: string) {
    // loop bound = แผน × 1 feature · 4 permission · role ของร้าน (ค่าคงที่เล็ก) — upsert ทีละแถวใน $transaction เดียว
    const {key, ...featureData} = target.feature;
    const permissions = new Map(target.permissions.map((row) => [row.key, row]));
    await prisma.$transaction(async (tx) => {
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
            const row = permissions.get(permissionKey)!;
            await tx.permission.upsert({where: {key: permissionKey}, update: {deletedAt: null}, create: row});
        }
        for (const {roleId, permissionKey} of work.rolePermissions) {
            await tx.rolePermission.upsert({
                where: {roleId_permissionKey: {roleId, permissionKey}},
                update: {deletedAt: null},
                create: {roleId, permissionKey},
            });
        }
        if (work.menu === "create") {
            await tx.menu.create({data: {...target.menu, parentId: settingMenuId}});
        } else if (work.menu === "restore") {
            const deleted = await tx.menu.findFirst({where: {url: B2_PRODUCT_MENU_URL}, orderBy: {deletedAt: "desc"}, select: {id: true}});
            await tx.menu.update({where: {id: deleted!.id}, data: {deletedAt: null, parentId: settingMenuId}});
        }
    });
}

async function main() {
    console.log(dryRun ? "DRY RUN — ไม่เขียนข้อมูล" : "รันจริง");
    const state = await readState();
    const work = planBakeryB2ProductsMenuSeed(state, target);
    report(work);

    if (dryRun || work.missingSettingMenu) {
        process.exitCode = bakeryB2ExitCode(work, {expectNone: dryRun && expectNone});
        return;
    }
    if (!bakeryB2Pending(work)) return;

    await apply(work, state.settingMenuId!);
    const after = planBakeryB2ProductsMenuSeed(await readState(), target);
    if (bakeryB2Pending(after)) {
        console.error("ยังมีแถวที่ขาดหลังเขียน");
        process.exitCode = 1;
        return;
    }
    console.log("เขียนแล้ว — ชุดสินค้าและตัวเลือกครบ");
}

main()
    .catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
