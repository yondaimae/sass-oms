'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {TenantPlanReceiptAdminListInput, TenantPlanReceiptAdminListSchema} from "@/server/tenant/applications/dto/tenantPlanReceipt.dto";
import {PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {ResponseError} from "@/server/share/dto/share.dto";

// platform admin — ทุกใบเสร็จของใบสั่งซื้อ (รวมที่ void) docs/feature/tenant/plan-purchase-receipt.md
export const adminTenantPlanReceiptListAction = async (command: TenantPlanReceiptAdminListInput) => {
    return withTrace(
        async (traceId): Promise<{ receipts: PlanReceipt[] } | ResponseError> => {
            const {ip, userAgent, actorId} = await getPlatformAdminContext(traceId);
            const newCommand = await TenantPlanReceiptAdminListSchema.parseAsync(command);
            const {tenantPlanReceiptAdminListUseCase} = tenantContainer();
            return await tenantPlanReceiptAdminListUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
