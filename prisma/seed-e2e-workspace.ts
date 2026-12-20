// สคริปต์ seed แบบ idempotent + non-destructive สำหรับ workspace ของบัญชี E2E (`E2E_EMAIL` ใน .env) — ทำให้ร้านผ่าน onboarding checklist
// ของร้านขนม (ข้อมูลร้าน) เพื่อให้ `pnpm test:e2e` เข้าหน้าใน (protected) ได้จริง ดู docs/fix/e2e/onboarding-checklist-blocker.md
// S2b — เขียนใหม่สำหรับร้านขนม: ไม่สร้างห้อง/ค่าน้ำไฟ/ค่าส่วนกลาง/รอบบิล และไม่มี workspace "E2E Billing" แล้ว
// (docs/feature/bakery/S2b-schema-baseline-seed.md)
//
// - สร้างเฉพาะสิ่งที่ขาด ไม่ update แถวที่มีอยู่แล้ว — แก้เฉพาะชื่อร้านที่ยังเป็น placeholder "Default" และ setupCompletedAt/tourCompletedAt
//   ที่ยังเป็น null
// - แตะเฉพาะ workspace ของ E2E_EMAIL (membership เก่าสุดที่ไม่ถูกลบ เหมือน fallback ของ AuthorizeOrchestrator) และ workspace ทดสอบใน tenant
//   เดียวกัน: "E2E Second Shop" (ร้านที่ 2 สำหรับสลับร้าน) และ "E2E Replicas" (prod-like E2E ดู docs/feature/ops/prodlike-e2e-release-gate.md)
//
// รัน: pnpm exec tsx prisma/seed-e2e-workspace.ts (checklist อ่านสดจาก DB — ไม่ต้อง restart `pnpm dev`)
import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";
import {encryptPII} from "@/server/share/libs/crypto/piiCipher";
import {
    E2E_LEGACY_PAYMENT_METHOD_LABEL,
    E2E_MAIN_WORKSPACE_NAME,
    E2E_PAYMENT_METHOD,
    E2E_PACK_TYPE_BALL_COUNT, E2E_PACK_TYPE_NAME, E2E_PRESET_NAME, E2E_PRODUCT_NAME,
    E2E_REPLICAS_WORKSPACE_NAME,
    E2E_SECOND_WORKSPACE_NAME,
} from "./e2eWorkspace.constants";

const PLACEHOLDER_WORKSPACE_NAME = "Default";

async function main() {
    const email = process.env.E2E_EMAIL;
    if (!email) throw new Error("E2E_EMAIL must be set in .env");

    const profile = await prisma.profile.findUnique({where: {email}});
    if (!profile) throw new Error(`no profile for E2E_EMAIL="${email}"`);

    const platformAdmin = await prisma.platformAdmin.findUnique({where: {profileId: profile.id}});
    if (platformAdmin && !platformAdmin.deletedAt) {
        throw new Error("E2E_EMAIL is a platform admin — (protected) routes redirect to /admin, use a shop owner account");
    }

    // ไม่ join workspace (Membership ไม่มี relation ไป WorkSpaces) — membership ของ workspace ที่ถูกลบถูก soft-delete ตาม
    // จึงกรองด้วย deletedAt ของ membership แล้วอ่าน workspace แยก
    const membership = await prisma.membership.findFirst({
        where: {profileId: profile.id, deletedAt: null},
        orderBy: {createdAt: "asc"},
    });
    if (!membership) throw new Error(`no active workspace membership for E2E_EMAIL="${email}"`);
    const workSpaceId = membership.workspaceId;
    const workspace = await prisma.workSpaces.findFirst({where: {id: workSpaceId, deletedAt: null}});
    if (!workspace) throw new Error(`workspace ${workSpaceId} of E2E_EMAIL="${email}" is missing or deleted`);
    console.log(`workspace: ${workSpaceId} ("${workspace.name}")`);

    await seedWorkspace(workspace);
    // ช่องทางชำระของร้านหลัก — e2e/settings/mobileListRows.e2e-spec.ts อ่านรายการนี้ (ไม่ใช่ขั้นบังคับของ checklist)
    await seedPaymentMethod(workSpaceId);

    const secondWorkspace = await ensureE2EWorkspace(profile.id, workspace.tenantId, E2E_SECOND_WORKSPACE_NAME);
    await seedWorkspace(secondWorkspace);

    const replicasWorkspace = await ensureE2EWorkspace(profile.id, workspace.tenantId, E2E_REPLICAS_WORKSPACE_NAME);
    await seedWorkspace(replicasWorkspace);

    console.log("\ndone");
}

