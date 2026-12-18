'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    TenantPlanPurchaseTargetCommand,
    TenantPlanPurchaseTargetSchema,
} from "@/server/tenant/applications/dto/tenantPlanPurchaseHistory.dto";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// owner เปิดดูสลิปของรายการตัวเอง — sign ตอนกดดูในประวัติ หรือตอนเปิดหน้าใบสั่งซื้อที่รอตรวจสอบ (APP-18) เท่านั้น
// (อายุ 5 นาที) path/bucket มาจากแถวใน DB ไม่ใช่จาก client
export const tenantPlanPurchaseSlipReadAction = async (command: TenantPlanPurchaseTargetCommand) => {
    return withTrace(
        async (traceId): Promise<{ signedUrl: string } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'purchase_plan');
            const newCommand = await TenantPlanPurchaseTargetSchema.parseAsync({...command, workSpaceId});
            const {tenantPlanPurchaseSlipReadUseCase} = tenantContainer();
            return await tenantPlanPurchaseSlipReadUseCase.handle(
                {workSpaceId: newCommand.workSpaceId as string, purchaseId: newCommand.purchaseId},
                traceId,
                {ip, userAgent, actorId},
            );
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
