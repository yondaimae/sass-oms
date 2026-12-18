import {adminTenantPlanReceiptListAction} from "@/server/tenant/infrastructure/actions/adminTenantPlanReceiptList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {ReceiptsPageClient} from "./receipts-page-client"

// ใบเสร็จรับเงินของใบสั่งซื้อ (แอดมิน) — ดู / ยกเลิก (void) / ออกใบใหม่ docs/feature/tenant/plan-purchase-receipt.md (D4)
export default async function AdminPlanReceiptsPage({params}: { params: Promise<{ id: string }> }) {
    const {id} = await params
    const res = await adminTenantPlanReceiptListAction({purchaseId: id})
    return (
        <ReceiptsPageClient
            purchaseId={id}
            receipts={isResponseError(res) ? [] : res.receipts}
            loadError={isResponseError(res) ? res.message : undefined}
        />
    )
}
