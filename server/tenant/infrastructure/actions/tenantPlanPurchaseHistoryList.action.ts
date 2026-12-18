'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    TenantPlanPurchaseHistoryListCommand,
    TenantPlanPurchaseHistoryListSchema,
} from "@/server/tenant/applications/dto/tenantPlanPurchaseHistory.dto";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {PlanPurchaseHistoryItem} from "@/server/tenant/domain/repositories/tenant.repository";
import {ResponseError} from "@/server/share/dto/share.dto";

// ประวัติมียอดเงินที่ tenant จ่าย platform — ให้เฉพาะผู้มี purchase_plan (OWNER) ต่างจาก latest read ที่ไม่มียอดเงิน
export const tenantPlanPurchaseHistoryListAction = async (command: TenantPlanPurchaseHistoryListCommand) => {
    return withTrace(
        async (traceId): Promise<{ items: PlanPurchaseHistoryItem[]; total: number } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'purchase_plan');
            const newCommand = await TenantPlanPurchaseHistoryListSchema.parseAsync({...command, workSpaceId});
            const {tenantPlanPurchaseHistoryListUseCase} = tenantContainer();
            return await tenantPlanPurchaseHistoryListUseCase.handle(
                {workSpaceId: newCommand.workSpaceId as string, skip: newCommand.skip, take: newCommand.take},
                traceId,
                {ip, userAgent, actorId},
            );
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
