'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {userContainer} from "@/server/users/di/user.container";
import {ResponseError} from "@/server/share/dto/share.dto";

export const permissionListAction = async () => {
    return withTrace(
        async (traceId): Promise<string[] | ResponseError> => {
            const {ip, userAgent, actorId, roleId} = await getAuthorizedActionContext(traceId);
            const {permissionListUseCase} = userContainer();
            return await permissionListUseCase.handle({roleId}, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
