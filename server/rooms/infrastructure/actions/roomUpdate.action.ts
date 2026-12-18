'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {RoomCommand, roomSchema} from "@/server/rooms/applications/dto/room.dto";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {roomContainer} from "@/server/rooms/di/room.container";
import {revalidatePath} from "next/cache";

export const roomUpdateAction = async (command: RoomCommand,) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'change_room');
            const baseRent = Math.round(command.baseRent * 10000) / 10000;
            const newCommand = await roomSchema.parseAsync({
                ...command,
                workSpaceId: workSpaceId,
                roomTypeId: command.roomTypeId ?? 0,
                baseRent: baseRent
            });
            const {roomUpdateUseCase} = roomContainer()
            await roomUpdateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/rooms")
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};

