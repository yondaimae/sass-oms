'use server'
import {revalidatePath} from "next/cache";
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {TenantPlanReceiptVoidInput, TenantPlanReceiptVoidSchema} from "@/server/tenant/applications/dto/tenantPlanReceipt.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

// D4 — platform admin ยกเลิกใบเสร็จ (เก็บไว้ ไม่ลบ) docs/feature/tenant/plan-purchase-receipt.md
export const adminTenantPlanReceiptVoidAction = async (command: TenantPlanReceiptVoidInput) => {
    return withTrace(
        async (traceId): Promise<{ id: string; purchaseId: string } | ResponseError> => {
            const {ip, userAgent, actorId} = await getPlatformAdminContext(traceId);
            const newCommand = await TenantPlanReceiptVoidSchema.parseAsync(command);
            const {tenantPlanReceiptVoidUseCase} = tenantContainer();
            // actorId มาจาก session เสมอ ไม่รับจาก client
            const receipt = await tenantPlanReceiptVoidUseCase.handle({...newCommand, actorId}, traceId, {ip, userAgent, actorId});
            revalidatePath(`/admin/plan-purchases/${receipt.purchaseId}/receipts`);
            revalidatePath(`/settings/plan/orders/${receipt.purchaseId}`, "layout");
            return {id: receipt.id, purchaseId: receipt.purchaseId};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
