import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";
import {SETTING_MENU_URL} from "./bakeryB2ProductsMenuSeed";
import {
    B3_UNITS,
    BakeryB3State,
    BakeryB3Work,
    bakeryB3ExitCode,
    bakeryB3Pending,
    bakeryB3Targets,
    planBakeryB3PacksPresetsMenuSeed,
} from "./bakeryB3PacksPresetsMenuSeed";

/**
 * B3 — เพิ่มชุดเมนู/สิทธิ์ "แพ็ก" (pack_type_management) + "สูตร" (preset_management) ให้ฐานที่ seed ไปแล้ว — ค่ามาจาก
 * prisma/seedCatalog.ts ตัวเดียวกับ fresh seed ดู docs/feature/bakery/B3-pack-types-presets.md · CLAUDE.md "Dynamic Menu" ข้อ 8
 *
 *   pnpm exec tsx prisma/seed-bakery-b3-packs-presets-menu.ts --dry-run   # แสดงงานที่จะทำ ไม่เขียน
 *   pnpm exec tsx prisma/seed-bakery-b3-packs-presets-menu.ts             # เขียนเฉพาะที่ขาด แล้วอ่านกลับยืนยัน
 *   ... --dry-run --expect-none                                            # ตรวจหลัง apply: ยังมีงานค้าง = exit 1
 *   หรือผ่าน make seed-bakery-b3-packs-presets-menu ENV=<env> [APPLY=1] (docs/feature/ops/data-script-runner.md)
 *
 * - idempotent: แถวที่มีแล้วข้าม · แถวที่ถูก soft delete กู้คืน · รันซ้ำได้
 * - ต่อ feature: Feature → PlanFeature (ทุกแผนที่ไม่ถูกลบใน DB) → Permission view/add/change/delete_<x> → RolePermission (OWNER · SUPER_ADMIN
 *   ตามกติกาเดิม · OPERATOR ไม่ได้) → Menu ใต้ "ตั้งค่าร้าน" — ทั้ง 2 feature ใน $transaction เดียว
 * - ไม่มีเมนู "ตั้งค่าร้าน" (/settings) → ไม่เขียนอะไร exit 1 (รัน seed หลักก่อน)
 * - ต้องรันก่อนเปิดแอปหลัง migrate — checklist บังคับ hasPackType แต่ OWNER ยังไม่มี view_pack_type = ติดหน้าตั้งค่า
 */
const dryRun = process.argv.includes("--dry-run");
const expectNone = process.argv.includes("--expect-none");
const targets = bakeryB3Targets();
const featureKeys = targets.map((target) => target.feature.key);
const permissionKeys = targets.flatMap((target) => target.permissions.map((row) => row.key));
const menuUrls = B3_UNITS.map((unit) => unit.menuUrl);

async function readState(): Promise<BakeryB3State> {
    const [plans, features, planFeatures, permissions, rolePermissions, settingMenu, menus] = await Promise.all([
        prisma.plan.findMany({where: {deletedAt: null}, select: {id: true}}),
        prisma.feature.findMany({where: {key: {in: featureKeys}}, select: {key: true, deletedAt: true}}),
        prisma.planFeature.findMany({where: {featureKey: {in: featureKeys}}, select: {planId: true, featureKey: true, deletedAt: true}}),
        prisma.permission.findMany({where: {key: {in: permissionKeys}}, select: {key: true, featureKey: true, deletedAt: true}}),
        prisma.rolePermission.findMany({where: {permissionKey: {in: permissionKeys}}, select: {roleId: true, permissionKey: true, deletedAt: true}}),
        prisma.menu.findFirst({where: {url: SETTING_MENU_URL, parentId: null, deletedAt: null}, select: {id: true}}),
        // แถวที่ยังไม่ลบมาก่อน (กู้คืนเฉพาะเมื่อไม่มีแถวที่ใช้อยู่)
        prisma.menu.findMany({where: {url: {in: menuUrls}}, orderBy: {deletedAt: {sort: 'desc', nulls: 'first'}}, select: {url: true, deletedAt: true}}),
    ]);
    const units: BakeryB3State['units'] = {};
    for (const target of targets) {
        const key = target.feature.key;
        const keys = target.permissions.map((row) => row.key);
        const feature = features.find((row) => row.key === key);
        const menuUrl = B3_UNITS.find((unit) => unit.featureKey === key)!.menuUrl;
        const menu = menus.find((row) => row.url === menuUrl); // แถวแรก = ยังไม่ลบ (ถ้ามี)
        units[key] = {
            feature: feature ? {deleted: feature.deletedAt !== null} : null,
            planFeatures: planFeatures.filter((row) => row.featureKey === key).map((row) => ({planId: row.planId, deleted: row.deletedAt !== null})),
            permissions: permissions.filter((row) => keys.includes(row.key)).map((row) => ({key: row.key, deleted: row.deletedAt !== null})),
            rolePermissions: rolePermissions.filter((row) => keys.includes(row.permissionKey))
                .map((row) => ({roleId: row.roleId, permissionKey: row.permissionKey, deleted: row.deletedAt !== null})),
            menu: menu ? {deleted: menu.deletedAt !== null} : null,
        };
    }
    return {planIds: plans.map((row) => row.id), settingMenuId: settingMenu?.id ?? null, units};
}

