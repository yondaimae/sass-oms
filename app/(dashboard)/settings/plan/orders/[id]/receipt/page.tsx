import {notFound} from "next/navigation";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {tenantPlanReceiptReadAction} from "@/server/tenant/infrastructure/actions/tenantPlanReceiptRead.action";
import {ReceiptPageClient} from "./receipt-page-client";

// ใบเสร็จรับเงินค่าแผน (SSR-first) — action gate ด้วย purchase_plan และหาใบแบบ tenant-scoped: ใบของ tenant อื่น/ยังไม่มีใบ = 404
// docs/feature/tenant/plan-purchase-receipt.md
export default async function PlanReceiptPage({params}: { params: Promise<{ id: string }> }) {
    const {id} = await params;
    const res = await tenantPlanReceiptReadAction({purchaseId: id});
    if (isResponseError(res) && res.statusCode === 404) {
        notFound();
    }
    return <ReceiptPageClient purchaseId={id} result={isResponseError(res) ? null : res}/>;
}
