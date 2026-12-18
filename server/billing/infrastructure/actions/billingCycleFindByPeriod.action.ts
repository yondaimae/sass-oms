'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {
    BillingCycleFindByPeriodCommand,
    BillingCycleFindByPeriodSchema
} from "@/server/billing/applications/dto/billingCycle.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {billingContainer} from "@/server/billing/di/billing.container";

export const billingCycleFindByPeriodAction = async (command: BillingCycleFindByPeriodCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await BillingCycleFindByPeriodSchema.parseAsync({...command, workSpaceId});
            const {billingCycleFindByPeriodUseCase} = billingContainer();
            return await billingCycleFindByPeriodUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
