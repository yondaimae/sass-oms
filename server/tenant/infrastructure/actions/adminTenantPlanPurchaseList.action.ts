'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {
    TenantPlanPurchaseReviewListCommand,
    TenantPlanPurchaseReviewListSchema,
} from "@/server/tenant/applications/dto/tenantPlanPurchaseReview.dto";
import {PlanPurchaseReviewItem} from "@/server/tenant/applications/tenant-plan-purchase-review-list/tenantPlanPurchaseReviewList.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

export const adminTenantPlanPurchaseListAction = async (command: TenantPlanPurchaseReviewListCommand) => {
    return withTrace(
        async (traceId): Promise<{ items: PlanPurchaseReviewItem[]; total: number } | ResponseError> => {
            const {ip, userAgent, actorId} = await getPlatformAdminContext(traceId);
            const newCommand = await TenantPlanPurchaseReviewListSchema.parseAsync(command);
            const {tenantPlanPurchaseReviewListUseCase} = tenantContainer();
            return await tenantPlanPurchaseReviewListUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
