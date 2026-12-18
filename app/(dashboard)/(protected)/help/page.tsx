import {tenantPlanListAction} from "@/server/tenant/infrastructure/actions/tenantPlanList.action"
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard"
import {HelpPageClient} from "./help-page-client"

// ราคาแผนมาจากแถว Plan ใน DB (ไม่ hardcode) — docs/feature/tenant/plan-price-charm-2026-11.md D2
export default async function HelpPage() {
    const res = await tenantPlanListAction()
    return <HelpPageClient plans={isResponseError(res) ? null : res}/>
}
