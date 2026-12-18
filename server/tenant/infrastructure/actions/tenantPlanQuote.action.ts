'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {TenantPlanQuoteCommand, TenantPlanQuoteSchema} from "@/server/tenant/applications/dto/tenantPlanPurchase.dto";
import {TenantPlanQuoteResult} from "@/server/tenant/applications/tenant-plan-quote/tenantPlanQuote.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

// อ่านอย่างเดียว ไม่ต้อง permission (เหมือน tenantSummaryReadAction) — ให้หน้า plan เห็นยอด/เหตุผลบล็อกก่อนกดซื้อจริง
export const tenantPlanQuoteAction = async (command: TenantPlanQuoteCommand) => {
    return withTrace(
        async (traceId): Promise<TenantPlanQuoteResult | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId, tenantId} = await getAuthorizedActionContext(traceId);
            const {planId} = await TenantPlanQuoteSchema.parseAsync(command);
            const {tenantPlanQuoteUseCase} = tenantContainer();
            return await tenantPlanQuoteUseCase.handle({workSpaceId, tenantId, planId}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
