'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {RoomCommand, roomSchema} from "@/server/rooms/applications/dto/room.dto";
import {roomContainer} from "@/server/rooms/di/room.container";
import {revalidatePath} from "next/cache";

export const roomCreateAction = async (command: RoomCommand,) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, tenantId} = await getAuthorizedActionContext(traceId, 'add_room');
            const baseRent = Math.round(command.baseRent * 10000) / 10000;
            const newCommand = await roomSchema.parseAsync({
                ...command,
                workSpaceId: workSpaceId,
                tenantId,
                roomTypeId: command.roomTypeId ?? 0,
                baseRent: baseRent
            });
            const {roomCreateUseCase} = roomContainer()
            await roomCreateUseCase.handle(newCommand, traceId, {ip, userAgent});
            revalidatePath("/rooms")
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
