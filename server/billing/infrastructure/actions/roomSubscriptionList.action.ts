'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {
    RequestListRoomSubscriptionCommand,
    RequestListRoomSubscriptionSchema
} from "@/server/billing/applications/dto/roomSubscription.dto";
import {roomSubscriptionContainer} from "@/server/billing/di/roomSubscription.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const roomSubscriptionListAction = async (command: ClientListRequest<RequestListRoomSubscriptionCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_setting');
            const newCommand = await RequestListRoomSubscriptionSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId,
                },
            });
            const {roomSubscriptionListUseCase} = roomSubscriptionContainer();
            return await roomSubscriptionListUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
