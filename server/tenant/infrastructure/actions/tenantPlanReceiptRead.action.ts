'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {TenantPlanReceiptReadInput, TenantPlanReceiptReadSchema} from "@/server/tenant/applications/dto/tenantPlanReceipt.dto";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {TenantPlanReceiptReadResult} from "@/server/tenant/applications/tenant-plan-receipt-read/tenantPlanReceiptRead.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

// ใบเสร็จรับเงินค่าแผน — ให้เฉพาะผู้มี purchase_plan เหมือนหน้าใบสั่งซื้อ (tenant-scoped) docs/feature/tenant/plan-purchase-receipt.md
export const tenantPlanReceiptReadAction = async (command: TenantPlanReceiptReadInput) => {
    return withTrace(
        async (traceId): Promise<TenantPlanReceiptReadResult | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'purchase_plan');
            const newCommand = await TenantPlanReceiptReadSchema.parseAsync({...command, workSpaceId});
            const {tenantPlanReceiptReadUseCase} = tenantContainer();
            return await tenantPlanReceiptReadUseCase.handle(
                {workSpaceId: newCommand.workSpaceId as string, purchaseId: newCommand.purchaseId},
                traceId,
                {ip, userAgent, actorId},
            );
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
