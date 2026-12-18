'use server'
import {revalidatePath} from "next/cache";
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {TenantPlanReceiptReissueInput, TenantPlanReceiptReissueSchema} from "@/server/tenant/applications/dto/tenantPlanReceipt.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

// D4 — platform admin ออกใบเสร็จใหม่แทนใบที่ void docs/feature/tenant/plan-purchase-receipt.md
export const adminTenantPlanReceiptReissueAction = async (command: TenantPlanReceiptReissueInput) => {
    return withTrace(
        async (traceId): Promise<{ id: string; receiptNo: string } | ResponseError> => {
            const {ip, userAgent, actorId} = await getPlatformAdminContext(traceId);
            const newCommand = await TenantPlanReceiptReissueSchema.parseAsync(command);
            const {tenantPlanReceiptReissueUseCase} = tenantContainer();
            const receipt = await tenantPlanReceiptReissueUseCase.handle({...newCommand, actorId}, traceId, {ip, userAgent, actorId});
            revalidatePath(`/admin/plan-purchases/${receipt.purchaseId}/receipts`);
            revalidatePath(`/settings/plan/orders/${receipt.purchaseId}`, "layout");
            return {id: receipt.id, receiptNo: receipt.receiptNo};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
