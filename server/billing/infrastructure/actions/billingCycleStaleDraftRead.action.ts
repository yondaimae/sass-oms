'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {BillingCycleMonthSchema} from "@/server/billing/applications/dto/billingCycle.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {billingContainer} from "@/server/billing/di/billing.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// action กลางของหน้า billing (แบบ billingCycleFindByPeriodAction) — ไม่ gate ด้วย permission ของ domain ใด
// ดู docs/fix/billing/rate-change-flow.md Rule E
export const billingCycleStaleDraftReadAction = async (command: { cycleMonth: number; cycleYear: number }) => {
    return withTrace(
        async (traceId): Promise<{ staleInvoiceIds: string[] } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await BillingCycleMonthSchema.parseAsync({...command, workSpaceId});
            const {billingCycleStaleDraftReadUseCase} = billingContainer();
            return await billingCycleStaleDraftReadUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
