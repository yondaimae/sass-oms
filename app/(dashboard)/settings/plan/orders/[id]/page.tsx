import {notFound} from "next/navigation";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {tenantPlanPurchaseReadAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchaseRead.action";
import {tenantPlanPurchaseSlipReadAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchaseSlipRead.action";
import {OrderPageClient} from "./order-page-client";

// APP-18 — ใบสั่งซื้อแผน (SSR-first) docs/feature/launch/phase1-sales-launch.md § 3
// action gate ด้วย purchase_plan และหาใบแบบ tenant-scoped — ใบของ tenant อื่นได้ 404 เหมือนไม่มีอยู่
export default async function PlanOrderPage({params}: { params: Promise<{ id: string }> }) {
    const {id} = await params;
    const res = await tenantPlanPurchaseReadAction({purchaseId: id});
    if (isResponseError(res) && res.statusCode === 404) {
        notFound();
    }
    const order = isResponseError(res) ? null : res.order;

    // ใบที่รอตรวจสอบ/อนุมัติแล้ว (หลักฐานการชำระ) แสดงสลิปที่แนบไว้ — sign ฝั่ง server ครั้งเดียวต่อการเปิดหน้า (อายุ 5 นาที, ลง AuditLog ว่าใครเปิดไฟล์)
    // sign ไม่สำเร็จก็ยังเปิดใบได้ แค่แสดงข้อความแทนรูป
    let slipUrl: string | null = null;
    if ((order?.status === 'PENDING' || order?.status === 'APPROVED') && order.hasSlip) {
        const slip = await tenantPlanPurchaseSlipReadAction({purchaseId: order.id});
        slipUrl = isResponseError(slip) ? null : slip.signedUrl;
    }

    return (
        <OrderPageClient
            order={order}
            paymentChannel={isResponseError(res) ? null : res.paymentChannel}
            seller={isResponseError(res) ? null : res.seller}
            slipUrl={slipUrl}
        />
    );
}