type SeedWorkspace = { id: string; name: string; tenantId: string; setupCompletedAt: Date | null; tourCompletedAt: Date | null };

// ทำร้านให้ผ่าน checklist (ชื่อร้านไม่ใช่ placeholder) + ปิด tour (overlay ของ tour บังการคลิกใน spec) — ไม่แก้ค่าที่ตั้งไว้แล้ว
async function seedWorkspace(workspace: SeedWorkspace) {
    console.log(`\n[${workspace.name}] ${workspace.id}`);
    const now = new Date();
    const workspaceUpdate = {
        ...(workspace.name === PLACEHOLDER_WORKSPACE_NAME && {name: E2E_MAIN_WORKSPACE_NAME}),
        ...(workspace.setupCompletedAt === null && {setupCompletedAt: now}),
        ...(workspace.tourCompletedAt === null && {tourCompletedAt: now}),
    };
    if (Object.keys(workspaceUpdate).length > 0) {
        await prisma.workSpaces.update({where: {id: workspace.id}, data: workspaceUpdate});
        console.log(`workspace: updated ${Object.keys(workspaceUpdate).join(", ")}`);
    } else {
        console.log("workspace: unchanged");
    }
    await seedProduct(workspace.id);
    await seedPackType(workspace.id);
    await seedPreset(workspace.id);
}

// B2 — checklist บังคับ "มีแป้งที่เปิดอยู่อย่างน้อย 1 อย่าง" (hasProduct) — ไม่มี = ทุกหน้านอก /settings ถูกพาไปตั้งค่า (global-setup ต้องเปิด /users ได้)
// idempotent: มีแป้งที่เปิดอยู่แล้วไม่สร้างเพิ่ม ดู docs/feature/bakery/B2-products-attributes.md
async function seedProduct(workSpaceId: string) {
    if (await prisma.product.count({where: {workSpaceId, isActive: true, deletedAt: null}}) > 0) {
        console.log("product: exists");
        return;
    }
    await prisma.product.create({data: {workSpaceId, name: E2E_PRODUCT_NAME, sortOrder: 0}});
    console.log("product: created");
}

// B3 — checklist บังคับ "มีแพ็กที่เปิดอยู่อย่างน้อย 1 แบบ" (hasPackType) — เหตุผลเดียวกับ seedProduct · idempotent
// ดู docs/feature/bakery/B3-pack-types-presets.md
async function seedPackType(workSpaceId: string) {
    if (await prisma.packType.count({where: {workSpaceId, isActive: true, deletedAt: null}}) > 0) {
        console.log("packType: exists");
        return;
    }
    await prisma.packType.create({data: {workSpaceId, name: E2E_PACK_TYPE_NAME, ballCount: E2E_PACK_TYPE_BALL_COUNT, sortOrder: 0}});
    console.log("packType: created");
}

