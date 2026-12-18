'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {RequestListRoomCommand, RequestListRoomSchema} from "@/server/rooms/applications/dto/room.dto";
import {roomContainer} from "@/server/rooms/di/room.container";
import {ClientListRequest} from "@/server/share/zod/schema";

export const roomListAction = async (command: ClientListRequest<RequestListRoomCommand>) => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId} = await getAuthorizedActionContext(traceId, 'view_room');
            const newCommand = await RequestListRoomSchema.parseAsync({
                ...command,
                filter: {
                    ...command.filter,
                    workSpaceId: workSpaceId
                }
            });
            const {roomListUseCase} = roomContainer()
            return await roomListUseCase.handle(newCommand, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
