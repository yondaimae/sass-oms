import {prisma} from "@/server/share/libs/prisma";
import type {TenantStatusValue} from "@/server/tenant/domain/entities/tenant.entity";
import {assertRenewablePurchaseTenant, purchaseTestPeriodEnd} from "./planPurchaseGuard";

// APP-18 E2E — เตรียม/คืนสถานะ tenant ของบัญชี E2E รอบ spec ซื้อแผน (prisma ตรง เหมือน billingWorkspace.ts)
// ดู docs/fix/e2e/app18-plan-purchase-e2e.md

export interface TenantSnapshot {
    tenantId: string;
    planId: string;
    status: TenantStatusValue;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
    planPeriodDays: number; // รอบของแผนที่ต่ออายุ — spec ใช้คำนวณวันสิ้นสุดหลังอนุมัติ
}

// หา tenant ของ E2E_EMAIL (membership เก่าสุด เหมือน billingWorkspace.ts) + guard แล้วเก็บค่าเดิมไว้ restore
export async function snapshotPurchaseTenant(): Promise<TenantSnapshot> {
    const email = process.env.E2E_EMAIL;
    if (!email) throw new Error("E2E_EMAIL must be set in .env");
    const profile = await prisma.profile.findUnique({where: {email}, select: {id: true}});
    if (!profile) throw new Error(`no profile for E2E_EMAIL="${email}"`);
    const membership = await prisma.membership.findFirst({
        where: {profileId: profile.id, deletedAt: null},
        orderBy: {createdAt: "asc"},
        select: {tenantId: true},
    });
    if (!membership) throw new Error(`no active workspace membership for E2E_EMAIL="${email}"`);

    const tenant = await prisma.tenant.findUnique({
        where: {id: membership.tenantId},
        select: {id: true, planId: true, status: true, trialEndsAt: true, currentPeriodEnd: true, plan: {select: {isPurchasable: true, price: true, billingPeriodDays: true}}},
    });
    assertRenewablePurchaseTenant({
        tenant: tenant && {
            id: tenant.id, planId: tenant.planId, status: tenant.status,
            planIsPurchasable: tenant.plan.isPurchasable, planPrice: Number(tenant.plan.price),
        },
        mainTenantId: membership.tenantId,
    });
    return {
        tenantId: tenant!.id,
        planId: tenant!.planId,
        status: tenant!.status,
        trialEndsAt: tenant!.trialEndsAt,
        currentPeriodEnd: tenant!.currentPeriodEnd,
        planPeriodDays: tenant!.plan.billingPeriodDays,
    };
}

// ใบค้างจากรันก่อนที่ล้มกลางทาง (รอชำระ/รอตรวจสอบ) บล็อกการออกใบใหม่ — ยกเลิก (ไม่ลบ) แล้วเลื่อนวันสิ้นสุดเข้าช่วงต่ออายุได้
// คืนวันสิ้นสุดที่ตั้งให้ spec ใช้คำนวณวันสิ้นสุดหลังอนุมัติ
export async function preparePurchaseTenant(snapshot: TenantSnapshot): Promise<Date> {
    const periodEnd = purchaseTestPeriodEnd(new Date());
    await prisma.$transaction(async (tx) => {
        await tx.tenantPlanPurchase.updateMany({
            where: {tenantId: snapshot.tenantId, status: {in: ["AWAITING_PAYMENT", "PENDING"]}, deletedAt: null},
            data: {status: "CANCELED", canceledAt: new Date()},
        });
        await tx.tenant.update({where: {id: snapshot.tenantId}, data: {currentPeriodEnd: periodEnd}});
    }, {timeout: 30000, maxWait: 10000});
    return periodEnd;
}

// คืนค่า tenant 4 field + ลบเฉพาะใบที่ spec นี้สร้าง (id ที่จับได้จากหน้าใบ) — ไม่ลบใบอื่นของ tenant
// ใบที่อนุมัติแล้วมีใบเสร็จ ซึ่งลบไม่ได้ (trigger + FK RESTRICT) จึง soft-delete ใบสั่งซื้อนั้นแทน ใบเสร็จทดสอบค้างบน DB dev
// docs/feature/tenant/plan-purchase-receipt.md
export async function restorePurchaseTenant(snapshot: TenantSnapshot, createdOrderIds: string[]): Promise<void> {
    await prisma.$transaction(async (tx) => {
        if (createdOrderIds.length > 0) {
            const scope = {id: {in: createdOrderIds}, tenantId: snapshot.tenantId};
            await tx.tenantPlanPurchase.updateMany({where: {...scope, receipts: {some: {}}}, data: {deletedAt: new Date()}});
            await tx.tenantPlanPurchase.deleteMany({where: {...scope, receipts: {none: {}}}});
        }
        await tx.tenant.update({
            where: {id: snapshot.tenantId},
            data: {
                planId: snapshot.planId,
                status: snapshot.status,
                trialEndsAt: snapshot.trialEndsAt,
                currentPeriodEnd: snapshot.currentPeriodEnd,
            },
        });
    }, {timeout: 30000, maxWait: 10000});
}
