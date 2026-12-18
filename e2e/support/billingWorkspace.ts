import {prisma} from "@/server/share/libs/prisma";
import {assertResettableBillingWorkspace, E2E_BILLING_WORKSPACE_NAME} from "./billingWorkspaceGuard";

// ข้อมูลตั้งต้นของ workspace "E2E Billing" — reset ตั้งค่ากลับเป็นค่านี้ทุกครั้ง ยอดบิลที่ spec คาดจึงแน่นอน
// ดู docs/fix/e2e/b7-billing-e2e.md
export const BILLING_E2E = {
    rent: 3000,
    waterRate: 20,
    electricRate: 8,
    commonExpense: 100,
    rooms: {
        // หน่วยที่ใช้ = เลขปัจจุบัน - 0 (รอบแรกของ workspace เลขครั้งก่อนเป็น 0)
        'E2E-B1': {water: 10, electric: 50, total: 3000 + 10 * 20 + 50 * 8 + 100}, // 3,700
        'E2E-B2': {water: 5, electric: 20, total: 3000 + 5 * 20 + 20 * 8 + 100}, // 3,360
    },
} as const;

export type BillingRoomName = keyof typeof BILLING_E2E.rooms;

// หา workspace "E2E Billing" ของบัญชี E2E_EMAIL แล้วตรวจ guard — โยน error ถ้าไม่ใช่ workspace ทดสอบที่ตั้งใจไว้
export async function resolveBillingWorkspace(): Promise<string> {
    const email = process.env.E2E_EMAIL;
    if (!email) throw new Error("E2E_EMAIL must be set in .env");
    const profile = await prisma.profile.findUnique({where: {email}, select: {id: true}});
    if (!profile) throw new Error(`no profile for E2E_EMAIL="${email}"`);

    // workspace หลัก = membership เก่าสุด (ตรงกับ prisma/seed-e2e-workspace.ts และ fallback ของ AuthorizeOrchestrator)
    const mainMembership = await prisma.membership.findFirst({
        where: {profileId: profile.id, deletedAt: null},
        orderBy: {createdAt: "asc"},
        select: {tenantId: true},
    });
    if (!mainMembership) throw new Error(`no active workspace membership for E2E_EMAIL="${email}"`);

    const workspace = await prisma.workSpaces.findFirst({
        where: {tenantId: mainMembership.tenantId, name: E2E_BILLING_WORKSPACE_NAME, deletedAt: null},
        orderBy: {createdAt: "asc"},
        select: {id: true, name: true, tenantId: true, deletedAt: true},
    });
    const isMember = workspace
        ? await prisma.membership.count({where: {profileId: profile.id, workspaceId: workspace.id, deletedAt: null}}) > 0
        : false;

    assertResettableBillingWorkspace({workspace, isMember, mainTenantId: mainMembership.tenantId});
    return workspace!.id;
}

// ลบข้อมูลบิล/มิเตอร์ทั้งหมดของ workspace ทดสอบ (hard delete) แล้วตั้งค่าตั้งต้นกลับ — ทุกรันเริ่มจาก "ยังไม่มีรอบบิลเลย"
// เรียกผ่าน resolveBillingWorkspace() เท่านั้น (guard ก่อนลบเสมอ)
export async function resetBillingWorkspace(workSpaceId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
        const rooms = await tx.room.findMany({where: {workSpaceId, deletedAt: null}, select: {id: true, name: true}});
        const roomNames = Object.keys(BILLING_E2E.rooms);
        const missing = roomNames.filter((name) => !rooms.some((room) => room.name === name));
        if (missing.length > 0) {
            throw new Error(`workspace "${E2E_BILLING_WORKSPACE_NAME}" is missing rooms ${missing.join(", ")} — run prisma/seed-e2e-workspace.ts`);
        }

        const cycleIds = (await tx.billingCycle.findMany({where: {workSpaceId}, select: {id: true}})).map((c) => c.id);
        const invoiceIds = (await tx.invoice.findMany({where: {billingCycleId: {in: cycleIds}}, select: {id: true}})).map((i) => i.id);

        await tx.billingCycleEvent.deleteMany({where: {OR: [{workSpaceId}, {billingCycleId: {in: cycleIds}}]}});
        await tx.slip.deleteMany({where: {invoiceId: {in: invoiceIds}}});
        await tx.invoiceItem.deleteMany({where: {invoiceId: {in: invoiceIds}}});
        await tx.invoice.deleteMany({where: {id: {in: invoiceIds}}});
        await tx.billingCycle.deleteMany({where: {id: {in: cycleIds}}});
        await tx.meterReading.deleteMany({where: {workSpaceId}});
        await tx.adjustment.deleteMany({where: {workSpaceId}});
        await tx.specialCharge.deleteMany({where: {workSpaceId}});
        await tx.roomSubscription.deleteMany({where: {workSpaceId}});

        // ค่าตั้งต้น — cutoffDay 1 ให้ออกบิลได้ทุกวัน (InvoiceBatchCreateOrchestrator ปฏิเสธถ้า วันนี้ < cutOffDay)
        await tx.billingConfig.upsert({
            where: {workspaceId: workSpaceId},
            create: {workspaceId: workSpaceId, cutoffDay: 1},
            update: {cutoffDay: 1, deletedAt: null},
        });
        await tx.utilitySetting.deleteMany({where: {workSpaceId}});
        await tx.utilitySetting.createMany({
            data: [
                {workSpaceId, type: "WATER", unitPrice: BILLING_E2E.waterRate},
                {workSpaceId, type: "ELECTRIC", unitPrice: BILLING_E2E.electricRate},
            ],
        });
        await tx.commonExpense.deleteMany({where: {workSpaceId}});
        await tx.commonExpense.create({
            data: {workSpaceId, name: "E2E ค่าส่วนกลาง", amount: BILLING_E2E.commonExpense, method: "FIXED"},
        });

        // ห้องอื่นที่อาจถูกเพิ่มผ่าน UI ถูกซ่อน (soft delete) — เหลือแค่ 2 ห้องที่ spec รู้จัก ค่าเช่าเท่ากันทุกรัน และมีผู้เช่า
        // (หน้า meter กรอง "มีผู้เช่า" เป็นค่าเริ่มต้น — ห้องที่ออกบิลจริงคือห้องที่มีคนอยู่)
        const now = new Date();
        await tx.room.updateMany({where: {workSpaceId, deletedAt: null, name: {notIn: roomNames}}, data: {deletedAt: now}});
        await tx.room.updateMany({where: {workSpaceId, deletedAt: null, name: {in: roomNames}}, data: {baseRent: BILLING_E2E.rent, status: "OCCUPIED"}});
        // ~20 query ต่อกันใน transaction เดียว — DB dev อยู่ไกล (~250ms/round trip) เกิน default 5s ของ Prisma
    }, {timeout: 30000, maxWait: 10000});
}
