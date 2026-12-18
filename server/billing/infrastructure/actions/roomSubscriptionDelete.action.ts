'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";
import {roomSubscriptionContainer} from "@/server/billing/di/roomSubscription.container";

export const roomSubscriptionDeleteAction = async (command: DeleteIdCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'delete_setting');
            const id = await DeleteIdSchema.parseAsync(command);
            const {roomSubscriptionDeleteUseCase} = roomSubscriptionContainer();
            await roomSubscriptionDeleteUseCase.handle(id, workSpaceId, traceId, {ip, userAgent});
            revalidatePath("/settings/room-subscription");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
