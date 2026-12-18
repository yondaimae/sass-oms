'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {revalidatePath} from "next/cache";
import {BillingCycleMonthSchema} from "@/server/billing/applications/dto/billingCycle.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {invoiceContainer} from "@/server/billing/di/invoice.container";
import {ResponseError} from "@/server/share/dto/share.dto";

// "สร้างบิลร่างใหม่" — server หาบิลเก่าเอง ไม่รับรายการจาก browser (docs/fix/billing/rate-change-flow.md Rule H)
export const invoiceStaleDraftRecreateAction = async (command: { cycleMonth: number; cycleYear: number }) => {
    return withTrace(
        async (traceId): Promise<{ recreatedCount: number } | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'change_billing');
            const newCommand = await BillingCycleMonthSchema.parseAsync({...command, workSpaceId});
            const {invoiceStaleDraftRecreateUseCase} = invoiceContainer();
            const result = await invoiceStaleDraftRecreateUseCase.handle(newCommand, actorId, traceId, {ip, userAgent, actorId});
            revalidatePath('/billing');
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
