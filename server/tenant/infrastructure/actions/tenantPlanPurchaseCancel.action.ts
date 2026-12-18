'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    TenantPlanPurchaseTargetCommand,
    TenantPlanPurchaseTargetSchema,
} from "@/server/tenant/applications/dto/tenantPlanPurchaseHistory.dto";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// owner ยกเลิกรายการซื้อที่ยังรอตรวจสอบ — ดู docs/feature/tenant/plan-purchase-history-cancel.md
export const tenantPlanPurchaseCancelAction = async (command: TenantPlanPurchaseTargetCommand) => {
    return withTrace(
        async (traceId): Promise<{ id: string } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'purchase_plan');
            const newCommand = await TenantPlanPurchaseTargetSchema.parseAsync({...command, workSpaceId});
            const {tenantPlanPurchaseCancelUseCase} = tenantContainer();
            const result = await tenantPlanPurchaseCancelUseCase.handle(
                {workSpaceId: newCommand.workSpaceId as string, purchaseId: newCommand.purchaseId, actorId: actorId as string},
                traceId,
                {ip, userAgent, actorId},
            );
            // layout ต้อง re-run ด้วย — banner แจ้งหมดอายุ/trial ใกล้หมดอยู่ใน layout ของ (dashboard) และ /workspaces
            revalidatePath("/", "layout");
            return {id: result.id};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
