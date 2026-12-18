'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {userContainer} from "@/server/users/di/user.container";

export const profileReadAction = async () => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, actorId} = await getAuthorizedActionContext(traceId);
            const {profileReadUseCase} = userContainer();
            return await profileReadUseCase.handle(actorId, traceId, {ip, userAgent});
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
