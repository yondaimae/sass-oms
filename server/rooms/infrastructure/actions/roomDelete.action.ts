'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {roomContainer} from "@/server/rooms/di/room.container";
import {revalidatePath} from "next/cache";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {DeleteIdSchema} from "@/server/share/zod/schema";

export const roomDeleteAction = async (command: DeleteIdCommand,) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'delete_room');
            const newCommand = await DeleteIdSchema.parseAsync(command);
            const {roomDeleteUseCase} = roomContainer()
            await roomDeleteUseCase.handle(newCommand, workSpaceId, traceId, {ip, userAgent});
            revalidatePath("/rooms")
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};