const label = (action: string) => (action === "create" ? "สร้าง" : "กู้คืน");

function report(work: BakeryB3Work) {
    for (const {featureKey, menuUrl, work: unit} of work.units) {
        if (unit.feature) console.log(`feature ${featureKey}: ${label(unit.feature)}`);
        for (const {planId, action} of unit.planFeatures) console.log(`planFeature ${planId}/${featureKey}: ${label(action)}`);
        for (const {key, action} of unit.permissions) console.log(`permission ${key}: ${label(action)}`);
        for (const {roleId, permissionKey, action} of unit.rolePermissions) console.log(`rolePermission ${roleId}/${permissionKey}: ${label(action)}`);
        if (unit.menu) console.log(`menu ${menuUrl}: ${label(unit.menu)}`);
    }
    if (work.missingSettingMenu) console.log(`menu ${SETTING_MENU_URL}: ไม่พบ — รัน seed หลักก่อน (หยุด ไม่เขียนอะไร)`);
    if (!bakeryB3Pending(work) && !work.missingSettingMenu) console.log("ไม่มีอะไรเปลี่ยน — ชุดแพ็กและสูตรครบแล้ว");
}

async function apply(work: BakeryB3Work, settingMenuId: string) {
    // loop bound = 2 feature × (แผน · 4 permission · role ของร้าน) — ค่าคงที่เล็ก upsert ทีละแถวใน $transaction เดียว
    await prisma.$transaction(async (tx) => {
        for (const {featureKey, menuUrl, work: unit} of work.units) {
            const target = targets.find((row) => row.feature.key === featureKey)!;
            const {key, ...featureData} = target.feature;
            const permissions = new Map(target.permissions.map((row) => [row.key, row]));
            if (unit.feature) {
                await tx.feature.upsert({where: {key}, update: {deletedAt: null}, create: {key, ...featureData}});
            }
            for (const {planId} of unit.planFeatures) {
                await tx.planFeature.upsert({
                    where: {planId_featureKey: {planId, featureKey: key}},
                    update: {deletedAt: null},
                    create: {planId, featureKey: key},
                });
            }
            for (const {key: permissionKey} of unit.permissions) {
                await tx.permission.upsert({where: {key: permissionKey}, update: {deletedAt: null}, create: permissions.get(permissionKey)!});
            }
            for (const {roleId, permissionKey} of unit.rolePermissions) {
                await tx.rolePermission.upsert({
                    where: {roleId_permissionKey: {roleId, permissionKey}},
                    update: {deletedAt: null},
                    create: {roleId, permissionKey},
                });
            }
            if (unit.menu === "create") {
                await tx.menu.create({data: {...target.menu, parentId: settingMenuId}});
            } else if (unit.menu === "restore") {
                const deleted = await tx.menu.findFirst({where: {url: menuUrl}, orderBy: {deletedAt: "desc"}, select: {id: true}});
                await tx.menu.update({where: {id: deleted!.id}, data: {deletedAt: null, parentId: settingMenuId}});
            }
        }
    });
}

async function main() {
    console.log(dryRun ? "DRY RUN — ไม่เขียนข้อมูล" : "รันจริง");
    const state = await readState();
    const work = planBakeryB3PacksPresetsMenuSeed(state, targets);
    report(work);

    if (dryRun || work.missingSettingMenu) {
        process.exitCode = bakeryB3ExitCode(work, {expectNone: dryRun && expectNone});
        return;
    }
    if (!bakeryB3Pending(work)) return;

    await apply(work, state.settingMenuId!);
    const after = planBakeryB3PacksPresetsMenuSeed(await readState(), targets);
    if (bakeryB3Pending(after)) {
        console.error("ยังมีแถวที่ขาดหลังเขียน");
        process.exitCode = 1;
        return;
    }
    console.log("เขียนแล้ว — ชุดแพ็กและสูตรครบ");
}

main()
    .catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
