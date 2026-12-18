import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {tenantPlanListAction} from "@/server/tenant/infrastructure/actions/tenantPlanList.action";
import {tenantSummaryReadAction} from "@/server/tenant/infrastructure/actions/tenantSummaryRead.action";
import {tenantPlanPurchaseLatestReadAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchaseLatestRead.action";
import {tenantPlanQuoteAction} from "@/server/tenant/infrastructure/actions/tenantPlanQuote.action";
import {tenantPlanPurchaseHistoryListAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchaseHistoryList.action";
import {tenantSupportContactReadAction} from "@/server/tenant/infrastructure/actions/tenantSupportContactRead.action";
import {PlanChangeQuote} from "@/server/tenant/domain/services/planChangePricing.service";
import {PlanPageClient} from "./plan-page-client";

// SSR-first (ดู CLAUDE.md "Frontend: State & Data Fetching Pattern") — ดึงข้อมูลเริ่มต้นฝั่ง server แล้วส่งเป็น prop
// ให้ Client Component; หลัง mutation client เรียก router.refresh() ให้ฟังก์ชันนี้ re-run
export default async function PlanPage() {
    const [summaryRes, plansRes, latestRes, historyRes, contactRes] = await Promise.all([
        tenantSummaryReadAction(),
        tenantPlanListAction(),
        tenantPlanPurchaseLatestReadAction(),
        // gate ด้วย purchase_plan — role อื่นได้ error กลับมา = ไม่แสดง section ประวัติ (ไม่ใช่ error ของหน้า)
        tenantPlanPurchaseHistoryListAction({}),
        // ลิงก์ LINE ถามเจ้าหน้าที่ก่อนซื้อ — อ่านไม่ได้ก็แค่ไม่แสดงลิงก์
        tenantSupportContactReadAction(),
    ]);
    const plans = isResponseError(plansRes) ? [] : plansRes;

    // รู้ก่อนกดว่าแต่ละแผนต้องโอนเท่าไร/ทำไมกดไม่ได้ — จำนวนแผนคงที่และน้อย (2-4 แผน) ยิงพร้อมกันได้ ไม่ต้อง batch
    // แผนไหน quote พังก็ไม่ทำให้ทั้งหน้าใช้งานไม่ได้ (fail-open ปล่อยให้ server เป็นด่านสุดท้าย)
    const quoteResults = await Promise.all(plans.map((plan) => tenantPlanQuoteAction({planId: plan.id})));
    const quotes: Record<string, PlanChangeQuote> = {};
    const estimatedPeriodEnds: Record<string, Date | null> = {};
    quoteResults.forEach((res, index) => {
        if (isResponseError(res)) return;
        quotes[plans[index].id] = res.quote;
        estimatedPeriodEnds[plans[index].id] = res.estimatedPeriodEnd;
    });

    return (
        <PlanPageClient
            summary={isResponseError(summaryRes) ? null : summaryRes}
            plans={plans}
            latestPurchase={isResponseError(latestRes) ? null : latestRes}
            quotes={quotes}
            initialHistory={isResponseError(historyRes) ? null : historyRes}
            estimatedPeriodEnds={estimatedPeriodEnds}
            lineOaUrl={isResponseError(contactRes) ? null : contactRes.lineOaUrl}
        />
    );
}
