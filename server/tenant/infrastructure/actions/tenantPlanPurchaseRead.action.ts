'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    TenantPlanPurchaseReadCommand,
    TenantPlanPurchaseReadSchema,
} from "@/server/tenant/applications/dto/tenantPlanPurchase.dto";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {TenantPlanPurchaseReadResult} from "@/server/tenant/applications/tenant-plan-purchase-read/tenantPlanPurchaseRead.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

// APP-18 — หน้าใบสั่งซื้อ (มียอดเงิน + บัญชีรับเงิน) ให้เฉพาะผู้มี purchase_plan เหมือนประวัติการซื้อ
export const tenantPlanPurchaseReadAction = async (command: TenantPlanPurchaseReadCommand) => {
    return withTrace(
        async (traceId): Promise<TenantPlanPurchaseReadResult | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'purchase_plan');
            const newCommand = await TenantPlanPurchaseReadSchema.parseAsync({...command, workSpaceId});
            const {tenantPlanPurchaseReadUseCase} = tenantContainer();
            return await tenantPlanPurchaseReadUseCase.handle(
                {workSpaceId: newCommand.workSpaceId as string, purchaseId: newCommand.purchaseId},
                traceId,
                {ip, userAgent, actorId},
            );
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
