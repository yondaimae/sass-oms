import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";

type PrismaClientLike = PrismaClient | ITransactionClient;

// แถว TenantPlanPurchase ที่สร้างก่อนมีระบบตรวจสอบ = ซื้อแล้ว activate แผนทันที จึงต้องกลายเป็น APPROVED (ไม่ใช่ PENDING ตาม
// default ของ column ใหม่) สลิปเดิมอยู่ bucket 'slips' และระยะเวลาต้องเป็นของ plan — แถวใหม่ทุกแถวมี workSpaceId เสมอ
// (createPlanOrder) จึงใช้ `workSpaceId IS NULL` แยกแถวเก่าออกจากแถวใหม่ที่ยัง PENDING จริง
// ใช้จาก prisma/backfill-plan-purchase-status.ts (user รันเอง) — idempotent: รันซ้ำแล้วไม่เหลือแถวให้แก้
export async function backfillPlanPurchaseStatus(client: PrismaClientLike): Promise<{ updated: number }> {
    const legacy = await client.tenantPlanPurchase.findMany({
        where: {workSpaceId: null, status: 'PENDING', reviewedBy: null, deletedAt: null},
        select: {id: true, planId: true},
    });
    if (legacy.length === 0) return {updated: 0};

    const planIds = Array.from(new Set(legacy.map((row) => row.planId)));
    const plans = await client.plan.findMany({where: {id: {in: planIds}}, select: {id: true, billingPeriodDays: true}});
    const periodByPlan = new Map(plans.map((plan) => [plan.id, plan.billingPeriodDays]));

    let updated = 0;
    // loop ตามจำนวน plan (ค่าคงที่เล็กๆ) ไม่ใช่ตามจำนวนแถว — updateMany 1 ครั้งต่อ plan
    for (const planId of planIds) {
        const billingPeriodDays = periodByPlan.get(planId);
        if (billingPeriodDays === undefined) continue; // plan หาย — ไม่เดาระยะเวลา ปล่อยให้คนตรวจเอง
        const ids = legacy.filter((row) => row.planId === planId).map((row) => row.id);
        const result = await client.tenantPlanPurchase.updateMany({
            where: {id: {in: ids}, status: 'PENDING', workSpaceId: null},
            data: {status: 'APPROVED', slipBucket: 'slips', billingPeriodDays},
        });
        updated += result.count;
    }
    return {updated};
}
