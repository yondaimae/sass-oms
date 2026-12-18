'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {
    IResponseBillingCyclePeriod,
    RequestListBillingCycleCommand,
    RequestListBillingCycleSchema,
} from "@/server/billing/applications/dto/billingCycle.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {billingContainer} from "@/server/billing/di/billing.container";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ClientListRequest} from "@/server/share/zod/schema";

export const billingCycleAction = async (command: ClientListRequest<RequestListBillingCycleCommand>) => {
    return withTrace(
        async (traceId): Promise<IResponseBillingCyclePeriod | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const newCommand = await RequestListBillingCycleSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {billingCycleUseCase} = billingContainer();
            return await billingCycleUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
