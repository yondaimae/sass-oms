// Backfill: แถว TenantPlanPurchase เดิม (ซื้อแล้ว activate ทันทีตอนยังไม่มีระบบยืนยัน) → status APPROVED, slipBucket 'slips',
// billingPeriodDays ตาม plan — **ต้องรันหลัง migrate และก่อน deploy โค้ดใหม่** ไม่งั้นประวัติเก่าจะกลายเป็น PENDING/ชี้ bucket ผิด
// idempotent: รันซ้ำได้ ดู docs/feature/tenant/plan-purchase-admin-confirmation.md
//
// รัน: pnpm exec tsx prisma/backfill-plan-purchase-status.ts
import {prisma} from "@/server/share/libs/prisma";
import {backfillPlanPurchaseStatus} from "@/server/tenant/infrastructure/prisma/planPurchaseStatusBackfill";

async function main() {
    const {updated} = await backfillPlanPurchaseStatus(prisma);
    console.log(updated === 0
        ? 'tenantPlanPurchase: no legacy rows to backfill (already done or none existed) — nothing to do'
        : `tenantPlanPurchase: backfilled ${updated} legacy row(s) → APPROVED / slips`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
