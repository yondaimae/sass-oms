'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {BillingConfigContainer} from "@/server/billing/di/billingConfig.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {InvoiceOrientationType} from "@/server/billing/domain/entities/billingConfig.entity";

// action กลางที่ Dashboard/Meter/Billing report เรียก — ไม่ gate ด้วย permission ของ domain ใด (CLAUDE.md กฎข้อ 6)
export const billingConfigReadAction = async () => {
    return withTrace(
        async (traceId): Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const {billingConfigReadUseCase} = BillingConfigContainer();
            return await billingConfigReadUseCase.handle(workSpaceId, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
