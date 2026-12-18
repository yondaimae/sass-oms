'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {RoomBatchCreateCommand, roomBatchCreateSchema} from "@/server/rooms/applications/dto/room.dto";
import {roomContainer} from "@/server/rooms/di/room.container";
import {revalidatePath} from "next/cache";

export const roomBatchCreateAction = async (command: RoomBatchCreateCommand) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, tenantId} = await getAuthorizedActionContext(traceId, 'add_room');
            const newCommand = await roomBatchCreateSchema.parseAsync({...command, workSpaceId, tenantId});
            const {roomBatchCreateUseCase} = roomContainer();
            const result = await roomBatchCreateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/rooms");
            revalidatePath("/settings");
            return result;
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
