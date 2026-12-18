'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    RequestListBillingConfigCommand,
    RequestListBillingConfigSchema
} from "@/server/billing/applications/dto/billingConfig.dto";
import {BillingConfigContainer} from "@/server/billing/di/billingConfig.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const billingConfigListAction = async (command: ClientListRequest<RequestListBillingConfigCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_setting');
            const newCommand = await RequestListBillingConfigSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {billingConfigListUseCase} = BillingConfigContainer();
            return await billingConfigListUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