// B4 — สูตร "E2E สูตร" = E2E แป้ง × ขนาดแพ็ก ใน E2E ถุง (ใช้ได้: ยอดเท่าขนาดแพ็ก · แป้งไม่มีไส้) — e2e กรอกออเดอร์เลือกสูตรนี้
// idempotent: มีสูตรชื่อนี้ (ไม่ถูกลบ) แล้วไม่สร้างซ้ำ · ไม่มีแป้ง/แพ็กชื่อ E2E (ร้านใช้ของตัวเองอยู่แล้ว) = ข้าม ไม่แตะของเดิม
// ดู docs/feature/bakery/B4-order-entry.md
async function seedPreset(workSpaceId: string) {
    if (await prisma.preset.count({where: {workSpaceId, name: E2E_PRESET_NAME, deletedAt: null}}) > 0) {
        console.log("preset: exists");
        return;
    }
    const [product, packType] = await Promise.all([
        prisma.product.findFirst({where: {workSpaceId, name: E2E_PRODUCT_NAME, isActive: true, deletedAt: null}}),
        prisma.packType.findFirst({where: {workSpaceId, name: E2E_PACK_TYPE_NAME, isActive: true, deletedAt: null}}),
    ]);
    if (!product || !packType) {
        console.log(`preset: skipped (no active "${E2E_PRODUCT_NAME}" / "${E2E_PACK_TYPE_NAME}")`);
        return;
    }
    await prisma.preset.create({
        data: {
            workSpaceId, name: E2E_PRESET_NAME, packTypeId: packType.id, sortOrder: 0,
            items: {create: [{workSpaceId, productId: product.id, ballCount: packType.ballCount, sortOrder: 0}]},
        },
    });
    console.log("preset: created");
}

// F5 — seed เขียนตรงเข้า DB ข้าม repository จึงต้องเข้ารหัสเองเหมือนที่ repository ทำ ดู docs/fix/security/encrypt-remaining-pii-f5.md
const encryptedPaymentMethod = () => ({
    ...E2E_PAYMENT_METHOD,
    accountName: encryptPII(E2E_PAYMENT_METHOD.accountName),
    accountNumber: encryptPII(E2E_PAYMENT_METHOD.accountNumber),
    qrPayload: encryptPII(E2E_PAYMENT_METHOD.qrPayload),
});

// ข้อมูลต้องผ่านกติกาของแอป (E2E_PAYMENT_METHOD) และซ่อมแถว PromptPay ไม่มีรูปที่ seed เคยสร้าง
// ดู docs/fix/logger/digest-noise-not-signed-in-and-e2e-payment.md
async function seedPaymentMethod(workSpaceId: string) {
    const repaired = await prisma.paymentMethod.updateMany({
        where: {workSpaceId, label: E2E_LEGACY_PAYMENT_METHOD_LABEL, type: "PROMPTPAY_QR", qrImagePath: null},
        data: {...encryptedPaymentMethod(), promptPayId: null},
    });
    if (repaired.count > 0) {
        console.log(`paymentMethod: repaired ${repaired.count} invalid row(s)`);
    } else if (await prisma.paymentMethod.count({where: {workSpaceId, deletedAt: null}}) === 0) {
        await prisma.paymentMethod.create({data: {workSpaceId, ...encryptedPaymentMethod()}});
        console.log("paymentMethod: created");
    } else {
        console.log("paymentMethod: exists");
    }
}

// สร้าง workspace ทดสอบ + membership OWNER ของบัญชี E2E ใน tenant เดียวกัน ถ้ายังไม่มี — เขียน DB ตรงจึงไม่ผ่าน limit จำนวน workspace
// ของแผน (dev เท่านั้น)
async function ensureE2EWorkspace(profileId: string, tenantId: string, name: string): Promise<SeedWorkspace> {
    const existing = await prisma.workSpaces.findFirst({
        where: {tenantId, name, deletedAt: null},
        orderBy: {createdAt: "asc"},
    });
    const workspace = existing ?? await prisma.workSpaces.create({data: {tenantId, name}});
    console.log(`\n${name} workspace: ${existing ? "exists" : "created"}`);

    const membership = await prisma.membership.findFirst({where: {profileId, workspaceId: workspace.id, deletedAt: null}});
    if (!membership) {
        const ownerRole = await prisma.role.findFirst({where: {name: "OWNER", deletedAt: null}});
        if (!ownerRole) throw new Error("role OWNER is missing — run the main seed first");
        await prisma.membership.create({data: {profileId, workspaceId: workspace.id, tenantId, roleId: ownerRole.id}});
        console.log(`${name} membership: created (OWNER)`);
    } else {
        console.log(`${name} membership: exists`);
    }
    return workspace;
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
