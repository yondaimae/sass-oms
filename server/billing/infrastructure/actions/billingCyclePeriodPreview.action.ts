'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {
    BillingCyclePeriodPreviewCommand,
    BillingCyclePeriodPreviewSchema
} from "@/server/billing/applications/dto/billingCycle.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {billingContainer} from "@/server/billing/di/billing.container";

export const billingCyclePeriodPreviewAction = async (command: BillingCyclePeriodPreviewCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_billing');
            const newCommand = await BillingCyclePeriodPreviewSchema.parseAsync({...command, workSpaceId});
            const {billingCyclePeriodPreviewUseCase} = billingContainer();
            return await billingCyclePeriodPreviewUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
