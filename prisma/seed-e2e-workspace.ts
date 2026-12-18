// สคริปต์ seed แบบ idempotent + non-destructive สำหรับ workspace ของบัญชี E2E (`E2E_EMAIL` ใน .env) — ทำให้ workspace ผ่าน
// onboarding checklist ครบ 6 ข้อ เพื่อให้ `pnpm test:e2e` เข้าหน้าใน (protected) ได้จริง ดู
// docs/fix/e2e/onboarding-checklist-blocker.md
//
// - สร้างเฉพาะสิ่งที่ขาด ไม่ update แถวที่มีอยู่แล้ว (เช่น cutoffDay ของ billing config ที่ตั้งไว้เอง) — แก้เฉพาะชื่อ workspace
//   ที่ยังเป็น placeholder "Default" และ setupCompletedAt/tourCompletedAt ที่ยังเป็น null
// - แตะเฉพาะ workspace ของ E2E_EMAIL (membership เก่าสุดที่ไม่ถูกลบ เหมือน fallback ของ AuthorizeOrchestrator) และ workspace
//   "E2E Billing" ใน tenant เดียวกัน (สร้างให้ถ้ายังไม่มี — ของ billing E2E ดู docs/fix/e2e/b7-billing-e2e.md) และ "E2E Replicas"
//   (ของ prod-like E2E ดู docs/feature/ops/prodlike-e2e-release-gate.md)
//
// รัน: pnpm exec tsx prisma/seed-e2e-workspace.ts (checklist อ่านสดจาก DB — ไม่ต้อง restart `pnpm dev`)
import "dotenv/config";
import {prisma} from "@/server/share/libs/prisma";
import {encryptPII} from "@/server/share/libs/crypto/piiCipher";
import {
    E2E_BILLING_WORKSPACE_NAME,
    E2E_LEGACY_PAYMENT_METHOD_LABEL,
    E2E_PAYMENT_METHOD,
    E2E_REPLICAS_WORKSPACE_NAME,
} from "./e2eWorkspace.constants";

const PLACEHOLDER_WORKSPACE_NAME = "Default";
const E2E_ROOM_NAMES = ["E2E-101", "E2E-102", "E2E-103"];
const E2E_BILLING_ROOM_NAMES = ["E2E-B1", "E2E-B2"];
const E2E_REPLICAS_ROOM_NAMES = ["E2E-R1"];

async function main() {
    const email = process.env.E2E_EMAIL;
    if (!email) throw new Error("E2E_EMAIL must be set in .env");

    const profile = await prisma.profile.findUnique({where: {email}});
    if (!profile) throw new Error(`no profile for E2E_EMAIL="${email}"`);

    const platformAdmin = await prisma.platformAdmin.findUnique({where: {profileId: profile.id}});
    if (platformAdmin && !platformAdmin.deletedAt) {
        throw new Error("E2E_EMAIL is a platform admin — (protected) routes redirect to /admin, use a dorm owner account");
    }

    // ไม่ join workspace (Membership ไม่มี relation ไป WorkSpaces แล้วตั้งแต่ phase 2) — membership ของ workspace ที่ถูกลบถูก
    // soft-delete ตาม (cascade) จึงกรองด้วย deletedAt ของ membership แล้วอ่าน workspace แยก
    const membership = await prisma.membership.findFirst({
        where: {profileId: profile.id, deletedAt: null},
        orderBy: {createdAt: "asc"},
    });
    if (!membership) throw new Error(`no active workspace membership for E2E_EMAIL="${email}"`);
    const workSpaceId = membership.workspaceId;
    const workspace = await prisma.workSpaces.findFirst({where: {id: workSpaceId, deletedAt: null}});
    if (!workspace) throw new Error(`workspace ${workSpaceId} of E2E_EMAIL="${email}" is missing or deleted`);
    console.log(`workspace: ${workSpaceId} ("${workspace.name}")`);

    await seedWorkspace(workspace, E2E_ROOM_NAMES);

    // workspace เฉพาะของ billing E2E — spec reset (hard delete) ข้อมูลบิล/มิเตอร์ของ workspace นี้ก่อนรันทุกครั้ง จึงแยกจาก workspace
    // หลักที่ E2E อื่นใช้ ดู docs/fix/e2e/b7-billing-e2e.md
    const billingWorkspace = await ensureE2EWorkspace(profile.id, workspace.tenantId, E2E_BILLING_WORKSPACE_NAME);
    await seedWorkspace(billingWorkspace, E2E_BILLING_ROOM_NAMES);

    // workspace เฉพาะของ prod-like E2E (2 replica) — spec reset การตั้งค่าก่อนรันทุกครั้ง ดู docs/feature/ops/prodlike-e2e-release-gate.md
    const replicasWorkspace = await ensureE2EWorkspace(profile.id, workspace.tenantId, E2E_REPLICAS_WORKSPACE_NAME);
    await seedWorkspace(replicasWorkspace, E2E_REPLICAS_ROOM_NAMES);

    console.log("\ndone");
}

