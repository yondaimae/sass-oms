'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {
    TenantPlanPurchaseApproveCommand,
    TenantPlanPurchaseApproveSchema,
} from "@/server/tenant/applications/dto/tenantPlanPurchaseReview.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export const adminTenantPlanPurchaseApproveAction = async (command: TenantPlanPurchaseApproveCommand) => {
    return withTrace(
        async (traceId): Promise<{ id: string } | ResponseError> => {
            const {ip, userAgent, actorId} = await getPlatformAdminContext(traceId);
            const newCommand = await TenantPlanPurchaseApproveSchema.parseAsync(command);
            const {tenantPlanPurchaseApproveUseCase} = tenantContainer();
            // reviewerId มาจาก session เสมอ ไม่รับจาก client
            const {purchase} = await tenantPlanPurchaseApproveUseCase.handle(
                {purchaseId: newCommand.purchaseId, reviewerId: actorId},
                traceId,
                {ip, userAgent, actorId},
            );
            revalidatePath("/admin/plan-purchases");
            // แผน/สถานะของ tenant เปลี่ยนแล้ว — layout ฝั่ง tenant (banner, เมนู) ต้อง re-run
            revalidatePath("/", "layout");
            return {id: purchase.id};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
