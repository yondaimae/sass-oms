'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {
    TenantPlanPurchaseRejectCommand,
    TenantPlanPurchaseRejectSchema,
} from "@/server/tenant/applications/dto/tenantPlanPurchaseReview.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export const adminTenantPlanPurchaseRejectAction = async (command: TenantPlanPurchaseRejectCommand) => {
    return withTrace(
        async (traceId): Promise<{ id: string } | ResponseError> => {
            const {ip, userAgent, actorId} = await getPlatformAdminContext(traceId);
            const newCommand = await TenantPlanPurchaseRejectSchema.parseAsync(command);
            const {tenantPlanPurchaseRejectUseCase} = tenantContainer();
            const {purchase} = await tenantPlanPurchaseRejectUseCase.handle(
                {purchaseId: newCommand.purchaseId, reviewerId: actorId, reason: newCommand.reason},
                traceId,
                {ip, userAgent, actorId},
            );
            revalidatePath("/admin/plan-purchases");
            // owner ต้องเห็นเหตุผลที่ถูกปฏิเสธบน /settings/plan
            revalidatePath("/", "layout");
            return {id: purchase.id};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