// F5 — seed เขียนตรงเข้า DB ข้าม repository จึงต้องเข้ารหัสเองเหมือนที่ repository ทำ ดู docs/fix/security/encrypt-remaining-pii-f5.md
const encryptedPaymentMethod = () => ({
    ...E2E_PAYMENT_METHOD,
    accountName: encryptPII(E2E_PAYMENT_METHOD.accountName),
    accountNumber: encryptPII(E2E_PAYMENT_METHOD.accountNumber),
    qrPayload: encryptPII(E2E_PAYMENT_METHOD.qrPayload),
});

type SeedWorkspace = { id: string; name: string; tenantId: string; setupCompletedAt: Date | null; tourCompletedAt: Date | null };

// ทำ workspace ให้ผ่าน onboarding checklist ครบ — สร้างเฉพาะสิ่งที่ขาด ไม่แก้แถวที่มีอยู่แล้ว
async function seedWorkspace(workspace: SeedWorkspace, roomNames: string[]) {
    const workSpaceId = workspace.id;
    const tenantId = workspace.tenantId;
    console.log(`\n[${workspace.name}] ${workSpaceId}`);

    // 1) workspace profile + setup/tour — tour ต้องปิดด้วย ไม่งั้น overlay ของ tour บังการคลิกใน spec
    const now = new Date();
    const workspaceUpdate = {
        ...(workspace.name === PLACEHOLDER_WORKSPACE_NAME && {name: "E2E Dorm"}),
        ...(workspace.setupCompletedAt === null && {setupCompletedAt: now}),
        ...(workspace.tourCompletedAt === null && {tourCompletedAt: now}),
    };
    if (Object.keys(workspaceUpdate).length > 0) {
        await prisma.workSpaces.update({where: {id: workSpaceId}, data: workspaceUpdate});
        console.log(`workspace: updated ${Object.keys(workspaceUpdate).join(", ")}`);
    } else {
        console.log("workspace: unchanged");
    }

    // 2) payment method — ข้อมูลต้องผ่านกติกาของแอป (E2E_PAYMENT_METHOD) และซ่อมแถว PromptPay ไม่มีรูปที่ seed เคยสร้าง
    // ดู docs/fix/logger/digest-noise-not-signed-in-and-e2e-payment.md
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

    // 3) common expense
    if (await prisma.commonExpense.count({where: {workSpaceId, deletedAt: null}}) === 0) {
        await prisma.commonExpense.create({
            data: {workSpaceId, name: "E2E ค่าส่วนกลาง", amount: 100, method: "FIXED"},
        });
        console.log("commonExpense: created");
    } else {
        console.log("commonExpense: exists");
    }

    // 4) utility settings — ต้องมีทั้งน้ำและไฟที่ active (หน้า meter ใช้ราคาต่อหน่วยของทั้งสอง)
    for (const [type, unitPrice] of [["ELECTRIC", 8], ["WATER", 20]] as const) {
        // นับทุกแถวที่ยังไม่ลบ (ปิดใช้งานก็นับ) — ประเภทละ chain เดียว (unique index UtilitySetting_one_chain_key)
        // ดู docs/fix/billing/rate-change-flow.md
        const exists = await prisma.utilitySetting.count({where: {workSpaceId, type, deletedAt: null}});
        if (exists === 0) {
            await prisma.utilitySetting.create({data: {workSpaceId, type, unitPrice}});
            console.log(`utilitySetting ${type}: created`);
        } else {
            console.log(`utilitySetting ${type}: exists`);
        }
    }

    // 5) billing config — cutoffDay 1 = บันทึกมิเตอร์ได้ทุกวัน; ถ้ามีอยู่แล้วไม่แก้ (non-destructive)
    const billingConfig = await prisma.billingConfig.findFirst({where: {workspaceId: workSpaceId, deletedAt: null}});
    if (!billingConfig) {
        await prisma.billingConfig.create({data: {workspaceId: workSpaceId, cutoffDay: 1}});
        console.log("billingConfig: created (cutoffDay 1)");
    } else {
        console.log(`billingConfig: exists (cutoffDay ${billingConfig.cutoffDay}, unchanged)`);
    }

    // 6) rooms — อย่างน้อยเท่าจำนวนชื่อที่ส่งมา ให้ตารางของหน้า meter มีแถวเสมอ
    const roomCount = await prisma.room.count({where: {workSpaceId, deletedAt: null}});
    if (roomCount < roomNames.length) {
        const existingNames = new Set((await prisma.room.findMany({
            where: {workSpaceId, deletedAt: null, name: {in: roomNames}},
            select: {name: true},
        })).map((room) => room.name));
        const toCreate = roomNames.filter((name) => !existingNames.has(name)).slice(0, roomNames.length - roomCount);
        await prisma.room.createMany({
            // tenantId ของ workspace (denormalize ลง Room ตั้งแต่ phase 2)
            data: toCreate.map((name) => ({workSpaceId, tenantId, name, baseRent: 3000, roomTypeId: 0})),
        });
        console.log(`room: created ${toCreate.join(", ")}`);
    } else {
        console.log(`room: exists (${roomCount} rooms)`);
    }
}

// สร้าง workspace ทดสอบ (E2E Billing / E2E Replicas) + membership OWNER ของบัญชี E2E ใน tenant เดียวกัน ถ้ายังไม่มี — เขียน DB ตรง
// จึงไม่ผ่าน limit จำนวน workspace ของแผน (dev เท่านั้น)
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
