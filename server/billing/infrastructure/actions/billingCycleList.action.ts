'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {
    RequestListBillingCycleCommand,
    RequestListBillingCycleSchema
} from "@/server/billing/applications/dto/billingCycle.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {billingContainer} from "@/server/billing/di/billing.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const billingCycleListAction = async (command: ClientListRequest<RequestListBillingCycleCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_billing');
            const newCommand = await RequestListBillingCycleSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {billingCycleListUseCase} = billingContainer();
            return await billingCycleListUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
