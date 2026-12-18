'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {RequestListSlipCommand, RequestListSlipSchema} from "@/server/billing/applications/dto/slip.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {slipContainer} from "@/server/billing/di/slip.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const slipListAction = async (command: ClientListRequest<RequestListSlipCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId, 'view_billing');
            const newCommand = await RequestListSlipSchema.parseAsync({
                ...command,
                filter: {...command.filter, workSpaceId},
            });
            const {slipListUseCase} = slipContainer();
            return await slipListUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
