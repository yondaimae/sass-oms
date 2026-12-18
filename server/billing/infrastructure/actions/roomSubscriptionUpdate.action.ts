'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {revalidatePath} from "next/cache";
import {
    RoomSubscriptionCommand,
    RoomSubscriptionUpdateSchema
} from "@/server/billing/applications/dto/roomSubscription.dto";
import {roomSubscriptionContainer} from "@/server/billing/di/roomSubscription.container";
import {roundMoney} from "@/server/share/libs/money";

export const roomSubscriptionUpdateAction = async (command: RoomSubscriptionCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'change_setting');
            const amount = roundMoney(command.amount, 2);
            const newCommand = await RoomSubscriptionUpdateSchema.parseAsync({
                ...command,
                workSpaceId,
                amount,
            });
            const {roomSubscriptionUpdateUseCase} = roomSubscriptionContainer();
            await roomSubscriptionUpdateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/settings/room-subscription");
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
